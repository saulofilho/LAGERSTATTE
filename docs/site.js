// The landing page: draws the sample valley (docs/specimen.json, built by
// tools/build-site.mjs) with the app's own renderers. A copy of it runs live
// at the top; the strata, charts, chronicle and notebook read the sample.

import { parse } from './app/sim/state.js';
import { tick } from './app/sim/sim.js';
import { census } from './app/sim/animals.js';
import { THEMES, DEFAULT_THEME, applyTheme } from './app/render/palette.js';
import { createValley } from './app/render/valley.js';
import { createStrata } from './app/render/strata.js';
import { drawPopYears, drawTraitYears, HUNTERS } from './app/render/charts.js';
import { sentence, card } from './app/render/notebook.js';

const THEME_KEY = 'lagerstatte.theme';   // the same preference as the app
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const LAYERS = { dry: 'dry year', wet: 'wet year', flood: 'flood', ash: 'ash fall' };

const valley = createValley($('valley'));
const strata = createStrata($('strata'));
let sample, live, theme, rows = [], hover = null, frame = 0, acc = 0, last = 0;

function setTheme(id) {
  theme = THEMES[id] || THEMES[DEFAULT_THEME];
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme.id); } catch {}
  document.querySelectorAll('[data-theme]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === theme.id));
  valley.invalidate();
  if (sample) drawStill();
}

function drawStill() {
  rows = strata.draw(sample, theme, { hover });
  drawTraitYears($('traits'), sample, theme, 'speed');
  drawPopYears($('pop'), sample, theme);
  drawPopYears($('hunters'), sample, theme, 100, HUNTERS, 10);
}

function readLayer(L) {
  if (!L) return 'hover a layer to read it';
  const ev = sample.chronicle.filter((c) => c.year === L.year && (c.kind === 'flood' || c.kind === 'eruption')).map(sentence).join(' ');
  return `Year ${L.year} · ${LAYERS[L.type]} · ${L.fossils.length} fossil${L.fossils.length === 1 ? '' : 's'}` + (ev ? ` · ${ev}` : '');
}

function hud() {
  const t = live.time, c = census(live);
  $('hud').textContent = `YEAR ${t.year} · DAY ${t.day + 1} · ${String(t.hour).padStart(2, '0')}:00 · REEDBACK ${c.reedback.total} · HILLMOVER ${c.hillmover.total} · ` +
    `SICKLECLAW ${c.sickleclaw.total} · IRONJAW ${c.ironjaw.total} · ASHWING ${c.ashwing.total} · MUDGAR ${Math.round(live.fish)}`;
}

function loop(now) {
  const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
  last = now; frame++;
  acc += dt * 6;
  while (acc >= 1) { tick(live); acc -= 1; }
  valley.draw(live, theme, { frame, tagged: live.notebook.tagged });
  if (frame % 15 === 0) hud();
  requestAnimationFrame(loop);
}

async function main() {
  let saved = DEFAULT_THEME;
  try { saved = localStorage.getItem(THEME_KEY) || DEFAULT_THEME; } catch {}
  setTheme(saved);
  document.querySelectorAll('[data-theme]').forEach((b) => (b.onclick = () => setTheme(b.dataset.theme)));
  try {
    const text = await (await fetch('specimen.json')).text();
    sample = parse(text);
    live = parse(text);
  } catch {
    $('hud').textContent = 'The sample valley could not be loaded. Open the valley to start a fresh one.';
    return;
  }
  drawStill();
  $('seedNote').textContent = `Seed ${sample.seed}, ${sample.time.year} years in, running here at six hours a second. In the app, ?seed=${sample.seed} starts this same valley from its first dawn.`;
  // a few telling records: eruptions, traits on the move, lines, kinds gone
  const pick = sample.chronicle.filter((c) => ['eruption', 'trait', 'line', 'gone', 'elder'].includes(c.kind)).slice(-7).reverse();
  $('chron').innerHTML = pick.map((c) => `<li><span class="yr">Year ${c.year}</span>${esc(sentence(c))}</li>`).join('');
  const id = sample.notebook.tagged[0], c = id !== undefined ? card(sample, id) : null;
  $('card').innerHTML = c ? c.lines.map((l) => `<li>${esc(l)}</li>`).join('') : '';
  const cv = $('strata');
  cv.onmousemove = (e) => {
    const r = cv.getBoundingClientRect(), L = strata.layerAt(rows, ((e.clientY - r.top) / r.height) * cv.height);
    const y = L ? L.year : null;
    if (y !== hover) { hover = y; $('layer').textContent = readLayer(L); rows = strata.draw(sample, theme, { hover }); }
  };
  cv.onmouseleave = () => { hover = null; $('layer').textContent = readLayer(null); rows = strata.draw(sample, theme, { hover }); };
  hud();
  requestAnimationFrame(loop);
}

main();
