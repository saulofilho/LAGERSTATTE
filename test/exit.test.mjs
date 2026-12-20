// The exit test of Phase 4: 500 years × 20 seeds with skip(), run by the
// headless runner (one child per seed, in parallel).
//
// Recorded 2026-12-20, Phase 6 (tools/headless.mjs --years 500 --seeds 1-20):
//   alive at year 500: 20/20 except Ironjaw 18/20
//   never locally extinct: Hillmover 20/20, Reedback 17/20,
//     Ashwing 4/20, Sickleclaw 3/20, Ironjaw 0/20
//   faster at the end: Reedback 19/20, Hillmover 18/20
//   fossils per century 105..240; 89 eruptions in all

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

    // with hunters about, prey get faster: speed rises in most seeds
    assert.ok(s.faster.reedback >= 16, `Reedbacks got faster in only ${s.faster.reedback}/${SEEDS} seeds`);
    assert.ok(s.faster.hillmover >= 14, `Hillmovers got faster in only ${s.faster.hillmover}/${SEEDS} seeds`);

    // the record: every century of every seed holds fossils, but not a flood of them
    const [flo, fhi] = s.fossilsPerCentury;
    assert.ok(flo >= 60 && fhi <= 320, `fossils per century ${flo}..${fhi}`);
    assert.ok(s.eruptions >= 20, `only ${s.eruptions} eruptions in ${SEEDS} × ${YEARS} years`);

    // nothing runs away
    const LIMITS = { reedback: 300, hillmover: 200, sickleclaw: 40, ironjaw: 12, ashwing: 150 };
    for (const r of rows) for (const [sp, hi] of Object.entries(LIMITS))
      assert.ok(r.species[sp].max <= hi, `seed ${r.seed}: ${sp} ran away to ${r.species[sp].max}`);

    console.log(`  alive: ${JSON.stringify(s.alive)}\n  held: ${JSON.stringify(s.held)}\n  cycling: ${cycling}/${SEEDS}\n  faster: ${JSON.stringify(s.faster)}\n  fossils per century: ${flo}..${fhi}, eruptions ${s.eruptions}`);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
