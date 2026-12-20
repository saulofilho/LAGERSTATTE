import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../sim/rules.js';
import { createState, serialize, parse, validate, SAVE_VERSION, LAYER_TYPES } from '../sim/state.js';
import { skip } from '../sim/sim.js';
import { K } from '../sim/world.js';
import { walkable, nearestCell } from '../sim/derived.js';
import { erupt, flood, floodPlain } from '../sim/climate.js';
import { fossilCounts, layerNow } from '../sim/fossil.js';

const D = RULES.time.daysPerYear;
const calm = { ...RULES, climate: { ...RULES.climate, erupt: 0, flood: 0 } };
const kinds = (s, k) => s.world.kind.filter((v) => v === k).length;

test('one layer per year, in order, each typed by its climate; the same seed lays the same record', () => {
  const a = createState(11), b = createState(11);
  skip(a, D * 40); skip(b, D * 40);
  assert.equal(a.strata.length, 41);
  a.strata.forEach((L, i) => {
    assert.equal(L.year, i);
    assert.ok(LAYER_TYPES.includes(L.type));
    assert.equal(L.th, RULES.fossil.thick[L.type]);
  });
  assert.equal(JSON.stringify(a.strata), JSON.stringify(b.strata));
  // each closed year's record says what it laid down
  for (const y of a.stats.perYear) {
    assert.equal(y.layer, a.strata[y.year].type);
    assert.equal(y.fossils, a.strata[y.year].fossils.length);
  }
  assert.deepEqual(validate(a), []);
});

test('a forced eruption lays an ash layer, buries a fossil cluster in it, and the ash grows back as it was', () => {
  const s = createState(212, calm);
  skip(s, D * 10, calm);
  const w = s.world, vi = w.vy * w.w + w.vx;
  const conifers = kinds(s, K.CONIFER), ferns = kinds(s, K.FERN);
  // a herd wanders up under the cone
  const herd = s.animals.filter((a) => a.sp === 'reedback').slice(0, 12);
  for (const [n, a] of herd.entries()) {
    const j = nearestCell(w, vi, (c) => walkable(w, c) && Math.hypot(c % w.w - w.vx, ((c / w.w) | 0) - w.vy) >= 6 + (n % 3), 12);
    a.x = (j % w.w) + 0.5; a.y = ((j / w.w) | 0) + 0.5;
  }
  const before = layerNow(s).fossils.length;
  s.climate.erupt = s.time.day; layerNow(s).type = 'ash'; layerNow(s).th = RULES.fossil.thick.ash;
  erupt(s, calm);
  const L = layerNow(s), e = s.chronicle.at(-1);
  assert.equal(e.kind, 'eruption');
  assert.ok(e.cells > 40, `only ${e.cells} cells under ash`);
  assert.ok(e.killed >= 3, `only ${e.killed} killed`);
  const near = L.fossils.slice(before).filter((f) => f.sp !== 'mudgar' && Math.abs(f.x - w.vx) <= RULES.climate.ashRadius);
  assert.ok(near.length >= 2, `only ${near.length} fossils under the cone`);
  // a cluster: an ordinary year holds a fossil or two; this one many, fish from the whole river among them
  assert.ok(L.fossils.length - before >= 8, `only ${L.fossils.length - before} fossils in the ash`);
  assert.ok(L.fossils.slice(before).some((f) => f.part === 'fish'), 'no fish in the ash');
  assert.ok(kinds(s, K.CONIFER) + kinds(s, K.FERN) < conifers + ferns, 'no forest under the ash');
  assert.ok(Object.keys(w.buried).length === e.cells);
  assert.deepEqual(validate(s), []);
  // the ash weathers back into what grew there
  skip(s, D * 200, calm);
  assert.equal(Object.keys(s.world.buried).length, 0, 'some ash never weathered');
  assert.equal(kinds(s, K.CONIFER), conifers);
  assert.equal(kinds(s, K.FERN), ferns);
});

test('a forced flood drowns nests on the plain, strands fish, leaves silt and lays a flood layer', () => {
  const hot = { ...RULES, climate: { ...RULES.climate, flood: 1, erupt: 0 } };
  const s = createState(5, calm);
  skip(s, D * 3 - 1, calm);         // the eve of year 3
  skip(s, 1, hot);                  // year 3 opens wet and will flood
  const c = s.climate;
  assert.ok(c.flood >= RULES.climate.floodDays[0] && c.flood < RULES.climate.floodDays[1]);
  assert.equal(layerNow(s).type, 'flood');
  const plain = new Set(floodPlain(s.world));
  const fert = [...plain].reduce((a, i) => a + s.world.fert[i], 0);
  const fish = s.fish;
  skip(s, c.flood - s.time.day - 1, hot);   // the eve of the flood
  const onPlain = s.nests.filter((n) => plain.has(n.y * s.world.w + n.x)).length;
  skip(s, 1, hot);
  const e = s.chronicle.filter((x) => x.kind === 'flood').at(-1);
  assert.ok(e && e.year === 3, 'no flood recorded');
  assert.equal(e.nests, onPlain);
  assert.equal(s.nests.filter((n) => plain.has(n.y * s.world.w + n.x)).length, 0, 'a nest survived on the flood plain');
  assert.ok(s.fish < fish, 'no fish stranded');
  assert.ok(s.carcasses.some((k) => k.sp === 'mudgar'), 'no stranded fish to eat');
  assert.ok([...plain].reduce((a, i) => a + s.world.fert[i], 0) > fert, 'no silt');
  assert.deepEqual(validate(s), []);
});

test('fossils per century land in a band, and come from every kind of death', () => {
  // recorded 2026-12-20 over 500 years × 20 seeds: 99..210 per century
  const all = {};
  for (const seed of [1, 2, 3]) {
    const s = createState(seed);
    skip(s, D * 200);
    for (const c of [0, 100]) {
      const n = fossilCounts(s, c, c + 100).total;
      assert.ok(n >= 60 && n <= 320, `seed ${seed}, years ${c}–${c + 99}: ${n} fossils`);
    }
    for (const [k, v] of Object.entries(fossilCounts(s))) all[k] = (all[k] || 0) + v;
  }
  for (const part of ['skel', 'juv', 'frag', 'eggs', 'fish']) assert.ok(all[part] > 0, `no ${part} fossils`);
});

test('the Mudgar breed in the wet season and thin out in the dry, within their cap', () => {
  const s = createState(8, calm);
  const seen = [];
  for (let d = 0; d < D * 6; d++) { skip(s, 1, calm); seen.push([s.time.day, s.fish]); }
  assert.ok(seen.every(([, f]) => f >= 0 && f <= RULES.fish.cap));
  // year 4: up through the wet season, down through the dry
  const y4 = seen.slice(D * 4 - 1, D * 5 - 1);
  const at = (day) => y4.find(([d]) => d === day)[1];
  assert.ok(at(RULES.time.wetDays - 1) > at(1), 'the wet season did not grow them');
  assert.ok(at(D - 1) < at(RULES.time.wetDays - 1), 'the dry season did not thin them');
});

test('a version 5 save is migrated: plain layers for the years so far, calm climate, fish', () => {
  const a = createState(6); skip(a, D * 4);
  const o = JSON.parse(serialize(a));
  o.v = 5; o.strata = []; delete o.climate; delete o.fish; delete o.world.buried;
  const m = parse(JSON.stringify(o));
  assert.equal(m.v, SAVE_VERSION);
  assert.equal(m.strata.length, m.time.year + 1);
  assert.ok(m.strata.every((L) => L.type === 'wet' && !L.fossils.length));
  skip(m, D * 3);
  assert.deepEqual(validate(m), []);
});

test('a bad record is refused', () => {
  const s = createState(7); skip(s, D * 3);
  const bad = (mut) => { const o = JSON.parse(serialize(s)); mut(o); return JSON.stringify(o); };
  assert.throws(() => parse(bad((o) => o.strata.pop())), /layers/);
  assert.throws(() => parse(bad((o) => { o.strata[1].type = 'lava'; })), /strata\[1\]/);
  assert.throws(() => parse(bad((o) => { o.strata[0].fossils.push({ sp: 'reedback', id: 1, part: 'skull', x: 3 }); })), /bad fossil/);
  assert.throws(() => parse(bad((o) => { o.climate.flood = 500; })), /climate/);
  assert.throws(() => parse(bad((o) => { o.fish = -1; })), /fish/);
  assert.doesNotThrow(() => parse(serialize(s)));
});
