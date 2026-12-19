// The whole simulation state: one JSON-safe object. Saves are
// JSON.stringify(state); loads are validated before use.

import { RULES } from './rules.js';
import { seedRng } from './rng.js';
import { createWorld, capOf, KINDS } from './world.js';

export const SAVE_VERSION = 1;

export function createState(seed, rules = RULES) {
  seed = seed >>> 0;
  return {
    v: SAVE_VERSION,
    seed,
    rng: seedRng(seed ^ 0xa5a5a5a5),
    time: { hour: rules.time.dawn, day: 0, year: 0 },
    world: createWorld(seed, rules),
    animals: [],
    herds: [],
    carcasses: [],
    nests: [],
    strata: [],
    chronicle: [],
    stats: { perYear: [], cur: null },
    notebook: { tagged: [], dig: null },
  };
}

export const serialize = (state) => JSON.stringify(state);

export class SaveError extends Error {
  constructor(errors) {
    super('Invalid save: ' + errors.slice(0, 5).join('; ') + (errors.length > 5 ? ` (+${errors.length - 5} more)` : ''));
    this.errors = errors;
  }
}

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Returns a list of problems; empty means the state is usable. */
export function validate(s, rules = RULES) {
  const e = [];
  if (!isObj(s)) return ['not an object'];
  if (s.v !== SAVE_VERSION) e.push(`version ${s.v} is not ${SAVE_VERSION}`);
  if (!isInt(s.seed, 0, 0xffffffff)) e.push('seed is not a 32-bit integer');
  if (!Array.isArray(s.rng) || s.rng.length !== 4 || !s.rng.every((v) => isInt(v, 0, 0xffffffff)) || s.rng.every((v) => v === 0))
    e.push('rng is not 4 non-zero 32-bit words');

  const t = s.time;
  if (!isObj(t)) e.push('time missing');
  else {
    if (!isInt(t.hour, 0, rules.time.hoursPerDay - 1)) e.push('time.hour out of range');
    if (!isInt(t.day, 0, rules.time.daysPerYear - 1)) e.push('time.day out of range');
    if (!isInt(t.year, 0, 1e7)) e.push('time.year out of range');
  }

  const w = s.world;
  if (!isObj(w)) e.push('world missing');
  else if (!isInt(w.w, 1, 512) || !isInt(w.h, 1, 512)) e.push('world size invalid');
  else {
    const n = w.w * w.h;
    if (!isInt(w.vx, 0, w.w - 1) || !isInt(w.vy, 0, w.h - 1)) e.push('volcano outside the map');
    for (const key of ['kind', 'fert', 'biomass'])
      if (!Array.isArray(w[key]) || w[key].length !== n) e.push(`world.${key} is not ${n} long`);
    if (!e.some((m) => m.startsWith('world.'))) {
      let bad = 0;
      for (let i = 0; i < n && bad < 3; i++) {
        const k = w.kind[i], f = w.fert[i], b = w.biomass[i];
        if (!isInt(k, 0, KINDS.length - 1)) { e.push(`world.kind[${i}] invalid`); bad++; continue; }
        if (typeof f !== 'number' || !(f >= 0 && f <= 1)) { e.push(`world.fert[${i}] invalid`); bad++; continue; }
        if (typeof b !== 'number' || !(b >= 0 && b <= capOf(k, f, rules) + 1e-9)) { e.push(`world.biomass[${i}] invalid`); bad++; }
      }
    }
  }

  for (const key of ['animals', 'herds', 'carcasses', 'nests', 'strata', 'chronicle'])
    if (!Array.isArray(s[key])) e.push(`${key} is not an array`);
  if (!isObj(s.stats) || !Array.isArray(s.stats.perYear)) e.push('stats.perYear missing');
  if (!isObj(s.notebook) || !Array.isArray(s.notebook.tagged)) e.push('notebook missing');
  return e;
}

/** Parse and validate a save; throws SaveError instead of half-loading. */
export function parse(text, rules = RULES) {
  let o;
  try { o = JSON.parse(text); } catch { throw new SaveError(['not valid JSON']); }
  const errs = validate(o, rules);
  if (errs.length) throw new SaveError(errs);
  return o;
}
