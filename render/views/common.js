// Shared parts of the extra views (diorama, side cut, engraving, trails,
// survey, characters). Every view draws on the 512 x 320 valley canvas and
// reads the state, never writes it.
//
// A view is { draw(g, state, theme, opts) -> night level, cellAt(px, py),
// where(id), nearest(state, px, py, r) }, the same shape the map has.

import { K, capOf } from '../../sim/world.js';
import { fbm, hash } from '../../sim/rng.js';
import { RULES } from '../../sim/rules.js';
import { isAdult } from '../../sim/animals.js';
import { hexRGB } from '../palette.js';
import { BAYER } from '../tiles.js';
import { SPRITES, sprite } from '../creatures.js';
import { shown } from '../strata.js';

export const VW = 512, VH = 320;
export const HUNTER = { sickleclaw: true, ironjaw: true };
export { K, BAYER, SPRITES, sprite, hash, isAdult };

/** Biomass as a share of the cell's cap, 0..1. */
export function fracOf(world, i) {
  const cap = capOf(world.kind[i], world.fert[i]);
  return cap > 0 ? Math.min(1, world.biomass[i] / cap) : 0;
}

/**
 * Height of the land, per cell, in 0..1 and up: the same noise the terrain
 * was made from, the cone on top, the river bed and mud cut down. Cached per
 * seed; the ground never moves.
 */
const reliefs = new Map();
export function relief(state) {
  const w = state.world, key = `${state.seed}|${w.w}x${w.h}`;
  if (reliefs.has(key)) return reliefs.get(key);
  const s = state.seed | 0, R = RULES.world, out = new Float32Array(w.w * w.h);
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
    const i = y * w.w + x, k = w.kind[i];
    const dv = Math.hypot(x - w.vx, (y - w.vy) * 1.25), reach = R.volcanoSlope + 4;
    const cone = dv < reach ? Math.pow(1 - dv / reach, 1.3) * 1.7 : 0;
    const e = fbm(x * 0.1, y * 0.1, s * 31 + 3);
    let v = 0.6 * e + cone;
    if (k === K.WATER) v = 0.12;
    else if (k === K.MUD) v = Math.min(v, 0.2);
    else if (k === K.LAVA && dv < R.volcanoCrater) v = cone - 0.12;   // the crater dips
    out[i] = v;
  }
  if (reliefs.size > 4) reliefs.clear();
  reliefs.set(key, out);
  return out;
}

/** The layers under the ground, newest first, each `scale` of its strata-view thickness. */
export function layerStack(state, scale = 1, max = 400) {
  const rows = []; let d = 0;
  for (let n = state.strata.length - 1; n >= 0 && d < max; n--) {
    const L = state.strata[n], t = Math.max(1, Math.round(shown(L, state.time.year - L.year) * scale));
    rows.push({ L, d, t }); d += t;
  }
  return rows;
}

/** Ink for a pixel of a layer of this type, `r` rows into it. */
export function layerInk(type, x, y, r) {
  const b = BAYER[y & 3][x & 3];
  return type === 'dry' ? b < (r ? 3 : 7) : type === 'wet' ? b < (r ? 7 : 11) : type === 'flood' ? (r % 2 ? b < 2 : b < 13) : r === 0 || b < 1;
}

/** Animals glide between the sim's hourly positions; kept in cell units. */
export function createGlide() {
  const at = new Map();
  return {
    update(state) {
      const seen = new Set();
      for (const a of state.animals) {
        seen.add(a.id);
        let p = at.get(a.id);
        if (!p || Math.hypot(a.x - p.x, a.y - p.y) > 5) { p = { x: a.x, y: a.y, fly: a.sp === 'ashwing' }; at.set(a.id, p); }
        p.x += (a.x - p.x) * 0.15; p.y += (a.y - p.y) * 0.15;
      }
      for (const id of at.keys()) if (!seen.has(id)) at.delete(id);
    },
    get: (id) => at.get(id),
  };
}

export const spriteOf = (a, time) => (isAdult(a, time) ? SPRITES[a.sp] : SPRITES[a.sp + 'Young']);

/** Night: a Bayer screen in the night colour, cached per theme and level. */
const overlays = new Map();
export function nightOverlay(theme, lv, w = VW, h = VH, cover = [0, 3, 6, 8, 10]) {
  const k = `${theme.id}|${lv}|${w}x${h}`;
  if (overlays.has(k)) return overlays.get(k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cg = c.getContext('2d'), id = cg.createImageData(w, h), d = id.data, n = hexRGB(theme.night);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (BAYER[y & 3][x & 3] < cover[lv]) {
    const i = (y * w + x) * 4;
    d[i] = n[0]; d[i + 1] = n[1]; d[i + 2] = n[2]; d[i + 3] = 255;
  }
  cg.putImageData(id, 0, 0);
  overlays.set(k, c);
  return c;
}

/** Night on the drawn pixels only, so the empty case around a view stays lit. */
export function maskedNight(theme, lv, mask, w = VW, h = VH, cover = [0, 3, 6, 8, 10]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cg = c.getContext('2d'), id = cg.createImageData(w, h), d = id.data, n = hexRGB(theme.night);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = y * w + x;
    // a pixel or two of grace around the drawn shape keeps sprites on the edge dark too
    if (!(mask[j] || (y > 4 && mask[j - 4 * w])) || BAYER[y & 3][x & 3] >= cover[lv]) continue;
    d[j * 4] = n[0]; d[j * 4 + 1] = n[1]; d[j * 4 + 2] = n[2]; d[j * 4 + 3] = 255;
  }
  cg.putImageData(id, 0, 0);
  return c;
}

/** Corner brackets around tagged animals, as on the map; the selected one blinks. */
export function drawTags(g, theme, tagged, selected, frame, where) {
  g.fillStyle = theme.mark;
  for (const id of tagged) {
    const p = where(id);
    if (!p || (id === selected && (frame >> 4) % 4 === 3)) continue;
    const x0 = Math.round(p.x) - 7, y0 = Math.round(p.y) - 10, x1 = x0 + 13, y1 = y0 + 12;
    for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
      g.fillRect(dx > 0 ? x : x - 2, y, 3, 1);
      g.fillRect(x, dy > 0 ? y : y - 2, 1, 3);
    }
  }
}

/** Nearest drawn animal to (px, py) within r, using a view's `where`. */
export function nearestBy(state, where, px, py, r = 10) {
  let best = null, bd = r;
  for (const a of state.animals) {
    const p = where(a.id);
    if (!p) continue;
    const d = Math.hypot(p.x - px, p.y - 3 - py);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

/** A pixel buffer for building a view's still parts, written as 32-bit colours. */
export function pixels(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cg = c.getContext('2d'), id = cg.createImageData(w, h), px = new Uint32Array(id.data.buffer), mask = new Uint8Array(w * h);
  return {
    canvas: c, px, w, h, mask,
    fill(col) { px.fill(col); },
    /** Set a pixel; it also joins the mask of drawn pixels (night falls only there). */
    set(x, y, col) { if (x >= 0 && y >= 0 && x < w && y < h) { px[y * w + x] = col; mask[y * w + x] = 1; } },
    flush() { cg.putImageData(id, 0, 0); return c; },
  };
}
/** A theme colour as the 32-bit little-endian value ImageData wants. */
export function u32(hex) {
  const [r, g, b] = hexRGB(hex);
  return (255 << 24 | b << 16 | g << 8 | r) >>> 0;
}

/** Fish glints: a moving pixel for every ten Mudgar, at points the view supplies. */
export function fishGlints(g, state, theme, frame, waterPoints) {
  if (!waterPoints.length) return;
  const n = Math.round(state.fish / 10), f = frame >> 5;
  g.fillStyle = theme.bone;
  for (let k = 0; k < n; k++) {
    const [x, y] = waterPoints[Math.floor(hash(k, f + (k % 7), 91) * waterPoints.length)];
    g.fillRect(x + Math.floor(hash(k, f, 92) * 3) - 1, y, 2, 1);
  }
}
