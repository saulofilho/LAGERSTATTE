// The strata view: a vertical cut through the valley, one layer per year,
// the newest on top. Older layers are pressed thinner. Each fossil sits
// where across the valley its body lay (x) in the layer of the year it died.
// Reads state, never writes it.

import { hexRGB } from './palette.js';
import { BAYER } from './tiles.js';
import { ptext } from './font.js';
import { hash } from '../sim/rng.js';

export const CELL = 4;          // pixels across per valley column
export const LEFT = 22;         // the margin for year labels
const SURF = 8;                 // sky above the surface line
const COMPACT = 45;             // years for a layer to press to ~1/e of its thickness
export const DIG_HALF = 6;      // the dig box reaches this many valley columns each way
const DIG_ROWS = 10;            // ...and this many pixels above and below its layer

const GLYPH = {
  skel: ['#.#.#..', '#######', '.#...#.'],
  juv: ['#.#.', '####'],
  frag: ['##.', '.##'],
  eggs: ['.#.#.', '#.#.#'],
  fish: ['#.##.', '.####', '#.##.'],
};

/** How thick a layer shows `age` years after it was laid down. */
export function shown(L, age) {
  return Math.max(L.type === 'ash' ? 2 : 1, Math.round(L.th * Math.exp(-age / COMPACT)));
}

/** Where each layer sits in a canvas `height` tall: newest first, down to the bottom edge. */
export function layout(state, height) {
  const out = [], now = state.time.year;
  let y = SURF;
  for (let n = state.strata.length - 1; n >= 0 && y < height; n--) {
    const L = state.strata[n], h = shown(L, now - L.year);
    out.push({ L, y, h });
    y += h;
  }
  return out;
}

/** Is pixel (x, y) of a layer ink? `r` is the row within the layer. */
function inkAt(type, x, y, r) {
  const b = BAYER[y & 3][x & 3];
  switch (type) {
    case 'dry': return b < (r === 0 ? 7 : 3);
    case 'wet': return b < (r === 0 ? 11 : 7);
    case 'flood': return r % 2 === 0 ? b < 13 : b < 2;           // fine laminae
    case 'ash': return r === 0 || b < 1;                          // pale and thick, with a hard base
    default: return false;
  }
}

export function createStrata(canvas) {
  const g = canvas.getContext('2d');

  /** The fossils inside a dig box, oldest last. */
  function finds(state, rows, dig) {
    if (!dig) return [];
    const at = rows.find((r) => r.L.year === dig.year);
    if (!at) return [];
    const top = at.y - DIG_ROWS, bot = at.y + at.h + DIG_ROWS;
    const out = [];
    for (const { L, y, h } of rows) {
      if (y + h <= top || y >= bot) continue;
      const here = L.fossils.filter((f) => Math.abs(f.x - dig.x) <= DIG_HALF);
      here.sort((p, q) => (p.sp + p.part < q.sp + q.part ? -1 : p.sp + p.part > q.sp + q.part ? 1 : 0));
      for (const f of here) out.push({ year: L.year, type: L.type, f });
    }
    return out;
  }

  return {
    /** Draw the cut. Returns its layout, for hit testing. */
    draw(state, theme, { hover = null, dig = null } = {}) {
      const W = LEFT + state.world.w * CELL, H = canvas.height;
      if (canvas.width !== W) canvas.width = W;
      const rows = layout(state, H);
      const img = g.createImageData(W, H), d = img.data;
      const bg = hexRGB(theme.bg), ink = hexRGB(theme.ink);
      const put = (x, y, c) => { const j = (y * W + x) * 4; d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = 255; };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, bg);
      // the surface: a ground line with this year's plants on it
      for (let x = LEFT; x < W; x++) {
        put(x, SURF - 1, ink);
        if (hash(x, 1, state.time.year) < 0.25) put(x, SURF - 2, ink);
      }
      for (const { L, y, h } of rows)
        for (let r = 0; r < h && y + r < H; r++) for (let x = LEFT; x < W; x++) if (inkAt(L.type, x, y + r, r)) put(x, y + r, ink);
      g.putImageData(img, 0, 0);

      // fossils: a bone-coloured glyph with an ink outline; crushed to a dot where the layer is too thin
      for (const { L, y, h } of rows) {
        if (y >= H) break;
        L.fossils.forEach((f, n) => {
          const gl = GLYPH[f.part], gw = gl[0].length, gh = gl.length;
          const jit = Math.floor(hash(f.id || n, L.year, 7) * 3) - 1;
          const x0 = LEFT + f.x * CELL + 2 - (gw >> 1) + jit;
          if (h < gh) {
            g.fillStyle = theme.bone;
            g.fillRect(Math.max(LEFT, x0 + (gw >> 1)), y + (h >> 1), 1, 1);
            return;
          }
          const y0 = y + ((h - gh) >> 1);
          g.fillStyle = theme.ink;
          g.fillRect(Math.max(LEFT, x0 - 1), y0 - 1, gw + 2, gh + 2);
          g.fillStyle = theme.bone;
          for (let ry = 0; ry < gh; ry++) for (let rx = 0; rx < gw; rx++) if (gl[ry][rx] === '#' && x0 + rx >= LEFT) g.fillRect(x0 + rx, y0 + ry, 1, 1);
        });
      }

      // year labels: every ash layer first, then every 20 years and this one, where there's room
      const used = [];
      const label = (L, y, h) => {
        const ly = Math.min(H - 6, y + ((h - 5) >> 1));
        if (y + 5 > H || used.some((u) => Math.abs(u - ly) < 7)) return;
        ptext(g, String(L.year), 1, ly, L.type === 'ash' ? theme.mark : theme.ink);
        used.push(ly);
      };
      for (const { L, y, h } of rows) if (L.type === 'ash') label(L, y, h);
      for (const { L, y, h } of rows) if (L.type !== 'ash' && (L.year % 20 === 0 || L.year === state.time.year)) label(L, y, h);

      // hover: ticks on both sides of the layer
      if (hover !== null) {
        const r = rows.find((q) => q.L.year === hover);
        if (r) { g.fillStyle = theme.mark; g.fillRect(LEFT - 3, r.y, 2, Math.max(1, r.h)); g.fillRect(W - 2, r.y, 2, Math.max(1, r.h)); }
      }

      // the dig box
      if (dig) {
        const r = rows.find((q) => q.L.year === dig.year);
        if (r) {
          const x0 = Math.max(LEFT, LEFT + (dig.x - DIG_HALF) * CELL), x1 = Math.min(W - 1, LEFT + (dig.x + DIG_HALF + 1) * CELL - 1);
          const y0 = Math.max(SURF, r.y - DIG_ROWS), y1 = Math.min(H - 1, r.y + r.h + DIG_ROWS);
          g.fillStyle = theme.mark;
          for (let x = x0; x <= x1; x++) if ((x >> 1) % 2 === 0) { g.fillRect(x, y0, 1, 1); g.fillRect(x, y1, 1, 1); }
          for (let y = y0; y <= y1; y++) if ((y >> 1) % 2 === 0) { g.fillRect(x0, y, 1, 1); g.fillRect(x1, y, 1, 1); }
          ptext(g, 'DIG', x0 + 1, y0 > SURF + 6 ? y0 - 6 : y1 + 2, theme.mark);
        }
      }
      return rows;
    },
    /** The layer at canvas pixel row y, or null. */
    layerAt(rows, y) {
      const r = rows.find((q) => y >= q.y && y < q.y + q.h);
      return r ? r.L : null;
    },
    finds,
  };
}
