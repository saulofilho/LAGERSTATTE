// Survey map: a surveyor's chart of the valley. Contour lines from the
// relief (every fifth one heavier), the river as a double line, map signs
// for forest and fern brakes (as many as the plants can hold today), a
// coordinate grid with numbers, names in the pixel font. Grazers are dots,
// hunters triangles, Ashwings a small v. Same layout as the map.

import {
  VW, VH, HUNTER, K, BAYER, hash, fracOf, relief,
  createGlide, nightOverlay, drawTags, nearestBy, pixels, u32,
} from './common.js';
import { nightLevel, TILE } from '../valley.js';
import { ptext, ptextWidth } from '../font.js';

const LEVELS = 14;
const TREE = [[0, -2], [-1, -1], [0, -1], [1, -1], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [0, 1]];

export function createSurvey() {
  const glide = createGlide();
  let key = '', still = null, lava = [], elev = null, elevSeed = -1;

  /** Relief per pixel, bilinear between cell centres; the ground never moves, so once per seed. */
  function elevation(state) {
    if (elev && elevSeed === state.seed) return elev;
    const w = state.world, rel = relief(state);
    let lo = Infinity, hi = -Infinity;
    for (const v of rel) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const at = (x, y) => rel[Math.max(0, Math.min(w.h - 1, y)) * w.w + Math.max(0, Math.min(w.w - 1, x))];
    elev = new Int16Array((VW + 1) * (VH + 1));
    for (let py = 0; py <= VH; py++) for (let px = 0; px <= VW; px++) {
      const u = px / TILE - 0.5, v = py / TILE - 0.5, x0 = Math.floor(u), y0 = Math.floor(v), tx = u - x0, ty = v - y0;
      const e = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
      elev[py * (VW + 1) + px] = Math.floor(((e - lo) / (hi - lo || 1)) * LEVELS);
    }
    elevSeed = state.seed;
    return elev;
  }

  function build(state, theme) {
    const w = state.world, E = elevation(state), P = pixels(VW, VH);
    const bg = u32(theme.bg), ink = u32(theme.ink), hot = u32(theme.hot);
    P.fill(bg);
    lava = [];
    const kindAt = (px, py) => w.kind[Math.max(0, Math.min(w.h - 1, Math.floor(py / TILE))) * w.w + Math.max(0, Math.min(w.w - 1, Math.floor(px / TILE)))];
    // the grid, dotted, every eight cells
    for (let x = 0; x < VW; x += 64) for (let y = 0; y < VH; y += 2) P.set(x, y, ink);
    for (let y = 0; y < VH; y += 64) for (let x = 0; x < VW; x += 2) P.set(x, y, ink);
    // contours
    for (let py = 0; py < VH; py++) for (let px = 0; px < VW; px++) {
      const k = kindAt(px, py);
      if (k === K.WATER) continue;
      const e = E[py * (VW + 1) + px], er = E[py * (VW + 1) + px + 1], ed = E[(py + 1) * (VW + 1) + px];
      if (e !== er || e !== ed) {
        P.set(px, py, ink);
        if (Math.max(e, er, ed) % 5 === 0) P.set(px + 1, py, ink);   // index contour
      }
    }
    // the river: a double line, a dashed centre
    for (let py = 0; py < VH; py++) for (let px = 0; px < VW; px++) {
      if (kindAt(px, py) !== K.WATER) continue;
      if (kindAt(px - 1, py) !== K.WATER || kindAt(px + 1, py) !== K.WATER || kindAt(px, py - 1) !== K.WATER || kindAt(px, py + 1) !== K.WATER) P.set(px, py, ink);
      else P.set(px, py, bg);
    }
    for (let y = 0; y < w.h; y++) {
      const xs = []; for (let x = 0; x < w.w; x++) if (w.kind[y * w.w + x] === K.WATER) xs.push(x);
      if (!xs.length) continue;
      const cx = Math.round(((xs[0] + xs.at(-1) + 1) / 2) * TILE);
      for (let py = y * TILE; py < y * TILE + TILE; py++) if (py % 6 < 3) P.set(cx, py, ink);
    }
    // map signs: trees on conifer, tufts on fern, stipple on mud, hatch on ash, the cone's lava
    for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
      const i = y * w.w + x, k = w.kind[i], f = fracOf(w, i), ox = x * TILE, oy = y * TILE;
      if (k === K.CONIFER && hash(x, y, 1) < 0.25 + f * 0.6) for (const [dx, dy] of TREE) P.set(ox + 4 + dx, oy + 4 + dy, ink);
      else if (k === K.FERN && hash(x, y, 2) < 0.15 + f * 0.6) { const cx = ox + 2 + (hash(x, y, 3) * 4 | 0), cy = oy + 5; P.set(cx, cy, ink); P.set(cx - 1, cy - 1, ink); P.set(cx + 1, cy - 1, ink); P.set(cx, cy - 2, ink); }
      else if (k === K.MUD) { for (let n = 0; n < 3; n++) P.set(ox + 1 + n * 3, oy + 2 + ((x + n) % 2) * 3, ink); }
      else if (k === K.ROCK && hash(x, y, 4) < 0.6) { P.set(ox + 3, oy + 3, ink); P.set(ox + 4, oy + 3, ink); P.set(ox + 3, oy + 4, ink); }
      else if (k === K.ASH) for (let d = 0; d < 8; d += 4) P.set(ox + d + (y & 1) * 2, oy + d, ink);
      else if (k === K.LAVA) for (let d = 0; d < 8; d++) if ((d + x + y) % 2 === 0) { P.set(ox + d, oy + d, hot); lava.push(ox + d, oy + d); }
    }
    // names
    const label = (t, x, y) => {
      x = Math.max(4, Math.min(VW - ptextWidth(t) - 4, Math.round(x))); y = Math.max(4, Math.min(VH - 12, Math.round(y)));
      for (let yy = y - 1; yy < y + 6; yy++) for (let xx = x - 1; xx < x + ptextWidth(t) + 1; xx++) P.set(xx, yy, bg);
      return [x, y, t];
    };
    const names = [];
    const rx = []; for (let x = 0; x < w.w; x++) if (w.kind[6 * w.w + x] === K.WATER) rx.push(x);
    if (rx.length) names.push(label('RIVER', (rx.at(-1) + 1.5) * TILE, 6 * TILE));
    names.push(label('THE CONE', (w.vx - 4) * TILE, (w.vy + 6) * TILE));
    for (let x = 64; x < VW; x += 64) names.push(label(String(x / TILE), x + 2, 3));
    for (let y = 64; y < VH; y += 64) names.push(label(String(y / TILE), 3, y + 2));
    still = P.flush();
    const g = still.getContext('2d');
    for (const [x, y, t] of names) ptext(g, t, x, y, theme.ink);
  }

  const view = {
    draw(g, state, theme, { frame = 0, hour = state.time.hour, tagged = [], selected = null } = {}) {
      const t = state.time, k = `${theme.id}|${state.seed}|${t.year}|${t.day}`;
      if (k !== key) { build(state, theme); key = k; }
      g.drawImage(still, 0, 0);
      glide.update(state);
      for (const c of state.carcasses) { g.fillStyle = theme.mark; const x = c.x * TILE + 4, y = c.y * TILE + 4; g.fillRect(x - 2, y, 5, 1); g.fillRect(x, y - 2, 1, 5); }
      for (const n of state.nests) { g.fillStyle = theme.ink; g.fillRect(n.x * TILE + 3, n.y * TILE + 3, 3, 3); g.fillStyle = theme.bg; g.fillRect(n.x * TILE + 4, n.y * TILE + 4, 1, 1); }
      for (const a of state.animals) {
        const p = glide.get(a.id);
        if (!p) continue;
        const x = Math.round(p.x * TILE), y = Math.round(p.y * TILE);
        g.fillStyle = theme.bg; g.fillRect(x - 3, y - 3, 7, 6);
        if (HUNTER[a.sp]) { g.fillStyle = theme.mark; g.fillRect(x, y - 2, 1, 1); g.fillRect(x - 1, y - 1, 3, 1); g.fillRect(x - 2, y, 5, 1); if (a.sp === 'ironjaw') g.fillRect(x - 3, y + 1, 7, 1); }
        else if (a.sp === 'ashwing') { g.fillStyle = theme.mark; g.fillRect(x - 2, y - 1, 1, 1); g.fillRect(x - 1, y, 1, 1); g.fillRect(x, y + 1, 1, 1); g.fillRect(x + 1, y, 1, 1); g.fillRect(x + 2, y - 1, 1, 1); }
        else { g.fillStyle = theme.ink; const s = a.sp === 'hillmover' ? 4 : 2; g.fillRect(x - (s >> 1), y - (s >> 1), s, s); if (a.sp === 'hillmover') { g.fillStyle = theme.bg; g.fillRect(x - 1, y - 1, 2, 2); } }
      }
      const lv = nightLevel(hour);
      if (lv) g.drawImage(nightOverlay(theme, Math.min(lv, 2)), 0, 0);   // a chart stays readable
      if (lv) { g.fillStyle = theme.hot; for (let n = 0; n < lava.length; n += 2) g.fillRect(lava[n], lava[n + 1], 1, 1); }
      drawTags(g, theme, tagged, selected, frame, view.where);
      const cap = `SEED ${state.seed} · YEAR ${t.year} · CONTOUR INTERVAL 1/${LEVELS} OF THE RELIEF · ONE SQUARE = 8 CELLS`;
      g.fillStyle = theme.bg; g.fillRect(2, VH - 10, ptextWidth(cap) + 5, 8);
      ptext(g, cap, 4, VH - 8, theme.ink);
      return lv;
    },
    cellAt(state, px, py) {
      const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
      return x >= 0 && y >= 0 && x < state.world.w && y < state.world.h ? { x, y } : null;
    },
    where(id) { const p = glide.get(id); return p ? { x: p.x * TILE, y: p.y * TILE + 4 } : null; },
    nearest: (state, px, py, r) => nearestBy(state, view.where, px, py, r),
    invalidate() { key = ''; },
  };
  return view;
}
