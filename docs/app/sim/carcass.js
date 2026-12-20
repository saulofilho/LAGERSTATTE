// Bodies. Every death on land leaves meat where the animal fell; meat eaters
// feed on it, it rots day by day, and what rots feeds the soil.

import { RULES } from './rules.js';
import { r3 } from './rng.js';
import { setFert } from './derived.js';
import { buryDeath, buryScraps } from './fossil.js';

const D = (rules) => rules.time.daysPerYear;
const isAdultAt = (a, time, rules) =>
  time.year * D(rules) + time.day - a.born >= rules.species[a.sp].matureYears * D(rules);

/**
 * Leave a body, and roll for a fossil. Drowned animals are carried off by
 * the river (no body; they may still settle in its silt). Returns the
 * carcass or null.
 */
export function leaveBody(state, a, cause, rules = RULES) {
  if (cause === 'drowned') { buryDeath(state, a, 'drowned', rules); return null; }
  const fos = buryDeath(state, a, null, rules, cause);
  const [adult, young] = rules.carcass.meat[a.sp];
  const c = {
    id: state.nextId++, sp: a.sp, cause,
    x: Math.min(state.world.w - 1, Math.max(0, Math.floor(a.x))),
    y: Math.min(state.world.h - 1, Math.max(0, Math.floor(a.y))),
    kg: isAdultAt(a, state.time, rules) ? adult : young,
    died: state.time.year * D(rules) + state.time.day,
  };
  if (fos) c.fos = true;      // already in the record whole: its scraps don't count again
  state.carcasses.push(c);
  return c;
}

/** An animal eats up to `most` meat from carcass c. Returns the amount. */
export function eatMeat(a, c, most, R) {
  const want = Math.max(0, (1 - a.energy) / R.meatValue);
  const take = r3(Math.min(want, most, c.kg));
  if (take <= 0) return 0;
  c.kg = r3(c.kg - take);
  a.energy = r3(Math.min(1, a.energy + take * R.meatValue));
  return take;
}

/** Dawn: meat rots; old or eaten bodies leave the food supply and feed the soil. */
export function rotDay(state, rules = RULES) {
  const C = rules.carcass, { world } = state;
  const now = state.time.year * D(rules) + state.time.day;
  const keep = [];
  for (const c of state.carcasses) {
    const rotted = Math.min(c.kg, C.rot);
    c.kg = r3(c.kg - rotted);
    if (rotted > 0) {
      const i = c.y * world.w + c.x;
      const f = Math.min(1, world.fert[i] + rotted * C.fertilize);
      if (f !== world.fert[i]) setFert(world, i, r3(f), rules);
    }
    if (c.kg > 0 && now - c.died < C.keepDays) keep.push(c);
    else buryScraps(state, c, rules);
  }
  state.carcasses = keep;
}

/** The nearest carcass with meat within `range` of (x, y), or null. */
export function nearestCarcass(state, x, y, range) {
  let best = null, bd = range;
  for (const c of state.carcasses) {
    if (c.kg <= 0) continue;
    const d = Math.hypot(c.x + 0.5 - x, c.y + 0.5 - y);
    if (d <= bd) { bd = d; best = c; }
  }
  return best;
}
