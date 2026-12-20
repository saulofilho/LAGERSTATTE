// Wires the real clock to the sim, and the sim to the renderers.
// This is the only place that touches the DOM clock, localStorage or input.

import { RULES } from './sim/rules.js';
import { createState, serialize, parse, SaveError } from './sim/state.js';
import { tick, skip, seasonOf } from './sim/sim.js';
import { KINDS, capOf } from './sim/world.js';
import { totals } from './sim/plants.js';
import { census } from './sim/animals.js';
import { THEMES, DEFAULT_THEME, applyTheme } from './render/palette.js';
import { createValley, TILE } from './render/valley.js';
import { drawPlantYears, drawPopYears, drawTraitYears, HUNTERS } from './render/charts.js';

const SAVE_KEY = 'lagerstatte.save';
const THEME_KEY = 'lagerstatte.theme';     // a UI preference, never part of the sim state
const SPEEDS = [1, 6, 24, 96];              // in-game hours per real second

const $ = (id) => document.getElementById(id);
const valleyCv = $('valley'), plantsCv = $('plants'), popCv = $('pop'), huntCv = $('hunters'), traitCv = $('traits');
const valley = createValley(valleyCv);

let trait = 'speed';
let state, theme, view = 'land', speedIdx = 0, paused = false, frame = 0, acc = 0, last = 0, hover = null;

function status(msg, warn = false) {
  const el = $('status');
  el.textContent = msg;
  el.classList.toggle('warn', warn);
}

// ---------- state lifecycle ----------
function newValley(seed) {
  state = createState(seed);
  $('seed').value = state.seed;
  save();
  valley.invalidate();
  status(`New valley from seed ${state.seed}.`);
}

function save() {
  try { localStorage.setItem(SAVE_KEY, serialize(state)); } catch { status('Could not save (storage full or blocked).', true); }
}

function boot() {
  const q = new URLSearchParams(location.search).get('seed');
  if (q !== null && /^\d+$/.test(q)) return newValley(Number(q) >>> 0);
  const text = localStorage.getItem(SAVE_KEY);
  if (text) {
    try {
      state = parse(text);
      $('seed').value = state.seed;
      status(`Resumed the valley from seed ${state.seed}, year ${state.time.year}.`);
      return;
    } catch (e) {
      newValley(212);
      status(e instanceof SaveError ? `The saved valley was refused (${e.errors[0]}); started a new one.` : 'The saved valley could not be read; started a new one.', true);
      return;
    }
  }
  newValley(212);
}

// ---------- theme and view ----------
function setTheme(id) {
  theme = THEMES[id] || THEMES[DEFAULT_THEME];
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme.id); } catch {}
  document.querySelectorAll('[data-theme]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === theme.id));
  valley.invalidate();
}
function setTrait(t) {
  trait = t;
  document.querySelectorAll('[data-trait]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.trait === trait));
  if (state) drawTraitYears(traitCv, state, theme, trait);
}

function setView(v) {
  view = v;
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === view));
  valley.invalidate();
}
function setSpeed(i) {
  speedIdx = i;
  paused = false;
  document.querySelectorAll('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.speed === i));
  $('pause').setAttribute('aria-pressed', 'false');
}
function togglePause() {
  paused = !paused;
  $('pause').setAttribute('aria-pressed', String(paused));
}
function doSkip(days, label) {
  const t0 = performance.now();
  skip(state, days);
  save();
  valley.invalidate();
  status(`Skipped ${label} in ${Math.round(performance.now() - t0)} ms.`);
}

// ---------- HUD ----------
const pad = (n) => String(n).padStart(2, '0');
function hud() {
  const t = state.time, { biomass, cap } = totals(state.world), c = census(state);
  $('hud').textContent =
    `YEAR ${t.year} · DAY ${t.day + 1}/${RULES.time.daysPerYear} · ${pad(t.hour)}:00 · ${seasonOf(t.day).toUpperCase()} SEASON · ` +
    `REEDBACK ${c.reedback.total} (${c.reedback.young} YOUNG) IN ${c.herds} HERD${c.herds === 1 ? '' : 'S'} · ` +
    `HILLMOVER ${c.hillmover.total} (${c.hillmover.young} YOUNG) · SICKLECLAW ${c.sickleclaw.total} · IRONJAW ${c.ironjaw.total} · ` +
    `ASHWING ${c.ashwing.total} · CARCASSES ${state.carcasses.length} · NESTS ${c.nests} · PLANTS ${Math.round((100 * biomass) / cap)}%` +
    (paused ? ' · PAUSED' : '');
  if (hover) {
    const w = state.world, i = hover.y * w.w + hover.x, k = w.kind[i], cap1 = capOf(k, w.fert[i]);
    const here = valley.animalsAt(state, hover.x, hover.y);
    const names = { reedback: 'Reedback', hillmover: 'Hillmover', sickleclaw: 'Sickleclaw', ironjaw: 'Ironjaw', ashwing: 'Ashwing' };
    const who = Object.entries(names).map(([sp, nm]) => [here.filter((a) => a.sp === sp).length, nm]).filter(([n]) => n)
      .map(([n, nm]) => `${n} ${nm}${n > 1 ? 's' : ''}`).join(', ');
    const body = state.carcasses.find((b) => b.x === hover.x && b.y === hover.y);
    const dead = body ? ` · the body of a ${names[body.sp]} (${body.cause}), ${body.kg.toFixed(1)} meat left` : '';
    $('cell').textContent = `cell ${hover.x},${hover.y} · ${KINDS[k]} · food ${w.biomass[i].toFixed(2)} / ${cap1.toFixed(2)} · fertility ${w.fert[i].toFixed(2)}` + (who ? ` · ${who}` : '') + dead;
  } else $('cell').textContent = `seed ${state.seed} · hover the map to read a cell`;
}

// ---------- loop ----------
function loop(now) {
  const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
  last = now;
  frame++;
  if (!paused) {
    acc += dt * SPEEDS[speedIdx];
    const dayBefore = state.time.day;
    let n = 0;
    while (acc >= 1 && n < 400) { tick(state); acc -= 1; n++; }
    if (state.time.day !== dayBefore) save();
  }
  valley.draw(state, theme, { view, frame });
  if (frame % 15 === 0) { hud(); drawPlantYears(plantsCv, state, theme); drawPopYears(popCv, state, theme); drawPopYears(huntCv, state, theme, 100, HUNTERS, 10); }
  if (frame % 60 === 0) drawTraitYears(traitCv, state, theme, trait);
  requestAnimationFrame(loop);
}

// ---------- input ----------
document.querySelectorAll('[data-theme]').forEach((b) => (b.onclick = () => setTheme(b.dataset.theme)));
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
document.querySelectorAll('[data-trait]').forEach((b) => (b.onclick = () => setTrait(b.dataset.trait)));
setTrait(trait);
document.querySelectorAll('[data-speed]').forEach((b) => (b.onclick = () => setSpeed(+b.dataset.speed)));
$('pause').onclick = togglePause;
$('skipDay').onclick = () => doSkip(1, 'a day');
$('skipSeason').onclick = () => doSkip(RULES.time.wetDays, 'a season');
$('skipYear').onclick = () => doSkip(RULES.time.daysPerYear, 'a year');
$('skip10').onclick = () => doSkip(RULES.time.daysPerYear * 10, 'ten years');
$('newSeed').onclick = () => newValley(Number($('seed').value) >>> 0);
$('randSeed').onclick = () => newValley(crypto.getRandomValues(new Uint32Array(1))[0]);

valleyCv.onmousemove = (e) => {
  const r = valleyCv.getBoundingClientRect();
  const x = Math.floor(((e.clientX - r.left) / r.width) * state.world.w), y = Math.floor(((e.clientY - r.top) / r.height) * state.world.h);
  hover = x >= 0 && y >= 0 && x < state.world.w && y < state.world.h ? { x, y } : null;
};
valleyCv.onmouseleave = () => (hover = null);

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === ' ') { e.preventDefault(); togglePause(); }
  else if (e.key >= '1' && e.key <= '4') setSpeed(+e.key - 1);
  else if (e.key === 't' || e.key === 'T') setTheme(theme.id === 'plate' ? 'alpen' : 'plate');
  else if (e.key === 'v' || e.key === 'V') setView(view === 'land' ? 'plants' : 'land');
  else if (e.key === 'd' || e.key === 'D') doSkip(1, 'a day');
  else if (e.key === 'y' || e.key === 'Y') doSkip(RULES.time.daysPerYear, 'a year');
});
addEventListener('pagehide', save);

let savedTheme = DEFAULT_THEME;
try { savedTheme = localStorage.getItem(THEME_KEY) || DEFAULT_THEME; } catch {}
setTheme(savedTheme);
setView('land');
setSpeed(0);
boot();
hud();
requestAnimationFrame(loop);
