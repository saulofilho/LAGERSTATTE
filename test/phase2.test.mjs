import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../sim/rules.js';
import { createState, serialize, parse, validate, SaveError, SAVE_VERSION } from '../sim/state.js';
import { tick, skip } from '../sim/sim.js';
import { isAdult, census } from '../sim/animals.js';
import { walkable, field } from '../sim/derived.js';
import { K } from '../sim/world.js';

const D = RULES.time.daysPerYear;
const hours = (s, n) => { for (let i = 0; i < n; i++) tick(s); return s; };
const totalDeaths = (s) => {
  const d = {};
  for (const y of s.stats.perYear) for (const [k, v] of Object.entries(y.deaths)) d[k] = (d[k] || 0) + v;
  return d;
};

test('founders: a mixed group of Reedbacks on dry land, within reach of the river', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = createState(seed), water = field(s.world, 'water');
    assert.equal(s.animals.length, RULES.species.reedback.founders);
    assert.ok(s.animals.some((a) => a.sex === 'f') && s.animals.some((a) => a.sex === 'm'));
    assert.ok(s.animals.filter((a) => isAdult(a, s.time)).length >= 10, `seed ${seed}: too few adults`);
    for (const a of s.animals) {
      const i = a.y * s.world.w + a.x;
      assert.ok(walkable(s.world, i), `seed ${seed}: founder in the river or on lava`);
      assert.ok(water[i] >= 0 && water[i] <= RULES.species.reedback.waterRange, `seed ${seed}: founder far from water`);
    }
    assert.equal(new Set(s.animals.map((a) => a.id)).size, s.animals.length);
    assert.deepEqual(validate(s), []);
  }
});

test('lives are deterministic: hourly and skipped runs repeat exactly', () => {
  assert.equal(serialize(hours(createState(11), 24 * 40)), serialize(hours(createState(11), 24 * 40)));
  const a = createState(11), b = createState(11);
  skip(a, D * 30); skip(b, D * 30);
  assert.equal(serialize(a), serialize(b));
});

test('save, load, continue equals an uninterrupted run, with animals', () => {
  const straight = createState(8);
  hours(straight, 24 * 70); skip(straight, D * 12); hours(straight, 24 * 9 + 5);
  const a = hours(createState(8), 24 * 33);
  const b = hours(parse(serialize(a)), 24 * 37);
  const c = parse(serialize(b));
  skip(c, D * 12);
  hours(parse(serialize(c)), 0);
  const d = parse(serialize(c));
  hours(d, 24 * 9 + 5);
  assert.equal(serialize(d), serialize(straight));
});

test('females lay on mud in the early wet season, and nests hatch', () => {
  const s = createState(4);
  skip(s, RULES.species.reedback.breedTo + RULES.species.reedback.incubationDays + 2);
  const y = s.stats.cur;
  assert.ok(y.clutches > 0, 'no clutches');
  assert.ok(y.births > 0, 'no hatchlings');
  const hatched = s.animals.filter((a) => a.born >= 0);
  assert.ok(hatched.length > 0);
  assert.ok(hatched.every((a) => a.mother !== null && !isAdult(a, s.time)));
  const t = createState(4); skip(t, RULES.species.reedback.breedTo - 1);
  const onMud = t.nests.filter((n) => t.world.kind[n.y * t.world.w + n.x] === K.MUD).length;
  assert.ok(t.nests.length > 0 && onMud === t.nests.length, `${onMud} of ${t.nests.length} nests on mud`);
  assert.ok(t.nests.every((n) => n.laid >= RULES.species.reedback.breedFrom && n.laid < RULES.species.reedback.breedTo));
});

test('hourly life: 40 years on three seeds, no extinction, the river keeps them alive', () => {
  for (const seed of [1, 2, 3]) {
    const s = hours(createState(seed), 24 * D * 40);
    const years = s.stats.perYear;
    assert.ok(s.animals.length > 0, `seed ${seed}: extinct`);
    for (const y of years.slice(5)) assert.ok(y.popMin >= 5 && y.popMax <= 300, `seed ${seed} year ${y.year}: ${y.popMin}..${y.popMax}`);
    const d = totalDeaths(s), all = Object.values(d).reduce((a, b) => a + b, 0);
    assert.ok((d.thirst || 0) <= all * 0.05, `seed ${seed}: ${d.thirst} of ${all} deaths from thirst`);
    for (const a of s.animals) assert.ok(walkable(s.world, a.y * s.world.w + a.x));
  }
});

// The Phase 2 exit test. Band recorded on 2026-12-19 with the RULES of this
// commit: across seeds 1-20, years 50-299, the population stayed between 9
// and 196. The test allows 5..300 so tuning has room, and fails on
// extinction or a runaway.
test('exit: Reedbacks stabilise for 300 years on 20 seeds', () => {
  const report = [];
  for (let seed = 1; seed <= 20; seed++) {
    const s = createState(seed);
    skip(s, D * 300);
    const after50 = s.stats.perYear.slice(50);
    const lo = Math.min(...after50.map((y) => y.popMin)), hi = Math.max(...after50.map((y) => y.popMax));
    report.push(`${seed}:${lo}..${hi}`);
    assert.equal(s.stats.perYear.length, 300);
    assert.ok(s.animals.length > 0, `seed ${seed}: extinct by year 300`);
    assert.ok(lo >= 5, `seed ${seed}: fell to ${lo}`);
    assert.ok(hi <= 300, `seed ${seed}: ran away to ${hi}`);
    assert.deepEqual(validate(s), []);
  }
  console.log('  bands (years 50-299): ' + report.join(' '));
});

test('a version 1 save is migrated, not refused', () => {
  const s = JSON.parse(serialize(createState(6)));
  s.v = 1; delete s.nextId; s.animals = []; s.nests = [];
  const m = parse(JSON.stringify(s));
  assert.equal(m.v, SAVE_VERSION);
  assert.equal(m.animals.length, RULES.species.reedback.founders);
});

test('bad animals are refused', () => {
  const good = createState(5);
  const bad = (mut) => { const o = JSON.parse(serialize(good)); mut(o); return JSON.stringify(o); };
  const river = good.world.kind.indexOf(K.WATER);
  assert.throws(() => parse(bad((o) => { o.animals[0].x = river % o.world.w; o.animals[0].y = (river / o.world.w) | 0; })), /off the land/);
  assert.throws(() => parse(bad((o) => { o.animals[1].id = o.animals[0].id; })), /repeated/);
  assert.throws(() => parse(bad((o) => { o.animals[0].energy = 2; })), /energy/);
  assert.throws(() => parse(bad((o) => { o.animals[0].sp = 'dragon'; })), /sp unknown/);
  assert.throws(() => parse(bad((o) => { o.animals[0].genes = { size: 1 }; })), /genes/);
  assert.throws(() => parse(bad((o) => { o.animals[0].sex = 'x'; })), SaveError);
  assert.doesNotThrow(() => parse(serialize(good)));
  assert.equal(census(good).total, good.animals.length);
});
