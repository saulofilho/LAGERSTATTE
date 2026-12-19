// Quick look at population over time: node tools/check.mjs [years] [seeds...]
import { createState } from '../sim/state.js';
import { skip } from '../sim/sim.js';
import { RULES } from '../sim/rules.js';
const years = +(process.argv[2] || 300);
const seeds = process.argv.slice(3).map(Number);
for (const seed of seeds.length ? seeds : [1, 2, 3]) {
  const s = createState(seed), t0 = Date.now();
  skip(s, years * RULES.time.daysPerYear);
  const py = s.stats.perYear;
  const row = py.filter((y, i) => i % Math.max(1, Math.floor(years / 15)) === 0).map((y) => `${y.popMin}-${y.popMax}`).join(' ');
  const last = py.slice(-100);
  const d = {}; for (const y of py) for (const [k, v] of Object.entries(y.deaths)) d[k] = (d[k] || 0) + v;
  console.log(`seed ${seed}: end ${s.animals.length} | last100 ${Math.min(...last.map((y) => y.popMin))}..${Math.max(...last.map((y) => y.popMax))} | ${Date.now() - t0} ms\n  ${row}\n  deaths ${JSON.stringify(d)}`);
}
