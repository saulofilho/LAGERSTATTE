// Yearly statistics: what the charts and the headless runner read.

import { SPECIES_IDS } from './species.js';

export function freshYear() {
  const per = (v) => Object.fromEntries(SPECIES_IDS.map((sp) => [sp, typeof v === 'function' ? v() : v]));
  return {
    plantsMin: 1, plantsMax: 0,
    pop: per(() => [1e9, 0]),
    births: per(0), clutches: per(0),
    deaths: per(() => ({})),
    kills: per(0),          // by the hunter's species
    arrivals: per(0),       // wanderers that came into the valley
  };
}

/** Give an older year record every species and field it lacks (for migrations). */
export function fillYear(y) {
  const f = freshYear();
  for (const k of ['pop', 'births', 'clutches', 'deaths', 'kills', 'arrivals']) {
    y[k] = y[k] && typeof y[k] === 'object' ? y[k] : {};
    for (const sp of SPECIES_IDS) if (!(sp in y[k])) y[k][sp] = k === 'pop' && y.year !== undefined ? [0, 0] : f[k][sp];
  }
  if (y.popEnd && typeof y.popEnd === 'object') for (const sp of SPECIES_IDS) if (!(sp in y.popEnd)) y.popEnd[sp] = 0;
  return y;
}

export function bumpDeath(state, sp, cause) {
  const d = state.stats.cur.deaths[sp];
  d[cause] = (d[cause] || 0) + 1;
}

export function countBy(animals) {
  const n = Object.fromEntries(SPECIES_IDS.map((sp) => [sp, 0]));
  for (const a of animals) n[a.sp]++;
  return n;
}

/** All deaths of a species by cause, over the recorded years. */
export function deathsOf(state, sp) {
  const d = {};
  for (const y of state.stats.perYear) for (const [k, v] of Object.entries(y.deaths[sp] || {})) d[k] = (d[k] || 0) + v;
  return d;
}

/** A species' lowest and highest count over recorded years [from, to). */
export function band(state, sp, from = 0, to = Infinity) {
  let lo = Infinity, hi = 0;
  for (const y of state.stats.perYear) {
    if (y.year < from || y.year >= to || !y.pop || !y.pop[sp]) continue;
    lo = Math.min(lo, y.pop[sp][0]);
    hi = Math.max(hi, y.pop[sp][1]);
  }
  return [lo, hi];
}
