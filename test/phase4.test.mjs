import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../sim/rules.js';
import { createState, serialize, parse, validate, SAVE_VERSION } from '../sim/state.js';
import { tick, skip } from '../sim/sim.js';
import { leaveBody, rotDay } from '../sim/carcass.js';
import { wanderIn, isAdult } from '../sim/animals.js';
import { caps, setFert } from '../sim/derived.js';

const D = RULES.time.daysPerYear;
const MEAT = Object.keys(RULES.species).filter((sp) => RULES.species[sp].eats === 'meat');
const hours = (s, n) => { for (let i = 0; i < n; i++) tick(s); return s; };

test('founders: every meat eater arrives, packs in herds, flyers on the rocks', () => {
  for (const seed of [1, 2, 3]) {
    const s = createState(seed);
    for (const sp of MEAT) assert.equal(s.animals.filter((a) => a.sp === sp).length, RULES.species[sp].founders, `seed ${seed}: ${sp}`);
    for (const a of s.animals.filter((x) => x.sp === 'sickleclaw')) assert.ok(a.herd !== null, `sickleclaw #${a.id} has no pack`);
    for (const a of s.animals.filter((x) => x.sp === 'ironjaw' || x.sp === 'ashwing')) assert.equal(a.herd, null);
    assert.deepEqual(validate(s), []);
  }
});

test('a death leaves a body sized by species and age; the drowned leave none', () => {
  const s = createState(4);
  const adult = s.animals.find((a) => a.sp === 'hillmover' && isAdult(a, s.time, RULES));
  const c = leaveBody(s, adult, 'old');
  assert.equal(c.kg, RULES.carcass.meat.hillmover[0]);
  assert.equal(c.sp, 'hillmover');
  assert.ok(Number.isInteger(c.x) && Number.isInteger(c.y));
  const before = s.carcasses.length;
  assert.equal(leaveBody(s, adult, 'drowned'), null);
  assert.equal(s.carcasses.length, before);
  assert.deepEqual(validate(s), []);
});

test('carcasses rot into the soil, then go', () => {
  const s = createState(5);
  const a = s.animals.find((x) => x.sp === 'reedback' && isAdult(x, s.time, RULES));
  const c = leaveBody(s, a, 'old');
  const i = c.y * s.world.w + c.x, f0 = s.world.fert[i];
  setFert(s.world, i, Math.min(f0, 0.5));     // room to grow
  const cap0 = caps(s.world)[i];
  rotDay(s);
  assert.ok(c.kg < RULES.carcass.meat.reedback[0], 'no rot');
  assert.ok(s.world.fert[i] > Math.min(f0, 0.5), 'the soil got nothing');
  assert.ok(caps(s.world)[i] >= cap0, 'the cached cap did not follow the soil');
  assert.equal(caps(s.world)[i], caps({ ...s.world })[i], 'cached cap differs from a fresh one');
  for (let d = 0; d < RULES.carcass.keepDays + 1; d++) { s.time.day = (s.time.day + 1) % D; if (s.time.day === 0) s.time.year++; rotDay(s); }
  assert.ok(!s.carcasses.includes(c), 'the body never went');
});

test('hunters kill: kills are counted for the hunter and leave bodies', () => {
  for (const seed of [1, 2]) {
    const s = createState(seed);
    skip(s, D * 3);
    const kills = s.stats.perYear.reduce((n, y) => n + y.kills.sickleclaw + y.kills.ironjaw, 0);
    const killed = s.stats.perYear.reduce((n, y) => n + Object.values(y.deaths).reduce((m, d) => m + (d.killed || 0), 0), 0);
    assert.ok(kills > 0, `seed ${seed}: no kills in 3 years`);
    assert.equal(kills, killed, `seed ${seed}: kills and 'killed' deaths disagree`);
    assert.deepEqual(validate(s), []);
  }
});

test('hour by hour: packs hunt, prey dies, carcasses come and go, the state stays valid', () => {
  const s = createState(3);
  let seen = 0;
  for (let d = 0; d < 60; d++) { hours(s, 24); seen = Math.max(seen, s.carcasses.length); }
  const y = s.stats.cur;
  assert.ok(y.kills.sickleclaw + y.kills.ironjaw > 0, 'nobody was killed in 60 days');
  assert.ok(seen > 0, 'no carcass in 60 days');
  assert.deepEqual(validate(s), []);
});

test('wanderers come to an empty valley, are counted and written down', () => {
  const r = structuredClone(RULES);
  r.wander.chance = 1;
  const s = createState(6);
  s.animals = s.animals.filter((a) => a.sp !== 'ironjaw');
  wanderIn(s, r);
  assert.equal(s.animals.filter((a) => a.sp === 'ironjaw').length, RULES.species.ironjaw.wanderers);
  assert.equal(s.stats.cur.arrivals.ironjaw, RULES.species.ironjaw.wanderers);
  assert.ok(s.chronicle.some((c) => c.kind === 'arrival' && c.sp === 'ironjaw'));
  assert.equal(s.stats.cur.arrivals.hillmover, 0, 'a thriving species got wanderers');
  assert.deepEqual(validate(s), []);
  // and never when the chance is 0
  const t = createState(6);
  t.animals = t.animals.filter((a) => a.sp !== 'ironjaw');
  wanderIn(t, { ...RULES, wander: { ...RULES.wander, chance: 0 } });
  assert.equal(t.animals.filter((a) => a.sp === 'ironjaw').length, 0);
});

test('a version 3 save is migrated: meat eaters arrive, no carcasses, hunting fields filled', () => {
  const s = JSON.parse(serialize(createState(7)));
  s.v = 3;
  s.animals = s.animals.filter((a) => RULES.species[a.sp].eats !== 'meat').map(({ prey, rest, ...a }) => a);
  const herdOf = new Set(s.animals.map((a) => a.herd));
  s.herds = s.herds.filter((h) => herdOf.has(h.id)).map(({ prey, food, rest, ...h }) => h);
  delete s.carcasses;
  for (const y of [s.stats.cur]) { delete y.kills; delete y.arrivals; }
  const m = parse(JSON.stringify(s));
  assert.equal(m.v, SAVE_VERSION);
  for (const sp of MEAT) assert.equal(m.animals.filter((a) => a.sp === sp).length, RULES.species[sp].founders, sp);
  assert.deepEqual(m.carcasses, []);
  assert.equal(m.stats.cur.kills.sickleclaw, 0);
  hours(m, 24 * 3);
  assert.deepEqual(validate(m), []);
});

test('bad carcasses and hunting fields are refused', () => {
  const good = createState(8);
  leaveBody(good, good.animals[0], 'old');
  const bad = (mut) => { const o = JSON.parse(serialize(good)); mut(o); return JSON.stringify(o); };
  assert.throws(() => parse(bad((o) => { o.carcasses[0].kg = -1; })), /carcasses\[0\]/);
  assert.throws(() => parse(bad((o) => { o.carcasses[0].x = 9999; })), /carcasses\[0\]/);
  assert.throws(() => parse(bad((o) => { o.carcasses[0].id = o.animals[0].id; })), /carcasses\[0\]\.id/);
  assert.throws(() => parse(bad((o) => { o.animals[0].prey = -3; })), /hunting fields/);
  assert.throws(() => parse(bad((o) => { o.herds[0].rest = 'soon'; })), /hunting fields/);
  assert.throws(() => parse(bad((o) => { o.herds[0].mode = 'ambush'; })), /herds\[0\]/);
  assert.doesNotThrow(() => parse(serialize(good)));
});

test('save → load → continue equals running on, with hunting and carcasses', () => {
  const a = createState(9); skip(a, D * 2 + 10);
  const b = parse(serialize(a));
  skip(a, 40); skip(b, 40);
  assert.equal(serialize(a), serialize(b));
  hours(a, 30); hours(b, 30);
  assert.equal(serialize(a), serialize(b));
});

