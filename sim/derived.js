// Values derived from the world that change rarely: plant caps per cell and
// distance fields (to water, to mud). They are cached outside the state, so
// the state stays plain JSON. Anything that changes a cell's kind or
// fertility must call invalidate(world).

import { RULES } from './rules.js';
import { K, capOf } from './world.js';

const cache = new WeakMap();
function entry(world) {
  let e = cache.get(world);
  if (!e) { e = {}; cache.set(world, e); }
  return e;
}

export function invalidate(world) { cache.delete(world); }

/** Change one cell's fertility and keep the cached caps right (no full rebuild). */
export function setFert(world, i, f, rules = RULES) {
  world.fert[i] = f;
  const e = cache.get(world);
  if (e && e.caps) e.caps[i] = capOf(world.kind[i], f, e.capsRules || rules);
}

export function caps(world, rules = RULES) {
  const e = entry(world);
  if (!e.caps || e.capsRules !== rules) {
    e.caps = world.kind.map((k, i) => capOf(k, world.fert[i], rules));
    e.capsRules = rules;
  }
  return e.caps;
}

/** Dry land: where animals rest, nest and graze. */
export function walkable(world, i) {
  const k = world.kind[i];
  return k !== K.LAVA && k !== K.SLOPE && k !== K.WATER;
}

/** Where an animal can be at all: land or wading in the river. */
export function passable(world, i) {
  const k = world.kind[i];
  return k !== K.LAVA && k !== K.SLOPE;
}

/** The next cell down a distance field (toward its sources), or i itself. */
export function downhill(world, i, f) {
  let best = i, bd = f[i] < 0 ? 1e9 : f[i];
  eachNeighbour(world, i, (j) => { if (f[j] >= 0 && f[j] < bd) { bd = f[j]; best = j; } });
  return best;
}

/** The whole walk down a field from i, at most `max` cells. */
export function downhillPath(world, i, f, max = 80) {
  const out = [];
  for (let n = 0; n < max; n++) {
    const j = downhill(world, i, f);
    if (j === i) break;
    out.push(j);
    i = j;
  }
  return out;
}

/** Calls fn(j) for each in-bounds neighbour of cell i (8-neighbourhood), in a fixed order. */
export function eachNeighbour(world, i, fn) {
  const { w, h } = world, x = i % w, y = (i / w) | 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < w && ny < h) fn(ny * w + nx);
  }
}

export function besideWater(world, i) {
  let yes = false;
  eachNeighbour(world, i, (j) => { if (world.kind[j] === K.WATER) yes = true; });
  return yes;
}

/**
 * Walking distance (in steps) from every walkable cell to the nearest
 * 'water' (a cell beside the river) or 'mud' cell. -1 = unreachable.
 */
export function field(world, name) {
  const e = entry(world), key = 'f_' + name;
  if (e[key]) return e[key];
  const n = world.w * world.h, d = new Int32Array(n).fill(-1), q = new Int32Array(n);
  let qh = 0, qt = 0;
  for (let i = 0; i < n; i++) {
    if (!walkable(world, i)) continue;
    const src = name === 'water' ? besideWater(world, i) : world.kind[i] === K.MUD;
    if (src) { d[i] = 0; q[qt++] = i; }
  }
  while (qh < qt) {
    const i = q[qh++];
    eachNeighbour(world, i, (j) => {
      if (d[j] < 0 && walkable(world, j)) { d[j] = d[i] + 1; q[qt++] = j; }
    });
  }
  return (e[key] = d);
}

/** Label of the connected patch of dry land each cell belongs to (-1 = not land). Rivers split patches. */
export function components(world) {
  const e = entry(world);
  if (e.comp) return e.comp;
  const n = world.w * world.h, c = new Int32Array(n).fill(-1), q = new Int32Array(n);
  let label = 0;
  for (let s = 0; s < n; s++) {
    if (c[s] >= 0 || !walkable(world, s)) continue;
    let qh = 0, qt = 0;
    c[s] = label; q[qt++] = s;
    while (qh < qt) {
      const i = q[qh++];
      eachNeighbour(world, i, (j) => { if (c[j] < 0 && walkable(world, j)) { c[j] = label; q[qt++] = j; } });
    }
    label++;
  }
  return (e.comp = c);
}

/** The nearest cell (by rings) within `radius` of i that passes `ok`, or -1. */
export function nearestCell(world, i, ok, radius) {
  const { w, h } = world, x = i % w, y = (i / w) | 0;
  for (let r = 0; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (ok(j)) return j;
    }
  }
  return -1;
}
