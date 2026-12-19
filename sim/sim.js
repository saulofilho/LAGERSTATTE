// The only entry points that advance time.
//   tick(state)        one hour: the movement layer, and the day step when the
//                      clock reaches dawn
//   skip(state, days)  fast-forward through the next `days` dawns without
//                      walking, then settle everyone in place

import { RULES } from './rules.js';
import { growDay, yearStep, seasonOf, totals } from './plants.js';
import { hourStep, skipGraze, animalsDay, settleAnimals } from './animals.js';

export { seasonOf };

function advanceDay(t, rules) {
  t.day++;
  if (t.day >= rules.time.daysPerYear) { t.day = 0; t.year++; }
}

function freshYear() {
  return { plantsMin: 1, plantsMax: 0, popMin: 1e9, popMax: 0, births: 0, clutches: 0, deaths: {} };
}

function recordDaily(state, rules) {
  const { biomass, cap } = totals(state.world, rules);
  const f = cap > 0 ? Math.round((biomass / cap) * 1000) / 1000 : 0;
  const c = state.stats.cur, n = state.animals.length;
  c.plantsMin = Math.min(c.plantsMin, f);
  c.plantsMax = Math.max(c.plantsMax, f);
  c.popMin = Math.min(c.popMin, n);
  c.popMax = Math.max(c.popMax, n);
}

/** Everything that happens once a day, at dawn. */
export function dayStep(state, rules = RULES) {
  const t = state.time;
  if (t.day === 0 && t.year > 0) {
    if (state.stats.cur) state.stats.perYear.push({ year: t.year - 1, ...state.stats.cur, popEnd: state.animals.length });
    state.stats.cur = null;
    yearStep(state, rules);
  }
  if (!state.stats.cur) state.stats.cur = freshYear();
  growDay(state.world, seasonOf(t.day, rules), rules);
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
    dayStep(state, rules);
  }
  settle(state, rules);
}

/** Put every animal in a valid place after a skip. */
export function settle(state, rules = RULES) {
  settleAnimals(state, rules);
}
