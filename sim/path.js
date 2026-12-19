// A* on the cell grid, 8 directions. Integer costs (10 straight, 14
// diagonal) times a terrain multiplier, so results are exact and repeatable.
// Ties are broken by insertion order, never by chance.

import { RULES } from './rules.js';
import { K } from './world.js';

/** Cost multiplier for entering a cell; 0 = impassable. */
export function stepCost(world, i, rules = RULES) {
  const k = world.kind[i];
  if (k === K.LAVA || k === K.SLOPE) return 0;
  if (k === K.WATER) return rules.river.costMul;
  return 1;
}

// A small binary min-heap of [f, order, cell].
function push(h, item) {
  h.push(item);
  let i = h.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (less(h[p], h[i])) break;
    [h[p], h[i]] = [h[i], h[p]];
    i = p;
  }
}
function pop(h) {
  const top = h[0], last = h.pop();
  if (h.length) {
    h[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < h.length && less(h[l], h[m])) m = l;
      if (r < h.length && less(h[r], h[m])) m = r;
      if (m === i) break;
      [h[m], h[i]] = [h[i], h[m]];
      i = m;
    }
  }
  return top;
}
const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

/**
 * Shortest path from cell `from` to cell `to`. Returns the cells to walk
 * through, ending with `to` and not including `from`; [] if already there;
 * null if there is no way, or the search gives up after `maxNodes`.
 */
export function astar(world, from, to, rules = RULES, maxNodes = 4000) {
  if (from === to) return [];
  if (!stepCost(world, to, rules)) return null;
  const { w, h } = world, n = w * h;
  const g = new Float64Array(n).fill(Infinity), came = new Int32Array(n).fill(-1), closed = new Uint8Array(n);
  const tx = to % w, ty = (to / w) | 0;
  const heur = (i) => {
    const dx = Math.abs((i % w) - tx), dy = Math.abs(((i / w) | 0) - ty);
    return 10 * Math.max(dx, dy) + 4 * Math.min(dx, dy);
  };
  const open = [];
  let order = 0, expanded = 0;
  g[from] = 0;
  push(open, [heur(from), order++, from]);
  while (open.length) {
    const [, , i] = pop(open);
    if (closed[i]) continue;
    if (i === to) break;
    closed[i] = 1;
    if (++expanded > maxNodes) return null;
    const x = i % w, y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (closed[j]) continue;
      const m = stepCost(world, j, rules);
      if (!m) continue;
      // no cutting corners past impassable cells
      if (dx && dy && (!stepCost(world, y * w + nx, rules) || !stepCost(world, ny * w + x, rules))) continue;
      const ng = g[i] + (dx && dy ? 14 : 10) * m;
      if (ng < g[j]) {
        g[j] = ng;
        came[j] = i;
        push(open, [ng + heur(j), order++, j]);
      }
    }
  }
  if (came[to] < 0) return null;
  const path = [];
  for (let c = to; c !== from; c = came[c]) path.push(c);
  return path.reverse();
}

/** Total cost of walking a path from `from` (for tests and choices). */
export function pathCost(world, from, path, rules = RULES) {
  let c = 0, prev = from;
  for (const j of path) {
    const diag = (prev % world.w) !== (j % world.w) && ((prev / world.w) | 0) !== ((j / world.w) | 0);
    c += (diag ? 14 : 10) * stepCost(world, j, rules);
    prev = j;
  }
  return c;
}
