// Whole lives: founders, the hourly round (drink, eat, move), and the daily
// round (cost, death, breeding, nests, hatching).
//
// Positions are continuous, in cell units: (x, y) = (3.5, 7.5) is the centre
// of cell (3, 7). Herd species steer with boids (herd.js); solitary species
// follow their own A* paths.

import { RULES } from './rules.js';
import { next, int, r3 } from './rng.js';
import { K } from './world.js';
import { walkable, passable, besideWater, eachNeighbour, field, downhill, downhillPath, components, nearestCell } from './derived.js';
import { founderGenes, inherit, upkeep, pace, wear } from './genes.js';
import { astar } from './path.js';
import { bumpDeath, countBy } from './stats.js';
import { leaveBody } from './carcass.js';
import { eatsMeat, packHour, hunterSteer, contacts, threats } from './hunt.js';
import {
  cellOf, centre, edible, eater, membersByHerd, herdHour, boids, joinHerds, herdsDay, placeHerd,
} from './herd.js';

export { edible, cellOf };

export const absDay = (time, rules = RULES) => time.year * rules.time.daysPerYear + time.day;
export const ageDays = (a, time, rules = RULES) => absDay(time, rules) - a.born;
export const isAdult = (a, time, rules = RULES) =>
  ageDays(a, time, rules) >= rules.species[a.sp].matureYears * rules.time.daysPerYear;

// `line` is the founder at the root of the mother line: the lineage an
// animal belongs to. A founder (or a wanderer) starts its own.
function newAnimal(state, sp, sex, born, mother, x, y, energy, genes, line = null) {
  const id = state.nextId++;
  return {
    id, sp, sex, born, mother, line: line ?? id, x, y, vx: 0, vy: 0, energy, thirst: 0, genes,
    clutchYear: -99, fx: 1, herd: null, path: null, go: null, prey: null, rest: 0,
  };
}

// ---------- founders ----------

function spawnSpecies(state, sp, rules, count = rules.species[sp].founders) {
  const { world, rng } = state, R = rules.species[sp], D = rules.time.daysPerYear;
  if (!count) return;
  const water = field(world, 'water');
  // the richest 5 × 5 stand of the species' food within reach of water (first found wins ties)
  const want = K[R.spawnOn.toUpperCase()], { w, h } = world;
  let c = -1, best = -1;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x;
    if (world.kind[i] !== want || water[i] < 0 || water[i] > 8) continue;
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (world.kind[i + dy * w + dx] === want) n++;
    n += next(rng) * 0.5;   // a little chance, so seeds differ in where they start
    if (n > best) { best = n; c = i; }
  }
  if (c < 0) for (let i = 0; i < water.length && c < 0; i++) if (water[i] === 0) c = i;
  const cx = c % world.w, cy = (c / world.w) | 0, now = absDay(state.time, rules);
  for (let n = 0; n < count; n++) {
    let x = cx, y = cy;
    for (let tries = 0; tries < 50; tries++) {
      const tx = cx + int(rng, R.founderSpread * 2 + 1) - R.founderSpread;
      const ty = cy + int(rng, R.founderSpread * 2 + 1) - R.founderSpread;
      if (tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) continue;
      const j = ty * world.w + tx;
      if (walkable(world, j) && water[j] >= 0 && water[j] <= R.waterRange) { x = tx; y = ty; break; }
    }
    const age = 1 + int(rng, R.founderMaxAge);
    state.animals.push(newAnimal(state, sp, n % 2 ? 'm' : 'f', now - age * D - int(rng, D), null,
      x + 0.5, y + 0.5, 0.7, founderGenes(sp, rng, rules)));
  }
}

/**
 * The valley is not closed. Once a year, a species down to fewer than
 * rules.wander.below animals (or its own wanderBelow), or with no male and
 * female left to breed, may get a small group of wanderers from
 * outside (chance rules.wander.chance). Counted in stats and the chronicle,
 * so a run can tell a species that held on from one that was rescued.
 */
export function wanderIn(state, rules = RULES) {
  const W = rules.wander;
  if (!W || !W.chance) return;
  const n = countBy(state.animals), pair = {};
  for (const a of state.animals) {
    if (!isAdult(a, state.time, rules) && a.born <= absDay(state.time, rules) - rules.time.daysPerYear) continue;
    (pair[a.sp] ||= new Set()).add(a.sex);
  }
  for (const sp of Object.keys(rules.species)) {
    const R = rules.species[sp];
    // too few, or no pair left to breed (adults, or young of a year and more)
    const stuck = n[sp] < (R.wanderBelow ?? W.below) || !pair[sp] || pair[sp].size < 2;
    if (!R.wanderers || !stuck || next(state.rng) >= W.chance) continue;
    spawnSpecies(state, sp, rules, R.wanderers);
    state.stats.cur.arrivals[sp] += R.wanderers;
    state.chronicle.push({ year: state.time.year, day: state.time.day, kind: 'arrival', sp, n: R.wanderers });
  }
  joinHerds(state, rules);
}

/** Every species' founding group. Herd species form their herds at once. */
export function spawnFounders(state, rules = RULES) {
  for (const sp of Object.keys(rules.species)) spawnSpecies(state, sp, rules);
  joinHerds(state, rules);
}

// ---------- shared helpers ----------

/** How many animals stand on each cell. */
function occupancy(state) {
  const { world } = state, occ = new Int16Array(world.w * world.h);
  for (const a of state.animals) occ[cellOf(world, a)]++;
  return occ;
}

/** Best food cell for a solo animal within radius r, by food and crowding, near water. */
function bestFoodCell(world, i, R, water, occ, r, rules) {
  const { w, h } = world, x = i % w, y = (i / w) | 0, ed = eater(world, rules, R);
  let best = i, score = ed(i) / (1 + R.crowding * Math.max(0, occ[i] - 1));
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const j = ny * w + nx;
    if (!walkable(world, j) || water[j] < 0 || water[j] > R.waterRange) continue;
    const food = ed(j);
    if (food <= score) continue;
    const s = food / (1 + R.crowding * occ[j]) - 0.01 * Math.max(Math.abs(dx), Math.abs(dy));
    if (s > score) { score = s; best = j; }
  }
  return best;
}

const atWater = (world, i) => besideWater(world, i) || world.kind[i] === K.WATER;

/** Steering for a solitary animal: follow its path, or graze. Returns [fx, fy, vmax]. */
function soloSteer(state, a, R, rules, occ, water) {
  const { world } = state, i = cellOf(world, a);
  // head for water in time: the further the bank, the earlier
  const due = a.thirst + Math.max(0, water[i]) * R.thirstPerHour / R.speedTravel;
  if (due >= R.drinkAt && !atWater(world, i)) {
    if (!a.path || a.go !== 'w') { a.path = downhillPath(world, i, water); a.go = 'w'; }
  } else if (a.go === 'w' && atWater(world, i)) {
    a.path = null; a.go = null;
  }
  if (!a.path && edible(world, i, rules, R) < R.moveIfBelow) {
    let goal = bestFoodCell(world, i, R, water, occ, R.searchRadius, rules);
    if (edible(world, goal, rules, R) < R.moveIfBelow) goal = bestFoodCell(world, i, R, water, occ, R.searchRadius * 2, rules);
    const p = goal !== i ? astar(world, i, goal, rules) : null;
    if (p && p.length) { a.path = p; a.go = 'f'; }
  }
  while (a.path && a.path.length) {
    const p = centre(world, a.path[0]);
    if (Math.hypot(p.x - a.x, p.y - a.y) > 0.5) break;
    a.path.shift();
  }
  if (a.path && !a.path.length) { a.path = null; a.go = null; }
  if (a.path) {
    const p = centre(world, a.path[0]), dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy) || 1;
    return [(dx / d) * R.speedTravel - a.vx, (dy / d) * R.speedTravel - a.vy, R.speedTravel];
  }
  if (next(state.rng) < R.wanderChance) {
    const ang = next(state.rng) * Math.PI * 2;
    return [Math.cos(ang) * R.speedGraze, Math.sin(ang) * R.speedGraze, R.speedGraze];
  }
  return [-a.vx * 0.5, -a.vy * 0.5, R.speedGraze];
}

/**
 * Apply a velocity; refuse to step onto lava or slope or off the map, and
 * into the river unless the animal is on its way somewhere (wading is for crossing).
 */
function move(world, a, rules, mayWade, flies) {
  const here = cellOf(world, a);
  const k = !flies && world.kind[here] === K.WATER ? rules.river.speed : 1;
  const ok = (x, y) => {
    if (x < 0.05 || y < 0.05 || x > world.w - 0.05 || y > world.h - 0.05) return false;
    const j = Math.floor(y) * world.w + Math.floor(x);
    if (flies) return world.kind[j] !== K.LAVA;
    if (!passable(world, j)) return false;
    return mayWade || world.kind[j] !== K.WATER || world.kind[here] === K.WATER;
  };
  let nx = a.x + a.vx * k, ny = a.y + a.vy * k;
  if (!ok(nx, ny)) {
    // slide along the obstacle instead of stopping dead (corners of slope and lava)
    if (ok(nx, a.y)) { ny = a.y; a.vy = 0; }
    else if (ok(a.x, ny)) { nx = a.x; a.vx = 0; }
    else { a.vx = 0; a.vy = 0; return; }
  }
  if (Math.abs(a.vx) > 0.02) a.fx = a.vx > 0 ? 1 : -1;
  a.x = r3(nx); a.y = r3(ny);
}

// ---------- the hourly layer ----------

export function hourStep(state, rules = RULES) {
  const { world, time } = state, T = rules.time;
  const active = time.hour >= T.activeFrom && time.hour < T.activeTo;
  for (const a of state.animals) a.thirst = r3(Math.min(1, a.thirst + rules.species[a.sp].thirstPerHour));
  if (!active) {
    for (const a of state.animals) { a.vx = 0; a.vy = 0; }
    return;
  }
  const water = field(world, 'water');
  const occ = occupancy(state);
  const info = herdHour(state, rules);
  for (const [id, v] of packHour(state, rules)) info.set(id, v);
  const herds = membersByHerd(state);
  const danger = threats(state, rules, info);
  const rng = () => next(state.rng);
  const dead = new Set();

  for (const a of state.animals) {
    const R = rules.species[a.sp];
    const i = cellOf(world, a);
    if (a.thirst > 0.15 && atWater(world, i)) a.thirst = 0;

    const adult = isAdult(a, time, rules);
    if (a.energy < 1 && !eatsMeat(R)) {
      const bite = Math.min(edible(world, i, rules, R), R.bite * (adult ? 1 : R.juvBite));
      world.biomass[i] = r3(world.biomass[i] - bite);
      a.energy = r3(Math.min(1, a.energy + bite * R.foodValue));
    }

    let vmax;
    const inf = a.herd !== null ? info.get(a.herd) : null;
    // prey bolt from a hunter that comes close
    // (one dying of thirst goes to the water anyway)
    let threat = null;
    if (R.fleeRadius && a.thirst < 0.85) {
      let td = R.fleeRadius;
      for (const t of danger) { const d = Math.hypot(t.x - a.x, t.y - a.y); if (d < td) { td = d; threat = t; } }
    }
    if (threat) {
      const dx = a.x - threat.x, dy = a.y - threat.y, d = Math.hypot(dx, dy) || 1;
      a.vx = (dx / d) * R.speedTravel;
      a.vy = (dy / d) * R.speedTravel;
      vmax = R.speedTravel;
    } else if (inf) {
      // at the river each thirsty member finds its own way to the bank, and
      // a very thirsty one breaks off toward the river at any time: the herd's
      // pull is dropped so it can't hold them a step short of the water
      const wants = (a.thirst > R.drinkAt + 0.2 || (inf.mode === 'drink' && !inf.target && a.thirst > 0.15)) && !atWater(world, i);
      if (wants) {
        const p = centre(world, downhill(world, i, water)), dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy) || 1;
        a.vx = (dx / d) * R.speedTravel;
        a.vy = (dy / d) * R.speedTravel;
        vmax = R.speedTravel;
      } else {
        const [fx, fy] = boids(a, herds.get(a.herd), inf, R, world, rng, rules, occ);
        vmax = inf.speed ?? (inf.target ? R.speedTravel : R.speedGraze);
        a.vx = a.vx * 0.6 + fx;
        a.vy = a.vy * 0.6 + fy;
      }
    } else {
      const [fx, fy, v] = eatsMeat(R) ? hunterSteer(state, a, R, rules, water) : soloSteer(state, a, R, rules, occ, water);
      vmax = v;
      a.vx += fx;
      a.vy += fy;
    }
    vmax *= pace(a, rules);
    const sp = Math.hypot(a.vx, a.vy);
    if (sp > vmax) { a.vx *= vmax / sp; a.vy *= vmax / sp; }
    a.vx = r3(a.vx); a.vy = r3(a.vy);
    const before = cellOf(world, a);
    move(world, a, rules, !threat && (inf ? !!inf.target : !!a.path || a.go === 'h' || a.go === 'c'), !!R.flies);   // no bolting into the river
    const after = cellOf(world, a);
    if (after !== before) { occ[before]--; occ[after]++; }

    if (world.kind[after] === K.WATER && !R.flies) {
      const p = (adult ? rules.river.drownAdult : rules.river.drownYoung) * R.drownScale;
      if (next(state.rng) < p) { dead.add(a); bumpDeath(state, a.sp, 'drowned'); leaveBody(state, a, 'drowned', rules); }
    }
  }
  contacts(state, rules, info, dead);
  if (dead.size) state.animals = state.animals.filter((a) => !dead.has(a));
}

// ---------- skip: a day without walking ----------

/** Expected-value day for skip(): move to good pasture nearby, eat a day's worth, drink. */
export function skipGraze(state, rules = RULES) {
  const { world, time } = state, T = rules.time;
  const water = field(world, 'water');
  const hours = T.activeTo - T.activeFrom;
  const occ = occupancy(state);
  const dead = new Set();
  const onCross = (a) => {
    const R = rules.species[a.sp];
    const p = (isAdult(a, time, rules) ? rules.river.drownCrossAdult : rules.river.drownCrossYoung) * R.drownScale;
    if (next(state.rng) < p) { dead.add(a); bumpDeath(state, a.sp, 'drowned'); leaveBody(state, a, 'drowned', rules); }
  };
  const members = membersByHerd(state);
  for (const h of state.herds) {
    const l = members.get(h.id);
    if (l.length && !eatsMeat(rules.species[h.sp])) placeHerd(state, h, l, rules, onCross);
  }
  const comp = components(world);
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    if (eatsMeat(R)) continue;   // hunt.huntDay
    let i = cellOf(world, a);
    if (a.herd === null) {
      let goal = bestFoodCell(world, i, R, water, occ, R.skipRadius, rules);
      if (edible(world, goal, rules, R) < R.moveIfBelow) {
        // nothing near: walk a day toward the best food further off
        const far = bestFoodCell(world, i, R, water, occ, R.searchRadius * 2, rules);
        const p = far !== i ? astar(world, i, far, rules) : null;
        if (p && p.length) goal = p.slice(0, R.dayWalk).reverse().find((j) => walkable(world, j)) ?? goal;
      }
      if (goal !== i) {
        const from = i;
        occ[i]--; occ[goal]++;
        const p = centre(world, goal);
        if (p.x !== a.x) a.fx = p.x > a.x ? 1 : -1;
        a.x = p.x; a.y = p.y; i = goal;
        if (comp[from] >= 0 && comp[goal] !== comp[from]) onCross(a);
      }
      a.path = null; a.go = null;
    }
    a.vx = 0; a.vy = 0;
    if (dead.has(a)) continue;
    let need = Math.max(0, (1 - a.energy) / R.foodValue);
    need = Math.min(need, R.bite * (isAdult(a, time, rules) ? 1 : R.juvBite) * hours);
    const take = (j) => {
      if (need <= 0) return;
      const b = Math.min(edible(world, j, rules, R), need);
      world.biomass[j] = r3(world.biomass[j] - b);
      need -= b;
      a.energy = r3(Math.min(1, a.energy + b * R.foodValue));
    };
    take(i);
    eachNeighbour(world, i, (j) => { if (walkable(world, j)) take(j); });
    a.thirst = 0;
  }
  if (dead.size) state.animals = state.animals.filter((a) => !dead.has(a));
}

// ---------- the day layer ----------

/** Dawn: daily cost, deaths, breeding, nests and hatching, herds. */
export function animalsDay(state, rules = RULES) {
  const { world, rng, time } = state, D = rules.time.daysPerYear;
  const now = absDay(time, rules), cur = state.stats.cur;

  const alive = [], count = {};
  for (const a of state.animals) count[a.sp] = (count[a.sp] || 0) + 1;
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    const adult = isAdult(a, time, rules);
    // small game, every day: a fixed supply shared by the whole species
    if (R.forage && a.energy < R.forageUpTo) a.energy = r3(Math.min(R.forageUpTo, a.energy + Math.min(R.forage, R.smallGame / count[a.sp])));
    a.energy = r3(a.energy - R.dailyCost * (adult ? 1 : R.juvCost) * upkeep(a, rules));
    const years = ageDays(a, time, rules) / D;
    let cause = null;
    if (a.energy <= 0) cause = 'starved';
    else if (a.thirst >= 1) cause = 'thirst';
    else {
      let p = adult ? R.baseMort : R.juvMort;
      if (years > R.oldYears) p += (years - R.oldYears) * R.oldMort * wear(a, rules);
      if (next(rng) < p) cause = !adult ? 'young' : years > R.oldYears ? 'old' : 'misfortune';
    }
    if (cause) { bumpDeath(state, a.sp, cause); leaveBody(state, a, cause, rules); }
    else alive.push(a);
  }
  state.animals = alive;

  // breeding, in each species' window
  const males = alive.filter((a) => a.sex === 'm' && isAdult(a, time, rules));
  const held = countBy(alive);
  for (const a of alive) {
    const R = rules.species[a.sp];
    if (a.sex !== 'f' || time.day < R.breedFrom || time.day >= R.breedTo) continue;
    if (R.territory && held[a.sp] >= R.territory) continue;   // the valley's hunting grounds are all held
    if (time.year - a.clutchYear < R.breedEveryYears || a.energy < R.breedEnergy || !isAdult(a, time, rules)) continue;
    const mate = males.find((m) => m.sp === a.sp && Math.hypot(m.x - a.x, m.y - a.y) <= R.mateRange);
    if (!mate) continue;
    const here = cellOf(world, a);
    const nestKind = K[(R.nestOn || 'mud').toUpperCase()];
    let spot = nearestCell(world, here, (j) => world.kind[j] === nestKind, R.nestRange);
    if (spot < 0) spot = nearestCell(world, here, (j) => walkable(world, j), 64);
    if (spot < 0) continue;
    const eggs = R.clutchMin + int(rng, R.clutchMax - R.clutchMin + 1);
    // the nest carries both parents' genomes, so the eggs hatch right if a parent dies first
    state.nests.push({ id: state.nextId++, sp: a.sp, x: spot % world.w, y: (spot / world.w) | 0, eggs, laid: now, mother: a.id, father: mate.id,
      line: a.line, mg: { ...a.genes }, fg: { ...mate.genes } });
    a.energy = r3(a.energy - R.layCost);
    a.clutchYear = time.year;
    cur.clutches[a.sp]++;
  }

  // hatching: the young join their mother's herd
  const keep = [];
  for (const n of state.nests) {
    const R = rules.species[n.sp];
    if (now - n.laid < R.incubationDays) { keep.push(n); continue; }
    const onMud = world.kind[n.y * world.w + n.x] === K[(R.nestOn || 'mud').toUpperCase()];
    const mother = alive.find((a) => a.id === n.mother);
    for (let e = 0; e < n.eggs; e++) {
      if (next(rng) >= (onMud ? R.eggSurviveMud : R.eggSurviveOther)) continue;
      const genes = inherit({ genes: n.mg }, { genes: n.fg }, rng, rules);
      const sex = next(rng) < 0.5 ? 'f' : 'm';
      const b = newAnimal(state, n.sp, sex, now, n.mother, n.x + 0.5, n.y + 0.5, R.hatchEnergy, genes, n.line);
      if (R.herd && mother && mother.herd !== null) b.herd = mother.herd;
      state.animals.push(b);
      cur.births[n.sp]++;
    }
  }
  state.nests = keep;
  herdsDay(state, rules);
}

/** After a skip: nobody is left in the river or on ground they can't stand on. */
export function settleAnimals(state, rules = RULES) {
  const { world } = state;
  for (const a of state.animals) {
    const i = cellOf(world, a);
    if (walkable(world, i)) continue;
    const j = nearestCell(world, i, (c) => walkable(world, c), 64);
    if (j >= 0) { const p = centre(world, j); a.x = p.x; a.y = p.y; a.vx = 0; a.vy = 0; a.path = null; a.go = null; }
  }
}

export function census(state, rules = RULES) {
  const out = {};
  for (const sp of Object.keys(rules.species)) out[sp] = { total: 0, adults: 0, young: 0 };
  for (const a of state.animals) {
    const c = out[a.sp];
    c.total++;
    if (isAdult(a, state.time, rules)) c.adults++; else c.young++;
  }
  return { ...out, nests: state.nests.length, herds: state.herds.length };
}
