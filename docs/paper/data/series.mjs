// One seed, 500 years of skip, selection on or off: the yearly mean speed and size
// of the two grazers, each year's layer, fossils and year-end counts. Run from the project root:
//   node docs/paper/data/series.mjs <seed> <on|off>  → docs/paper/data/series/<on|off>-<seed>.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { RULES } from '../../../sim/rules.js';
import { createState } from '../../../sim/state.js';
import { skip } from '../../../sim/sim.js';
const [seed, cond] = [Number(process.argv[2]), process.argv[3]];
const rules = structuredClone(RULES); rules.genes.selection = cond === 'on';
const s = createState(seed, rules);
skip(s, rules.time.daysPerYear * 500, rules);
const pick = (sp, t) => s.stats.perYear.map((y) => y.traits?.[sp]?.[t]?.[0] ?? null);
mkdirSync('docs/paper/data/series', { recursive: true });
writeFileSync(`docs/paper/data/series/${cond}-${seed}.json`, JSON.stringify({ seed, cond,
  reedback: { speed: pick('reedback', 'speed'), size: pick('reedback', 'size') },
  hillmover: { speed: pick('hillmover', 'speed'), size: pick('hillmover', 'size') },
  layer: s.stats.perYear.map((y) => y.layer), fossils: s.stats.perYear.map((y) => y.fossils),
  pop: s.stats.perYear.map((y) => y.popEnd), kills: s.stats.perYear.map((y) => y.kills) }));
