// The only entry points that advance time.
//   tick(state)        one hour: the movement layer, and the day step when the
//                      clock reaches dawn
//   skip(state, days)  fast-forward through the next `days` dawns without
//                      walking, then settle everyone in place

import { RULES } from './rules.js';
import { growDay, yearStep, seasonOf, totals } from './plants.js';
import { hourStep, skipGraze, animalsDay, settleAnimals, wanderIn } from './animals.js';
import { freshYear, countBy } from './stats.js';
import { traitStats } from './genes.js';
import { huntDay } from './hunt.js';
import { rotDay } from './carcass.js';
import { openYear, closeYear, climateDay } from './climate.js';
import { layerNow } from './fossil.js';
import { yearChronicle } from './chronicle.js';

export { seasonOf };

function advanceDay(t, rules) {
  t.day++;
  if (t.day >= rules.time.daysPerYear) { t.day = 0; t.year++; }
}

function recordDaily(state, rules) {
  const { biomass, cap } = totals(state.world, rules);
  const f = cap > 0 ? Math.round((biomass / cap) * 1000) / 1000 : 0;
  const c = state.stats.cur, n = countBy(state.animals);
  c.plantsMin = Math.min(c.plantsMin, f);
  c.plantsMax = Math.max(c.plantsMax, f);
  for (const [sp, k] of Object.entries(n)) { c.pop[sp][0] = Math.min(c.pop[sp][0], k); c.pop[sp][1] = Math.max(c.pop[sp][1], k); }
}

/** Everything that happens once a day, at dawn. */
export function dayStep(state, rules = RULES) {
  const t = state.time;
  if (t.day === 0 && t.year > 0) {
    closeYear(state, rules);
    const L = layerNow(state);
    state.stats.perYear.push({ year: t.year - 1, ...state.stats.cur, popEnd: countBy(state.animals), traits: traitStats(state.animals),
      layer: L.type, fossils: L.fossils.length, fish: Math.round(state.fish) });
    const py = state.stats.perYear;
    yearChronicle(state, py[py.length - 1], py.length > 1 ? py[py.length - 2] : null, rules);
    state.stats.cur = freshYear();
    yearStep(state, rules);
    wanderIn(state, rules);
    openYear(state, rules);
  }
  climateDay(state, rules);
  growDay(state.world, seasonOf(t.day, rules), rules, state.climate.rain);
  rotDay(state, rules);
  animalsDay(state, rules);
  recordDaily(state, rules);
}

/** One hour. */
export function tick(state, rules = RULES) {
  const t = state.time;
  t.hour++;
  if (t.hour >= rules.time.hoursPerDay) { t.hour = 0; advanceDay(t, rules); }
  hourStep(state, rules);
  if (t.hour === rules.time.dawn) dayStep(state, rules);
}

/**
 * Fast-forward through the next `days` dawns, running only the day step.
 * The clock ends at dawn of the last day, so no dawn is run twice or missed.
 */
export function skip(state, days, rules = RULES) {
  const t = state.time;
  for (let i = 0; i < days; i++) {
    if (i > 0 || t.hour >= rules.time.dawn) advanceDay(t, rules);
    t.hour = rules.time.dawn;
    skipGraze(state, rules);
    huntDay(state, rules);
    dayStep(state, rules);
  }
  settle(state, rules);
}

/** Put every animal in a valid place after a skip. */
export function settle(state, rules = RULES) {
  settleAnimals(state, rules);
}
