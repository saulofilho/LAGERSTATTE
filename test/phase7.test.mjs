import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RULES } from '../sim/rules.js';
import { createState, serialize, parse, validate, SAVE_VERSION } from '../sim/state.js';
import { skip } from '../sim/sim.js';
import { CHRONICLE_KINDS } from '../sim/chronicle.js';
import { sentence, card } from '../render/notebook.js';

const D = RULES.time.daysPerYear;
const strip = (s) => { const o = JSON.parse(serialize(s)); delete o.notebook; return JSON.stringify(o); };

test('the chronicle starts with the founding and holds only plain records, the same from the same seed', () => {
  const a = createState(9), b = createState(9);
  skip(a, D * 80); skip(b, D * 80);
  assert.equal(a.chronicle[0].kind, 'founding');
  assert.deepEqual(a.chronicle, b.chronicle);
  for (const c of a.chronicle) {
    assert.ok(CHRONICLE_KINDS.includes(c.kind), c.kind);
    for (const v of Object.values(c)) assert.ok(['number', 'string'].includes(typeof v) || (v && typeof v === 'object'), `${c.kind}: ${v}`);
  }
  // years in order
  for (let i = 1; i < a.chronicle.length; i++) assert.ok(a.chronicle[i].year >= a.chronicle[i - 1].year);
});

test('every kind of record reads as a sentence, with nothing missing', () => {
  const seen = new Set();
  for (const seed of [1, 2, 3]) {
    const s = createState(seed);
    skip(s, D * 300);
    for (const c of s.chronicle) {
      const t = sentence(c);
      seen.add(c.kind);
      assert.ok(t.length > 10 && !/undefined|NaN|null/.test(t), `${c.kind}: "${t}"`);
    }
  }
  // over 900 years these all happen
  for (const k of ['founding', 'arrival', 'flood', 'eruption', 'gone', 'hard', 'elder', 'line', 'trait']) assert.ok(seen.has(k), `no ${k} record`);
});

test('a kind that dies out is noted; the oldest yet is noted once per animal and then every 5 years', () => {
  const s = createState(4);
  skip(s, D * 3);
  const before = s.chronicle.length;
  s.animals = s.animals.filter((a) => a.sp !== 'sickleclaw');
  skip(s, D);
  assert.ok(s.chronicle.slice(before).some((c) => c.kind === 'gone' && c.sp === 'sickleclaw'), 'no record of the Sickleclaws going');
  skip(s, D * 120);
  const byAnimal = {};
  for (const c of s.chronicle.filter((x) => x.kind === 'elder')) (byAnimal[c.id] ||= []).push(c.age);
  for (const ages of Object.values(byAnimal)) for (let i = 1; i < ages.length; i++) assert.ok(ages[i] - ages[i - 1] >= RULES.chronicle.elderEvery);
});

test('tagging an animal never changes the valley', () => {
  const a = createState(12), b = createState(12);
  b.notebook.tagged = b.animals.filter((x, i) => i % 7 === 0).map((x) => x.id).slice(0, 6);
  b.notebook.dig = { x: 10, year: 0 };
  skip(a, D * 60); skip(b, D * 60);
  assert.equal(strip(a), strip(b));
});

test('a tagged animal that dies gets its page: cause, place, and its bones if they were kept', () => {
  const s = createState(13);
  skip(s, D * 5);
  s.notebook.tagged = s.animals.slice(0, 6).map((a) => a.id);
  skip(s, D * 60);
  const dead = Object.entries(s.notebook.dead);
  assert.ok(dead.length > 0, 'none of them died in 60 years');
  for (const [id, d] of dead) {
    assert.ok(!s.animals.some((a) => a.id === +id));
    const kept = s.strata[d.year].fossils.some((f) => f.id === +id);
    assert.equal(d.fossil, kept, `#${id}: the page and the record disagree`);
    const c = card(s, +id);
    assert.equal(c.alive, false);
    assert.ok(c.lines.some((l) => l.includes(`year ${d.year}`)));
    assert.deepEqual(c.dig, d.fossil ? { x: d.x, year: d.year } : null);
    assert.ok(!c.lines.some((l) => /undefined|NaN/.test(l)), c.lines.join(' | '));
  }
  for (const a of s.animals.slice(0, 5)) assert.ok(!card(s, a.id).lines.some((l) => /undefined|NaN/.test(l)));
  assert.equal(card(s, 999999), null);
  assert.deepEqual(validate(s), []);
});

test('a version 6 save is migrated, and bad notebooks or chronicles are refused', () => {
  const a = createState(6); skip(a, D * 4);
  const o = JSON.parse(serialize(a));
  o.v = 6; delete o.records; delete o.notebook.dead;
  const m = parse(JSON.stringify(o));
  assert.equal(m.v, SAVE_VERSION);
  skip(m, D * 2);
  assert.deepEqual(validate(m), []);
  const bad = (mut) => { const x = JSON.parse(serialize(a)); mut(x); return JSON.stringify(x); };
  assert.throws(() => parse(bad((x) => { x.chronicle.push({ year: 1, day: 0, kind: 'party' }); })), /chronicle/);
  assert.throws(() => parse(bad((x) => { x.notebook.tagged = ['seven']; })), /tagged/);
  assert.throws(() => parse(bad((x) => { x.notebook.dead[5] = { cause: 'old' }; })), /dead/);
  assert.throws(() => parse(bad((x) => { delete x.records; x.v = 7; })), /records/);
});

test('sound and the notebook stay on the render side: the sim never imports them', () => {
  for (const f of ['sim.js', 'state.js', 'chronicle.js', 'fossil.js', 'climate.js', 'animals.js']) {
    const src = readFileSync(new URL(`../sim/${f}`, import.meta.url), 'utf8');
    assert.ok(!/from ['"]\.\.\/render\//.test(src), `sim/${f} imports from render/`);
    assert.ok(!/AudioContext|document\.|localStorage/.test(src), `sim/${f} touches the page`);
  }
});
