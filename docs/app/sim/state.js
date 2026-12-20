// The whole simulation state: one JSON-safe object. Saves are
// JSON.stringify(state); loads are validated before use.

import { RULES } from './rules.js';
import { seedRng } from './rng.js';
import { createWorld, capOf, KINDS } from './world.js';
import { spawnFounders } from './animals.js';
import { passable } from './derived.js';
import { isSpecies } from './species.js';
import { validGenes } from './genes.js';
import { freshYear, fillYear } from './stats.js';
import { K } from './world.js';
import { joinHerds } from './herd.js';
import { openYear } from './climate.js';
import { freshRecords, founding, CHRONICLE_KINDS } from './chronicle.js';

export const SAVE_VERSION = 7;
export const LAYER_TYPES = Object.freeze(['dry', 'wet', 'flood', 'ash']);
export const PARTS = Object.freeze(['skel', 'juv', 'frag', 'eggs', 'fish']);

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
    stats: { perYear: [], cur: freshYear() },
    notebook: { tagged: [], dig: null, dead: {} },
    climate: null,
    fish: rules.fish.start,
    records: freshRecords(),
  };
  spawnFounders(state, rules);
  openYear(state, rules);
  founding(state);
  return state;
}

/** Bring an older save up to the current version, one step at a time. */
export function migrate(o, rules = RULES) {
  if (!o || typeof o !== 'object') return o;
  const fromV1 = o.v === 1;
  if (o.v === 1) {
    // v2 brought the first animals
    o.v = 2;
    o.nextId = 1;
    o.animals = [];
    o.nests = [];
  }
  if (o.v === 2 && Array.isArray(o.animals) && o.world && Array.isArray(o.world.kind)) {
    // v3: continuous positions, herds, per-species stats, Hillmovers
    o.v = 3;
    for (const a of o.animals) Object.assign(a, { x: a.x + 0.5, y: a.y + 0.5, vx: 0, vy: 0, herd: null, path: null, go: null });
    o.herds = [];
    const old = (y) => (y.pop ? y : {
      plantsMin: y.plantsMin ?? 1, plantsMax: y.plantsMax ?? 0,
      pop: { reedback: [y.popMin ?? 0, y.popMax ?? 0], hillmover: [0, 0] },
      births: { reedback: y.births ?? 0, hillmover: 0 }, clutches: { reedback: y.clutches ?? 0, hillmover: 0 },
      deaths: { reedback: y.deaths ?? {}, hillmover: {} },
      ...(y.year !== undefined ? { year: y.year, popEnd: { reedback: y.popEnd ?? 0, hillmover: 0 } } : {}),
    });
    if (o.stats && Array.isArray(o.stats.perYear)) o.stats.perYear = o.stats.perYear.map(old);
    if (o.stats) o.stats.cur = o.stats.cur ? old(o.stats.cur) : freshYear();
    // the Hillmovers arrive (and, from a v1 save, everyone)
    const arrive = Object.keys(rules.species).filter((sp) => fromV1 || (sp === 'hillmover' && !o.animals.some((a) => a.sp === sp)));
    if (arrive.length) {
      const keep = o.animals;
      o.animals = [];
      spawnFounders(o, { ...rules, species: Object.fromEntries(arrive.map((sp) => [sp, rules.species[sp]])) });
      o.animals = keep.concat(o.animals);
    }
    joinHerds(o, rules);
  }
  if (o.v === 3 && Array.isArray(o.animals) && Array.isArray(o.herds)) {
    // v4: the meat eaters arrive; carcasses; hunting state on animals and herds
    o.v = 4;
    for (const a of o.animals) Object.assign(a, { prey: a.prey ?? null, rest: a.rest ?? 0 });
    for (const h of o.herds) Object.assign(h, { prey: h.prey ?? null, food: h.food ?? null, rest: h.rest ?? 0 });
    if (!Array.isArray(o.carcasses)) o.carcasses = [];
    if (o.stats && Array.isArray(o.stats.perYear)) o.stats.perYear.forEach(fillYear);
    if (o.stats && o.stats.cur) fillYear(o.stats.cur);
    const arrive = Object.keys(rules.species).filter((sp) => rules.species[sp].eats === 'meat' && !o.animals.some((a) => a.sp === sp));
    if (arrive.length) {
      const keep = o.animals;
      o.animals = [];
      spawnFounders(o, { ...rules, species: Object.fromEntries(arrive.map((sp) => [sp, rules.species[sp]])) });
      o.animals = keep.concat(o.animals);
    }
  }
  if (o.v === 4 && Array.isArray(o.animals) && Array.isArray(o.nests)) {
    // v5: lineages, and nests that carry both parents' genomes
    o.v = 5;
    const byId = new Map(o.animals.map((a) => [a.id, a]));
    for (const a of [...o.animals].sort((p, q) => p.id - q.id)) {
      if (a.line !== undefined) continue;
      const m = a.mother !== null ? byId.get(a.mother) : null;
      a.line = m && m.line !== undefined ? m.line : a.id;
    }
    for (const n of o.nests) {
      const m = byId.get(n.mother), f = byId.get(n.father), base = rules.genes.base[n.sp];
      n.line ??= m ? m.line : n.mother;
      n.mg ??= { ...(m ? m.genes : base) };
      n.fg ??= { ...(f ? f.genes : base) };
    }
  }
  if (o.v === 5 && o.time && o.world && o.stats && Array.isArray(o.stats.perYear)) {
    // v6: climate, the Mudgar, and the strata (earlier years get plain layers with nothing in them)
    o.v = 6;
    o.fish ??= rules.fish.start;
    o.climate ??= { rain: 1, flood: -1, erupt: -1 };
    o.world.buried ??= {};
    if (!Array.isArray(o.strata) || !o.strata.length)
      o.strata = Array.from({ length: o.time.year + 1 }, (_, y) => ({ year: y, type: 'wet', th: rules.fossil.thick.wet, fossils: [] }));
  }
  if (o.v === 6) {
    // v7: chronicle records kept between years, and the notebook's own page for the tagged dead
    o.v = 7;
    o.records ??= freshRecords();
    if (o.notebook && typeof o.notebook === 'object') o.notebook.dead ??= {};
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
    const ids = new Set(), D = rules.time.daysPerYear, herdIds = new Set();
    for (const [n, h] of s.herds.entries()) {
      if (!isObj(h) || !isInt(h.id, 1, s.nextId - 1) || herdIds.has(h.id)) { e.push(`herds[${n}].id invalid`); continue; }
      herdIds.add(h.id); ids.add(h.id);
      if (!isSpecies(h.sp) || !['graze', 'travel', 'drink', 'hunt', 'feed', 'rest'].includes(h.mode) || !Array.isArray(h.path)
        || !h.path.every((c) => isInt(c, 0, s.world.w * s.world.h - 1))) e.push(`herds[${n}] fields invalid`);
      if ((h.prey !== null && !isInt(h.prey, 1, s.nextId - 1)) || (h.food !== null && !isInt(h.food, 1, s.nextId - 1)) || !isInt(h.rest, 0, 1000))
        e.push(`herds[${n}] hunting fields invalid`);
    }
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
      const flies = rules.species[a.sp] && rules.species[a.sp].flies;
      if (typeof a.x !== 'number' || typeof a.y !== 'number' || !(a.x >= 0 && a.x < s.world.w && a.y >= 0 && a.y < s.world.h)
        || (flies ? s.world.kind[Math.floor(a.y) * s.world.w + Math.floor(a.x)] === K.LAVA : !passable(s.world, Math.floor(a.y) * s.world.w + Math.floor(a.x))))
        e.push(`${at} stands off the land`);
      if ((a.prey !== null && !isInt(a.prey, 1, s.nextId - 1)) || !isInt(a.rest, 0, 1000)) e.push(`${at} hunting fields invalid`);
      if (typeof a.vx !== 'number' || typeof a.vy !== 'number' || !Number.isFinite(a.vx + a.vy)) e.push(`${at} velocity invalid`);
      if (a.herd !== null && !herdIds.has(a.herd)) e.push(`${at}.herd unknown`);
      if (a.herd !== null && rules.species[a.sp] && !rules.species[a.sp].herd) e.push(`${at} is solitary but in a herd`);
      if (a.path !== null && (!Array.isArray(a.path) || !a.path.every((c) => isInt(c, 0, s.world.w * s.world.h - 1)))) e.push(`${at}.path invalid`);
      if (typeof a.energy !== 'number' || !(a.energy >= 0 && a.energy <= 1)) e.push(`${at}.energy invalid`);
      if (typeof a.thirst !== 'number' || !(a.thirst >= 0 && a.thirst <= 1)) e.push(`${at}.thirst invalid`);
      if (!validGenes(a.genes, rules)) e.push(`${at}.genes invalid`);
      if (!isInt(a.line, 1, s.nextId - 1)) e.push(`${at}.line invalid`);
      if (!Number.isInteger(a.clutchYear) || (a.fx !== 1 && a.fx !== -1)) e.push(`${at} fields invalid`);
      if (e.length > 20) break;
    }
    for (const [n, c] of s.carcasses.entries()) {
      const at = `carcasses[${n}]`;
      if (!isObj(c) || !isInt(c.id, 1, s.nextId - 1) || ids.has(c.id)) { e.push(`${at}.id invalid`); continue; }
      ids.add(c.id);
      if (!(isSpecies(c.sp) || c.sp === 'mudgar') || !inMap(c.x, c.y) || typeof c.kg !== 'number' || !(c.kg >= 0 && c.kg <= 100) || !Number.isInteger(c.died) || typeof c.cause !== 'string')
        e.push(`${at} fields invalid`);
    }
    for (const [n, x] of s.nests.entries()) {
      const at = `nests[${n}]`;
      if (!isObj(x) || !isInt(x.id, 1, s.nextId - 1) || ids.has(x.id)) { e.push(`${at}.id invalid`); continue; }
      ids.add(x.id);
      if (!isSpecies(x.sp) || !inMap(x.x, x.y) || !isInt(x.eggs, 0, 99) || !Number.isInteger(x.laid) || !isInt(x.mother, 1, s.nextId - 1))
        e.push(`${at} fields invalid`);
      if (!isInt(x.line, 1, s.nextId - 1) || !validGenes(x.mg, rules) || !validGenes(x.fg, rules)) e.push(`${at} genomes invalid`);
    }
  }
  if (!e.length) {
    // the record: one layer per year so far, in order, the last one this year's
    if (s.strata.length !== s.time.year + 1) e.push(`strata has ${s.strata.length} layers for ${s.time.year + 1} years`);
    let bad = 0;
    for (const [n, L] of s.strata.entries()) {
      if (bad > 3) break;
      if (!isObj(L) || L.year !== n || !LAYER_TYPES.includes(L.type) || !isInt(L.th, 1, 50) || !Array.isArray(L.fossils)) { e.push(`strata[${n}] invalid`); bad++; continue; }
      for (const f of L.fossils)
        if (!isObj(f) || !(isSpecies(f.sp) || f.sp === 'mudgar') || !PARTS.includes(f.part) || !isInt(f.x, 0, s.world.w - 1) || !isInt(f.id, 0, s.nextId - 1)) { e.push(`strata[${n}] has a bad fossil`); bad++; break; }
    }
    const c = s.climate;
    if (!isObj(c) || typeof c.rain !== 'number' || !(c.rain > 0 && c.rain < 5) || !isInt(c.flood, -1, rules.time.daysPerYear - 1) || !isInt(c.erupt, -1, rules.time.daysPerYear - 1))
      e.push('climate invalid');
    if (typeof s.fish !== 'number' || !(s.fish >= 0 && s.fish <= rules.fish.cap + 1)) e.push('fish invalid');
    const b = s.world.buried;
    if (b !== undefined && (!isObj(b) || Object.entries(b).some(([i, k]) => !isInt(+i, 0, s.world.w * s.world.h - 1) || !isInt(k, 0, KINDS.length - 1))))
      e.push('world.buried invalid');
  }
  if (!isObj(s.stats) || !Array.isArray(s.stats.perYear)) e.push('stats.perYear missing');
  const nb = s.notebook;
  if (!isObj(nb) || !Array.isArray(nb.tagged) || !isObj(nb.dead)) e.push('notebook missing');
  else {
    if (!nb.tagged.every((id) => isInt(id, 1, Number.MAX_SAFE_INTEGER)) || nb.tagged.length > 12) e.push('notebook.tagged invalid');
    if (nb.dig !== null && (!isObj(nb.dig) || !isInt(nb.dig.x, 0, 511) || !isInt(nb.dig.year, 0, 1e7))) e.push('notebook.dig invalid');
    for (const [id, d] of Object.entries(nb.dead))
      if (!isInt(+id, 1, Number.MAX_SAFE_INTEGER) || !isObj(d) || !isSpecies(d.sp) || typeof d.cause !== 'string' || !isInt(d.year, 0, 1e7) || typeof d.fossil !== 'boolean' || !validGenes(d.genes, rules)) { e.push('notebook.dead invalid'); break; }
  }
  if (!isObj(s.records) || !isObj(s.records.elder) || !isObj(s.records.lines) || !isObj(s.records.trait)) e.push('records missing');
  if (Array.isArray(s.chronicle))
    for (const c of s.chronicle)
      if (!isObj(c) || !CHRONICLE_KINDS.includes(c.kind) || !isInt(c.year, 0, 1e7) || !isInt(c.day, 0, rules.time.daysPerYear - 1)) { e.push('chronicle has a bad entry'); break; }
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
