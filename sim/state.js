// The whole simulation state: one JSON-safe object. Saves are
// JSON.stringify(state); loads are validated before use.

import { RULES } from './rules.js';
import { seedRng } from './rng.js';
import { createWorld, capOf, KINDS } from './world.js';
import { spawnFounders } from './animals.js';
import { walkable } from './derived.js';
import { isSpecies } from './species.js';
import { validGenes } from './genes.js';

export const SAVE_VERSION = 2;

export function createState(seed, rules = RULES) {
  seed = seed >>> 0;
  const state = {
    v: SAVE_VERSION,
    seed,
    rng: seedRng(seed ^ 0xa5a5a5a5),
    nextId: 1,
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
  spawnFounders(state, rules);
  return state;
}

/** Bring an older save up to the current version. */
export function migrate(o, rules = RULES) {
  if (o && o.v === 1) {
    o.v = 2;
    o.nextId = 1;
    if (Array.isArray(o.animals) && o.animals.length === 0 && o.world && Array.isArray(o.world.kind)) spawnFounders(o, rules);
  }
  return o;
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
  if (!isInt(s.nextId, 1, Number.MAX_SAFE_INTEGER)) e.push('nextId invalid');

  if (!e.length) {
    const ids = new Set(), D = rules.time.daysPerYear;
    const inMap = (x, y) => isInt(x, 0, s.world.w - 1) && isInt(y, 0, s.world.h - 1);
    for (const [n, a] of s.animals.entries()) {
      const at = `animals[${n}]`;
      if (!isObj(a)) { e.push(`${at} not an object`); continue; }
      if (!isInt(a.id, 1, s.nextId - 1) || ids.has(a.id)) e.push(`${at}.id invalid or repeated`);
      ids.add(a.id);
      if (!isSpecies(a.sp)) e.push(`${at}.sp unknown`);
      if (a.sex !== 'f' && a.sex !== 'm') e.push(`${at}.sex invalid`);
      if (!isInt(a.born, -1000 * D, s.time.year * D + s.time.day)) e.push(`${at}.born invalid`);
      if (a.mother !== null && !isInt(a.mother, 1, s.nextId - 1)) e.push(`${at}.mother invalid`);
      if (!inMap(a.x, a.y) || !walkable(s.world, a.y * s.world.w + a.x)) e.push(`${at} stands off the land`);
      if (typeof a.energy !== 'number' || !(a.energy >= 0 && a.energy <= 1)) e.push(`${at}.energy invalid`);
      if (typeof a.thirst !== 'number' || !(a.thirst >= 0 && a.thirst <= 1)) e.push(`${at}.thirst invalid`);
      if (!validGenes(a.genes)) e.push(`${at}.genes invalid`);
      if (!Number.isInteger(a.clutchYear) || (a.fx !== 1 && a.fx !== -1)) e.push(`${at} fields invalid`);
      if (e.length > 20) break;
    }
    for (const [n, x] of s.nests.entries()) {
      const at = `nests[${n}]`;
      if (!isObj(x) || !isInt(x.id, 1, s.nextId - 1) || ids.has(x.id)) { e.push(`${at}.id invalid`); continue; }
      ids.add(x.id);
      if (!isSpecies(x.sp) || !inMap(x.x, x.y) || !isInt(x.eggs, 0, 99) || !Number.isInteger(x.laid) || !isInt(x.mother, 1, s.nextId - 1))
        e.push(`${at} fields invalid`);
    }
  }
  if (!isObj(s.stats) || !Array.isArray(s.stats.perYear)) e.push('stats.perYear missing');
  if (!isObj(s.notebook) || !Array.isArray(s.notebook.tagged)) e.push('notebook missing');
  return e;
}

/** Parse and validate a save; throws SaveError instead of half-loading. */
export function parse(text, rules = RULES) {
  let o;
  try { o = JSON.parse(text); } catch { throw new SaveError(['not valid JSON']); }
  o = migrate(o, rules);
  const errs = validate(o, rules);
  if (errs.length) throw new SaveError(errs);
  return o;
}
