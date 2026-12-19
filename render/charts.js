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

/** Reedbacks per year: band from the year's lowest to highest count. */
export function drawPopYears(canvas, state, theme, span = 100) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const L = 18, R = w - 4, T = 4, B = h - 10;
  const years = state.stats.perYear.slice(-span);
  const cur = state.stats.cur ? [{ year: state.time.year, ...state.stats.cur }] : [];
  const all = years.concat(cur).filter((y) => y.popMax !== undefined && y.popMax > 0);
  const top = Math.max(50, Math.ceil(Math.max(0, ...all.map((y) => y.popMax)) / 50) * 50);
  g.fillStyle = theme.bg; g.fillRect(0, 0, w, h);
  const Y = (v) => Math.round(B - (B - T) * (v / top));
  g.fillStyle = theme.ink;
  for (const v of [0, top / 2, top]) {
    for (let x = L; x < R; x += 3) g.fillRect(x, Y(v), 1, 1);
    ptext(g, String(v), 1, Y(v) - 2, theme.ink);
  }
  const first = all.length ? all[0].year : 0;
  const X = (yr) => L + Math.round(((R - L) * (yr - first)) / Math.max(1, span - 1));
  for (const y of all) {
    const x0 = X(y.year), x1 = Math.max(x0 + 1, X(y.year + 1));
    for (let x = x0; x < x1 && x < R; x++) {
      for (let yy = Y(y.popMax); yy <= Y(y.popMin); yy++) if (BAYER[yy & 3][x & 3] < 6) g.fillRect(x, yy, 1, 1);
      g.fillRect(x, Y(y.popMax), 1, 1);
      g.fillRect(x, Y(y.popMin), 1, 1);
    }
  }
  if (cur.length) { g.fillStyle = theme.mark; g.fillRect(X(state.time.year), T, 1, B - T); }
  ptext(g, `Y${first}`, L, B + 4, theme.ink);
  const lab = `Y${state.time.year}`;
  ptext(g, lab, R - lab.length * 4 + 1, B + 4, theme.ink);
}
