import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../sim/rules.js';
import { createState, serialize, parse, validate, SAVE_VERSION } from '../sim/state.js';
import { skip } from '../sim/sim.js';
import { seedRng } from '../sim/rng.js';
import { TRAITS, gauss, founderGenes, inherit, upkeep, pace, wear, edge, injury, traitStats, validGenes } from '../sim/genes.js';

const D = RULES.time.daysPerYear;
const OFF = { ...RULES, genes: { ...RULES.genes, selection: false } };
const g = (o) => ({ sp: 'sickleclaw', genes: { size: 1, speed: 1, colour: 0.5, aggression: 0.5, ...o } });

test('gauss: the same seed gives the same draws, mean 0 and spread 1', () => {
  const a = seedRng(42), b = seedRng(42);
  const xs = Array.from({ length: 20000 }, () => gauss(a));
  assert.deepEqual(xs.slice(0, 50), Array.from({ length: 50 }, () => gauss(b)));
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
  assert.ok(Math.abs(m) < 0.03, `mean ${m}`);
  assert.ok(Math.abs(sd - 1) < 0.03, `sd ${sd}`);
});

test('inheritance: the midpoint of the parents, plus mutation, inside the range', () => {
  const still = { ...RULES, genes: { ...RULES.genes, sigma: Object.fromEntries(TRAITS.map((t) => [t, 0])) } };
  const rng = seedRng(1);
  const kid = inherit(g({ size: 0.8, speed: 1.2 }), g({ size: 1.2, speed: 1.0 }), rng, still);
  assert.equal(kid.size, 1);
  assert.equal(kid.speed, 1.1);
  // mutation spreads children around the midpoint with about the rules' sigma
  const kids = Array.from({ length: 4000 }, () => inherit(g({}), g({}), rng));
  const m = kids.reduce((s, k) => s + k.speed, 0) / kids.length;
  const sd = Math.sqrt(kids.reduce((s, k) => s + (k.speed - m) ** 2, 0) / kids.length);
  assert.ok(Math.abs(m - 1) < 0.003, `mean ${m}`);
  assert.ok(Math.abs(sd - RULES.genes.sigma.speed) < 0.003, `sd ${sd}`);
  // never outside the range, even from parents at the edge
  const edgeKids = Array.from({ length: 500 }, () => inherit(g({ size: 1.6, colour: 0 }), g({ size: 1.6, colour: 0 }), rng));
  assert.ok(edgeKids.every((k) => validGenes(k)));
  assert.ok(edgeKids.every((k) => TRAITS.every((t) => Number.isInteger(Math.round(k[t] * 1000)) && Math.abs(k[t] * 1000 - Math.round(k[t] * 1000)) < 1e-6)));
});

test('founders vary a little around their species base', () => {
  const s = createState(3);
  for (const sp of Object.keys(RULES.species)) {
    const list = s.animals.filter((a) => a.sp === sp);
    if (list.length < 2) continue;
    assert.ok(new Set(list.map((a) => a.genes.speed)).size > 1, `${sp}: all founders alike`);
    for (const a of list) for (const t of TRAITS) assert.ok(Math.abs(a.genes[t] - RULES.genes.base[sp][t]) < 0.25, `${sp} ${t}`);
  }
});

test('lineages: founders start their own, hatchlings take their mother line; nests carry both genomes', () => {
  const s = createState(4);
  for (const a of s.animals) assert.equal(a.line, a.id);
  skip(s, RULES.species.reedback.breedTo);
  const nest = s.nests.find((n) => n.sp === 'reedback');
  assert.ok(nest, 'no nest');
  assert.ok(validGenes(nest.mg) && validGenes(nest.fg));
  skip(s, D * 2);
  const ids = new Map(s.animals.map((a) => [a.id, a]));
  const young = s.animals.filter((a) => a.mother !== null);
  assert.ok(young.length > 0, 'nobody hatched');
  for (const a of young) {
    const m = ids.get(a.mother);
    if (m) assert.equal(a.line, m.line, `#${a.id} left its mother's line`);
  }
  assert.deepEqual(validate(s), []);
});

test('selection off: every trait effect is neutral', () => {
  const fast = g({ speed: 1.5, size: 1.4, aggression: 1 }), slow = g({ speed: 0.7, size: 0.7 });
  assert.equal(upkeep(fast, OFF), 1);
  assert.equal(pace(fast, OFF), 1);
  assert.equal(wear(fast, OFF), 1);
  assert.equal(edge([fast], slow, OFF), 1);
  assert.equal(injury(fast, OFF), 0);
});

test('selection on: speed and size cost upkeep; fast and big prey are harder; bold hunters strike harder', () => {
  assert.ok(upkeep(g({ size: 1.2 })) > upkeep(g({})));
  assert.ok(upkeep(g({ speed: 1.2 })) > upkeep(g({})));
  assert.ok(wear(g({ speed: 1.2 })) > wear(g({})));
  assert.ok(pace(g({ speed: 1.2 })) > pace(g({})));
  const h = [g({})];
  assert.ok(edge(h, g({ speed: 1.2 })) < edge(h, g({})), 'fast prey not harder');
  assert.ok(edge(h, g({ size: 1.2 })) < edge(h, g({})), 'big prey not harder');
  assert.ok(edge([g({ aggression: 0.9 })], g({})) > edge([g({ aggression: 0.1 })], g({})), 'aggression does nothing');
  assert.ok(edge([g({ speed: 1.2 })], g({})) > edge(h, g({})), 'fast hunters no better');
  assert.ok(injury(g({ aggression: 0.9 })) > injury(g({ aggression: 0.1 })));
  // the Ironjaw waits in ambush: fast prey hurts it less than it hurts a chasing pack
  const ij = { ...g({}), sp: 'ironjaw' };
  assert.ok(edge([ij], g({ speed: 1.3 })) > edge(h, g({ speed: 1.3 })));
});

test('every year records each living species\' trait means and spreads', () => {
  const s = createState(5);
  skip(s, D * 3);
  for (const y of s.stats.perYear) {
    for (const [sp, n] of Object.entries(y.popEnd)) {
      if (!n) continue;
      for (const t of TRAITS) {
        const [m, sd] = y.traits[sp][t];
        assert.ok(m >= RULES.genes.range[t][0] && m <= RULES.genes.range[t][1], `${sp} ${t} mean ${m}`);
        assert.ok(sd >= 0 && sd < 0.5, `${sp} ${t} sd ${sd}`);
      }
    }
  }
  const now = traitStats(s.animals);
  assert.deepEqual(Object.keys(now).sort(), [...new Set(s.animals.map((a) => a.sp))].sort());
});

test('a version 4 save is migrated: lineages from mothers, nests get genomes', () => {
  const a = createState(6); skip(a, RULES.species.reedback.breedTo);
  const o = JSON.parse(serialize(a));
  o.v = 4;
  for (const x of o.animals) delete x.line;
  for (const n of o.nests) { delete n.line; delete n.mg; delete n.fg; }
  assert.ok(o.nests.length > 0, 'no nests to migrate');
  const m = parse(JSON.stringify(o));
  assert.equal(m.v, SAVE_VERSION);
  for (const x of m.animals) assert.ok(Number.isInteger(x.line));
  for (const n of m.nests) assert.ok(validGenes(n.mg) && validGenes(n.fg) && Number.isInteger(n.line));
  skip(m, D);
  assert.deepEqual(validate(m), []);
});

test('bad genomes are refused', () => {
  const s = createState(7); skip(s, RULES.species.reedback.breedTo);
  const bad = (mut) => { const o = JSON.parse(serialize(s)); mut(o); return JSON.stringify(o); };
  assert.throws(() => parse(bad((o) => { o.animals[0].genes.speed = 9; })), /genes/);
  assert.throws(() => parse(bad((o) => { o.animals[0].line = 0; })), /line/);
  assert.throws(() => parse(bad((o) => { o.nests[0].fg = { size: 1 }; })), /genomes/);
  assert.doesNotThrow(() => parse(serialize(s)));
});
