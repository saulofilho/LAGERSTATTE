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

/**
 * One trait over the whole record: each species' yearly mean as a line;
 * for the Reedbacks also the spread (mean ± one standard deviation) as a
 * dithered band. Hunters in the mark colour. The scale fits the data.
 */
export function drawTraitYears(canvas, state, theme, trait = 'speed') {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const L = 22, R = w - 14, T = 4, B = h - 10;
  const years = state.stats.perYear.filter((y) => y.traits);
  g.fillStyle = theme.bg; g.fillRect(0, 0, w, h);
  const SHOW = [
    ['reedback', 'R', theme.ink, true],
    ['hillmover', 'H', theme.ink, false],
    ['sickleclaw', 'S', theme.mark, false],
  ];
  let lo = Infinity, hi = -Infinity;
  for (const y of years) for (const [sp, , , band] of SHOW) {
    const v = y.traits[sp] && y.traits[sp][trait];
    if (!v) continue;
    lo = Math.min(lo, band ? v[0] - v[1] : v[0]); hi = Math.max(hi, band ? v[0] + v[1] : v[0]);
  }
  if (!years.length || !Number.isFinite(lo)) {
    ptext(g, 'NO YEARS YET', L, (T + B) / 2 - 2, theme.ink);
    return;
  }
  const pad = Math.max(0.02, (hi - lo) * 0.1);
  lo -= pad; hi += pad;
  const Y = (v) => Math.round(B - ((B - T) * (v - lo)) / (hi - lo));
  g.fillStyle = theme.ink;
  for (const v of [lo + pad, (lo + hi) / 2, hi - pad]) {
    for (let x = L; x < R; x += 3) g.fillRect(x, Y(v), 1, 1);
    ptext(g, v.toFixed(2).replace(/^0/, ''), 1, Y(v) - 2, theme.ink);
  }
  const first = years[0].year, last = years[years.length - 1].year;
  const X = (yr) => L + Math.round(((R - L) * (yr - first)) / Math.max(1, last - first));
  // one value per pixel column: the mean of the years that fall on it
  const columns = (sp, k) => {
    const out = new Map();
    for (const y of years) {
      const v = y.traits[sp] && y.traits[sp][trait];
      if (!v) continue;
      const x = X(y.year), c = out.get(x) || [0, 0];
      c[0] += v[k]; c[1]++; out.set(x, c);
    }
    return [...out].map(([x, [s, n]]) => [x, s / n]);
  };
  const ends = [];
  for (const [sp, letter, col, band] of SHOW) {
    const m = columns(sp, 0);
    if (!m.length) continue;
    g.fillStyle = col;
    if (band) {
      const sd = new Map(columns(sp, 1));
      for (const [x, v] of m) {
        const s = sd.get(x) || 0;
        for (let yy = Y(v + s); yy <= Y(v - s); yy++) if (BAYER[yy & 3][x & 3] < 3) g.fillRect(x, yy, 1, 1);
      }
    }
    let prev = null;
    for (const [x, v] of m) {
      const yy = Y(v);
      if (prev && prev[0] === x - 1) {
        const a = Math.min(prev[1], yy), b = Math.max(prev[1], yy);
        g.fillRect(x, a, 1, b - a + 1);
      } else g.fillRect(x, yy, 1, 1);
      if (!band) g.fillRect(x, yy + 1, 1, 1);   // the lines without a band are drawn thicker
      prev = [x, yy];
    }
    ends.push([letter, col, prev[1]]);
  }
  const used = [];
  for (const [letter, col, yy0] of ends) {
    let yy = yy0 - 2;
    while (used.some((u) => Math.abs(u - yy) < 6)) yy -= 6;
    used.push(yy);
    ptext(g, letter, R + 4, yy, col);
  }
  ptext(g, `Y${first}`, L, B + 4, theme.ink);
  const lab = `Y${last}`;
  ptext(g, lab, R - lab.length * 4 + 1, B + 4, theme.ink);
}
