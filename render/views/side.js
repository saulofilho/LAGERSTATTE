// Side cut: the valley seen from the side along one row of cells. The
// ground line carries the plants, the river and the cone, and the animals
// walk on it; under their feet lie the layers of the years they are
// becoming, with the fossils where they fell. The row follows the selected
// tagged animal; with none, it is the row the most animals are near.
// Drawn at half size and doubled, so the sprites read as on the map.

import {
  VW, VH, HUNTER, K, BAYER, SPRITES, sprite, hash, fracOf, relief, layerStack, layerInk,
  createGlide, spriteOf, maskedNight, drawTags, nearestBy, pixels, u32,
} from './common.js';
import { nightLevel } from '../valley.js';
import { ptext } from '../font.js';

const W2 = VW / 2, H2 = VH / 2;
const SKY = 30, GROUND = 92, RISE = 56;   // ground line between GROUND - RISE and GROUND
const NEAR = 3;                              // animals within this many rows stand on the cut

export function createSide() {
  const glide = createGlide();
  const half = document.createElement('canvas');
  half.width = W2; half.height = H2;
  const hg = half.getContext('2d');
  let key = '', still = null, mask = null, nights = new Map(), surf = null, row = 0, PX = 4, water = [], lava = [];
  let lastState = null, busyRow = -1, busyDay = '';

  /** The row to cut along: the selected animal's, else the busiest one (picked once a day). */
  function pickRow(state, selected) {
    const a = selected !== null ? state.animals.find((b) => b.id === selected) : null;
    if (a) return Math.max(0, Math.min(state.world.h - 1, Math.floor(a.y)));
    const day = `${state.seed}|${state.time.year}|${state.time.day}`;
    if (day !== busyDay) {
      const w = state.world, n = new Array(w.h).fill(0);
      for (const b of state.animals) if (b.sp !== 'ashwing') for (let y = Math.max(0, Math.floor(b.y) - NEAR); y <= Math.min(w.h - 1, Math.floor(b.y) + NEAR); y++) n[y]++;
      for (let y = 0; y < w.h; y++) if (w.kind.slice(y * w.w, y * w.w + w.w).includes(K.WATER)) n[y] += 2;
      busyRow = n.indexOf(Math.max(...n));
      busyDay = day;
    }
    return busyRow;
  }

  function build(state, theme, phase) {
    const w = state.world, rel = relief(state);
    PX = W2 / w.w;
    // the ground line: the relief along the row, smoothed between cell centres. The scale is
    // the row's own, but never steeper than the whole valley's, so a flat row stays flat.
    const line = (yy) => { const out = new Float32Array(W2); for (let px = 0; px < W2; px++) { const u = px / PX - 0.5, x0 = Math.floor(u), t = u - x0; const at = (x) => rel[yy * w.w + Math.max(0, Math.min(w.w - 1, x))]; out[px] = at(x0) * (1 - t) + at(x0 + 1) * t; } return out; };
    const here = line(row);
    let lo = Infinity, hi = -Infinity, vlo = Infinity, vhi = -Infinity;
    for (const e of here) { lo = Math.min(lo, e); hi = Math.max(hi, e); }
    for (const e of rel) { vlo = Math.min(vlo, e); vhi = Math.max(vhi, e); }
    const scale = RISE / Math.max(hi - lo, (vhi - vlo) * 0.45);
    const toY = (e) => Math.round(GROUND - (e - lo) * scale);
    surf = new Int16Array(W2);
    for (let px = 0; px < W2; px++) surf[px] = toY(here[px]);
    // the land behind the cut: the highest ground of the rows further back, as a far ridge
    const far = new Int16Array(W2).fill(H2);
    for (let yy = 0; yy < row; yy++) { const l = line(yy); for (let px = 0; px < W2; px++) far[px] = Math.min(far[px], toY(l[px]) - Math.round((row - yy) * 0.6)); }
    const P = pixels(W2, H2), bg = u32(theme.bg), ink = u32(theme.ink), hot = u32(theme.hot), bone = u32(theme.bone);
    P.fill(bg);
    water = []; lava = [];
    // sky: a little dither, thinning toward the land
    for (let y = 0; y < SKY; y++) for (let x = 0; x < W2; x++) if (BAYER[y & 3][x & 3] < (SKY - y) / 12) P.set(x, y, ink);
    // the far ridge, pale
    for (let px = 0; px < W2; px++) for (let y = Math.max(SKY - 6, far[px]); y < surf[px]; y++) if (y === far[px] || BAYER[y & 3][px & 3] < 2) P.set(px, y, ink);
    // the rock: this year's layer right under the ground, older ones deeper and thinner
    const stack = layerStack(state, 0.5, H2);
    for (let px = 0; px < W2; px++) {
      let r = 0;
      for (let y = surf[px]; y < H2; y++) {
        const d = y - surf[px];
        if (d < 2) { P.set(px, y, ink); continue; }
        while (r < stack.length - 1 && d - 2 >= stack[r].d + stack[r].t) r++;
        const L = stack[r], dd = d - 2 - L.d;
        // near the top every layer shows its grain; deeper down only the bedding lines and the ash
        const on = dd >= 0 && dd < L.t && (d < 26 || L.L.type === 'ash' || (dd === 0 && L.L.year % 6 === 0)) && layerInk(L.L.type, px, y, dd);
        P.set(px, y, on ? ink : bg);
      }
    }
    // fossils where they lie across the valley
    for (const L of stack) for (const f of L.L.fossils) {
      const px = Math.max(2, Math.min(W2 - 3, Math.round((f.x + 0.5) * PX))), y = surf[px] + 2 + L.d + (L.t >> 1);
      if (y >= H2 - 9) continue;
      // bones in ink with a pale core: a skeleton is a short spine with ribs, the rest a fleck
      if (f.part === 'skel' || f.part === 'juv') { for (let c = -2; c <= 2; c++) P.set(px + c, y, ink); P.set(px - 1, y - 1, ink); P.set(px + 1, y - 1, ink); P.set(px, y, bone); }
      else if (f.part === 'eggs') { P.set(px - 1, y, ink); P.set(px + 1, y, ink); P.set(px, y, bone); }
      else P.set(px, y, (px + y) & 1 ? ink : bone);
    }
    // water stands in the river bed, level with the lower bank
    for (let x = 0; x < w.w; x++) if (w.kind[row * w.w + x] === K.WATER) {
      const x0 = Math.round(x * PX), x1 = Math.round((x + 1) * PX);
      let lvl = 0;
      for (let px = Math.max(0, x0 - 1); px <= Math.min(W2 - 1, x1); px++) lvl = Math.max(lvl, surf[px]);
      lvl = Math.min(...[x0 - 2, x1 + 1].filter((p) => p >= 0 && p < W2).map((p) => surf[p]), lvl) + 1;
      for (let px = x0; px < x1; px++) for (let y = lvl; y < surf[px]; y++) {
        P.set(px, y, (y + px + phase) % 4 === 0 || y === lvl ? ink : bg);
        if (y === lvl + 1) water.push([px, y]);
      }
    }
    // plants on the ground line, the cone's lava in it
    for (let x = 0; x < w.w; x++) {
      const i = row * w.w + x, k = w.kind[i], f = fracOf(w, i);
      for (let s = 0; s < PX; s++) {
        const px = Math.round(x * PX + s), y0 = surf[px];
        if (k === K.FERN && hash(px, row, 5) < 0.3 + f * 0.6) {
          const n = 1 + Math.round(f * 3 * hash(px, row, 9));
          for (let j = 1; j <= n; j++) P.set(px + (j === n ? (px & 1 ? 1 : -1) : 0), y0 - j, ink);
        }
        if (k === K.GROUND && hash(px, row, 6) < f * 0.35) P.set(px, y0 - 1, ink);
        if (k === K.ROCK && hash(px, row, 7) < 0.5) P.set(px, y0 - 1, ink);
        if (k === K.LAVA) for (let y = y0 - 1; y < y0 + 3; y++) { P.set(px, y, hot); lava.push(px, y); }
      }
      if (k === K.CONIFER && f > 0.15) for (let n = 0; n < 2; n++) {
        if (hash(x, row, 30 + n) > 0.4 + f * 0.6) continue;
        const cx = Math.round(x * PX + 1 + n * 2), y0 = surf[cx], hgt = 7 + Math.round(hash(x, row + n, 3) * 9 * f);
        for (let j = 0; j < hgt - 2; j++) { const hw = Math.round(((j + 1) / hgt) * 3); for (let c = -hw; c <= hw; c++) P.set(cx + c, y0 - hgt + j, ink); }
        P.set(cx, y0 - 2, ink); P.set(cx, y0 - 1, ink);
      }
    }
    // the plume, when the cut passes the cone
    if (Math.abs(row - w.vy) <= 3) {
      const vx = Math.round((w.vx + 0.5) * PX), top = surf[vx];
      for (let y = 2; y < top - 1; y++) {
        const r = (top - y) * 0.2;
        for (let c = -Math.ceil(r); c <= Math.ceil(r); c++) if (hash(vx + c, y, 12) < 0.3 * (1 - Math.abs(c) / (r + 1))) P.set(vx + c, y, ink);
      }
    }
    still = P.flush();
    mask = P.mask;
    nights = new Map();
  }

  const toPx = (ax) => Math.max(4, Math.min(W2 - 5, Math.round(ax * PX)));

  const view = {
    draw(g, state, theme, { frame = 0, hour = state.time.hour, tagged = [], selected = null } = {}) {
      const t = state.time, phase = frame >> 4;
      row = pickRow(state, selected);
      const k = `${theme.id}|${state.seed}|${t.year}|${t.day}|${phase}|${row}|${state.strata.length}`;
      if (k !== key) { build(state, theme, phase); key = k; }
      hg.drawImage(still, 0, 0);
      // fish glints in the water
      if (water.length) { hg.fillStyle = theme.bone; const n = Math.min(water.length >> 1, Math.round(state.fish / 40)), f = frame >> 5; for (let j = 0; j < n; j++) { const [x, y] = water[Math.floor(hash(j, f, 91) * water.length)]; hg.fillRect(x, y + (hash(j, f, 93) * 2 | 0), 1, 1); } }
      glide.update(state);
      const w = state.world, eyes = [];
      for (const n of state.nests) if (Math.abs(n.y - row) <= 1) sprite(hg, SPRITES.nest, toPx(n.x + 0.5), surf[toPx(n.x + 0.5)], false, theme.ink, theme.rim);
      for (const c of state.carcasses) if (Math.abs(c.y - row) <= 1) { const px = toPx(c.x + 0.5); sprite(hg, c.kg > 0.8 ? SPRITES.carcass : SPRITES.carcassSmall, px, surf[px] + 1, (c.id & 1) === 1, theme.bone, theme.ink); }
      // the far ones first, so the near ones stand in front
      const list = state.animals.map((a) => [a, glide.get(a.id)]).filter(([a, p]) => p && Math.abs(p.y - (row + 0.5)) < NEAR + (a.sp === 'ashwing' ? 4 : 0)).sort((u, v) => u[1].y - v[1].y);
      for (const [a, p] of list) {
        const px = toPx(p.x);
        if (a.sp === 'ashwing') { const up = ((frame >> 3) + a.id) & 1; sprite(hg, up ? SPRITES.ashwingUp : SPRITES.ashwing, px, flyY(a.id), false, theme.mark, theme.rim, 1); continue; }
        const e = sprite(hg, spriteOf(a, t), px, surf[px] - 1, a.fx < 0, HUNTER[a.sp] ? theme.mark : theme.ink, theme.rim, 1);
        if (HUNTER[a.sp]) eyes.push(e);
      }
      const lv = nightLevel(hour);
      if (lv) { if (!nights.has(lv)) nights.set(lv, maskedNight(theme, lv, mask, W2, H2)); hg.drawImage(nights.get(lv), 0, 0); }
      hg.fillStyle = theme.hot;
      const fl = frame >> 3;
      for (let n = 0; n < lava.length; n += 2) if (hash(lava[n], lava[n + 1], fl) < 0.6) hg.fillRect(lava[n], lava[n + 1], 1, 1);
      if (lv >= 3) { hg.fillStyle = theme.eye; for (const [x, y] of eyes) hg.fillRect(x, y, 1, 1); }
      const lab = `ROW ${row}${selected !== null && state.animals.some((a) => a.id === selected) ? ` · FOLLOWING #${selected}` : ''}`;
      hg.fillStyle = theme.bg; hg.fillRect(1, H2 - 9, lab.length * 4 + 3, 8);
      ptext(hg, `ROW ${row}${selected !== null && state.animals.some((a) => a.id === selected) ? ` · FOLLOWING #${selected}` : ''}`, 3, H2 - 7, theme.ink);
      g.imageSmoothingEnabled = false;
      g.drawImage(half, 0, 0, VW, VH);
      // tags at full size, so the brackets match the map's
      drawTags(g, theme, tagged.filter((id) => list.some(([a]) => a.id === id)), selected, frame, view.where);
      lastState = state;
      return lv;
    },
    cellAt(state, px, py) {
      const x = Math.floor(px / 2 / PX);
      return x >= 0 && x < state.world.w ? { x, y: row } : null;
    },
    where(id) {
      const p = glide.get(id);
      if (!p || !surf || Math.abs(p.y - (row + 0.5)) >= NEAR + (p.fly ? 4 : 0)) return null;
      const px = toPx(p.x);
      return { x: px * 2, y: (p.fly ? flyY(id) : surf[px] - 1) * 2 };
    },
    nearest: (state, px, py, r) => nearestBy(state, view.where, px, py, r * 1.5),
    invalidate() { key = ''; busyDay = ''; },
  };
  const flyY = (id) => 12 + Math.round(hash(id, 1, 1) * 14);
  return view;
}
