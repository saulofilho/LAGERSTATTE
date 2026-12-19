// Quick look at populations over time: node tools/check.mjs [years] [seeds...]
// Add --hourly as the first argument to walk every hour instead of skipping.
import { createState } from '../sim/state.js';
import { skip, tick } from '../sim/sim.js';
import { RULES } from '../sim/rules.js';
import { band, deathsOf } from '../sim/stats.js';

const args = process.argv.slice(2);
const hourly = args[0] === '--hourly';
if (hourly) args.shift();
const years = +(args[0] || 300);
const seeds = args.slice(1).map(Number);
const D = RULES.time.daysPerYear;
for (const seed of seeds.length ? seeds : [1, 2, 3]) {
  const s = createState(seed), t0 = Date.now();
  if (hourly) for (let i = 0; i < years * D * 24; i++) tick(s);
  else skip(s, years * D);
  const out = [`seed ${seed} (${Date.now() - t0} ms, ${s.herds.length} herds)`];
  for (const sp of Object.keys(RULES.species)) {
    const n = s.animals.filter((a) => a.sp === sp).length;
    const [lo, hi] = band(s, sp, Math.min(50, years >> 1));
    const step = Math.max(1, Math.floor(years / 12));
    const row = s.stats.perYear.filter((y, i) => i % step === 0).map((y) => `${y.pop[sp][0]}-${y.pop[sp][1]}`).join(' ');
    out.push(`  ${sp.padEnd(9)} end ${String(n).padStart(3)} | band ${lo}..${hi} | ${row}\n            deaths ${JSON.stringify(deathsOf(s, sp))}`);
  }
  console.log(out.join('\n'));
}
