// The only entry points that advance time.
//   tick(state)        one hour: movement layer (empty until Phase 2), and the
//                      day step when the clock reaches dawn
//   skip(state, days)  fast-forward whole days without walking, then settle

import { RULES } from './rules.js';
import { growDay, yearStep, seasonOf, totals } from './plants.js';

export { seasonOf };

function advanceDay(t, rules) {
  t.day++;
  if (t.day >= rules.time.daysPerYear) { t.day = 0; t.year++; }
}

function recordDaily(state, rules) {
  const { biomass, cap } = totals(state.world, rules);
  const f = cap > 0 ? Math.round((biomass / cap) * 1000) / 1000 : 0;
  const c = state.stats.cur;
  if (!c) state.stats.cur = { plantsMin: f, plantsMax: f };
  else { c.plantsMin = Math.min(c.plantsMin, f); c.plantsMax = Math.max(c.plantsMax, f); }
}

/** Everything that happens once a day, at dawn. */
export function dayStep(state, rules = RULES) {
  const t = state.time;
  if (t.day === 0 && t.year > 0) {
    if (state.stats.cur) state.stats.perYear.push({ year: t.year - 1, ...state.stats.cur });
    state.stats.cur = null;
    yearStep(state, rules);
  }
  growDay(state.world, seasonOf(t.day, rules), rules);
  recordDaily(state, rules);
}

/** One hour. */
export function tick(state, rules = RULES) {
  const t = state.time;
  t.hour++;
  if (t.hour >= rules.time.hoursPerDay) { t.hour = 0; advanceDay(t, rules); }
  // Hourly layer (movement, grazing, hunting) arrives in Phase 2.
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
    dayStep(state, rules);
  }
  settle(state, rules);
}

/** Put every animal in a valid place after a skip. Nothing to settle yet. */
export function settle(state, rules = RULES) {}
