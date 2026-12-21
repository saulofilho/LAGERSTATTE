// Measurements for the paper that the headless runner does not make:
// speed of the two time layers, determinism, save size and round trip,
// the size of RULES and of the code. Run from the project root:
//   node docs/paper/data/measure.mjs > docs/paper/data/measure.json
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { RULES } from '../../../sim/rules.js';
import { createState, serialize, parse } from '../../../sim/state.js';
import { tick, skip } from '../../../sim/sim.js';

const D = RULES.time.daysPerYear, H = RULES.time.hoursPerDay;
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const out = {};

// skip: ms per simulated year over 300 years, seed 1
{
  const s = createState(1); const t0 = performance.now();
  skip(s, D * 300);
  out.skipMsPerYear = +((performance.now() - t0) / 300).toFixed(1);
  out.saveBytes300 = Buffer.byteLength(serialize(s));
  out.layers300 = s.strata.length;
}
// hourly: ms per simulated year over 10 years, seed 1
{
  const s = createState(1); const t0 = performance.now();
  for (let i = 0; i < D * H * 10; i++) tick(s);
  out.hourMsPerYear = +((performance.now() - t0) / 10).toFixed(0);
  out.hourMsPerTick = +((performance.now() - t0) / (D * H * 10)).toFixed(3);
}
out.hourOverSkip = +(out.hourMsPerYear / out.skipMsPerYear).toFixed(0);

// determinism: the same seed twice, 100 years of skip then 2 days hour by hour
function run(seed) { const s = createState(seed); skip(s, D * 100); for (let i = 0; i < H * 2; i++) tick(s); return serialize(s); }
const a = run(7), b = run(7), c = run(8);
out.sameSeedEqual = a === b; out.otherSeedDiffers = a !== c; out.hash7 = sha(a);

// round trip: save at year 50, load, run 50 more = 100 straight
{
  const s = createState(3); skip(s, D * 50);
  const r = parse(serialize(s)); skip(r, D * 50);
  const u = createState(3); skip(u, D * 50); skip(u, D * 50);
  out.roundTripEqual = serialize(r) === serialize(u);
}

// RULES: numeric leaves
let n = 0; (function walk(o) { for (const v of Object.values(o)) { if (typeof v === 'number') n++; else if (v && typeof v === 'object') walk(v); } })(RULES);
out.rulesNumbers = n;

// lines of code
const loc = (dir) => readdirSync(dir).filter((f) => f.endsWith('.js') || f.endsWith('.mjs'))
  .reduce((a, f) => a + readFileSync(`${dir}/${f}`, 'utf8').split('\n').length - 1, 0);
out.loc = { sim: loc('sim'), render: loc('render') + loc('render/views'), test: loc('test'), main: loc('.') - 0 };
out.simModules = readdirSync('sim').filter((f) => f.endsWith('.js')).length;
out.testFiles = readdirSync('test').filter((f) => f.endsWith('.test.mjs')).length;
console.log(JSON.stringify(out, null, 1));
