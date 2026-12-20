// Characters: the valley as a terminal would print it. Every cell is one
// glyph of a 5 x 7 pixel font: ~ water, ^ conifer, " fern, . ground, # rock,
// * lava, / \ the cone. Animals are their letters (R H S I A), the young in
// lower case; a + is a body, o a nest. Plants show as glyphs going from
// full to sparse as they are grazed. Same layout as the map.

import {
  VW, VH, HUNTER, K, hash, fracOf,
  createGlide, nightOverlay, drawTags, nearestBy, isAdult,
} from './common.js';
import { nightLevel, TILE } from '../valley.js';

// 5 columns x 7 rows; '#' is ink
const F = {
  '~': ['.....', '.....', '.#...', '#.#.#', '...#.', '.....', '.....'],
  '=': ['.....', '.#...', '#.#.#', '...#.', '.#...', '#.#.#', '...#.'],
  '^': ['..#..', '.#.#.', '#...#', '.....', '.....', '.....', '.....'],
  'A^': ['..#..', '.###.', '..#..', '.###.', '#####', '..#..', '..#..'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  ',': ['.....', '.....', '.....', '.....', '..#..', '..#..', '.#...'],
  '.': ['.....', '.....', '.....', '.....', '.....', '..#..', '.....'],
  ':': ['.....', '..#..', '.....', '.....', '..#..', '.....', '.....'],
  '`': ['.#...', '..#..', '.....', '.....', '.....', '.....', '.....'],
  '#': ['.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.....', '.....'],
  '%': ['##..#', '##.#.', '..#..', '.#.##', '#..##', '.....', '.....'],
  '/': ['....#', '...#.', '..#..', '.#...', '#....', '.....', '.....'],
  '\\': ['#....', '.#...', '..#..', '...#.', '....#', '.....', '.....'],
  '|': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '.....'],
  '*': ['..#..', '#.#.#', '.###.', '#.#.#', '..#..', '.....', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  'o': ['.....', '.....', '.###.', '#...#', '#...#', '.###.', '.....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  r: ['.....', '.....', '#.##.', '##..#', '#....', '#....', '#....'],
  h: ['#....', '#....', '#.##.', '##..#', '#...#', '#...#', '#...#'],
  s: ['.....', '.....', '.####', '#....', '.###.', '....#', '####.'],
  i: ['..#..', '.....', '.##..', '..#..', '..#..', '..#..', '.###.'],
  a: ['.....', '.....', '.###.', '....#', '.####', '#...#', '.####'],
};
const LETTER = { reedback: 'R', hillmover: 'H', sickleclaw: 'S', ironjaw: 'I', ashwing: 'A' };

function glyph(g, ch, x, y) {
  const rows = F[ch];
  if (!rows) return;
  for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (rows[r][c] === '#') g.fillRect(x + 1 + c, y + r, 1, 1);
}

export function createGlyphs() {
  const glide = createGlide();
  let key = '', still = null, stillG = null, lava = [];

  function cellGlyph(w, x, y, phase) {
    const i = y * w.w + x, k = w.kind[i], f = fracOf(w, i), r = hash(x, y, 11);
    switch (k) {
      case K.WATER: return (x + y + phase) % 4 === 0 ? '=' : '~';
      case K.MUD: return r < 0.5 ? ',' : '.';
      case K.FERN: return f > 0.55 ? '"' : f > 0.2 ? "'" : '.';
      case K.CONIFER: return f > 0.55 ? 'A^' : f > 0.2 ? '^' : '.';
      case K.GROUND: return f > 0.6 ? ':' : r < 0.45 ? '.' : ' ';
      case K.ROCK: return r < 0.6 ? '#' : '%';
      case K.ASH: return r < 0.3 ? '`' : ' ';
      case K.SLOPE: return x < w.vx ? '/' : x > w.vx ? '\\' : '|';
      case K.LAVA: return '*';
    }
    return ' ';
  }

  function build(state, theme, phase) {
    const w = state.world;
    if (!still) { still = document.createElement('canvas'); still.width = VW; still.height = VH; stillG = still.getContext('2d'); }
    const g = stillG;
    g.fillStyle = theme.bg; g.fillRect(0, 0, VW, VH);
    lava = [];
    for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
      const ch = cellGlyph(w, x, y, phase);
      if (ch === '*') { lava.push(x, y); continue; }
      g.fillStyle = theme.ink;
      glyph(g, ch, x * TILE, y * TILE);
    }
  }

  const view = {
    draw(g, state, theme, { frame = 0, hour = state.time.hour, tagged = [], selected = null } = {}) {
      const t = state.time, phase = frame >> 5;
      const k = `${theme.id}|${state.seed}|${t.year}|${t.day}|${phase}`;
      if (k !== key) { build(state, theme, phase); key = k; }
      g.drawImage(still, 0, 0);
      glide.update(state);
      // whatever stands on a cell takes its glyph: bodies, nests, then the animals
      const put = (x, y, ch, col) => { g.fillStyle = theme.bg; g.fillRect(x * TILE, y * TILE, TILE, TILE); g.fillStyle = col; glyph(g, ch, x * TILE, y * TILE); };
      for (const n of state.nests) put(n.x, n.y, 'o', theme.ink);
      for (const c of state.carcasses) put(c.x, c.y, '+', theme.mark);
      const taken = new Set();
      for (const a of [...state.animals].sort((p, q) => a2(q) - a2(p))) {
        const p = glide.get(a.id);
        if (!p) continue;
        const x = Math.max(0, Math.min(state.world.w - 1, Math.floor(p.x))), y = Math.max(0, Math.min(state.world.h - 1, Math.floor(p.y)));
        if (taken.has(y * 1000 + x)) continue;   // one glyph per cell: the biggest wins
        taken.add(y * 1000 + x);
        const L = LETTER[a.sp];
        put(x, y, isAdult(a, state.time) ? L : L.toLowerCase(), HUNTER[a.sp] || a.sp === 'ashwing' ? theme.mark : theme.ink);
      }
      const lv = nightLevel(hour);
      if (lv) g.drawImage(nightOverlay(theme, lv), 0, 0);
      g.fillStyle = theme.hot;
      for (let n = 0; n < lava.length; n += 2) if (((frame >> 4) + lava[n] + lava[n + 1]) % 5) glyph(g, '*', lava[n] * TILE, lava[n + 1] * TILE);
      drawTags(g, theme, tagged, selected, frame, view.where);
      return lv;
    },
    cellAt(state, px, py) {
      const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
      return x >= 0 && y >= 0 && x < state.world.w && y < state.world.h ? { x, y } : null;
    },
    /** Animals sit on their cell's glyph, so the tag brackets frame the letter. */
    where(id) { const p = glide.get(id); return p ? { x: Math.floor(p.x) * TILE + 4, y: Math.floor(p.y) * TILE + 7 } : null; },
    nearest: (state, px, py, r) => nearestBy(state, view.where, px, py, r),
    invalidate() { key = ''; },
  };
  // the big ones go first, so they win the cell
  const ORDER = { ashwing: 0, reedback: 1, sickleclaw: 2, hillmover: 3, ironjaw: 4 };
  const a2 = (a) => ORDER[a.sp] ?? 0;
  return view;
}
