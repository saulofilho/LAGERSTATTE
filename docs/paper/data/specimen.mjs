// The site's sample valley (docs/specimen.json, seed 213) after 300 years: its ash layers and their fossils,
// for the strata figure's caption. Run from the project root:
//   node docs/paper/data/specimen.mjs > docs/paper/data/specimen.json
import { readFileSync } from 'node:fs';
import { createState } from '../../../sim/state.js';
import { skip } from '../../../sim/sim.js';
const seed = JSON.parse(readFileSync('docs/specimen.json', 'utf8')).seed;
const s = createState(seed); skip(s, 120 * 300);
const ash = s.strata.filter((l) => l.type === 'ash').map((l) => ({ year: l.year, fossils: l.fossils.length }));
console.log(JSON.stringify({ seed, ash, cells: s.world.w * s.world.h }, null, 1));
