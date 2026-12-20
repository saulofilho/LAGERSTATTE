// Diorama: the valley as a block in a museum case, seen from above at an
// angle. Every cell is a column with its height, the cone stands up, the
// river is cut into the ground. The two front faces of the block are cut
// through the rock, so the strata and their fossils show under the valley.

import {
  VW, VH, HUNTER, K, BAYER, SPRITES, sprite, hash, fracOf, relief, layerStack, layerInk,
  createGlide, spriteOf, maskedNight, drawTags, nearestBy, pixels, u32, fishGlints,
} from './common.js';
import { nightLevel } from '../valley.js';
import { ptext } from '../font.js';

const HW = 4, HH = 2;   // half a cell's top, in pixels: 8 x 4 diamonds
const HS = 40;          // pixels of height per unit of relief
const DEPTH = 42;       // how far the cut faces go below the ground
const TOP = [[2, 6], [0, 8], [0, 8], [2, 6]];
const TREE = ['..#..', '.###.', '..#..', '.###.', '#####', '..#..'];

export function createDiorama() {
  const glide = createGlide();
  let key = '', still = null, mask = null, nights = new Map(), lava = [], water = [], heights = null, ox = 0, oy = 0;

  const hOf = (w, x, y) => heights[y * w.w + x];
  const corner = (ax, ay, h) => [ox + (ax - ay) * HW + HW, oy + (ax + ay) * HH - h];

  function build(state, theme, phase) {
    const w = state.world, rel = relief(state);
    heights = new Int16Array(w.w * w.h);
    for (let i = 0; i < heights.length; i++) heights[i] = Math.round(rel[i] * HS);
    ox = Math.round((VW - (w.w + w.h) * HW) / 2 + w.h * HW) - HW;
    oy = 34;
    const P = pixels(VW, VH), bg = u32(theme.bg), ink = u32(theme.ink), hot = u32(theme.hot), bone = u32(theme.bone);
    P.fill(bg);
    lava = []; water = [];
    const stack = layerStack(state, 0.5, DEPTH + 20);
    const layerAtDepth = (d) => { for (const r of stack) if (d >= r.d && d < r.d + r.t) return r; return null; };

    // back to front: x + y ascending
    for (let s = 0; s <= w.w + w.h - 2; s++) for (let y = Math.max(0, s - w.w + 1); y <= Math.min(w.h - 1, s); y++) {
      const x = s - y, i = y * w.w + x, k = w.kind[i], f = fracOf(w, i), h = heights[i];
      const sx = ox + (x - y) * HW, sy = oy + (x + y) * HH - h;
      const edgeL = y === w.h - 1, edgeR = x === w.w - 1;
      // how far down this column shows: to the lower of its two front neighbours, or through the cut
      const hl = edgeL ? -DEPTH : heights[i + w.w], hr = edgeR ? -DEPTH : heights[i + 1];
      const drop = Math.max(2, h - Math.min(hl, hr)) + 2;
      for (let c = 0; c < 8; c++) {
        const left = c < 4, cut = left ? edgeL : edgeR;
        const top = sy + (c < 2 || c > 5 ? 2 : c === 2 || c === 5 ? 1 : 1) + 1;
        for (let py = top; py < sy + 2 + drop; py++) {
          const gx = sx + c, b = BAYER[py & 3][gx & 3];
          let on;
          if (cut) {
            const d = py - top;
            if (d < 1) on = true;
            else { const r = layerAtDepth(d >> 0); on = r ? layerInk(r.L.type, gx, py, d - r.d) : b < 8; }
          } else on = left ? b < 12 : b < 5;
          P.set(gx, py, on ? ink : bg);
        }
        // the edge lines of the block
        if (cut) P.set(sx + c, sy + 2 + drop, ink);
      }
      // the block's front corner and outer edges
      if (edgeL && edgeR) for (let py = sy + 2; py < sy + 3 + drop; py++) P.set(sx + 4, py, ink);
      if (edgeL && x === 0) for (let py = sy + 2; py < sy + 3 + drop; py++) P.set(sx, py, ink);
      if (edgeR && y === 0) for (let py = sy + 2; py < sy + 3 + drop; py++) P.set(sx + 7, py, ink);
      // the top
      const shade = k === K.WATER ? 0 : Math.max(0, Math.min(11, Math.round((h - (edgeR ? h : heights[i + 1])) * 1.6 + (h - (y > 0 ? heights[i - w.w] : h)) * -0.8)));
      TOP.forEach(([a, n], r) => {
        for (let c = a; c < a + n; c++) {
          const gx = sx + c, gy = sy + r, b = BAYER[gy & 3][gx & 3];
          let col;
          switch (k) {
            case K.WATER: col = (gx + gy * 2 + phase) % 9 < 2 ? bg : ink; if (r === 1 && c === 3) water.push([gx, gy]); break;
            case K.LAVA: col = hot; lava.push(gx, gy); break;
            case K.CONIFER: col = b < 8 + f * 5 ? ink : bg; break;
            case K.FERN: col = b < 2 + f * 8 ? ink : bg; break;
            case K.MUD: col = gy % 2 === 0 && b < 10 ? ink : bg; break;
            case K.ROCK: col = r === 0 ? bg : b < 7 ? ink : bg; break;
            case K.SLOPE: col = b < 5 ? ink : bg; break;
            case K.ASH: col = hash(gx, gy, 6) < 0.06 ? ink : bg; break;
            default: col = hash(gx, gy, 9) < 0.02 + 0.1 * f ? ink : bg;
          }
          // light from the back left: ground falling away to the right is shaded
          if (col === bg && b < shade) col = ink;
          P.set(gx, gy, col);
        }
      });
      // a tree on most conifer cells, its size by the biomass
      if (k === K.CONIFER && f > 0.2 && hash(x, y, 2) < 0.8) {
        const tall = f > 0.6, tx = sx + 2 + (hash(x, y, 3) * 2 | 0), rows = tall ? TREE : TREE.slice(2);
        rows.forEach((row, r) => { for (let c = 0; c < 5; c++) if (row[c] === '#') { P.set(tx + c, sy + 1 - rows.length + r, ink); if (c === 4 || row[c + 1] !== '#') P.set(tx + c + 1, sy + 1 - rows.length + r, bg); } });
      }
      // ferns stick up a pixel or two
      if (k === K.FERN && f > 0.4) for (let n = 0; n < 2; n++) if (hash(x, y, 20 + n) < f) P.set(sx + 2 + n * 3, sy - (f > 0.8 ? 1 : 0), ink);
    }
    // fossils in the left cut face, where they lie across the valley
    const yl = w.h - 1;
    for (const r of stack) for (const fo of r.L.fossils) {
      const x = Math.min(w.w - 1, fo.x), h = heights[yl * w.w + x];
      const sx = ox + (x - yl) * HW, top = oy + (x + yl) * HH - h + 3, py = top + r.d + (r.t >> 1);
      if (r.d > DEPTH + h - 2) continue;
      for (let c = 0; c < 3; c++) P.set(sx + 1 + c, py, bone);
      P.set(sx + 2, py - 1, bone);
    }
    still = P.flush();
    mask = P.mask;
    nights = new Map();
  }

  const view = {
    draw(g, state, theme, { frame = 0, hour = state.time.hour, tagged = [], selected = null } = {}) {
      const t = state.time, phase = frame >> 5;
      const k = `${theme.id}|${state.seed}|${t.year}|${t.day}|${phase}|${state.strata.length}`;
      if (k !== key) { build(state, theme, phase); key = k; }
      g.drawImage(still, 0, 0);
      fishGlints(g, state, theme, frame, water);
      glide.update(state);
      const w = state.world, at = (ax, ay) => {
        const cx = Math.max(0, Math.min(w.w - 1, Math.floor(ax))), cy = Math.max(0, Math.min(w.h - 1, Math.floor(ay)));
        return corner(ax, ay, hOf(w, cx, cy));
      };
      for (const n of state.nests) { const [x, y] = at(n.x + 0.5, n.y + 0.5); sprite(g, SPRITES.nest, x, y, false, theme.ink, theme.rim); }
      for (const c of state.carcasses) { const [x, y] = at(c.x + 0.5, c.y + 0.5); sprite(g, c.kg > 0.8 ? SPRITES.carcass : SPRITES.carcassSmall, x, y + 1, (c.id & 1) === 1, theme.bone, theme.ink); }
      const list = state.animals.map((a) => [a, glide.get(a.id)]).filter(([, p]) => p).sort((u, v) => u[1].x + u[1].y - (v[1].x + v[1].y));
      const eyes = [];
      for (const [a, p] of list) {
        let [x, y] = at(p.x, p.y);
        if (a.sp === 'ashwing') { const up = ((frame >> 3) + a.id) & 1; sprite(g, up ? SPRITES.ashwingUp : SPRITES.ashwing, x, y - 14, false, theme.mark, theme.rim, 1); continue; }
        const e = sprite(g, spriteOf(a, t), x, y, a.fx < 0, HUNTER[a.sp] ? theme.mark : theme.ink, theme.rim, theme.halo);
        if (HUNTER[a.sp]) eyes.push(e);
      }
      const lv = nightLevel(hour);
      if (lv) { if (!nights.has(lv)) nights.set(lv, maskedNight(theme, lv, mask)); g.drawImage(nights.get(lv), 0, 0); }
      g.fillStyle = theme.hot;
      const fl = frame >> 3;
      for (let n = 0; n < lava.length; n += 2) if (hash(lava[n], lava[n + 1], fl) < (lv >= 3 ? 0.7 : 0.45)) g.fillRect(lava[n], lava[n + 1], 1, 1);
      if (lv >= 3) { g.fillStyle = theme.eye; for (const [x, y] of eyes) g.fillRect(x, y, 2, 1); }
      drawTags(g, theme, tagged, selected, frame, view.where);
      ptext(g, `DIORAMA · SEED ${state.seed} · YEAR ${t.year}`, 6, VH - 9, theme.ink);
      lastState = state;
      return lv;
    },
    /** The cell under canvas pixel (px, py), taking the heights into account. */
    cellAt(state, px, py) {
      const w = state.world;
      if (!heights) return null;
      let h = 0, x = 0, y = 0;
      for (let n = 0; n < 4; n++) {
        const u = (px - ox - HW) / HW, v = (py + h - oy) / HH;
        x = Math.floor((u + v) / 2); y = Math.floor((v - u) / 2);
        if (x < 0 || y < 0 || x >= w.w || y >= w.h) return null;
        h = hOf(w, x, y);
      }
      return { x, y };
    },
    where(id) {
      const p = glide.get(id);
      if (!p || !lastState) return null;
      const w = lastState.world, cx = Math.max(0, Math.min(w.w - 1, Math.floor(p.x))), cy = Math.max(0, Math.min(w.h - 1, Math.floor(p.y)));
      const [x, y] = corner(p.x, p.y, hOf(w, cx, cy));
      return { x, y: p.fly ? y - 14 : y };
    },
    nearest: (state, px, py, r) => nearestBy(state, view.where, px, py, r),
    invalidate() { key = ''; },
  };
  let lastState = null;
  return view;
}
