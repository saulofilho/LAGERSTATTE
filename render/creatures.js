// Animals, nests and carcasses on the valley view. Reads state, never writes it.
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
  // the hunters, drawn in the mark colour
  // Sickleclaw: small, upright, a hooked claw held forward; runs in packs
  sickleclaw: { r: ['....##', '....#.', '.####.', '##.#..', '...#..', '..#.#.'], ex: 5, ey: 0 },
  sickleclawYoung: { r: ['..#', '.##', '##.', '.#.'], ex: 2, ey: 0 },
  // Ironjaw: a heavy head, big jaw, small arms; waits at the ford
  ironjaw: { r: ['......###', '......#.#', '..######.', '#######..', '...#.#...', '..##.##..'], ex: 7, ey: 0 },
  ironjawYoung: { r: ['...##', '.####', '###..', '.#.#.'], ex: 3, ey: 0 },
  // Ashwing: wide wings, two frames of the beat
  ashwing: { r: ['#.....#', '.#.#.#.', '..###..'], ex: 3, ey: 2 },
  ashwingUp: { r: ['.......', '###.###', '..###..'], ex: 3, ey: 2 },
  ashwingYoung: { r: ['#...#', '.###.'], ex: 2, ey: 1 },
  nest: { r: ['.#.#.', '#.#.#'], ex: -1, ey: 0 },
  // a body: ribs over a spine, in bone colour; bones once the meat is gone
  carcass: { r: ['.#.#.#.', '#######', '.#.#.#.'], ex: -1, ey: 0 },
  carcassSmall: { r: ['#.#.#', '#####'], ex: -1, ey: 0 },
};

const HUNTER = { sickleclaw: true, ironjaw: true };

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
    draw(g, state, theme, frame = 0) {
      for (const n of state.nests) sprite(g, SPRITES.nest, n.x * TILE + TILE / 2, n.y * TILE + TILE - 2, false, theme.ink, theme.rim);
      for (const c of state.carcasses) {
        const big = c.kg > 0.8 || c.sp === 'hillmover' || c.sp === 'ironjaw';
        sprite(g, big ? SPRITES.carcass : SPRITES.carcassSmall, c.x * TILE + TILE / 2, c.y * TILE + TILE - 1, (c.id & 1) === 1, theme.bone, theme.ink);
      }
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
      const eyes = [], flyers = [];
      for (const [a, p] of list) {
        if (a.sp === 'ashwing') { flyers.push([a, p]); continue; }
        const s = isAdult(a, state.time) ? SPRITES[a.sp] : SPRITES[a.sp + 'Young'];
        const col = HUNTER[a.sp] ? theme.mark : theme.ink;
        const e = sprite(g, s, p.x, p.y, a.fx < 0, col, theme.rim, theme.halo);
        eyes.push({ x: e[0], y: e[1], kind: HUNTER[a.sp] ? 'hunter' : 'grazer' });
      }
      // Ashwings fly above everything; over a carcass they circle it
      for (const [a, p] of flyers) {
        let x = p.x, y = p.y - 8;
        const c = state.carcasses.find((k) => Math.hypot(k.x + 0.5 - a.x, k.y + 0.5 - a.y) < 2.5);
        if (c) {
          const t = frame / 40 + hash(a.id, 3, 7) * 6.283;
          x = c.x * TILE + TILE / 2 + Math.cos(t) * 9;
          y = c.y * TILE - 6 + Math.sin(t) * 4;
        }
        const up = ((frame >> 3) + a.id) & 1;
        const s = isAdult(a, state.time) ? (up ? SPRITES.ashwingUp : SPRITES.ashwing) : SPRITES.ashwingYoung;
        sprite(g, s, x, y, false, theme.mark, theme.rim, 1);
      }
      return eyes;
    },

    /** Night: grazers' eyes are a faint glint; hunters' eyes glow. */
    drawEyes(g, eyes, theme) {
      for (const e of eyes) {
        if (e.kind === 'hunter') {
          g.fillStyle = theme.eye;
          g.fillRect(e.x, e.y, 1, 1);
          g.fillRect(e.x + 1, e.y, 1, 1);
        } else {
          g.fillStyle = theme.bg;
          g.fillRect(e.x, e.y, 1, 1);
        }
      }
    },

    /** Where an animal was last drawn, in canvas pixels, or null. */
    where(id) {
      const p = shown.get(id);
      return p ? { x: p.x, y: p.y } : null;
    },

    /** Animals standing on cell (x, y). */
    at(state, x, y) {
      return state.animals.filter((a) => Math.floor(a.x) === x && Math.floor(a.y) === y);
    },
  };
}
