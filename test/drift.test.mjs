// Neutral drift: with selection off (RULES.genes.selection = false) the
// traits only random-walk, so across seeds a trait mean goes up about as
// often as down, and by little.
//
// Recorded 2026-12-20 (300 years × 20 seeds, selection off): for the two
// grazers every trait went up in 7–13 of 20 seeds, mean change at most
// 0.012, spread of changes about 0.03. With selection on, Reedback and
// Hillmover speed went up in 20/20 (Reedback by 0.03 to 0.24).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const YEARS = 300, SEEDS = 20;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test(`drift: ${YEARS} years × ${SEEDS} seeds with selection off, the grazers' traits wander without a direction`, () => {
  const out = mkdtempSync(join(tmpdir(), 'lagerstatte-drift-'));
  try {
    writeFileSync(join(out, 'off.json'), JSON.stringify({ genes: { selection: false } }));
    execFileSync(process.execPath, [join(root, 'tools/headless.mjs'), '--years', String(YEARS), '--seeds', `1-${SEEDS}`,
      '--rules', join(out, 'off.json'), '--out', out], { stdio: ['ignore', 'ignore', 'inherit'], timeout: 15 * 60 * 1000 });
    const s = JSON.parse(readFileSync(join(out, 'headless.json'), 'utf8'));
    const lines = [];
    for (const sp of ['reedback', 'hillmover']) for (const t of ['size', 'speed', 'colour', 'aggression']) {
      const d = s.perSeed.map((r) => r.species[sp].traits[t]).filter(Boolean).map(([a, b]) => b - a);
      const up = d.filter((x) => x > 0).length, mean = d.reduce((a, b) => a + b, 0) / d.length;
      lines.push(`${sp} ${t} up ${up}/${d.length} mean ${mean.toFixed(3)}`);
      // a fair coin over 20 seeds lands outside 4..16 about once in a hundred
      assert.ok(up >= 4 && up <= d.length - 4, `${sp} ${t} went up in ${up}/${d.length} seeds: a direction`);
      assert.ok(Math.abs(mean) < 0.02, `${sp} ${t} moved ${mean.toFixed(3)} on average`);
    }
    console.log('  ' + lines.join('\n  '));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
