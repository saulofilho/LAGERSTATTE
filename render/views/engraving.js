// Engraving: the valley as a plate from an old monograph. Hatching in place
// of dither (denser where plants are thicker), cross-hatched forest, stippled
// mud, wavy-line water, inked edges where the land changes, a ruled frame
// and a caption. The animals are inked silhouettes; tagged ones are labelled
// FIG. 1, FIG. 2 ... as in a plate's key. Same layout as the map.

import {
  VW, VH, K, BAYER, SPRITES, sprite, hash, fracOf, relief,
  createGlide, spriteOf, nightOverlay, nearestBy, pixels, u32, fishGlints,
} from './common.js';
import { nightLevel, TILE } from '../valley.js';
import { ptext, ptextWidth } from '../font.js';
import { NAMES } from '../notebook.js';

// pixels where the land changes and is worth an inked edge
const EDGED = new Set([K.WATER, K.CONIFER, K.ROCK, K.SLOPE, K.MUD]);

export function createEngraving() {
  const glide = createGlide();
  let key = '', still = null, lava = [], water = [];

  function build(state, theme, phase) {
    const w = state.world, rel = relief(state), P = pixels(VW, VH);
    const bg = u32(theme.bg), ink = u32(theme.ink), hot = u32(theme.hot);
    P.fill(bg);
    lava = []; water = [];
    const kindAt = (px, py) => {
      const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
      return x < 0 || y < 0 || x >= w.w || y >= w.h ? -1 : w.kind[y * w.w + x];
    };
    const cx = (w.vx + 0.5) * TILE, cy = (w.vy + 0.5) * TILE;
    for (let py = 0; py < VH; py++) for (let px = 0; px < VW; px++) {
      const x = Math.floor(px / TILE), y = Math.floor(py / TILE), i = y * w.w + x, k = w.kind[i], f = fracOf(w, i);
      let on = false;
      switch (k) {
        case K.FERN: { const sp = 8 - Math.round(f * 5); on = (px + py) % sp === 0 && hash(px, py, 1) < 0.92; break; }
        case K.CONIFER: { const sp = 7 - Math.round(f * 3); on = (px + py) % sp === 0 || (px - py + 1024) % sp === 0; break; }
        case K.GROUND: on = f > 0.45 ? (px + py) % 10 === 0 && hash(px, py, 2) < 0.7 : hash(px, py, 3) < 0.025 + f * 0.03; break;
        case K.MUD: on = (px & 1) === 0 && (py & 1) === 0 && hash(px, py, 4) < 0.45; break;
        case K.ROCK: on = py % 3 === 0 && hash(px >> 2, py, 5) < 0.65; break;
        case K.WATER: on = (py + Math.round(Math.sin(px * 0.35 + py * 0.2 + phase * 0.5) * 1.5)) % 3 === 0; if (px % 9 === 4 && py % 6 === 3) water.push([px, py]); break;
        case K.ASH: on = hash(px, py, 6) < 0.05; break;
        case K.SLOPE: {
          // hachures running down the cone, thinning toward its foot
          const a = Math.atan2(py - cy, px - cx), d = Math.hypot(px - cx, (py - cy) * 1.25) / TILE;
          on = Math.floor((a / Math.PI) * 40 + 99) % 3 === 0 && hash(px, py, 7) < 1.15 - d / 7;
          break;
        }
        case K.LAVA: P.set(px, py, hash(px, py, 8) < 0.55 ? hot : bg); lava.push(px, py); continue;
      }
      // the shaded side of slopes: extra hatching where the land falls to the south east
      if (!on && k !== K.WATER) {
        const dz = rel[i] - rel[Math.min(w.h - 1, y + 1) * w.w + Math.min(w.w - 1, x + 1)];
        if (dz > 0.08 && (px - py + 1024) % 4 === 0 && hash(px, py, 10) < dz * 4) on = true;
      }
      // inked edges where the land changes, a doubled line for the river
      const kr = kindAt(px + 1, py), kd = kindAt(px, py + 1);
      if ((kr >= 0 && kr !== k && (EDGED.has(k) || EDGED.has(kr))) || (kd >= 0 && kd !== k && (EDGED.has(k) || EDGED.has(kd)))) on = true;
      if (k !== K.WATER && (kindAt(px + 2, py) === K.WATER || kindAt(px - 2, py) === K.WATER) && kindAt(px + 1, py) !== K.WATER && kindAt(px - 1, py) !== K.WATER) on = true;
      if (on) P.set(px, py, ink);
    }
    // the plate's ruled frame
    for (const [o, t] of [[2, 2], [6, 1]]) for (let n = 0; n < t; n++) {
      for (let x = o + n; x < VW - o - n; x++) { P.set(x, o + n, ink); P.set(x, VH - 1 - o - n, ink); }
      for (let y = o + n; y < VH - o - n; y++) { P.set(o + n, y, ink); P.set(VW - 1 - o - n, y, ink); }
    }
    for (let x = 3; x < VW - 3; x++) for (let y = 3; y < 6; y++) P.set(x, y, bg);
    for (let x = 3; x < VW - 3; x++) for (let y = VH - 6; y < VH - 3; y++) P.set(x, y, bg);
    for (let y = 3; y < VH - 3; y++) for (let x = 3; x < 6; x++) { P.set(x, y, bg); P.set(VW - 1 - x, y, bg); }
    still = P.flush();
  }

  const pos = (p) => ({ x: p.x * TILE, y: p.y * TILE + 3 });

  const view = {
    draw(g, state, theme, { frame = 0, hour = state.time.hour, tagged = [] } = {}) {
      const t = state.time, phase = 0;   // an engraving holds still; rebuilt once a day
      const k = `${theme.id}|${state.seed}|${t.year}|${t.day}|${phase}`;
      if (k !== key) { build(state, theme, phase); key = k; }
      g.drawImage(still, 0, 0);
      fishGlints(g, state, theme, frame, water);
      glide.update(state);
      for (const n of state.nests) sprite(g, SPRITES.nest, n.x * TILE + 4, n.y * TILE + 6, false, theme.ink, theme.bg);
      for (const c of state.carcasses) sprite(g, c.kg > 0.8 ? SPRITES.carcass : SPRITES.carcassSmall, c.x * TILE + 4, c.y * TILE + 7, (c.id & 1) === 1, theme.bg, theme.ink);
      const list = state.animals.map((a) => [a, glide.get(a.id)]).filter(([, p]) => p).sort((u, v) => u[1].y - v[1].y);
      for (const [a, p] of list) {
        const { x, y } = pos(p);
        if (a.sp === 'ashwing') { sprite(g, ((frame >> 3) + a.id) & 1 ? SPRITES.ashwingUp : SPRITES.ashwing, x, y - 8, false, theme.ink, theme.bg, 1); continue; }
        // every animal inked with a halo of paper; hunters get a hatched shadow
        sprite(g, spriteOf(a, t), x, y, a.fx < 0, theme.ink, theme.bg, 1);
        if (a.sp === 'sickleclaw' || a.sp === 'ironjaw') { g.fillStyle = theme.ink; for (let d = -3; d <= 3; d += 2) g.fillRect(Math.round(x) + d, Math.round(y) + 1, 1, 1); }
      }
      const lv = nightLevel(hour);
      if (lv) g.drawImage(nightOverlay(theme, lv), 0, 0);
      if (lv) { g.fillStyle = theme.hot; const fl = frame >> 3; for (let n = 0; n < lava.length; n += 2) if (hash(lava[n], lava[n + 1], fl) < 0.45) g.fillRect(lava[n], lava[n + 1], 1, 1); }
      // the key: tagged animals as figures, with a leader to a label
      const figs = tagged.map((id) => [id, glide.get(id), state.animals.find((a) => a.id === id)]).filter(([, p, a]) => p && a);
      figs.forEach(([id, p, a], n) => {
        const { x, y } = pos(p), right = x < VW - 60, lx = Math.round(x + (right ? 14 : -40)), ly = Math.round(y - 20 - (n % 3) * 5);
        g.fillStyle = theme.mark;
        for (let s = 0; s <= 1; s += 1 / 24) g.fillRect(Math.round(x + (lx + (right ? 0 : 26) - x) * s), Math.round(y - 6 + (ly + 6 - (y - 6)) * s), 1, 1);
        const label = `FIG.${n + 1}`;
        g.fillStyle = theme.bg; g.fillRect(lx - 2, ly - 2, ptextWidth(label) + 4, 9);
        ptext(g, label, lx, ly, theme.mark);
      });
      // the caption, on a strip of paper over the bottom of the plate
      const cap = `PL. ${roman(state.time.year % 400 || 1)} · THE VALLEY OF SEED ${state.seed}, YEAR ${t.year}` + (figs.length ? ` · FIG. ${figs.map(([, , a], n) => `${n + 1} ${NAMES[a.sp].toUpperCase()}`).join(', ')}` : '');
      const cw = Math.min(VW - 24, ptextWidth(cap) + 8);
      g.fillStyle = theme.bg; g.fillRect(10, VH - 20, cw, 11);
      g.fillStyle = theme.ink; g.fillRect(10, VH - 20, cw, 1);
      ptext(g, cap.slice(0, Math.floor((VW - 32) / 4)), 14, VH - 17, theme.ink);
      return lv;
    },
    cellAt(state, px, py) {
      const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
      return x >= 0 && y >= 0 && x < state.world.w && y < state.world.h ? { x, y } : null;
    },
    where(id) { const p = glide.get(id); if (!p) return null; const q = pos(p); return p.fly ? { x: q.x, y: q.y - 8 } : q; },
    nearest: (state, px, py, r) => nearestBy(state, view.where, px, py, r),
    invalidate() { key = ''; },
  };
  return view;
}

function roman(n) {
  const R = [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, c] of R) while (n >= v) { s += c; n -= v; }
  return s;
}
