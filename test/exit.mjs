// The exit test of Phases 2 and 3, split over four files so node --test runs
// the seeds in parallel. Every species must last 300 years on every seed,
// without collapsing or running away.
//
// Bands recorded 2026-12-19 (years 50-299, seeds 1-20, skip()):
//   Reedback  14..146
//   Hillmover 15..131
// The test allows the LIMITS below so tuning has room.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../sim/rules.js';
import { createState, validate } from '../sim/state.js';
import { skip } from '../sim/sim.js';
import { band } from '../sim/stats.js';

export const LIMITS = { reedback: [5, 300], hillmover: [3, 200] };

export function exitSeeds(seeds) {
  for (const seed of seeds) {
    test(`exit: seed ${seed}, 300 years, every species lasts`, () => {
      const s = createState(seed);
      skip(s, RULES.time.daysPerYear * 300);
      assert.equal(s.stats.perYear.length, 300);
      const out = [];
      for (const sp of Object.keys(RULES.species)) {
        const [lo, hi] = band(s, sp, 50);
        out.push(`${sp} ${lo}..${hi}`);
        assert.ok(lo >= LIMITS[sp][0], `seed ${seed}: ${sp} fell to ${lo}`);
        assert.ok(hi <= LIMITS[sp][1], `seed ${seed}: ${sp} ran away to ${hi}`);
      }
      assert.deepEqual(validate(s), []);
      console.log(`  seed ${seed}: ${out.join(', ')}`);
    });
  }
}
