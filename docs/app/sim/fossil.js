// The record. Every year lays down one layer; deaths near mud and water, in
// floods and under ash, become fossils in it. Fossils hold ids and numbers
// only: what died, which part is left, and where across the valley (x).

import { RULES } from './rules.js';
import { next } from './rng.js';
import { K } from './world.js';
import { besideWater } from './derived.js';
import { obituary } from './chronicle.js';

const D = (rules) => rules.time.daysPerYear;

/** The layer being laid down this year. */
export const layerNow = (state) => state.strata[state.strata.length - 1];

/** Start this year's layer. */
export function openLayer(state, type, rules = RULES) {
  state.strata.push({ year: state.time.year, type, th: rules.fossil.thick[type], fossils: [] });
}

/** A cell's ground for preservation: 'wet' on mud, water or the bank, else 'dry'. */
export function groundOf(world, x, y) {
  const i = y * world.w + x, k = world.kind[i];
  return k === K.MUD || k === K.WATER || besideWater(world, i) ? 'wet' : 'dry';
}

const clampX = (state, x) => Math.min(state.world.w - 1, Math.max(0, Math.floor(x)));

/** Put a fossil in this year's layer. */
export function addFossil(state, f) {
  layerNow(state).fossils.push({ sp: f.sp, id: f.id, part: f.part, x: clampX(state, f.x) });
}

/** Whole or young skeleton, by age. */
export function partOf(a, state, rules = RULES) {
  const R = rules.species[a.sp];
  const age = state.time.year * D(rules) + state.time.day - a.born;
  return R && age < R.matureYears * D(rules) ? 'juv' : 'skel';
}

/**
 * Roll for one death. Every death passes here once. `how` overrides where
 * it happened ('drowned', 'flood', 'ash'). Returns true if it fossilized whole.
 */
export function buryDeath(state, a, how = null, rules = RULES, cause = how) {
  const F = rules.fossil;
  const x = clampX(state, a.x), y = Math.min(state.world.h - 1, Math.max(0, Math.floor(a.y)));
  const p = how ? F[how] : F[groundOf(state.world, x, y)];
  const fos = next(state.rng) < p;
  if (fos) addFossil(state, { sp: a.sp, id: a.id, part: partOf(a, state, rules), x });
  obituary(state, a, cause, fos);
  return fos;
}

/** A body that rotted or was eaten away: sometimes its last bones stay. */
export function buryScraps(state, c, rules = RULES) {
  if (c.fos) return;
  const p = rules.fossil.frag * (groundOf(state.world, c.x, c.y) === 'wet' ? 1 : 0.2);
  if (next(state.rng) < p) addFossil(state, { sp: c.sp, id: c.id, part: c.sp === 'mudgar' ? 'fish' : 'frag', x: c.x });
}

/** A body buried whole by a flood or ash (it leaves the food supply). */
export function buryBody(state, c, how, rules = RULES) {
  if (!c.fos && next(state.rng) < rules.fossil[how])
    addFossil(state, { sp: c.sp, id: c.id, part: c.sp === 'mudgar' ? 'fish' : c.kg > 1 ? 'skel' : 'frag', x: c.x });
}

/** A lost clutch. */
export function buryNest(state, n, rules = RULES) {
  if (next(state.rng) < rules.fossil.eggs) addFossil(state, { sp: n.sp, id: n.id, part: 'eggs', x: n.x });
}

/** Fossil counts by part, over layers [from, to). */
export function fossilCounts(state, from = 0, to = Infinity) {
  const n = { total: 0 };
  for (const L of state.strata) {
    if (L.year < from || L.year >= to) continue;
    for (const f of L.fossils) { n.total++; n[f.part] = (n[f.part] || 0) + 1; }
  }
  return n;
}
