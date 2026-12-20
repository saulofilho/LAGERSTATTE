// The valley view. Reads state, never writes it.
// Terrain is two colours. Plants thin out as biomass drops, so grazing and the
// dry season show on the map. Night comes in five Bayer dither steps; lava and
// eyes are drawn on top of the dark.

import { K, capOf } from '../sim/world.js';
import { hash } from '../sim/rng.js';
import { hexRGB } from './palette.js';
import { TILE, BAYER } from './tiles.js';
import { createCreatures } from './creatures.js';

export { TILE, BAYER };
export const NIGHT_COVER = [0, 3, 6, 8, 10];   // of 16, per night level

/** Night level 0 (day) .. 4 (deep night) for an hour of the clock. */
export function nightLevel(hour) {
  const h = Math.floor(hour) % 24;
  if (h >= 8 && h <= 16) return 0;
  if (h === 7 || h === 17) return 1;
  if (h === 6 || h === 18) return 2;
  if (h === 5 || h === 19) return 3;
  return 4;
}

const PT = {
  fern: ['........', '..#..#..', '.#.#.#..', '#..#..#.', '..#.#...', '...#....', '...#....', '........'],
  conifer: ['...#....', '..###...', '...#....', '.#####..', '..###...', '#######.', '...#....', '..###...'],
  rock: ['..####..', '.#....#.', '#......#', '#.....##', '##...#.#', '.##.##..', '..###...', '........'],
};
const mod = (a, n) => ((a % n) + n) % n;

/** Is pixel (px, py) of tile (tx, ty) ink? `frac` is biomass / cap, 0..1. */
function landInk(world, k, frac, tx, ty, px, py, phase) {
  const h = hash(tx, ty, 1), gx = tx * TILE + px, gy = ty * TILE + py;
  switch (k) {
    case K.GROUND: return hash(gx, gy, 9) < 0.008 + 0.05 * frac;
    case K.FERN: {
      const ox = (h * 3 | 0) - 1, oy = hash(tx, ty, 2) * 2 | 0;
      return PT.fern[mod(py - oy, 8)][mod(px - ox, 8)] === '#' && hash(gx, gy, 3) < 0.15 + 0.95 * frac;
    }
    case K.CONIFER: {
      const ox = h * 3 | 0;
      return PT.conifer[py][mod(px - ox, 8)] === '#' && (px === mod(3 + ox, 8) || hash(gx, gy, 3) < 0.4 + 0.7 * frac);
    }
    case K.MUD: return (py % 4 === 2 && mod(px + tx * 3 + ty, 6) < 4) || hash(gx, gy, 4) < 0.02 + 0.06 * frac;
    case K.ROCK: return h < 0.5 ? PT.rock[py][px] === '#' : PT.rock[(py + 4) % 8][(px + 4) % 8] === '#';
    case K.ASH: return BAYER[py & 3][px & 3] === 0 || hash(gx, gy, 6) < 0.05;
    case K.SLOPE: return mod(gx > world.vx * TILE ? gx - gy : gx + gy, 3) === 0 || BAYER[py & 3][px & 3] < 3;
    case K.WATER: return !(gy % 4 === 1 && mod(gx + phase + ty * 3, 11) < 3) && !(gy % 4 === 3 && mod(gx - phase + 5, 13) < 2);
    case K.LAVA: return true;
  }
  return false;
}

/** Plants view: each cell is a flat dither of its biomass share. */
function plantsInk(world, k, frac, tx, ty, px, py, phase) {
  if (k === K.WATER || k === K.LAVA || k === K.SLOPE) return landInk(world, k, frac, tx, ty, px, py, phase);
  if (px === 0 || py === 0) return false;
  return BAYER[py & 3][px & 3] < Math.round(frac * 16);
}

export function createValley(canvas) {
  const g = canvas.getContext('2d');
  const off = document.createElement('canvas');
  const og = off.getContext('2d');
  const overlays = new Map();
  const creatures = createCreatures();
  let key = '', lava = [];

  function overlay(theme, lv, w, h) {
    const k = theme.id + lv + 'x' + w;
    if (overlays.has(k)) return overlays.get(k);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const cg = c.getContext('2d'), id = cg.createImageData(w, h), d = id.data, n = hexRGB(theme.night);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (BAYER[y & 3][x & 3] < NIGHT_COVER[lv]) {
      const i = (y * w + x) * 4;
      d[i] = n[0]; d[i + 1] = n[1]; d[i + 2] = n[2]; d[i + 3] = 255;
    }
    cg.putImageData(id, 0, 0);
    overlays.set(k, c);
    return c;
  }

  function buildTerrain(state, theme, view, phase) {
    const world = state.world, W = world.w * TILE, H = world.h * TILE;
    if (off.width !== W || off.height !== H) { off.width = W; off.height = H; }
    const id = og.createImageData(W, H), d = id.data;
    const bg = hexRGB(theme.bg), ink = hexRGB(theme.ink);
    const inkAt = view === 'plants' ? plantsInk : landInk;
    lava = [];
    for (let ty = 0; ty < world.h; ty++) for (let tx = 0; tx < world.w; tx++) {
      const i = ty * world.w + tx, k = world.kind[i];
      if (k === K.LAVA) lava.push(tx, ty);
      const cap = capOf(k, world.fert[i]);
      const frac = cap > 0 ? world.biomass[i] / cap : 0;
      for (let py = 0; py < TILE; py++) for (let px = 0; px < TILE; px++) {
        const c = inkAt(world, k, frac, tx, ty, px, py, phase) ? ink : bg;
        const j = ((ty * TILE + py) * W + tx * TILE + px) * 4;
        d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = 255;
      }
    }
    og.putImageData(id, 0, 0);
  }

  // tagged animals: corner brackets in the mark colour, above the night; the selected one blinks
  function drawTags(state, theme, tagged, selected, frame) {
    g.fillStyle = theme.mark;
    for (const id of tagged) {
      const p = creatures.where(id);
      if (!p || (id === selected && (frame >> 4) % 4 === 3)) continue;
      const x0 = Math.round(p.x) - 7, y0 = Math.round(p.y) - 10, x1 = x0 + 13, y1 = y0 + 12;
      for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
        g.fillRect(dx > 0 ? x : x - 2, y, 3, 1);
        g.fillRect(x, dy > 0 ? y : y - 2, 1, 3);
      }
    }
  }

  // Mudgar: a glint for every ten fish, moving through the river cells
  let water = null, waterKey = '';
  function drawFish(state, theme, frame) {
    const w = state.world, wk = `${state.seed}|${w.kind.length}`;
    if (wk !== waterKey) { water = []; for (let i = 0; i < w.kind.length; i++) if (w.kind[i] === K.WATER) water.push(i); waterKey = wk; }
    if (!water.length) return;
    const n = Math.round(state.fish / 10), f = frame >> 5;
    g.fillStyle = theme.bone;
    for (let k = 0; k < n; k++) {
      const i = water[Math.floor(hash(k, f + (k % 7), 91) * water.length)];
      const x = (i % w.w) * TILE + 1 + Math.floor(hash(k, f, 92) * 5), y = ((i / w.w) | 0) * TILE + 1 + Math.floor(hash(k, f, 93) * 6);
      g.fillRect(x, y, 2, 1);
    }
  }

  function drawLava(theme, lv, frame) {
    const f = Math.floor(frame / 8);
    g.fillStyle = theme.hot;
    for (let n = 0; n < lava.length; n += 2) {
      const cx = lava[n], cy = lava[n + 1];
      for (let py = 0; py < TILE; py++) for (let px = 0; px < TILE; px++) {
        const gx = cx * TILE + px, gy = cy * TILE + py;
        if (hash(gx, gy, f) < (lv >= 3 ? 0.55 : 0.4)) g.fillRect(gx, gy, 1, 1);
      }
      if (lv >= 3) for (let py = -6; py < 14; py++) for (let px = -6; px < 14; px++) {
        if (px >= 0 && px < TILE && py >= 0 && py < TILE) continue;
        const gx = cx * TILE + px, gy = cy * TILE + py;
        if (BAYER[gy & 3][gx & 3] < (lv === 4 ? 2 : 1) && hash(gx, gy, f + 3) < 0.6) g.fillRect(gx, gy, 1, 1);
      }
    }
  }

  return {
    /** Draw the valley. `frame` only drives animation (water, lava flicker). */
    draw(state, theme, { view = 'land', frame = 0, hour = state.time.hour, tagged = [], selected = null } = {}) {
      const world = state.world, W = world.w * TILE, H = world.h * TILE;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      const phase = frame >> 4;
      const t = state.time;
      const k = `${theme.id}|${view}|${state.seed}|${t.year}|${t.day}|${phase}`;
      if (k !== key) { buildTerrain(state, theme, view, phase); key = k; }
      g.drawImage(off, 0, 0);
      drawFish(state, theme, frame);
      const eyes = creatures.draw(g, state, theme, frame);
      const lv = view === 'plants' ? 0 : nightLevel(hour);
      if (lv) g.drawImage(overlay(theme, lv, W, H), 0, 0);
      drawLava(theme, lv, frame);
      if (lv >= 3) creatures.drawEyes(g, eyes, theme);
      drawTags(state, theme, tagged, selected, frame);
      return lv;
    },
    /** The animal drawn nearest to canvas pixel (px, py), within `r` pixels, or null. */
    nearest(state, px, py, r = 10) {
      let best = null, bd = r;
      for (const a of state.animals) {
        const p = creatures.where(a.id);
        if (!p) continue;
        const d = Math.hypot(p.x - px, p.y - 3 - py);
        if (d < bd) { bd = d; best = a; }
      }
      return best;
    },
    /** The cell under canvas pixel (px, py), or null. */
    cellAt(state, px, py) {
      const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
      return x >= 0 && y >= 0 && x < state.world.w && y < state.world.h ? { x, y } : null;
    },
    /** Where an animal was last drawn, in canvas pixels, or null. */
    where: (id) => creatures.where(id),
    /** Animals standing on a cell. */
    animalsAt: (state, x, y) => creatures.at(state, x, y),
    /** Force a rebuild on the next draw (after a load or a skip). */
    invalidate() { key = ''; },
  };
}
