import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../sim/rules.js';
import { createState, serialize, parse, validate, SaveError, SAVE_VERSION } from '../sim/state.js';
import { tick, skip } from '../sim/sim.js';
import { isAdult, census, cellOf } from '../sim/animals.js';
import { walkable, field } from '../sim/derived.js';
import { K } from '../sim/world.js';
import { deathsOf } from '../sim/stats.js';

const D = RULES.time.daysPerYear;
const hours = (s, n) => { for (let i = 0; i < n; i++) tick(s); return s; };
const reedbacks = (s) => s.animals.filter((a) => a.sp === 'reedback');

test('founders: a mixed group of Reedbacks on dry land, within reach of the river', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = createState(seed), water = field(s.world, 'water');
    const r = reedbacks(s);
    assert.equal(r.length, RULES.species.reedback.founders);
    assert.ok(r.some((a) => a.sex === 'f') && r.some((a) => a.sex === 'm'));
    assert.ok(r.filter((a) => isAdult(a, s.time)).length >= 10, `seed ${seed}: too few adults`);
    for (const a of s.animals) {
      const i = cellOf(s.world, a);
      assert.ok(walkable(s.world, i), `seed ${seed}: founder in the river or on lava`);
      assert.ok(water[i] >= 0 && water[i] <= RULES.species[a.sp].waterRange, `seed ${seed}: founder far from water`);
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
  assert.ok(y.clutches.reedback > 0, 'no clutches');
  assert.ok(y.births.reedback > 0, 'no hatchlings');
  const hatched = reedbacks(s).filter((a) => a.born >= 0);
  assert.ok(hatched.length > 0);
  assert.ok(hatched.every((a) => a.mother !== null && !isAdult(a, s.time)));
  const t = createState(4); skip(t, RULES.species.reedback.breedTo - 1);
  const nests = t.nests.filter((n) => n.sp === 'reedback');
  const onMud = nests.filter((n) => t.world.kind[n.y * t.world.w + n.x] === K.MUD).length;
  assert.ok(nests.length > 0 && onMud === nests.length, `${onMud} of ${nests.length} nests on mud`);
  assert.ok(nests.every((n) => n.laid >= RULES.species.reedback.breedFrom && n.laid < RULES.species.reedback.breedTo));
});

// Hourly runs, recorded 2026-12-20 over 40 years on seeds 1-4 (Phase 4,
// with hunters): Reedbacks 5..72, Hillmovers 17..39, Sickleclaws 1..8,
// Ironjaws 1..4, Ashwings 5..22; thirst under 2% of deaths.
test('hourly life: 30 years on two seeds, no extinction, the river keeps them alive', () => {
  for (const seed of [1, 2]) {
    const s = hours(createState(seed), 24 * D * 30);
    for (const sp of Object.keys(RULES.species)) {
      assert.ok(s.animals.some((a) => a.sp === sp), `seed ${seed}: ${sp} extinct`);
      const floor = RULES.species[sp].eats === 'meat' ? 0 : 3;   // a handful of hunters may dip to none for a while
      for (const y of s.stats.perYear.slice(5)) {
        const [lo, hi] = y.pop[sp];
        assert.ok(lo >= floor && hi <= 300, `seed ${seed} ${sp} year ${y.year}: ${lo}..${hi}`);
      }
      const d = deathsOf(s, sp), all = Object.values(d).reduce((a, b) => a + b, 0);
      assert.ok((d.thirst || 0) <= all * 0.05, `seed ${seed}: ${d.thirst} of ${all} ${sp} deaths from thirst`);
    }
  }
});

// The Phase 2 exit test (Reedbacks, 300 years × 20 seeds) now runs for
// every species, 500 years, in exit.test.mjs.

test('a version 1 save is migrated, not refused', () => {
  const s = JSON.parse(serialize(createState(6)));
  s.v = 1; delete s.nextId; s.animals = []; s.nests = [];
  const m = parse(JSON.stringify(s));
  assert.equal(m.v, SAVE_VERSION);
  for (const sp of Object.keys(RULES.species)) assert.equal(m.animals.filter((a) => a.sp === sp).length, RULES.species[sp].founders);
  assert.deepEqual(validate(m), []);
});

test('bad animals are refused', () => {
  const good = createState(5);
  const bad = (mut) => { const o = JSON.parse(serialize(good)); mut(o); return JSON.stringify(o); };
  const lava = good.world.kind.indexOf(K.LAVA);
  assert.throws(() => parse(bad((o) => { o.animals[0].x = (lava % o.world.w) + 0.5; o.animals[0].y = ((lava / o.world.w) | 0) + 0.5; })), /off the land/);
  assert.throws(() => parse(bad((o) => { o.animals[1].id = o.animals[0].id; })), /repeated/);
  assert.throws(() => parse(bad((o) => { o.animals[0].energy = 2; })), /energy/);
  assert.throws(() => parse(bad((o) => { o.animals[0].sp = 'dragon'; })), /sp unknown/);
  assert.throws(() => parse(bad((o) => { o.animals[0].genes = { size: 1 }; })), /genes/);
  assert.throws(() => parse(bad((o) => { o.animals[0].sex = 'x'; })), SaveError);
  assert.doesNotThrow(() => parse(serialize(good)));
  const c = census(good);
  assert.equal(Object.keys(RULES.species).reduce((n, sp) => n + c[sp].total, 0), good.animals.length);
});
