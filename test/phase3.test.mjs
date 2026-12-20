import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../sim/rules.js';
import { createState, serialize, parse, validate, SAVE_VERSION } from '../sim/state.js';
import { tick, skip } from '../sim/sim.js';
import { cellOf } from '../sim/animals.js';
import { walkable, passable, components } from '../sim/derived.js';
import { membersByHerd } from '../sim/herd.js';
import { K } from '../sim/world.js';
import { deathsOf } from '../sim/stats.js';

const D = RULES.time.daysPerYear;
const hours = (s, n, each) => { for (let i = 0; i < n; i++) { tick(s); if (each) each(s); } return s; };

function herdsValid(s) {
  const members = membersByHerd(s), ids = new Set(s.herds.map((h) => h.id));
  for (const a of s.animals) {
    const R = RULES.species[a.sp];
    if (R.herd) assert.ok(a.herd !== null && ids.has(a.herd), `#${a.id} has no herd`);
    else assert.equal(a.herd, null, `solitary #${a.id} in a herd`);
  }
  for (const h of s.herds) {
    const m = members.get(h.id);
    assert.ok(m.length > 0, `herd ${h.id} is empty`);
    assert.ok(m.every((a) => a.sp === h.sp), `herd ${h.id} mixes species`);
    assert.ok(m.length <= RULES.species[h.sp].maxHerd, `herd ${h.id} has ${m.length}`);
  }
}

test('founders: Reedbacks start in herds, Hillmovers alone, all on dry land', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = createState(seed);
    assert.equal(s.animals.filter((a) => a.sp === 'hillmover').length, RULES.species.hillmover.founders);
    for (const a of s.animals) assert.ok(walkable(s.world, cellOf(s.world, a)));
    herdsValid(s);
    assert.deepEqual(validate(s), []);
  }
});

test('hourly: nobody ever stands on lava or slope, and wading happens only in the river', () => {
  const s = createState(3);
  let waded = 0;
  hours(s, 24 * D, (s) => {
    for (const a of s.animals) {
      const i = cellOf(s.world, a);
      assert.ok(passable(s.world, i), `#${a.id} on ${s.world.kind[i]} at day ${s.time.day} ${s.time.hour}h`);
      if (s.world.kind[i] === K.WATER) waded++;
    }
  });
  assert.ok(waded > 0, 'nobody ever crossed the river');
});

test('herds: valid every dawn, split when too big, merge when close', () => {
  const s = createState(2);
  let sizes = [];
  for (let d = 0; d < D * 15; d++) {
    hours(s, 24);
    herdsValid(s);
    sizes.push(s.herds.length);
  }
  assert.ok(Math.max(...sizes) > 1, 'herds never split');
  assert.ok(sizes.some((n, i) => i > 0 && n < sizes[i - 1]), 'herds never merged or died out');
});

test('herds travel to new pasture by A*, and cross the river', () => {
  const s = createState(4), comp = components(s.world);
  let travelling = 0, crossings = 0;
  const side = new Map(s.animals.map((a) => [a.id, comp[cellOf(s.world, a)]]));
  hours(s, 24 * D * 3, (s) => {
    travelling += s.herds.filter((h) => h.mode === 'travel').length;
    for (const a of s.animals) {
      const c = comp[cellOf(s.world, a)];
      if (c < 0) continue;
      if (side.has(a.id) && side.get(a.id) !== c) crossings++;
      side.set(a.id, c);
    }
  });
  assert.ok(travelling > 0, 'no herd ever travelled');
  assert.ok(crossings > 0, 'no animal ever reached the other bank');
});

test('skip: everyone ends on dry land, in valid herds, and some drown crossing', () => {
  let drowned = 0;
  for (const seed of [1, 5, 9]) {
    const s = createState(seed);
    skip(s, D * 20);
    for (const a of s.animals) if (!RULES.species[a.sp].flies) assert.ok(walkable(s.world, cellOf(s.world, a)), `seed ${seed}: #${a.id} left in the river`);
    herdsValid(s);
    assert.deepEqual(validate(s), []);
    drowned += deathsOf(s, 'reedback').drowned || 0;
  }
  assert.ok(drowned > 0, 'nobody drowned in 3 × 20 years');
});

test('determinism holds with herds and paths: hourly then skip, twice', () => {
  const run = () => { const s = createState(13); hours(s, 24 * 50); skip(s, D * 5); hours(s, 24 * 7 + 3); return serialize(s); };
  assert.equal(run(), run());
});

test('a version 2 save is migrated: positions centred, herds formed, Hillmovers arrive', () => {
  const s = JSON.parse(serialize(createState(6)));
  // make it look like Phase 2: integer cells, no herds, old stats, Reedbacks only
  s.v = 2;
  s.animals = s.animals.filter((a) => a.sp === 'reedback').map((a) => {
    const { vx, vy, herd, path, go, ...rest } = a;
    return { ...rest, x: Math.floor(a.x), y: Math.floor(a.y) };
  });
  delete s.herds;
  s.stats = { perYear: [{ year: 0, plantsMin: 0.5, plantsMax: 0.6, popMin: 28, popMax: 31, births: 4, clutches: 2, deaths: { young: 1 }, popEnd: 30 }], cur: null };
  const m = parse(JSON.stringify(s));
  assert.equal(m.v, SAVE_VERSION);
  assert.ok(m.animals.filter((a) => a.sp === 'reedback').every((a) => a.x % 1 === 0.5 && a.y % 1 === 0.5));
  assert.equal(m.animals.filter((a) => a.sp === 'hillmover').length, RULES.species.hillmover.founders);
  assert.deepEqual(m.stats.perYear[0].pop.reedback, [28, 31]);
  herdsValid(m);
  hours(m, 24 * 3);
  assert.deepEqual(validate(m), []);
});

test('bad herds and paths are refused', () => {
  const good = createState(5);
  const bad = (mut) => { const o = JSON.parse(serialize(good)); mut(o); return JSON.stringify(o); };
  assert.throws(() => parse(bad((o) => { o.animals[0].herd = 99999; })), /herd unknown/);
  assert.throws(() => parse(bad((o) => { o.herds[0].mode = 'fly'; })), /herds\[0\]/);
  assert.throws(() => parse(bad((o) => { o.animals[0].path = [-4]; })), /path/);
  assert.throws(() => parse(bad((o) => { const h = o.animals.find((a) => a.sp === 'hillmover'); h.herd = o.herds[0].id; })), /solitary/);
  assert.throws(() => parse(bad((o) => { o.animals[0].vx = null; })), /velocity/);
  assert.doesNotThrow(() => parse(serialize(good)));
});
