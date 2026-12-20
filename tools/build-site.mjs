// Builds the GitHub Pages site in docs/: a copy of the app in docs/app/ and
// a sample valley (seed 212, 300 years) for the landing page to draw.
//
//   node tools/build-site.mjs
//
// The landing page itself (docs/index.html, docs/site.js) is written by hand.

import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createState, serialize } from '../sim/state.js';
import { skip } from '../sim/sim.js';
import { RULES } from '../sim/rules.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs'), app = join(docs, 'app');

rmSync(app, { recursive: true, force: true });
mkdirSync(app, { recursive: true });
for (const f of ['main.js', 'sim', 'render', 'icon.svg']) cpSync(join(root, f), join(app, f), { recursive: true });
cpSync(join(root, 'icon.svg'), join(docs, 'icon.svg'));
// the app links back to the site
const html = readFileSync(join(root, 'index.html'), 'utf8').replace(
  '<h1>LAGERSTÄTTE</h1>',
  '<h1>LAGERSTÄTTE</h1>\n      <a class="kicker" href="../" style="color:var(--muted)">← about the valley</a>');
writeFileSync(join(app, 'index.html'), html);

// the sample: the first seed from 212 on whose last 150 years hold an eruption, so the cut shows an ash layer
const YEARS = 300;
let SEED = 212, s;
for (;; SEED++) {
  s = createState(SEED);
  skip(s, RULES.time.daysPerYear * YEARS);
  if (s.strata.some((L) => L.type === 'ash' && L.year >= YEARS - 150 && L.year <= YEARS - 10)) break;
}
// tag a few long-lived animals so the sample's notebook has pages to read
s.notebook.tagged = [...s.animals].sort((a, b) => a.born - b.born).slice(0, 3).map((a) => a.id);
const text = serialize(s);
writeFileSync(join(docs, 'specimen.json'), text);
console.log(`docs/app copied; docs/specimen.json: seed ${SEED}, ${YEARS} years, ${(text.length / 1024).toFixed(0)} KB`);
