import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { RULES } from '../sim/rules.js';
import { createState, serialize, parse, validate, SaveError } from '../sim/state.js';
import { tick, skip } from '../sim/sim.js';
import { K, KINDS, capOf } from '../sim/world.js';
import { totals } from '../sim/plants.js';

const hours = (s, n, r) => { for (let i = 0; i < n; i++) tick(s, r); return s; };

// A valley with no animals, to look at plants alone.
const BARE = (() => { const r = structuredClone(RULES); for (const sp of Object.values(r.species)) sp.founders = 0; r.wander.chance = 0; return r; })();

test('same seed gives a byte-identical valley, and keeps doing so', () => {
  assert.equal(serialize(createState(212)), serialize(createState(212)));
  const a = hours(createState(212), 24 * 30), b = hours(createState(212), 24 * 30);
  assert.equal(serialize(a), serialize(b));
  const c = createState(212), d = createState(212);
  skip(c, 500); skip(d, 500);
  assert.equal(serialize(c), serialize(d));
});

test('different seeds give different valleys', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 20; seed++) seen.add(createState(seed).world.kind.join(''));
  assert.equal(seen.size, 20);
});

test('every valley has a river, mud banks, a volcano with lava, and plants', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { world } = createState(seed);
    const count = (k) => world.kind.filter((v) => v === k).length;
    assert.ok(count(K.WATER) >= world.h, `seed ${seed}: river too short`);
    assert.ok(count(K.MUD) >= world.h, `seed ${seed}: no mud banks`);
    assert.ok(count(K.LAVA) >= 3, `seed ${seed}: no lava`);
    assert.ok(count(K.FERN) >= 100, `seed ${seed}: too few ferns`);
    assert.equal(world.kind[world.vy * world.w + world.vx], K.LAVA, `seed ${seed}: crater not lava`);
    // the river crosses the whole valley, top to bottom
    for (let y = 0; y < world.h; y++) {
      const row = world.kind.slice(y * world.w, (y + 1) * world.w);
      assert.ok(row.includes(K.WATER) || row.includes(K.LAVA) || row.includes(K.SLOPE) || row.includes(K.ASH), `seed ${seed}: river gap at row ${y}`);
    }
  }
});

test('save, load, continue equals an uninterrupted run', () => {
  const straight = createState(7);
  hours(straight, 24 * 40);
  skip(straight, 300);
  hours(straight, 50);

  const a = createState(7);
  hours(a, 24 * 17);
  const b = parse(serialize(a));
  hours(b, 24 * 23);
  const c = parse(serialize(b));
  skip(c, 300);
  hours(c, 50);
  assert.equal(serialize(c), serialize(straight));
});

test('skip never runs a dawn twice or misses one', () => {
  const RT = RULES.time;
  const a = hours(createState(3, BARE), 24 * 5, BARE);   // ends at dawn of day 5
  const b = createState(3, BARE); skip(b, 5, BARE);
  assert.deepEqual(b.time, a.time);
  assert.equal(serialize(b.world), serialize(a.world));
  // from before dawn: today's dawn counts as the first
  const c = hours(createState(3, BARE), 24 - RT.dawn + 2, BARE);  // 02:00 of day 1
  const d = parse(serialize(c), BARE); skip(d, 1, BARE);
  hours(c, RT.dawn - 2, BARE);                                     // to dawn of day 1
  assert.deepEqual(d.time, c.time);
  assert.equal(serialize(d.world), serialize(c.world));
});

test('200 years: biomass stays within each cell cap and the seasons breathe', () => {
  for (const seed of [1, 212, 9001]) {
    const s = createState(seed, BARE);
    skip(s, RULES.time.daysPerYear * 200, BARE);
    const w = s.world;
    for (let i = 0; i < w.biomass.length; i++) {
      const b = w.biomass[i];
      assert.ok(Number.isFinite(b) && b >= 0 && b <= capOf(w.kind[i], w.fert[i]) + 1e-9, `seed ${seed} cell ${i}: ${b}`);
    }
    assert.equal(s.stats.perYear.length, 200);
    for (const y of s.stats.perYear.slice(-50)) {
      assert.ok(y.plantsMax > 0.8, `seed ${seed} year ${y.year}: wet peak too low (${y.plantsMax})`);
      assert.ok(y.plantsMin > 0.3 && y.plantsMin < y.plantsMax - 0.1, `seed ${seed} year ${y.year}: no dry season (${y.plantsMin})`);
    }
    const { biomass, cap } = totals(w);
    assert.ok(biomass > 0 && biomass <= cap);
    assert.deepEqual(validate(s, BARE), []);
  }
});

test('ash fields recover into fertile ground over the years', () => {
  const s = createState(212);
  const ash0 = s.world.kind.filter((k) => k === K.ASH).length;
  skip(s, RULES.time.daysPerYear * 100);
  const ash1 = s.world.kind.filter((k) => k === K.ASH).length;
  assert.ok(ash0 > 20 && ash1 < ash0 * 0.1, `${ash0} → ${ash1}`);
});

test('bad saves are refused, not half-loaded', () => {
  const good = createState(5);
  const bad = (mut) => { const o = JSON.parse(serialize(good)); mut(o); return JSON.stringify(o); };
  assert.throws(() => parse('{nope'), SaveError);
  assert.throws(() => parse(bad((o) => { o.v = 99; })), /version/);
  assert.throws(() => parse(bad((o) => { o.nextId = 0; })), /nextId/);
  assert.throws(() => parse(bad((o) => { o.world.biomass.pop(); })), /biomass/);
  assert.throws(() => parse(bad((o) => { o.world.kind[10] = 42; })), /kind/);
  assert.throws(() => parse(bad((o) => { o.world.biomass[0] = 99; })), /biomass/);
  assert.throws(() => parse(bad((o) => { o.world.fert[3] = -1; })), /fert/);
  assert.throws(() => parse(bad((o) => { o.rng = [0, 0, 0, 0]; })), /rng/);
  assert.throws(() => parse(bad((o) => { o.time.hour = 24; })), /hour/);
  assert.throws(() => parse(bad((o) => { delete o.animals; })), /animals/);
  assert.doesNotThrow(() => parse(serialize(good)));
});

test('sim/ is pure: no DOM, no clock, no Math.random', () => {
  const dir = new URL('../sim/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const src = readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const bad of ['Math.random', 'Date', 'performance', 'document', 'window', 'localStorage', 'requestAnimationFrame'])
      assert.ok(!src.includes(bad), `${f} uses ${bad}`);
  }
});

test('kinds and rules agree', () => {
  for (const k of KINDS) {
    assert.ok(k in RULES.plants.cap, `plants.cap.${k}`);
    assert.ok(k in RULES.fertility, `fertility.${k}`);
  }
});
