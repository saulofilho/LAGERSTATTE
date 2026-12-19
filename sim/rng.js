// Seeded randomness. Two kinds:
//  - a stateful PRNG (sfc32) whose 4-word state lives in the sim state, so a
//    save continues the same future;
//  - pure hashes and value noise, for anything that should depend only on
//    position and seed (terrain, per-cell variation).
// Nothing here touches Math.random or the clock.

/** Expand a 32-bit seed into a 4-word sfc32 state (splitmix32). */
export function seedRng(seed) {
  let s = seed >>> 0;
  const out = [];
  for (let i = 0; i < 4; i++) {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    z ^= z >>> 16;
    out.push(z >>> 0);
  }
  if (out.every((v) => v === 0)) out[0] = 1;
  return out;
}

/** Next float in [0, 1). Mutates the 4-word array `r` in place. */
export function next(r) {
  let a = r[0] >>> 0, b = r[1] >>> 0, c = r[2] >>> 0, d = r[3] >>> 0;
  let t = (a + b) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  d = (d + 1) | 0;
  t = (t + d) | 0;
  c = (c + t) | 0;
  r[0] = a >>> 0; r[1] = b >>> 0; r[2] = c >>> 0; r[3] = d >>> 0;
  return (t >>> 0) / 4294967296;
}

export const range = (r, lo, hi) => lo + (hi - lo) * next(r);
export const int = (r, n) => Math.floor(next(r) * n);
export const chance = (r, p) => next(r) < p;

/** Pure hash of three integers to [0, 1). */
export function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1). */
export function noise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Three octaves of value noise. */
export function fbm(x, y, s) {
  return noise(x, y, s) * 0.6 + noise(x * 2, y * 2, s + 1) * 0.28 + noise(x * 4, y * 4, s + 2) * 0.12;
}

/** Round to 3 decimals: keeps saves short and values exact across JSON. */
export const r3 = (v) => Math.round(v * 1000) / 1000;
