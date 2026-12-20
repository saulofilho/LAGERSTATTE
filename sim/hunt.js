// Meat eaters: who they pick, whether the strike lands, and how they feed.
//
// Sickleclaws hunt in packs (their herds), Ironjaws alone from the river
// bank, Ashwings never hunt: they find carrion from the air. All of them eat
// from carcasses (carcass.js), their own kills or anyone's.
//
// Two layers, like grazing: hour by hour (packHour, hunterSteer, contacts)
// and, for skip(), one expected-value day (huntDay).

import { RULES } from './rules.js';
import { next, r3 } from './rng.js';
import { K } from './world.js';
import { walkable, field, nearestCell, downhillPath, besideWater } from './derived.js';
import { astar } from './path.js';
import { bumpDeath } from './stats.js';
import { leaveBody, eatMeat, nearestCarcass } from './carcass.js';
import { cellOf, centre, membersByHerd } from './herd.js';
import { edge, injury, pace } from './genes.js';

const D = (rules) => rules.time.daysPerYear;
const adultOf = (a, time, rules) => time.year * D(rules) + time.day - a.born >= rules.species[a.sp].matureYears * D(rules);
const ageYears = (a, time, rules) => (time.year * D(rules) + time.day - a.born) / D(rules);

export const eatsMeat = (R) => R.eats === 'meat';
export const hunts = (R) => eatsMeat(R) && Object.keys(R.prey).length > 0;

/** How easily hunter species R takes animal a (0 = never). */
export function ease(R, a, time, rules) {
  const e = R.prey[a.sp];
  return e ? (adultOf(a, time, rules) ? e.adult : e.young) : 0;
}

/** How weak a target is: the young, the hungry and the old are easier. */
export function weakness(a, time, rules) {
  const Rp = rules.species[a.sp];
  let v = adultOf(a, time, rules) ? 1.4 - 0.6 * a.energy : 1.2;
  if (ageYears(a, time, rules) > Rp.oldYears) v *= 1.4;
  return v;
}

/**
 * The best target within R.sight of (x, y), or null. `ok` filters
 * candidates; `hunters` weigh each target by how well they'd do against it
 * (genes.edge), so they go for the slow and the small.
 */
export function pickPrey(state, x, y, R, rules, ok = () => true, hunters = []) {
  let best = null, score = 0;
  for (const a of state.animals) {
    const e = ease(R, a, state.time, rules);
    if (e <= 0 || !ok(a)) continue;
    const d = Math.hypot(a.x - x, a.y - y);
    if (d > R.sight) continue;
    // easy and weak first, as hunters do; a big body counts only a little
    // (a fourth root), so they take the young and spare the breeders
    const kg = rules.carcass.meat[a.sp][adultOf(a, state.time, rules) ? 0 : 1];
    const s = (e * weakness(a, state.time, rules) * Math.sqrt(Math.sqrt(kg)) * edge(hunters, a, rules)) / (1 + 0.08 * d);
    if (s > score) { score = s; best = a; }
  }
  return best;
}

/**
 * How easy each prey species is to find, from how much of it the valley
 * holds: a sigmoid (Holling type III) in its ease-weighted count, one
 * species at a time. Rare prey is hard to come across, so a hunter can't
 * eat it to the last because some other prey happens to be plentiful.
 */
export function plenty(state, R, rules) {
  const n = {}, out = {}, h = R.halfPrey;
  for (const a of state.animals) n[a.sp] = (n[a.sp] || 0) + ease(R, a, state.time, rules);
  for (const sp of Object.keys(n)) out[sp] = (n[sp] * n[sp]) / (n[sp] * n[sp] + h * h);
  return out;
}

/** `hunters` are the animals striking: their traits against the prey's (genes.edge). */
export function strikeChance(R, a, n, time, rules, perHour, dens = null, hunters = []) {
  const p = (perHour ? R.strikeHour : R.strike) * ease(R, a, time, rules) * (dens ? dens[a.sp] ?? 0 : 1)
    * Math.min(1.5, weakness(a, time, rules)) * (1 + R.packBonus * Math.max(0, n - 1)) * edge(hunters, a, rules);
  return Math.min(0.95, p);
}

/**
 * After a failed strike the prey may fight back: the bold get hurt more.
 * Hour by hour a hunt is many small tries, so each counts for `scale` of one.
 */
function hurt(state, list, dead, rules, scale = 1) {
  for (const a of list) {
    if (dead.has(a) || next(state.rng) >= injury(a, rules) * scale) continue;
    dead.add(a);
    bumpDeath(state, a.sp, 'hurt');
    leaveBody(state, a, 'hurt', rules);
  }
}

/** A kill: the prey dies where it stands and leaves a body. */
function kill(state, prey, hunterSp, rules, dead) {
  dead.add(prey);
  bumpDeath(state, prey.sp, 'killed');
  state.stats.cur.kills[hunterSp]++;
  return leaveBody(state, prey, 'killed', rules);
}

function meanEnergy(list) { let e = 0; for (const a of list) e += a.energy; return e / (list.length || 1); }
function meanPos(list) {
  let x = 0, y = 0;
  for (const a of list) { x += a.x; y += a.y; }
  return { x: x / list.length, y: y / list.length };
}

/** Put a group around cell j (or as close as dry land allows). */
function gather(world, list, j, R) {
  const ok = (c) => (R.flies ? world.kind[c] !== K.LAVA : walkable(world, c));
  if (!ok(j)) j = nearestCell(world, j, ok, 16);
  if (j < 0) return;
  const p = centre(world, j);
  list.forEach((a, k) => {
    const r = 0.4 * Math.sqrt(k), ang = k * 2.39996;
    let x = r3(p.x + Math.cos(ang) * r), y = r3(p.y + Math.sin(ang) * r);
    const c = Math.floor(y) * world.w + Math.floor(x);
    if (x < 0 || y < 0 || x >= world.w || y >= world.h || !ok(c)) { x = p.x; y = p.y; }
    if (x !== a.x) a.fx = x > a.x ? 1 : -1;
    a.x = x; a.y = y; a.vx = 0; a.vy = 0;
  });
}

/** Cell index of (x, y). */
const cellAt = (world, x, y) => Math.floor(y) * world.w + Math.floor(x);

/** Groups of meat eaters that act together: packs, and each solitary hunter or scavenger. */
function units(state, rules) {
  const out = [], members = membersByHerd(state);
  for (const h of state.herds) {
    if (!eatsMeat(rules.species[h.sp])) continue;
    const l = members.get(h.id);
    if (l.length) out.push({ herd: h, list: l, R: rules.species[h.sp], sp: h.sp });
  }
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    if (eatsMeat(R) && a.herd === null) out.push({ herd: null, list: [a], R, sp: a.sp });
  }
  return out;
}

// ---------- skip(): one day of hunting and scavenging ----------

/**
 * Expected-value day for meat eaters: a hungry group first looks for meat
 * lying in sight, then (if it hunts) makes one attempt on the weakest target
 * in sight; with nothing in sight it walks a day toward the nearest prey.
 */
export function huntDay(state, rules = RULES) {
  const { world, time } = state, hours = rules.time.activeTo - rules.time.activeFrom;
  const dead = new Set(), dens = {};
  for (const u of units(state, rules)) {
    const { list, R } = u;
    if (hunts(R) && !(u.sp in dens)) dens[u.sp] = plenty(state, R, rules);
    const live = list.filter((a) => !dead.has(a));
    if (!live.length) continue;
    for (const a of live) { a.thirst = 0; a.path = null; a.go = null; a.prey = null; a.rest = 0; }
    if (u.herd) { u.herd.mode = 'rest'; u.herd.path = []; u.herd.prey = null; u.herd.food = null; u.herd.rest = 0; }
    if (meanEnergy(live) >= R.huntBelow) continue;
    const at = meanPos(live);
    const feed = (c) => {
      gather(world, live, c.y * world.w + c.x, R);
      // the hungriest eat first, so the pack shares a kill
      for (const a of [...live].sort((p, q) => p.energy - q.energy || p.id - q.id)) eatMeat(a, c, R.bite * (adultOf(a, time, rules) ? 1 : R.juvBite) * hours, R);
    };
    const c = nearestCarcass(state, at.x, at.y, R.sight);
    if (c) feed(c);
    if (meanEnergy(live) >= R.huntBelow || !hunts(R)) continue;
    const prey = pickPrey(state, at.x, at.y, R, rules, (p) => !dead.has(p), live);
    if (prey) {
      const adults = live.filter((a) => adultOf(a, time, rules)).length;
      if (next(state.rng) < strikeChance(R, prey, adults, time, rules, false, dens[u.sp], live)) {
        const body = kill(state, prey, u.sp, rules, dead);
        if (body) feed(body);
      } else {
        gather(world, live, cellAt(world, prey.x, prey.y), R);
        for (const a of live) a.energy = r3(Math.max(0, a.energy - R.failCost));
        hurt(state, live, dead, rules);
      }
    } else {
      // nothing in sight: a day's walk toward the nearest prey anywhere
      let far = null, fd = Infinity;
      for (const p of state.animals) {
        if (ease(R, p, time, rules) <= 0) continue;
        const d = Math.hypot(p.x - at.x, p.y - at.y);
        if (d < fd) { fd = d; far = p; }
      }
      if (far) {
        const k = Math.min(1, R.dayWalk / fd);
        gather(world, live, cellAt(world, at.x + (far.x - at.x) * k, at.y + (far.y - at.y) * k), R);
      }
    }
  }
  if (dead.size) state.animals = state.animals.filter((a) => !dead.has(a));
}

// ---------- hour by hour ----------

const speedOf = (R, mode) => (mode === 'hunt' ? R.speedHunt : mode === 'rest' ? R.speedGraze : R.speedTravel);

/**
 * Packs decide once an hour: rest, drink, go to meat, or hunt (and roam
 * toward prey when none is in sight). Returns herd id -> steering info.
 */
export function packHour(state, rules = RULES) {
  const { world, time } = state, info = new Map(), members = membersByHerd(state);
  const water = field(world, 'water');
  for (const h of state.herds) {
    const R = rules.species[h.sp];
    if (!eatsMeat(R)) continue;
    const list = members.get(h.id);
    if (!list.length) continue;
    const at = meanPos(list), c = cellAt(world, at.x, at.y);
    let thirst = 0, thMax = 0, vx = 0, vy = 0;
    for (const a of list) { thirst += a.thirst; thMax = Math.max(thMax, a.thirst); vx += a.vx; vy += a.vy; }
    thirst /= list.length; vx /= list.length; vy /= list.length;
    const energy = meanEnergy(list);
    let target = null;
    if (h.rest > 0) { h.rest--; h.mode = 'rest'; h.prey = null; h.path = []; }
    else if (h.mode === 'drink' && thMax >= 0.2) {
      // keep going to the water
    } else if (thirst >= R.drinkAt || thMax >= R.drinkAt + 0.25) {
      h.mode = 'drink'; h.prey = null; h.food = null;
      h.path = besideWater(world, c) ? [] : downhillPath(world, c, water);
    } else if (energy < R.huntBelow || (h.mode === 'feed' && energy < 0.95)) {
      const food = h.food !== null ? state.carcasses.find((k) => k.id === h.food && k.kg > 0) : null;
      const meat = food || nearestCarcass(state, at.x, at.y, R.sight);
      if (meat) { h.mode = 'feed'; h.food = meat.id; h.prey = null; h.path = []; target = { x: meat.x + 0.5, y: meat.y + 0.5 }; }
      else {
        h.food = null;
        let prey = h.prey !== null ? state.animals.find((a) => a.id === h.prey) : null;
        if (prey && Math.hypot(prey.x - at.x, prey.y - at.y) > R.sight * 1.5) prey = null;
        if (!prey) prey = pickPrey(state, at.x, at.y, R, rules, undefined, list);
        if (prey) { h.mode = 'hunt'; h.prey = prey.id; h.path = []; target = { x: prey.x, y: prey.y }; }
        else if (!(h.mode === 'travel' && h.path.length)) {
          // roam toward the nearest prey anywhere
          h.prey = null;
          let far = null, fd = Infinity;
          for (const p of state.animals) {
            if (ease(R, p, time, rules) <= 0) continue;
            const d = Math.hypot(p.x - at.x, p.y - at.y);
            if (d < fd) { fd = d; far = p; }
          }
          const goal = far ? cellAt(world, far.x, far.y) : -1;
          const p = goal >= 0 && goal !== c && walkable(world, goal) ? astar(world, c, goal, rules) : null;
          h.mode = p && p.length ? 'travel' : 'rest';
          h.path = p && p.length ? p.slice(0, 24) : [];
        }
      }
    } else { h.mode = 'rest'; h.prey = null; h.food = null; h.path = []; }
    while (h.path.length && Math.hypot(centre(world, h.path[0]).x - at.x, centre(world, h.path[0]).y - at.y) <= 1.5) h.path.shift();
    if ((h.mode === 'travel') && !h.path.length) h.mode = 'rest';
    if (!target && h.path.length) target = centre(world, h.path[0]);
    info.set(h.id, { cx: at.x, cy: at.y, vx, vy, n: list.length, thirst, thMax, mode: h.mode, target, speed: speedOf(R, h.mode) });
  }
  return info;
}

/**
 * Steering for a solitary meat eater, hour by hour. Ironjaws wait on the
 * bank nearest the prey and charge what comes close; Ashwings fly to carrion
 * and otherwise wheel about. Returns [fx, fy, vmax] like the grazers' steering.
 */
export function hunterSteer(state, a, R, rules, water) {
  const { world, time } = state, i = cellAt(world, a.x, a.y);
  const go = (x, y, v) => {
    const dx = x - a.x, dy = y - a.y, d = Math.hypot(dx, dy);
    if (d < 0.15) return [-a.vx, -a.vy, v];
    const s = Math.min(v, d);
    return [(dx / d) * s - a.vx, (dy / d) * s - a.vy, v];
  };
  const idle = () => {
    if (next(state.rng) < R.wanderChance) {
      const ang = next(state.rng) * Math.PI * 2;
      return [Math.cos(ang) * R.speedGraze - a.vx, Math.sin(ang) * R.speedGraze - a.vy, R.speedGraze];
    }
    return [-a.vx * 0.5, -a.vy * 0.5, R.speedGraze];
  };
  if (a.rest > 0) { a.rest--; a.prey = null; return idle(); }
  // water first, for those that drink
  if (!R.flies && a.thirst >= R.drinkAt && !besideWater(world, i) && world.kind[i] !== K.WATER) {
    if (!a.path || a.go !== 'w') { a.path = downhillPath(world, i, water); a.go = 'w'; }
  } else if (a.go === 'w') { a.path = null; a.go = null; }
  if (a.path && a.path.length) {
    while (a.path.length && Math.hypot(centre(world, a.path[0]).x - a.x, centre(world, a.path[0]).y - a.y) <= 0.5) a.path.shift();
    if (a.path.length) { const p = centre(world, a.path[0]); return go(p.x, p.y, R.speedTravel); }
    a.path = null; a.go = null;
  }
  if (a.energy >= R.huntBelow && a.go !== 'c') { a.prey = null; return idle(); }
  const meat = nearestCarcass(state, a.x, a.y, R.sight);
  if (meat && a.energy < 0.95) { a.go = 'c'; a.prey = null; return go(meat.x + 0.5, meat.y + 0.5, R.speedTravel); }
  if (a.go === 'c') a.go = null;
  if (!hunts(R)) return idle();
  // Ironjaw: charge prey that comes close, otherwise wait on the bank nearest the prey
  const near = pickPrey(state, a.x, a.y, { ...R, sight: 3 }, rules, undefined, [a]);
  if (near) { a.prey = near.id; a.go = 'h'; return go(near.x, near.y, R.speedHunt); }
  a.prey = null;
  const seen = pickPrey(state, a.x, a.y, R, rules, undefined, [a]);
  if (!seen) return idle();
  const sc = cellAt(world, seen.x, seen.y);
  const bank = nearestCell(world, sc, (j) => walkable(world, j) && water[j] >= 0 && water[j] <= R.ambush - 1, 8);
  if (bank < 0) return idle();
  const p = centre(world, bank);
  a.go = 'a';
  return go(p.x, p.y, R.speedTravel);
}

/**
 * After everyone has moved: strikes for groups in contact with their target,
 * then feeding for every meat eater beside a carcass. Adds kills to `dead`.
 */
export function contacts(state, rules, info, dead) {
  const { time } = state, members = membersByHerd(state);
  const byId = new Map(state.animals.map((a) => [a.id, a]));
  const flee = (prey, from) => {
    const dx = prey.x - from.x, dy = prey.y - from.y, d = Math.hypot(dx, dy) || 1;
    const v = rules.species[prey.sp].speedTravel * pace(prey, rules);
    prey.vx = r3((dx / d) * v); prey.vy = r3((dy / d) * v);
  };
  const dens = {};
  const strike = (list, prey, R, sp) => {
    const adults = list.filter((a) => adultOf(a, time, rules)).length;
    if (!(sp in dens)) dens[sp] = plenty(state, R, rules);
    if (next(state.rng) < strikeChance(R, prey, Math.max(1, adults), time, rules, true, dens[sp], list)) return kill(state, prey, sp, rules, dead);
    for (const a of list) a.energy = r3(Math.max(0, a.energy - R.failCost));
    hurt(state, list, dead, rules, R.strikeHour / R.strike);
    flee(prey, list[0]);
    return null;
  };
  for (const h of state.herds) {
    const R = rules.species[h.sp];
    if (!eatsMeat(R) || h.mode !== 'hunt' || h.prey === null) continue;
    const prey = byId.get(h.prey), list = members.get(h.id);
    if (!prey || dead.has(prey) || !list.length) { h.prey = null; continue; }
    if (!list.some((a) => Math.hypot(a.x - prey.x, a.y - prey.y) <= R.strikeDist)) continue;
    const body = strike(list, prey, R, h.sp);
    h.prey = null;
    if (body) { h.mode = 'feed'; h.food = body.id; } else { h.mode = 'rest'; h.rest = R.restAfterFail; }
  }
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    if (!eatsMeat(R) || a.herd !== null || a.prey === null || dead.has(a)) continue;
    const prey = byId.get(a.prey);
    if (!prey || dead.has(prey)) { a.prey = null; continue; }
    if (Math.hypot(a.x - prey.x, a.y - prey.y) > R.strikeDist) continue;
    const body = strike([a], prey, R, a.sp);
    a.prey = null; a.go = null;
    if (!body) a.rest = R.restAfterFail;
  }
  // feeding
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    if (!eatsMeat(R) || dead.has(a) || a.energy >= 1) continue;
    const c = nearestCarcass(state, a.x, a.y, 1.2);
    if (c) eatMeat(a, c, R.bite * (adultOf(a, time, rules) ? 1 : R.juvBite), R);
  }
}

/** Positions of meat eaters on the hunt, for prey to flee from. */
export function threats(state, rules, info) {
  const out = [];
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    if (!hunts(R)) continue;
    const hunting = a.herd !== null ? info.get(a.herd)?.mode === 'hunt' : a.go === 'h';
    if (hunting) out.push(a);
  }
  return out;
}
