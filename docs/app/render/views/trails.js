// Telemetry trails: every animal leaves the track of its last two days,
// fading as it ages, over a ghost of the map. Hunters in the mark colour,
// deaths as crosses where the track ends. It shows what the map hides:
// herds moving as one, the paths they choose, where the hunts happen.
//
// The tracks are what this view has watched: positions are recorded every
// in-game hour while the valley runs (in any view), and a skip clears them.

import {
  VW, VH, HUNTER, K, BAYER, SPRITES, sprite, hash, fracOf,
  createGlide, nightOverlay, drawTags, nearestBy, pixels, u32,
} from './common.js';
import { nightLevel, TILE } from '../valley.js';
import { ptext } from '../font.js';

const HOURS = 48;

export function createTrails() {
  const glide = createGlide();
  const tracks = new Map();   // id -> { sp, p: [[x, y], ...] }
  const dead = [];            // { x, y, sp, at }
  let clock = -1, seed = -1, key = '', still = null;

  /** Record one point per animal per in-game hour; a jump in time starts over. */
  function observe(state) {
    const t = state.time, now = (t.year * 120 + t.day) * 24 + t.hour;
    if (state.seed !== seed || now < clock || now - clock > 2) { tracks.clear(); dead.length = 0; seed = state.seed; clock = now; }
    if (now === clock && tracks.size) return;
    clock = now;
    const alive = new Set();
    for (const a of state.animals) {
      alive.add(a.id);
      let tr = tracks.get(a.id);
      if (!tr) tracks.set(a.id, (tr = { sp: a.sp, p: [] }));
      tr.p.push([a.x, a.y]);
      if (tr.p.length > HOURS) tr.p.shift();
    }
    for (const [id, tr] of tracks) if (!alive.has(id)) {
      const [x, y] = tr.p.at(-1);
      dead.push({ x, y, sp: tr.sp, at: now, p: tr.p });
      tracks.delete(id);
    }
    while (dead.length && now - dead[0].at > HOURS) dead.shift();
  }

  function build(state, theme) {
    const w = state.world, P = pixels(VW, VH), bg = u32(theme.bg), ink = u32(theme.ink), hot = u32(theme.hot);
    P.fill(bg);
    // the map as a ghost: the river, the cone and the forest, sparse
    for (let py = 0; py < VH; py++) for (let px = 0; px < VW; px++) {
      const i = Math.floor(py / TILE) * w.w + Math.floor(px / TILE), k = w.kind[i], b = BAYER[py & 3][px & 3];
      if ((k === K.WATER && b < 4) || (k === K.SLOPE && b < 2) || (k === K.CONIFER && b < 1 + fracOf(w, i)) || (k === K.ROCK && b < 1) || (k === K.MUD && b === 15)) P.set(px, py, ink);
      else if (k === K.LAVA && b < 6) P.set(px, py, hot);
    }
    // a survey grid every eight cells
    for (let x = 0; x < VW; x += 64) for (let y = 0; y < VH; y += 3) P.set(x, y, ink);
    for (let y = 0; y < VH; y += 64) for (let x = 0; x < VW; x += 3) P.set(x, y, ink);
    still = P.flush();
  }

  function trackLine(g, p, keepFrom) {
    for (let i = 1; i < p.length; i++) {
      const age = (p.length - 1 - i) / HOURS;   // 0 newest .. 1 oldest
      let x0 = p[i - 1][0] * TILE, y0 = p[i - 1][1] * TILE;
      const x1 = p[i][0] * TILE, y1 = p[i][1] * TILE, n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let s = 0; s <= n; s++) {
        const x = Math.round(x0 + ((x1 - x0) * s) / n), y = Math.round(y0 + ((y1 - y0) * s) / n);
        if (BAYER[y & 3][x & 3] / 16 >= Math.max(0, age - 0.35) / 0.65 * keepFrom) g.fillRect(x, y, 1, 1);   // the last day solid, the day before fading
      }
    }
  }

  const view = {
    observe,
    draw(g, state, theme, { frame = 0, hour = state.time.hour, tagged = [], selected = null } = {}) {
      observe(state);
      const t = state.time, k = `${theme.id}|${state.seed}|${t.year}|${t.day}`;
      if (k !== key) { build(state, theme); key = k; }
      g.drawImage(still, 0, 0);
      const lv = nightLevel(hour);
      if (lv) g.drawImage(nightOverlay(theme, Math.min(lv, 2)), 0, 0);   // tracks stay readable at night
      glide.update(state);
      // tracks: grazers in ink, hunters and Ashwings in the mark colour, tagged ones solid
      for (const [id, tr] of tracks) {
        const mine = tagged.includes(id);
        g.fillStyle = HUNTER[tr.sp] || tr.sp === 'ashwing' ? theme.mark : theme.ink;
        const p = glide.get(id);
        trackLine(g, p ? [...tr.p, [p.x, p.y]] : tr.p, mine ? 0 : 0.95);
      }
      for (const d of dead) {
        g.fillStyle = theme.ink;
        trackLine(g, d.p, 0.95);
        g.fillStyle = theme.mark;
        const x = Math.round(d.x * TILE), y = Math.round(d.y * TILE);
        for (let s = -2; s <= 2; s++) { g.fillRect(x + s, y + s, 1, 1); g.fillRect(x + s, y - s, 1, 1); }
      }
      for (const c of state.carcasses) sprite(g, c.kg > 0.8 ? SPRITES.carcass : SPRITES.carcassSmall, c.x * TILE + 4, c.y * TILE + 7, (c.id & 1) === 1, theme.bone, theme.ink);
      for (const n of state.nests) { g.fillStyle = theme.ink; g.fillRect(n.x * TILE + 2, n.y * TILE + 3, 4, 2); g.fillStyle = theme.bg; g.fillRect(n.x * TILE + 3, n.y * TILE + 3, 2, 1); }
      // the animals now: a dot with a heading tick
      for (const a of state.animals) {
        const p = glide.get(a.id);
        if (!p) continue;
        const x = Math.round(p.x * TILE), y = Math.round(p.y * TILE), big = a.sp === 'hillmover' || a.sp === 'ironjaw';
        g.fillStyle = theme.bg; g.fillRect(x - 2, y - 2, big ? 6 : 5, big ? 6 : 5);
        g.fillStyle = HUNTER[a.sp] || a.sp === 'ashwing' ? theme.mark : theme.ink;
        g.fillRect(x - 1, y - 1, big ? 4 : 3, big ? 4 : 3);
        g.fillRect(x + (a.fx < 0 ? -3 : big ? 3 : 2), y, 1, 1);
      }
      drawTags(g, theme, tagged, selected, frame, view.where);
      const label = `LAST ${HOURS} HOURS · ${tracks.size} TRACKS · ${dead.length} ENDED`;
      g.fillStyle = theme.bg; g.fillRect(2, VH - 10, label.length * 4 + 3, 8);
      ptext(g, label, 4, VH - 8, theme.ink);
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
