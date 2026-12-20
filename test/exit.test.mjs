// The exit test of Phase 4: 500 years × 20 seeds with skip(), run by the
// headless runner (one child per seed, in parallel).
//
// Recorded 2026-12-20 (tools/headless.mjs --years 500 --seeds 1-20):
//   alive at year 500: every species 20/20 except Ashwing 19/20
//   never locally extinct: Hillmover 20/20, Reedback 15/20,
//     Sickleclaw 7/20, Ironjaw 1/20, Ashwing 8/20
//   Sickleclaw cycles 3..10 per seed; wanderers came in at most 41 of 500 years
//   bands (years 50+): Reedback 0..150, Hillmover 7..93, Sickleclaw 0..21,
//     Ironjaw 0..6, Ashwing 0..79
//
// The valley is small: it holds a handful of hunters, and they die out
// locally now and then. Wanderers from outside (rules.wander) bring them
// back; the test makes sure that stays the exception, not the way they live.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const YEARS = 500, SEEDS = 20;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test(`exit: ${YEARS} years × ${SEEDS} seeds, every species lasts and the hunters cycle with their prey`, () => {
  const out = mkdtempSync(join(tmpdir(), 'lagerstatte-'));
  try {
    execFileSync(process.execPath, [join(root, 'tools/headless.mjs'), '--years', String(YEARS), '--seeds', `1-${SEEDS}`, '--out', out],
      { stdio: ['ignore', 'ignore', 'inherit'], timeout: 15 * 60 * 1000 });
    const s = JSON.parse(readFileSync(join(out, 'headless.json'), 'utf8'));
    const rows = s.perSeed;
    assert.equal(rows.length, SEEDS);

    // every species alive at year 500 in at least 18 of 20 seeds
    for (const [sp, n] of Object.entries(s.alive)) assert.ok(n >= 18, `${sp} alive in only ${n}/${SEEDS} seeds`);

    // at least two clear predator–prey cycles, in at least 18 seeds
    const cycling = rows.filter((r) => r.species.sickleclaw.cycles >= 2 && r.species.reedback.cycles >= 2).length;
    assert.ok(cycling >= 18, `predator–prey cycles in only ${cycling}/${SEEDS} seeds`);

    // the grazers hold on by themselves; the hunters are rescued rarely
    assert.equal(s.held.hillmover, SEEDS, 'Hillmovers died out somewhere');
    assert.ok(s.held.reedback >= 12, `Reedbacks held in only ${s.held.reedback}/${SEEDS} seeds`);
    for (const r of rows) for (const [sp, v] of Object.entries(r.species))
      assert.ok(v.rescues <= YEARS * 0.1, `seed ${r.seed}: ${sp} needed wanderers in ${v.rescues} years`);

    // nothing runs away
    const LIMITS = { reedback: 300, hillmover: 200, sickleclaw: 40, ironjaw: 12, ashwing: 150 };
    for (const r of rows) for (const [sp, hi] of Object.entries(LIMITS))
      assert.ok(r.species[sp].max <= hi, `seed ${r.seed}: ${sp} ran away to ${r.species[sp].max}`);

    console.log(`  alive: ${JSON.stringify(s.alive)}\n  held: ${JSON.stringify(s.held)}\n  cycling: ${cycling}/${SEEDS}`);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
