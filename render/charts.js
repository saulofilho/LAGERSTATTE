// Small pixel charts. Read-only.

import { ptext } from './font.js';
import { BAYER } from './tiles.js';

/** Plant cover per year: dithered band from dry-season low to wet-season high. */
export function drawPlantYears(canvas, state, theme, span = 100) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const L = 18, R = w - 4, T = 4, B = h - 10;
  g.fillStyle = theme.bg; g.fillRect(0, 0, w, h);
  g.fillStyle = theme.ink;
  const Y = (v) => Math.round(B - (B - T) * v);
  for (const v of [0, 0.5, 1]) {
    for (let x = L; x < R; x += 3) g.fillRect(x, Y(v), 1, 1);
    ptext(g, v === 0.5 ? '.5' : String(v), 2, Y(v) - 2, theme.ink);
  }
  const years = state.stats.perYear.slice(-span);
  const cur = state.stats.cur ? [{ year: state.time.year, ...state.stats.cur }] : [];
  const all = years.concat(cur);
  const first = all.length ? all[0].year : 0;
  const X = (yr) => L + Math.round(((R - L) * (yr - first)) / Math.max(1, span - 1));
  g.fillStyle = theme.ink;
  for (const y of all) {
    const x0 = X(y.year), x1 = Math.max(x0 + 1, X(y.year + 1));
    for (let x = x0; x < x1 && x < R; x++) {
      for (let yy = Y(y.plantsMax); yy <= Y(y.plantsMin); yy++) if (BAYER[yy & 3][x & 3] < 6) g.fillRect(x, yy, 1, 1);
      g.fillRect(x, Y(y.plantsMax), 1, 1);
      g.fillRect(x, Y(y.plantsMin), 1, 1);
    }
  }
  if (cur.length) { g.fillStyle = theme.mark; g.fillRect(X(state.time.year), T, 1, B - T); }
  ptext(g, `Y${first}`, L, B + 4, theme.ink);
  const lab = `Y${state.time.year}`;
  ptext(g, lab, R - lab.length * 4 + 1, B + 4, theme.ink);
}

/**
 * Animals per year, one band per species from the year's lowest to highest
 * count: Reedbacks in dense dither, Hillmovers in a sparse one with solid edges.
 */
const HERBIVORES = { reedback: { fill: 6, edge: false, letter: 'R' }, hillmover: { fill: 1, edge: true, letter: 'H' } };
export const HUNTERS = {
  sickleclaw: { fill: 6, edge: false, letter: 'S' },
  ironjaw: { fill: 1, edge: true, letter: 'I' },
  ashwing: { fill: 0, edge: false, letter: 'A' },
};

export function drawPopYears(canvas, state, theme, span = 100, STYLE = HERBIVORES, floor = 50) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const L = 18, R = w - 14, T = 4, B = h - 10;
  const years = state.stats.perYear.slice(-span);
  const cur = state.stats.cur ? [{ year: state.time.year, ...state.stats.cur }] : [];
  const all = years.concat(cur).filter((y) => y.pop);
  const hiOf = (y) => Math.max(0, ...Object.keys(STYLE).map((sp) => (y.pop[sp] ? y.pop[sp][1] : 0)));
  const step = floor >= 50 ? 50 : 10;
  const top = Math.max(floor, Math.ceil(Math.max(0, ...all.map(hiOf)) / step) * step);
  g.fillStyle = theme.bg; g.fillRect(0, 0, w, h);
  const Y = (v) => Math.round(B - (B - T) * (Math.max(0, v) / top));
  g.fillStyle = theme.ink;
  for (const v of [0, top / 2, top]) {
    for (let x = L; x < R; x += 3) g.fillRect(x, Y(v), 1, 1);
    ptext(g, String(v), 1, Y(v) - 2, theme.ink);
  }
  const first = all.length ? all[0].year : 0;
  const X = (yr) => L + Math.round(((R - L) * (yr - first)) / Math.max(1, span - 1));
  const last = {};
  for (const [sp, st] of Object.entries(STYLE)) {
    for (const y of all) {
      const b = y.pop[sp];
      if (!b || b[1] <= 0 || b[0] > b[1]) continue;
      const x0 = X(y.year), x1 = Math.max(x0 + 1, X(y.year + 1));
      for (let x = x0; x < x1 && x < R; x++) {
        for (let yy = Y(b[1]); yy <= Y(b[0]); yy++) if (BAYER[yy & 3][x & 3] < st.fill) g.fillRect(x, yy, 1, 1);
        g.fillRect(x, Y(b[1]), 1, 1);
        g.fillRect(x, Y(b[0]), 1, 1);
        if (st.edge) { g.fillRect(x, Y(b[1]) - 1, 1, 1); g.fillRect(x, Y(b[0]) + 1, 1, 1); }
      }
      last[sp] = b;
    }
  }
  // species letters at the right edge, at their latest band
  const used = [];
  for (const [sp, { letter }] of Object.entries(STYLE)) {
    if (!last[sp]) continue;
    let yy = Y((last[sp][0] + last[sp][1]) / 2) - 2;
    while (used.some((u) => Math.abs(u - yy) < 6)) yy -= 6;
    used.push(yy);
    ptext(g, letter, R + 4, yy, theme.ink);
  }
  if (cur.length) { g.fillStyle = theme.mark; g.fillRect(X(state.time.year), T, 1, B - T); }
  ptext(g, `Y${first}`, L, B + 4, theme.ink);
  const lab = `Y${state.time.year}`;
  ptext(g, lab, R - lab.length * 4 + 1, B + 4, theme.ink);
}
