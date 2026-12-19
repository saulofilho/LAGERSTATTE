// Whole lives: founders, hourly grazing and drinking, the daily round of
// cost, death, breeding, nests and hatching. Only the Reedback in Phase 2.
//
// An animal stands on a cell (integer x, y). Positions between cells are a
// renderer's business.

import { RULES } from './rules.js';
import { next, int, r3 } from './rng.js';
import { K } from './world.js';
import { walkable, besideWater, eachNeighbour, field, caps, components } from './derived.js';
import { founderGenes, inherit } from './genes.js';

export const absDay = (time, rules = RULES) => time.year * rules.time.daysPerYear + time.day;
export const ageDays = (a, time, rules = RULES) => absDay(time, rules) - a.born;
export const isAdult = (a, time, rules = RULES) =>
  ageDays(a, time, rules) >= rules.species[a.sp].matureYears * rules.time.daysPerYear;

function newAnimal(state, sp, sex, born, mother, x, y, energy, genes) {
  return { id: state.nextId++, sp, sex, born, mother, x, y, energy, thirst: 0, genes, clutchYear: -1, fx: 1 };
}

// ---------- founders ----------

/** Place the founding group near a fern patch beside the river. */
export function spawnFounders(state, rules = RULES) {
  const { world, rng } = state, R = rules.species.reedback, D = rules.time.daysPerYear;
  const water = field(world, 'water');
  let centre = -1;
  for (let tries = 0; tries < 2000 && centre < 0; tries++) {
    const i = int(rng, world.w * world.h);
    if (world.kind[i] === K.FERN && water[i] >= 0 && water[i] <= 8) centre = i;
  }
  if (centre < 0) for (let i = 0; i < water.length && centre < 0; i++) if (water[i] === 0) centre = i;
  const cx = centre % world.w, cy = (centre / world.w) | 0, now = absDay(state.time, rules);
  for (let n = 0; n < R.founders; n++) {
    let x = cx, y = cy;
    for (let tries = 0; tries < 50; tries++) {
      const tx = cx + int(rng, R.founderSpread * 2 + 1) - R.founderSpread;
      const ty = cy + int(rng, R.founderSpread * 2 + 1) - R.founderSpread;
      if (tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) continue;
      const j = ty * world.w + tx;
      if (walkable(world, j) && water[j] >= 0) { x = tx; y = ty; break; }
    }
    const age = 1 + int(rng, R.founderMaxAge) ;
    const sex = n % 2 ? 'm' : 'f';
    state.animals.push(newAnimal(state, 'reedback', sex, now - age * D - int(rng, D), null, x, y, 0.7,
      founderGenes('reedback', rng, rules)));
  }
}

// ---------- movement ----------

/** Best food cell within the search radius that keeps the river in reach. */
function bestFoodCell(world, i, R, water, occ, r, rules) {
  const { w, h, biomass } = world, x = i % w, y = (i / w) | 0;
  const cp = caps(world, rules), res = rules.plants.reserve, comp = components(world), home = comp[i];
  let best = i, score = edible(world, i, rules) / (1 + R.crowding * Math.max(0, occ[i] - 1));
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const j = ny * w + nx;
    if (comp[j] !== home || water[j] < 0 || water[j] > R.waterRange) continue;
    const food = biomass[j] - res * cp[j];
    if (food <= score) continue;
    const s = food / (1 + R.crowding * occ[j]) - 0.01 * Math.max(Math.abs(dx), Math.abs(dy));
    if (s > score) { score = s; best = j; }
  }
  return best;
}

/** One step from cell i toward cell target (Chebyshev), over walkable cells. */
function stepToward(world, i, target) {
  const w = world.w, tx = target % w, ty = (target / w) | 0;
  let best = i, bd = Math.max(Math.abs((i % w) - tx), Math.abs(((i / w) | 0) - ty));
  eachNeighbour(world, i, (j) => {
    if (!walkable(world, j)) return;
    const d = Math.max(Math.abs((j % w) - tx), Math.abs(((j / w) | 0) - ty));
    if (d < bd) { bd = d; best = j; }
  });
  return best;
}

function stepDownField(world, i, f) {
  let best = i, bd = f[i] < 0 ? 1e9 : f[i];
  eachNeighbour(world, i, (j) => {
    if (walkable(world, j) && f[j] >= 0 && f[j] < bd) { bd = f[j]; best = j; }
  });
  return best;
}

/** Food an animal can reach on cell i: the cap's reserve stays. */
export function edible(world, i, rules = RULES) {
  return Math.max(0, world.biomass[i] - rules.plants.reserve * caps(world, rules)[i]);
}

/** How many animals stand on each cell. */
function occupancy(state) {
  const { world } = state, occ = new Int16Array(world.w * world.h);
  for (const a of state.animals) occ[a.y * world.w + a.x]++;
  return occ;
}

function moveTo(a, world, j, occ) {
  if (occ) { occ[a.y * world.w + a.x]--; occ[j]++; }
  const nx = j % world.w;
  if (nx !== a.x) a.fx = nx > a.x ? 1 : -1;
  a.x = nx;
  a.y = (j / world.w) | 0;
}

// ---------- the hourly layer ----------

export function hourStep(state, rules = RULES) {
  const { world, rng, time } = state, T = rules.time;
  const active = time.hour >= T.activeFrom && time.hour < T.activeTo;
  const water = field(world, 'water');
  const occ = active ? occupancy(state) : null;
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    a.thirst = r3(Math.min(1, a.thirst + R.thirstPerHour));
    if (!active) continue;
    let i = a.y * world.w + a.x;
    if (a.thirst > 0.15 && besideWater(world, i)) a.thirst = 0;

    const adult = isAdult(a, time, rules);
    if (a.energy < 1) {
      const bite = Math.min(edible(world, i, rules), R.bite * (adult ? 1 : R.juvBite));
      world.biomass[i] = r3(world.biomass[i] - bite);
      a.energy = r3(Math.min(1, a.energy + bite * R.foodValue));
    }

    let j = i;
    if (a.thirst >= R.drinkAt) j = stepDownField(world, i, water);
    else if (a.energy < 1 && edible(world, i, rules) < R.moveIfBelow) {
      let target = i;
      for (let r = R.searchRadius; target === i && r <= R.searchRadius * 4; r *= 2)
        target = bestFoodCell(world, i, R, water, occ, r, rules);
      if (target !== i) j = stepToward(world, i, target);
      if (j === i) {  // boxed in: a random step (long walks get A* in Phase 3)
        const opts = [];
        eachNeighbour(world, i, (n) => { if (walkable(world, n)) opts.push(n); });
        if (opts.length) j = opts[int(rng, opts.length)];
      }
    } else if (next(rng) < R.wanderChance) {
      const opts = [];
      eachNeighbour(world, i, (n) => { if (walkable(world, n) && water[n] >= 0 && water[n] <= R.waterRange) opts.push(n); });
      if (opts.length) j = opts[int(rng, opts.length)];
    }
    if (j !== i) moveTo(a, world, j, occ);
  }
}

// ---------- skip: a day without walking ----------

/** Expected-value day for skip(): move to the best nearby cell, eat a day's worth, drink. */
export function skipGraze(state, rules = RULES) {
  const { world, time } = state, T = rules.time;
  const water = field(world, 'water');
  const hours = T.activeTo - T.activeFrom;
  const occ = occupancy(state);
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    let i = a.y * world.w + a.x;
    const target = bestFoodCell(world, i, R, water, occ, R.skipRadius, rules);
    if (target !== i) { moveTo(a, world, target, occ); i = target; }
    let need = Math.max(0, (1 - a.energy) / R.foodValue);
    need = Math.min(need, R.bite * (isAdult(a, time, rules) ? 1 : R.juvBite) * hours);
    const take = (j) => {
      if (need <= 0) return;
      const b = Math.min(edible(world, j, rules), need);
      world.biomass[j] = r3(world.biomass[j] - b);
      need -= b;
      a.energy = r3(Math.min(1, a.energy + b * R.foodValue));
    };
    take(i);
    eachNeighbour(world, i, (j) => { if (walkable(world, j)) take(j); });
    a.thirst = 0;
  }
}

// ---------- the day layer ----------

function nearestCell(world, i, ok, radius) {
  const { w, h } = world, x = i % w, y = (i / w) | 0;
  for (let r = 0; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (ok(j)) return j;
    }
  }
  return -1;
}

function bumpDeath(state, cause) {
  const c = state.stats.cur;
  c.deaths[cause] = (c.deaths[cause] || 0) + 1;
}

/** Dawn: daily cost, deaths, breeding, nests and hatching. */
export function animalsDay(state, rules = RULES) {
  const { world, rng, time } = state, D = rules.time.daysPerYear;
  const now = absDay(time, rules), wet = time.day < rules.time.wetDays;

  // cost and death
  const alive = [];
  for (const a of state.animals) {
    const R = rules.species[a.sp];
    const adult = isAdult(a, time, rules);
    a.energy = r3(a.energy - R.dailyCost * (adult ? 1 : R.juvCost) * a.genes.size);
    const years = ageDays(a, time, rules) / D;
    let cause = null;
    if (a.energy <= 0) cause = 'starved';
    else if (a.thirst >= 1) cause = 'thirst';
    else {
      let p = adult ? R.baseMort : R.juvMort;
      if (years > R.oldYears) p += (years - R.oldYears) * R.oldMort;
      if (next(rng) < p) cause = !adult ? 'young' : years > R.oldYears ? 'old' : 'misfortune';
    }
    if (cause) { a.energy = Math.max(0, a.energy); bumpDeath(state, cause); }
    else alive.push(a);
  }
  state.animals = alive;

  // breeding: once a year, in the wet season, if well fed and a male is near
  const RB = rules.species.reedback;
  if (wet && time.day >= RB.breedFrom && time.day < RB.breedTo) {
    const males = alive.filter((a) => a.sex === 'm' && isAdult(a, time, rules));
    for (const a of alive) {
      const R = rules.species[a.sp];
      if (a.sex !== 'f' || a.clutchYear === time.year || a.energy < R.breedEnergy || !isAdult(a, time, rules)) continue;
      const mate = males.find((m) => m.sp === a.sp && Math.max(Math.abs(m.x - a.x), Math.abs(m.y - a.y)) <= R.mateRange);
      if (!mate) continue;
      const here = a.y * world.w + a.x;
      let spot = nearestCell(world, here, (j) => world.kind[j] === K.MUD, R.nestRange);
      if (spot < 0) spot = here;
      const eggs = R.clutchMin + int(rng, R.clutchMax - R.clutchMin + 1);
      state.nests.push({ id: state.nextId++, sp: a.sp, x: spot % world.w, y: (spot / world.w) | 0, eggs, laid: now, mother: a.id, father: mate.id });
      a.energy = r3(a.energy - R.layCost);
      a.clutchYear = time.year;
      state.stats.cur.clutches++;
    }
  }

  // hatching
  const keep = [];
  for (const n of state.nests) {
    const R = rules.species[n.sp];
    if (now - n.laid < R.incubationDays) { keep.push(n); continue; }
    const onMud = world.kind[n.y * world.w + n.x] === K.MUD;
    const mother = alive.find((a) => a.id === n.mother);
    for (let e = 0; e < n.eggs; e++) {
      if (next(rng) >= (onMud ? R.eggSurviveMud : R.eggSurviveOther)) continue;
      const genes = inherit(mother || { genes: rules.genes.base[n.sp] }, null, rng, rules);
      const sex = next(rng) < 0.5 ? 'f' : 'm';
      state.animals.push(newAnimal(state, n.sp, sex, now, n.mother, n.x, n.y, R.hatchEnergy, genes));
      state.stats.cur.births++;
    }
  }
  state.nests = keep;
}

/** After a skip: anyone on a cell they can't stand on moves to the nearest one that is fine. */
export function settleAnimals(state, rules = RULES) {
  const { world } = state;
  for (const a of state.animals) {
    const i = a.y * world.w + a.x;
    if (walkable(world, i)) continue;
    const j = nearestCell(world, i, (c) => walkable(world, c), 64);
    if (j >= 0) moveTo(a, world, j);
  }
}

export function census(state) {
  let adults = 0, young = 0;
  for (const a of state.animals) (isAdult(a, state.time) ? adults++ : young++);
  return { total: state.animals.length, adults, young, nests: state.nests.length };
}
