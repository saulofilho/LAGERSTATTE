// Plant growth. Day layer only: grazing (Phase 2) removes biomass hourly,
// this regrows it at dawn.

import { RULES } from './rules.js';
import { K, capOf } from './world.js';
import { next, r3 } from './rng.js';

// Per-cell caps change only when a cell's kind or fertility changes, so they
// are cached outside the state (the state stays plain JSON).
const capCache = new WeakMap();
function capsOf(world, rules) {
  let c = capCache.get(world);
  if (!c || c.rules !== rules) {
    c = { rules, caps: world.kind.map((k, i) => capOf(k, world.fert[i], rules)) };
    capCache.set(world, c);
  }
  return c.caps;
}
export const dropCaps = (world) => capCache.delete(world);

export const seasonOf = (day, rules = RULES) => (day < rules.time.wetDays ? 'wet' : 'dry');

/** One dawn of growth: logistic toward the cell's cap, plus seed rain, minus dry-season wilt. */
export function growDay(world, season, rules = RULES) {
  const P = rules.plants;
  const rate = season === 'wet' ? P.growWet : P.growDry;
  const wilt = season === 'dry' ? P.wiltDry : 0;
  const { biomass } = world;
  const caps = capsOf(world, rules);
  for (let i = 0; i < biomass.length; i++) {
    const cap = caps[i];
    if (cap <= 0) { biomass[i] = 0; continue; }
    let b = biomass[i];
    b += rate * b * (1 - b / cap) + P.seedRain * cap - wilt * b;
    biomass[i] = r3(Math.max(0, Math.min(cap, b)));
  }
}

/** Once a year: ash fields slowly turn back to fertile ground. Uses the state's rng. */
export function yearStep(state, rules = RULES) {
  const { world } = state;
  const P = rules.plants;
  for (let i = 0; i < world.kind.length; i++) {
    if (world.kind[i] !== K.ASH) continue;
    if (next(state.rng) < P.ashRecover) {
      world.kind[i] = K.GROUND;
      world.fert[i] = P.ashFertility;
      dropCaps(world);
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
