// Climate: each year's rain, the odd flood, the rare eruption, and the
// Mudgar in the river. A year's climate is rolled at its first dawn and
// decides the kind of layer it lays down.

import { RULES } from './rules.js';
import { next, int, r3 } from './rng.js';
import { K } from './world.js';
import { field, invalidate, setFert } from './derived.js';
import { bumpDeath } from './stats.js';
import { openLayer, buryDeath, buryBody, buryNest, addFossil } from './fossil.js';

const D = (rules) => rules.time.daysPerYear;
const adultOf = (a, state, rules) => state.time.year * D(rules) + state.time.day - a.born >= rules.species[a.sp].matureYears * D(rules);

/** Roll this year's climate and open its layer. Runs at the first dawn of every year. */
export function openYear(state, rules = RULES) {
  const C = rules.climate, rng = state.rng;
  const rain = r3(C.rain[0] + (C.rain[1] - C.rain[0]) * next(rng));
  const flood = next(rng) < C.flood ? C.floodDays[0] + int(rng, C.floodDays[1] - C.floodDays[0]) : -1;
  const erupt = next(rng) < C.erupt ? int(rng, D(rules)) : -1;
  state.climate = { rain, flood, erupt };
  openLayer(state, erupt >= 0 ? 'ash' : flood >= 0 ? 'flood' : rain < C.dryBelow ? 'dry' : 'wet', rules);
}

/** The flood plain: dry land within floodReach steps of the bank, and the bank itself. */
export function floodPlain(world, rules = RULES) {
  const water = field(world, 'water'), out = [];
  for (let i = 0; i < water.length; i++) if (water[i] >= 0 && water[i] < rules.climate.floodReach) out.push(i);
  return out;
}

/** The river rises for a day: drowns the caught, buries bodies and nests, strands fish, leaves silt. */
export function flood(state, rules = RULES) {
  const C = rules.climate, Fi = rules.fish, { world } = state;
  const plain = floodPlain(world, rules), wet = new Set(plain);
  const at = (x, y) => wet.has(Math.floor(y) * world.w + Math.floor(x));
  let drowned = 0, nests = 0;
  const keep = [];
  for (const a of state.animals) {
    if (rules.species[a.sp].flies || !at(a.x, a.y)) { keep.push(a); continue; }
    const p = adultOf(a, state, rules) ? C.floodDrownAdult : C.floodDrownYoung;
    if (next(state.rng) < p) { drowned++; bumpDeath(state, a.sp, 'flood'); buryDeath(state, a, 'flood', rules); }
    else keep.push(a);
  }
  state.animals = keep;
  state.nests = state.nests.filter((n) => {
    if (!at(n.x, n.y)) return true;
    nests++; buryNest(state, n, rules);
    return false;
  });
  state.carcasses = state.carcasses.filter((c) => {
    if (!at(c.x, c.y)) return true;
    buryBody(state, c, 'flood', rules);
    return false;
  });
  for (const i of plain) setFert(world, i, r3(Math.min(1, world.fert[i] + C.floodFertility)), rules);
  // fish left behind on the mud as the water falls: food for whoever finds them
  const stranded = Math.floor(state.fish * Fi.strand);
  state.fish = r3(state.fish - stranded);
  const bodies = Math.min(Fi.strandBodies, Math.ceil(stranded / 6));
  const now = state.time.year * D(rules) + state.time.day;
  for (let b = 0; b < bodies && plain.length; b++) {
    const i = plain[int(state.rng, plain.length)];
    const c = { id: state.nextId++, sp: 'mudgar', cause: 'flood', x: i % world.w, y: (i / world.w) | 0, kg: Fi.meat, died: now };
    state.carcasses.push(c);
  }
  state.chronicle.push({ year: state.time.year, day: state.time.day, kind: 'flood', drowned, nests, fish: stranded });
}

/**
 * The volcano erupts: ash buries the land around it and whatever was standing
 * there; thinner ash and fumes reach the whole valley and the river.
 */
export function erupt(state, rules = RULES) {
  const C = rules.climate, { world } = state, R = C.ashRadius;
  const d = (x, y) => Math.hypot(x - world.vx, (y - world.vy) * 1.25);
  let cells = 0, killed = 0;
  world.buried ??= {};
  for (let y = 0; y < world.h; y++) for (let x = 0; x < world.w; x++) {
    const i = y * world.w + x, k = world.kind[i], r = d(x, y);
    if (r >= R || !(k === K.GROUND || k === K.FERN || k === K.CONIFER)) continue;
    if (next(state.rng) >= 1 - (r / R) ** 2) continue;
    world.buried[i] = k;          // what grows back when the ash weathers (plants.yearStep)
    world.kind[i] = K.ASH;
    world.biomass[i] = 0;
    cells++;
  }
  if (cells) invalidate(world);
  const keep = [];
  for (const a of state.animals) {
    const r = d(a.x, a.y);
    if (next(state.rng) < (r < R ? C.ashKill * (1 - r / R) : 0) + C.ashFall) { killed++; bumpDeath(state, a.sp, 'ash'); buryDeath(state, a, 'ash', rules); }
    else keep.push(a);
  }
  state.animals = keep;
  state.nests = state.nests.filter((n) => {
    if (d(n.x + 0.5, n.y + 0.5) >= R) return true;
    buryNest(state, n, rules);
    return false;
  });
  state.carcasses = state.carcasses.filter((c) => {
    if (d(c.x + 0.5, c.y + 0.5) >= R) return true;
    buryBody(state, c, 'ash', rules);
    return false;
  });
  // ash on the river: fish die and sink into the ash
  const river = [];
  for (let i = 0; i < world.kind.length; i++) if (world.kind[i] === K.WATER) river.push(i);
  const fish = river.length ? Math.floor(state.fish * C.ashFish) : 0;
  state.fish = r3(state.fish - fish);
  for (let k = 0; k < Math.min(C.ashFishFossils, fish); k++) {
    const i = river[int(state.rng, river.length)];
    addFossil(state, { sp: 'mudgar', id: 0, part: 'fish', x: i % world.w });
  }
  state.chronicle.push({ year: state.time.year, day: state.time.day, kind: 'eruption', cells, killed, fish });
}

/** Dawn: the Mudgar breed in the wet season and thin out in the dry; a flood or an eruption if today is the day. */
export function climateDay(state, rules = RULES) {
  const Fi = rules.fish, c = state.climate, t = state.time;
  if (t.day < rules.time.wetDays) state.fish = r3(Math.min(Fi.cap, state.fish + Fi.growWet * state.fish * (1 - state.fish / Fi.cap) + 0.5));
  else state.fish = r3(Math.max(0, state.fish * (1 - Fi.lossDry)));
  if (t.day === c.flood) flood(state, rules);
  if (t.day === c.erupt) erupt(state, rules);
}

/** End of a year: some of the river's dead fish settle into the silt of its layer. */
export function closeYear(state, rules = RULES) {
  const n = Math.floor(state.fish * rules.fossil.fishYear + next(state.rng));
  if (!n) return;
  const water = [];
  for (let i = 0; i < state.world.kind.length; i++) if (state.world.kind[i] === K.WATER) water.push(i);
  for (let k = 0; k < n && water.length; k++) {
    const i = water[int(state.rng, water.length)];
    addFossil(state, { sp: 'mudgar', id: 0, part: 'fish', x: i % state.world.w });
  }
}
