// Plant growth. Day layer only: grazing (Phase 2) removes biomass hourly,
// this regrows it at dawn.

import { RULES } from './rules.js';
import { K, KINDS } from './world.js';
import { caps as capsOf, invalidate } from './derived.js';
import { next, r3 } from './rng.js';

export const seasonOf = (day, rules = RULES) => (day < rules.time.wetDays ? 'wet' : 'dry');

/** One dawn of growth: logistic toward the cell's cap, plus seed rain, minus dry-season wilt. */
export function growDay(world, season, rules = RULES, rain = 1) {
  const P = rules.plants;
  const rate = season === 'wet' ? P.growWet * rain : P.growDry;
  const wilt = season === 'dry' ? P.wiltDry : 0;
  const { biomass, kind } = world;
  const wiltK = KINDS.map((k) => (P.wiltBy && P.wiltBy[k] !== undefined ? P.wiltBy[k] : 1));
  const caps = capsOf(world, rules);
  for (let i = 0; i < biomass.length; i++) {
    const cap = caps[i];
    if (cap <= 0) { biomass[i] = 0; continue; }
    let b = biomass[i];
    b += rate * b * (1 - b / cap) + P.seedRain * cap - wilt * wiltK[kind[i]] * b;
    biomass[i] = r3(Math.max(0, Math.min(cap, b)));
  }
}

/** Once a year: ash fields slowly weather back into what grew there before (or ground). Uses the state's rng. */
export function yearStep(state, rules = RULES) {
  const { world } = state;
  const P = rules.plants;
  for (let i = 0; i < world.kind.length; i++) {
    if (world.kind[i] !== K.ASH) continue;
    if (next(state.rng) < P.ashRecover) {
      const was = world.buried && world.buried[i];
      world.kind[i] = was ?? K.GROUND;
      if (was !== undefined) delete world.buried[i];
      world.fert[i] = P.ashFertility;
      invalidate(world);
    }
  }
}

/** Sum of biomass and of caps, for stats and the HUD. */
export function totals(world, rules = RULES) {
  let b = 0, c = 0;
  const caps = capsOf(world, rules);
  for (let i = 0; i < world.biomass.length; i++) {
    b += world.biomass[i];
    c += caps[i];
  }
  return { biomass: r3(b), cap: r3(c) };
}
