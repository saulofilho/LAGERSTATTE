// Herds. A herd is a group of one species that decides together where to go
// (graze here, travel to new pasture by A*, walk down to the river to drink)
// while each member steers itself with boids: cohesion, alignment,
// separation, plus a pull toward the herd's next waypoint.
//
// Herd records live in state.herds; members carry the herd's id in a.herd.

import { RULES } from './rules.js';
import { r3 } from './rng.js';
import { field, caps, walkable, downhillPath, besideWater, components } from './derived.js';
import { astar } from './path.js';
import { KINDS } from './world.js';

export const cellOf = (world, a) => Math.floor(a.y) * world.w + Math.floor(a.x);
export const centre = (world, i) => ({ x: (i % world.w) + 0.5, y: ((i / world.w) | 0) + 0.5 });

/**
 * Food a species can reach on cell i: the cap's reserve stays, and each
 * species reaches only its diet's share of each kind of plant.
 */
export function edible(world, i, rules = RULES, R = null) {
  return eater(world, rules, R)(i);
}

const dietCache = new WeakMap();
/**
 * A fast edible(i) for one species, for loops over many cells: the caps
 * array and the diet by kind are looked up once.
 */
export function eater(world, rules = RULES, R = null) {
  const cp = caps(world, rules), res = rules.plants.reserve, bio = world.biomass, kind = world.kind;
  if (!R || !R.diet) return (i) => Math.max(0, bio[i] - res * cp[i]);
  let dk = dietCache.get(R);
  if (!dk) { dk = KINDS.map((k) => R.diet[k] ?? 0); dietCache.set(R, dk); }
  return (i) => Math.max(0, bio[i] - res * cp[i]) * dk[kind[i]];
}

/** Members of every herd, by herd id, in animal order. */
export function membersByHerd(state) {
  const m = new Map();
  for (const h of state.herds) m.set(h.id, []);
  for (const a of state.animals) if (a.herd !== null && m.has(a.herd)) m.get(a.herd).push(a);
  return m;
}

function stats(list) {
  let cx = 0, cy = 0, vx = 0, vy = 0, th = 0;
  let thMax = 0;
  for (const a of list) { cx += a.x; cy += a.y; vx += a.vx; vy += a.vy; th += a.thirst; thMax = Math.max(thMax, a.thirst); }
  const n = list.length || 1;
  return { cx: cx / n, cy: cy / n, vx: vx / n, vy: vy / n, thirst: th / n, thMax, n: list.length };
}

/** Best pasture for `n` animals within `radius` of cell i: food in a 3 × 3 patch, near water, cheap to reach. */
export function bestPasture(world, i, R, radius, rules = RULES, n = 1) {
  const { w, h } = world, x0 = i % w, y0 = (i / w) | 0, water = field(world, 'water');
  const comp = components(world), home = comp[i], ed = eater(world, rules, R);
  let best = -1, score = -Infinity;
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const x = x0 + dx, y = y0 + dy;
    if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
    const j = y * w + x;
    if (!walkable(world, j) || water[j] < 0 || water[j] > R.pastureWater) continue;
    let food = 0;
    for (let ey = -1; ey <= 1; ey++) for (let ex = -1; ex <= 1; ex++) food += ed(j + ey * w + ex);
    const cross = home >= 0 && comp[j] !== home ? R.crossPenalty : 0;   // the river is a cost
    const s = food / Math.max(1, n / 9) - 0.02 * Math.max(Math.abs(dx), Math.abs(dy)) - cross;
    if (s > score) { score = s; best = j; }
  }
  return best;
}

function localFood(world, i, r, rules, R) {
  const { w, h } = world, x0 = i % w, y0 = (i / w) | 0, ed = eater(world, rules, R);
  let f = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = x0 + dx, y = y0 + dy;
    if (x >= 0 && y >= 0 && x < w && y < h) f += ed(y * w + x);
  }
  return f;
}

/**
 * Hourly: each herd looks at itself and decides its mode and waypoint.
 * Returns herd id -> { cx, cy, vx, vy, n, target } for the members' boids.
 */
export function herdHour(state, rules = RULES) {
  const { world } = state, info = new Map(), members = membersByHerd(state);
  const water = field(world, 'water');
  for (const h of state.herds) {
    const list = members.get(h.id);
    if (!list.length || rules.species[h.sp].eats === 'meat') continue;   // packs: hunt.js
    const R = rules.species[h.sp], s = stats(list);
    const c = Math.floor(s.cy) * world.w + Math.floor(s.cx);
    if (h.mode === 'drink') {
      if (s.thMax < 0.2) { h.mode = 'graze'; h.path = []; }   // everyone has drunk
    } else if (s.thirst >= R.drinkAt || s.thMax >= R.drinkAt + 0.25) {
      h.mode = 'drink';
      h.path = besideWater(world, c) ? [] : downhillPath(world, c, water);
    } else if (!(h.mode === 'travel' && h.path.length)) {
      h.mode = 'graze';
      h.path = [];
      if (localFood(world, c, 2, rules, R) / s.n < R.leaveBelow) {
        const goal = bestPasture(world, c, R, R.pastureRadius, rules, s.n);
        const p = goal >= 0 && goal !== c ? astar(world, c, goal, rules) : null;
        if (p && p.length) { h.mode = 'travel'; h.path = p; }
      }
    }
    while (h.path.length) {
      const p = centre(world, h.path[0]);
      if (Math.hypot(p.x - s.cx, p.y - s.cy) > 1.5) break;
      h.path.shift();
    }
    if (h.mode === 'travel' && !h.path.length) h.mode = 'graze';
    info.set(h.id, { ...s, mode: h.mode, target: h.path.length ? centre(world, h.path[0]) : null });
  }
  return info;
}

/** Boids steering for one herd member; returns the force to add to its velocity. */
export function boids(a, mates, inf, R, world, rng, rules, occ) {
  let fx = 0, fy = 0;
  const dcx = inf.cx - a.x, dcy = inf.cy - a.y, dc = Math.hypot(dcx, dcy);
  if (dc > R.herdRadius) { fx += dcx * R.cohesion; fy += dcy * R.cohesion; }
  fx += (inf.vx - a.vx) * R.alignment;
  fy += (inf.vy - a.vy) * R.alignment;
  for (const b of mates) {
    if (b === a) continue;
    const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
    if (d < R.sepDist && d > 1e-6) { fx += (dx / d) * R.separation * (R.sepDist - d) / R.sepDist * 4; fy += (dy / d) * R.separation * (R.sepDist - d) / R.sepDist * 4; }
    else if (d <= 1e-6) { fx += (rng() - 0.5) * R.separation; fy += (rng() - 0.5) * R.separation; }
  }
  if (inf.target) {
    const dx = inf.target.x - a.x, dy = inf.target.y - a.y, d = Math.hypot(dx, dy) || 1;
    fx += (dx / d) * R.seek; fy += (dy / d) * R.seek;
  } else if (R.eats !== 'meat') {
    const i = cellOf(world, a);
    if (edible(world, i, rules, R) < R.moveIfBelow) {
      // drift toward the best neighbouring cell
      const { w, h } = world, x = i % w, y = (i / w) | 0;
      let best = i, bs = edible(world, i, rules, R);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!walkable(world, j)) continue;
        const s = edible(world, j, rules, R) / (1 + R.crowding * occ[j]);
        if (s > bs) { bs = s; best = j; }
      }
      if (best !== i) {
        const p = centre(world, best), dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy) || 1;
        fx += (dx / d) * R.graze; fy += (dy / d) * R.graze;
      }
    }
  }
  fx += (rng() - 0.5) * R.jitter;
  fy += (rng() - 0.5) * R.jitter;
  return [fx, fy];
}

// ---------- the day layer: who belongs where ----------

function newHerd(state, sp) {
  const h = { id: state.nextId++, sp, mode: 'graze', path: [], prey: null, food: null, rest: 0 };
  state.herds.push(h);
  return h;
}

/** Lone members of herd species join the nearest herd within reach, or start one. */
export function joinHerds(state, rules = RULES) {
  const members = membersByHerd(state);
  const cent = new Map();
  for (const h of state.herds) { const l = members.get(h.id); if (l.length) cent.set(h.id, stats(l)); }
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    if (!R.herd || (a.herd !== null && members.has(a.herd))) continue;
    let best = null, bd = R.joinDist;
    for (const h of state.herds) {
      if (h.sp !== a.sp) continue;
      const s = cent.get(h.id);
      if (!s || members.get(h.id).length >= R.maxHerd) continue;
      const d = Math.hypot(s.cx - a.x, s.cy - a.y);
      if (d < bd) { bd = d; best = h; }
    }
    if (!best) { best = newHerd(state, a.sp); members.set(best.id, []); cent.set(best.id, { cx: a.x, cy: a.y, n: 0 }); }
    a.herd = best.id;
    members.get(best.id).push(a);
  }
}

/** Dawn: strays leave, big herds split, close herds merge, empty herds go. */
export function herdsDay(state, rules = RULES) {
  let members = membersByHerd(state);
  // strays
  for (const h of state.herds) {
    const list = members.get(h.id);
    if (!list.length) continue;
    const s = stats(list), R = rules.species[h.sp];
    for (const a of list) if (Math.hypot(a.x - s.cx, a.y - s.cy) > R.strayDist) a.herd = null;
  }
  // split
  members = membersByHerd(state);
  for (const h of [...state.herds]) {
    const list = members.get(h.id), R = rules.species[h.sp];
    if (list.length <= R.maxHerd) continue;
    const s = stats(list);
    let sxx = 0, syy = 0;
    for (const a of list) { sxx += (a.x - s.cx) ** 2; syy += (a.y - s.cy) ** 2; }
    const key = sxx >= syy ? (a) => a.x : (a) => a.y;
    const sorted = [...list].sort((p, q) => key(p) - key(q) || p.id - q.id);
    const other = newHerd(state, h.sp);
    for (const a of sorted.slice(sorted.length >> 1)) a.herd = other.id;
  }
  // merge
  members = membersByHerd(state);
  for (const h of state.herds) {
    const a = members.get(h.id);
    if (!a.length) continue;
    const R = rules.species[h.sp], sa = stats(a);
    for (const g of state.herds) {
      if (g === h || g.sp !== h.sp) continue;
      const b = members.get(g.id);
      if (!b.length || a.length + b.length > R.maxHerd) continue;
      const sb = stats(b);
      if (Math.hypot(sa.cx - sb.cx, sa.cy - sb.cy) > R.mergeDist) continue;
      for (const m of b) { m.herd = h.id; a.push(m); }
      b.length = 0;
    }
  }
  joinHerds(state, rules);
  members = membersByHerd(state);
  state.herds = state.herds.filter((h) => members.get(h.id).length > 0);
}

// ---------- skip ----------

/** For skip(): a herd moves to the best pasture nearby and its members settle around it. */
export function placeHerd(state, h, list, rules, onCross) {
  const { world } = state, R = rules.species[h.sp], s = stats(list);
  const c = Math.floor(s.cy) * world.w + Math.floor(s.cx);
  let goal = bestPasture(world, c, R, R.skipRadius, rules, list.length);
  if (goal < 0) goal = c;
  if (localFood(world, goal, 1, rules, R) / list.length < R.leaveBelow) {
    // poor pasture all round: walk a day toward better grass further off
    const far = bestPasture(world, c, R, R.pastureRadius, rules, list.length);
    const p = far >= 0 && far !== c ? astar(world, c, far, rules) : null;
    if (p && p.length) {
      goal = p[Math.min(p.length, R.dayWalk) - 1];
      if (!walkable(world, goal)) goal = p.slice(0, R.dayWalk).reverse().find((j) => walkable(world, j)) ?? c;
    }
  }
  const comp = components(world), g = centre(world, goal);
  list.forEach((a, k) => {
    const from = cellOf(world, a);
    const r = 0.45 * Math.sqrt(k), ang = k * 2.39996;
    let x = r3(g.x + Math.cos(ang) * r), y = r3(g.y + Math.sin(ang) * r);
    const j = Math.floor(y) * world.w + Math.floor(x);
    if (x < 0 || y < 0 || x >= world.w || y >= world.h || !walkable(world, j)) { x = g.x; y = g.y; }
    if (x !== a.x) a.fx = x > a.x ? 1 : -1;
    a.x = x; a.y = y; a.vx = 0; a.vy = 0;
    if (comp[from] >= 0 && comp[cellOf(world, a)] !== comp[from]) onCross(a);
  });
  h.mode = 'graze';
  h.path = [];
}
