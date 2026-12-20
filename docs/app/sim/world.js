// The valley: terrain kinds, fertility and biomass per cell.
// Terrain is a pure function of the seed.

import { RULES } from './rules.js';
import { hash, fbm, r3 } from './rng.js';

export const KINDS = Object.freeze(['ground', 'fern', 'conifer', 'mud', 'rock', 'ash', 'water', 'slope', 'lava']);
export const K = Object.freeze(Object.fromEntries(KINDS.map((k, i) => [k.toUpperCase(), i])));

/** Kinds an animal can stand on (used from Phase 2). */
export const WALKABLE = Object.freeze(KINDS.map((k) => k !== 'lava' && k !== 'slope'));

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  let t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** The river's centre line: x as a function of y. */
export function riverLine(seed, rules = RULES) {
  const { w } = rules.world;
  const s = seed | 0;
  const x0 = w * (0.22 + 0.2 * hash(s, 3, 101));
  const phase = hash(s, 4, 101) * Math.PI * 2;
  const drift = -0.15 + 0.5 * hash(s, 5, 101);
  return (y) => x0 + Math.sin(y * 0.2 + phase) * 5 + (fbm(0.5, y * 0.13, s * 31 + 7) - 0.5) * 8 + y * drift;
}

/** Fertility-scaled plant cap for a cell. */
export function capOf(kind, fert, rules = RULES) {
  const P = rules.plants;
  return r3(P.cap[KINDS[kind]] * (P.capFloor + (1 - P.capFloor) * fert));
}

export function createWorld(seed, rules = RULES) {
  const R = rules.world, F = rules.fertility;
  const { w, h } = R;
  const s = seed | 0;
  const vx = Math.round(w * (0.68 + 0.2 * hash(s, 1, 101)));
  const vy = Math.round(h * (0.12 + 0.18 * hash(s, 2, 101)));
  const ang = Math.PI * (0.55 + 0.3 * hash(s, 6, 101));          // down and to the left
  const lx0 = vx + Math.cos(ang) * 1.5, ly0 = vy + Math.sin(ang) * 1.5;
  const lx1 = vx + Math.cos(ang) * R.lavaFlowLength, ly1 = vy + Math.sin(ang) * R.lavaFlowLength;
  const river = riverLine(seed, rules);

  const kind = new Array(w * h), fert = new Array(w * h), biomass = new Array(w * h);
  for (let y = 0; y < h; y++) {
    const rx = river(y);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const dv = Math.hypot(x - vx, (y - vy) * 1.25);
      const dr = Math.abs(x - rx);
      const e = fbm(x * 0.1, y * 0.1, s * 31 + 3);
      const m = fbm(x * 0.13, y * 0.13, s * 31 + 11);
      const dl = segDist(x, y, lx0, ly0, lx1, ly1);
      let k = K.GROUND;
      if (dv < R.volcanoCrater || dl < 0.7) k = K.LAVA;
      else if (dv < R.volcanoSlope) k = K.SLOPE;
      else if ((dv < R.ashRing && hash(x, y, s * 31 + 5) < 0.8) || dl < 2.1) k = K.ASH;
      else if (dr < R.riverHalfWidth) k = K.WATER;
      else if (dr < R.mudBank) k = K.MUD;
      else if (e > 0.63) k = K.ROCK;
      else if (m > 0.62) k = K.CONIFER;
      else if ((m > 0.42 && dr < 11) || m > 0.5) k = K.FERN;
      kind[i] = k;
      const near = Math.max(0, 1 - dr / F.riverReach);
      const base = F[KINDS[k]];
      fert[i] = base === 0 ? 0 : r3(Math.min(1, base + F.riverBonus * near));
      biomass[i] = r3(capOf(k, fert[i], rules) * (0.5 + 0.5 * hash(x, y, s * 31 + 13)));
    }
  }
  return { w, h, vx, vy, kind, fert, biomass };
}
