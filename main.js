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
import { createStrata, LEFT, CELL } from './render/strata.js';
import { sentence, card, NAMES } from './render/notebook.js';
import { createSound } from './render/sound.js';
import { createViews, VIEW_NAMES } from './render/views/index.js';

const SAVE_KEY = 'lagerstatte.save';
const THEME_KEY = 'lagerstatte.theme';     // a UI preference, never part of the sim state
const SPEEDS = [1, 6, 24, 96];              // in-game hours per real second

const $ = (id) => document.getElementById(id);
const valleyCv = $('valley'), plantsCv = $('plants'), popCv = $('pop'), huntCv = $('hunters'), traitCv = $('traits');
const valley = createValley(valleyCv);
const views = createViews();
const VIEW_KEY = 'lagerstatte.view';      // a UI preference, like the theme
const ALL_VIEWS = ['land', 'plants', ...Object.keys(VIEW_NAMES)];
/** The renderer for the current view: the map draws land and plants, the rest have their own. */
const drawer = () => views[view] || valley;
const strataCv = $('strata'), strata = createStrata(strataCv);
const PARTS = { skel: 'skeleton', juv: 'young skeleton', frag: 'bone fragments', eggs: 'clutch of eggs', fish: 'fish' };
const LAYERS = { dry: 'dry year', wet: 'wet year', flood: 'flood', ash: 'ash fall' };
let strataRows = [], layerHover = null, seenChronicle = 0, shownChronicle = -1, soundSeen = 0, selected = null;
const sound = createSound();
const MAX_TAGS = 6;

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
  loaded();
  status(`New valley from seed ${state.seed}.`);
}

// ---------- strata ----------
function drawCut() {
  strataRows = strata.draw(state, theme, { hover: layerHover, dig: state.notebook.dig });
  const dig = state.notebook.dig, list = $('digFinds');
  if (!dig) { $('digTitle').textContent = 'Dig'; list.innerHTML = '<li>Click a layer in the cut to dig there.</li>'; return; }
  const found = strata.finds(state, strataRows, dig);
  $('digTitle').textContent = `Dig at column ${dig.x}, around year ${dig.year}`;
  // the same find twice in one layer reads as one line with a count
  const lines = [];
  for (const { year, type, f } of found) {
    const what = `${f.part === 'fish' ? 'Mudgar' : NAMES[f.sp]} ${PARTS[f.part]}`, last = lines.at(-1);
    if (last && last.year === year && last.what === what) last.n++;
    else lines.push({ year, type, what, n: 1 });
  }
  list.innerHTML = lines.length
    ? lines.map(({ year, type, what, n }) => `<li><span class="yr">Year ${year}</span>${n > 1 ? n + ' × ' : ''}${what} · ${LAYERS[type]} layer</li>`).join('')
    : '<li>Nothing in this box. Try a flood or an ash layer, or near the river.</li>';
}
function readLayer(L) {
  if (!L) return 'hover a layer to read it · click to dig';
  const by = {};
  for (const f of L.fossils) { const k = f.part === 'fish' ? 'Mudgar' : NAMES[f.sp]; by[k] = (by[k] || 0) + 1; }
  const what = Object.entries(by).map(([k, n]) => `${n} ${k}`).join(', ');
  const ev = state.chronicle.filter((c) => c.year === L.year && (c.kind === 'flood' || c.kind === 'eruption')).map(sentence).join(' ');
  return `Year ${L.year} · ${LAYERS[L.type]} · ${L.fossils.length} fossil${L.fossils.length === 1 ? '' : 's'}` + (what ? ` (${what})` : '') + (ev ? ` · ${ev}` : '');
}

// ---------- notebook and chronicle ----------
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/** After a new or loaded state: forget what the page had shown of the old one. */
function loaded() {
  seenChronicle = soundSeen = state.chronicle.length;
  shownChronicle = -1;
  selected = state.notebook.tagged.at(-1) ?? null;
  valley.invalidate();
  drawChronicle();
  drawNotebook();
}

function drawChronicle() {
  if (state.chronicle.length === shownChronicle) return;
  shownChronicle = state.chronicle.length;
  const recent = state.chronicle.slice(-250).reverse();
  $('chron').innerHTML = recent.map((c) => `<li class="k-${c.kind}"><span class="yr">Year ${c.year}</span>${esc(sentence(c))}</li>`).join('');
}

function drawNotebook() {
  const tags = state.notebook.tagged;
  $('tags').innerHTML = tags.map((id) => {
    const c = card(state, id), sp = c ? c.sp : 'reedback';
    return `<button data-tag="${id}" aria-pressed="${id === selected}">${NAMES[sp]} #${id}${c && !c.alive ? ' †' : ''}</button>`;
  }).join('') || '<span class="muted">Click an animal in the valley to tag it.</span>';
  document.querySelectorAll('[data-tag]').forEach((b) => (b.onclick = () => { selected = +b.dataset.tag; drawNotebook(); }));
  const c = selected !== null ? card(state, selected) : null;
  $('card').innerHTML = c ? c.lines.map((l) => `<li>${esc(l)}</li>`).join('') : '';
  $('untag').hidden = !c;
  $('digBones').hidden = !(c && c.dig);
}

function tag(id) {
  const t = state.notebook.tagged;
  if (!t.includes(id)) { t.push(id); while (t.length > MAX_TAGS) t.shift(); }
  selected = id;
  save();
  drawNotebook();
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
      loaded();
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
  if (state) drawCut();
}
function setTrait(t) {
  trait = t;
  document.querySelectorAll('[data-trait]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.trait === trait));
  if (state) drawTraitYears(traitCv, state, theme, trait);
}

function setView(v) {
  view = ALL_VIEWS.includes(v) ? v : 'land';
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === view));
  try { localStorage.setItem(VIEW_KEY, view); } catch {}
  valley.invalidate();
  views[view]?.invalidate();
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
  const before = state.chronicle.length;
  skip(state, days);
  save();
  valley.invalidate();
  drawCut();
  const big = state.chronicle.slice(before).filter((c) => c.kind === 'eruption').at(-1);
  seenChronicle = state.chronicle.length;
  drawChronicle();
  drawNotebook();
  status(`Skipped ${label} in ${Math.round(performance.now() - t0)} ms.` + (big ? ` Year ${big.year}: ${sentence(big)}` : ''));
}

// ---------- HUD ----------
const pad = (n) => String(n).padStart(2, '0');
function hud() {
  const t = state.time, { biomass, cap } = totals(state.world), c = census(state);
  $('hud').textContent =
    `YEAR ${t.year} · DAY ${t.day + 1}/${RULES.time.daysPerYear} · ${pad(t.hour)}:00 · ${seasonOf(t.day).toUpperCase()} SEASON · ` +
    `REEDBACK ${c.reedback.total} (${c.reedback.young} YOUNG) IN ${c.herds} HERD${c.herds === 1 ? '' : 'S'} · ` +
    `HILLMOVER ${c.hillmover.total} (${c.hillmover.young} YOUNG) · SICKLECLAW ${c.sickleclaw.total} · IRONJAW ${c.ironjaw.total} · ` +
    `ASHWING ${c.ashwing.total} · MUDGAR ${Math.round(state.fish)} · CARCASSES ${state.carcasses.length} · NESTS ${c.nests} · PLANTS ${Math.round((100 * biomass) / cap)}%` +
    (paused ? ' · PAUSED' : '');
  if (hover) {
    const w = state.world, i = hover.y * w.w + hover.x, k = w.kind[i], cap1 = capOf(k, w.fert[i]);
    const here = valley.animalsAt(state, hover.x, hover.y);
    const names = NAMES;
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
  views.trails.observe(state);   // tracks build up whatever view is on screen
  const opts = { view, frame, tagged: state.notebook.tagged, selected };
  if (views[view]) views[view].draw(valleyCv.getContext('2d'), state, theme, opts);
  else valley.draw(state, theme, opts);
  sound.update(state, state.chronicle.slice(soundSeen), paused);
  soundSeen = state.chronicle.length;
  if (frame % 15 === 0) { hud(); drawChronicle(); if (selected !== null) drawNotebook(); drawPlantYears(plantsCv, state, theme); drawPopYears(popCv, state, theme); drawPopYears(huntCv, state, theme, 100, HUNTERS, 10); }
  if (frame % 60 === 0) { drawTraitYears(traitCv, state, theme, trait); drawCut(); }
  if (state.chronicle.length > seenChronicle) {
    const c = state.chronicle.at(-1);
    seenChronicle = state.chronicle.length;
    if (c.kind === 'flood' || c.kind === 'eruption') { status(`Year ${c.year}: ${sentence(c)}`); drawCut(); }
  }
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

const canvasXY = (e) => { const r = valleyCv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * valleyCv.width, ((e.clientY - r.top) / r.height) * valleyCv.height]; };
valleyCv.onmousemove = (e) => { hover = drawer().cellAt(state, ...canvasXY(e)); };
valleyCv.onmouseleave = () => (hover = null);
valleyCv.onclick = (e) => {
  const a = drawer().nearest(state, ...canvasXY(e), 12);
  if (a) { tag(a.id); status(`Tagged ${NAMES[a.sp]} #${a.id}. Its card is in the notebook below.`); }
};

$('untag').onclick = () => {
  state.notebook.tagged = state.notebook.tagged.filter((id) => id !== selected);
  selected = state.notebook.tagged.at(-1) ?? null;
  save();
  drawNotebook();
};
$('digBones').onclick = () => {
  const c = card(state, selected);
  if (!c || !c.dig) return;
  state.notebook.dig = c.dig;
  save();
  drawCut();
  strataCv.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

// ---------- sound and save files ----------
$('sound').onclick = () => {
  const on = sound.toggle();
  $('sound').setAttribute('aria-pressed', String(on));
  $('sound').textContent = on ? 'sound on' : 'sound off';
};
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([serialize(state)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `lagerstatte-seed-${state.seed}-year-${state.time.year}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status(`Saved the valley to ${a.download}.`);
};
$('import').onclick = () => $('importFile').click();
$('importFile').onchange = async () => {
  const f = $('importFile').files[0];
  $('importFile').value = '';
  if (!f) return;
  try {
    const next = parse(await f.text());
    state = next;
    $('seed').value = state.seed;
    save();
    loaded();
    drawCut();
    status(`Opened ${f.name}: seed ${state.seed}, year ${state.time.year}.`);
  } catch (err) {
    const why = err instanceof SaveError ? err.errors.slice(0, 3).join('; ') : 'not a valley file';
    status(`${f.name} was refused (${why}). The valley you had is still here.`, true);
  }
};

const cutY = (e) => { const r = strataCv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * strataCv.width, ((e.clientY - r.top) / r.height) * strataCv.height]; };
strataCv.onmousemove = (e) => {
  const L = strata.layerAt(strataRows, cutY(e)[1]);
  const y = L ? L.year : null;
  if (y !== layerHover) { layerHover = y; $('layer').textContent = readLayer(L); drawCut(); }
};
strataCv.onmouseleave = () => { layerHover = null; $('layer').textContent = readLayer(null); drawCut(); };
strataCv.onclick = (e) => {
  const [x, y] = cutY(e), L = strata.layerAt(strataRows, y);
  if (!L) return;
  state.notebook.dig = { x: Math.max(0, Math.min(state.world.w - 1, Math.floor((x - LEFT) / CELL))), year: L.year };
  save();
  drawCut();
};

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === ' ') { e.preventDefault(); togglePause(); }
  else if (e.key >= '1' && e.key <= '4') setSpeed(+e.key - 1);
  else if (e.key === 't' || e.key === 'T') setTheme(theme.id === 'plate' ? 'alpen' : 'plate');
  else if (e.key === 'v' || e.key === 'V') setView(ALL_VIEWS[(ALL_VIEWS.indexOf(view) + (e.shiftKey ? ALL_VIEWS.length - 1 : 1)) % ALL_VIEWS.length]);
  else if (e.key === 'd' || e.key === 'D') doSkip(1, 'a day');
  else if (e.key === 'y' || e.key === 'Y') doSkip(RULES.time.daysPerYear, 'a year');
});
addEventListener('pagehide', save);

let savedTheme = DEFAULT_THEME;
try { savedTheme = localStorage.getItem(THEME_KEY) || DEFAULT_THEME; } catch {}
setTheme(savedTheme);
let savedView = 'land';
try { savedView = localStorage.getItem(VIEW_KEY) || 'land'; } catch {}
setView(savedView);
setSpeed(0);
boot();
hud();
drawCut();
requestAnimationFrame(loop);
