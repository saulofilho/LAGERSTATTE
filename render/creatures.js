// Animals and nests on the valley view. Reads state, never writes it.
// The sim moves animals once an hour; this keeps its own on-screen
// positions and glides them toward the sim's.

import { hash } from '../sim/rng.js';
import { isAdult } from '../sim/animals.js';
import { TILE } from './tiles.js';

export const SPRITES = {
  reedback: { r: ['.....##', '....###', '######.', '.#####.', '.#...#.'], ex: 6, ey: 0 },
  reedbackYoung: { r: ['..#', '###', '#.#'], ex: 2, ey: 0 },
  // the Hillmover: a long-necked giant, head held high, a heavy tail
  hillmover: { r: ['.......##', '.......#.', '..#####..', '########.', '.#####...', '.#.#.#...'], ex: 8, ey: 0 },
  hillmoverYoung: { r: ['...##', '.###.', '####.', '#.#..'], ex: 4, ey: 0 },
  nest: { r: ['.#.#.', '#.#.#'], ex: -1, ey: 0 },
};

/**
 * Draw a sprite with an outline `pad` pixels wide, so it reads on busy
 * terrain. (x, y) is the bottom centre. Returns the eye pixel.
 */
export function sprite(g, s, x, y, flip, col, out, pad = 1) {
  const r = s.r, w = r[0].length, h = r.length, x0 = Math.round(x - w / 2), y0 = Math.round(y - h);
  const on = (i, j) => r[j][flip ? w - 1 - i : i] === '#';
  if (out) {
    g.fillStyle = out;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (on(i, j)) g.fillRect(x0 + i - pad, y0 + j - pad, 1 + 2 * pad, 1 + 2 * pad);
  }
  g.fillStyle = col;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (on(i, j)) g.fillRect(x0 + i, y0 + j, 1, 1);
  return [x0 + (flip ? w - 1 - s.ex : s.ex), y0 + s.ey];
}

export function createCreatures() {
  const shown = new Map();   // id -> { x, y }

  function target(a) {
    return {
      x: a.x * TILE + Math.round((hash(a.id, 1, 7) - 0.5) * 2),
      y: a.y * TILE + 3 + Math.round((hash(a.id, 2, 7) - 0.5) * 2),
    };
  }

  return {
    /** Draw nests and animals; returns eye positions for the night pass. */
    draw(g, state, theme) {
      for (const n of state.nests) sprite(g, SPRITES.nest, n.x * TILE + TILE / 2, n.y * TILE + TILE - 2, false, theme.ink, theme.rim);
      const seen = new Set(), list = [];
      for (const a of state.animals) {
        seen.add(a.id);
        const t = target(a);
        let p = shown.get(a.id);
        if (!p || Math.hypot(t.x - p.x, t.y - p.y) > 40) { p = { ...t }; shown.set(a.id, p); }
        p.x += (t.x - p.x) * 0.15;
        p.y += (t.y - p.y) * 0.15;
        list.push([a, p]);
      }
      for (const id of shown.keys()) if (!seen.has(id)) shown.delete(id);
      list.sort((u, v) => u[1].y - v[1].y);
      const eyes = [];
      for (const [a, p] of list) {
        const s = isAdult(a, state.time) ? SPRITES[a.sp] : SPRITES[a.sp + 'Young'];
        const e = sprite(g, s, p.x, p.y, a.fx < 0, theme.ink, theme.rim, theme.halo);
        eyes.push({ x: e[0], y: e[1], kind: 'grazer' });
      }
      return eyes;
    },

    /** Night: grazers' eyes are a faint glint; predators' (Phase 4) will glow. */
    drawEyes(g, eyes, theme) {
      g.fillStyle = theme.bg;
      for (const e of eyes) g.fillRect(e.x, e.y, 1, 1);
    },

    /** Animals standing on cell (x, y). */
    at(state, x, y) {
      return state.animals.filter((a) => Math.floor(a.x) === x && Math.floor(a.y) === y);
    },
  };
}
