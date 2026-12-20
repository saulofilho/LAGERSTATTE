// The headless runner: N seeds × M years with skip(), one process per seed,
// as many at once as the machine has cores.
//
//   node tools/headless.mjs [--years 500] [--seeds 1-20] [--rules over.json] [--out tools/out]
//
// Prints per seed and species: ✗ if gone at the end, lowest and highest
// count (from year 50), x = local extinctions (gone at the end of a year
// after being there), r = years wanderers came in (rules.wander), k = kills
// for the hunters, c = clear cycles in the yearly count. Then how many seeds
// keep each species alive, and how many never lose it. Writes a CSV of
// yearly counts and a JSON summary to --out. --rules takes a JSON object
// deep-merged into RULES, so tuning is a data change.

import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const me = fileURLToPath(import.meta.url);

function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : dflt;
}

function seedList(spec) {
  const out = [];
  for (const part of spec.split(',')) {
    const [a, b] = part.split('-').map(Number);
    for (let s = a; s <= (b ?? a); s++) out.push(s);
  }
  return out;
}

function merge(base, over) {
  for (const [k, v] of Object.entries(over)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') merge(base[k], v);
    else base[k] = v;
  }
  return base;
}

/**
 * Clear cycles in a yearly series: smooth over 5 years, then count each
 * climb back above the long-run mean after a fall below it, when the swing
 * between them reached at least ±`swing` of the mean.
 */
export function cycles(series, swing = 0.25) {
  if (series.length < 10) return 0;
  const sm = series.map((_, i) => {
    const w = series.slice(Math.max(0, i - 2), i + 3);
    return w.reduce((a, b) => a + b, 0) / w.length;
  });
  const mean = sm.reduce((a, b) => a + b, 0) / sm.length;
  if (mean <= 0) return 0;
  let n = 0, state = sm[0] >= mean ? 'up' : 'down', peak = sm[0], trough = sm[0];
  for (const v of sm) {
    if (state === 'up') {
      peak = Math.max(peak, v);
      if (v < mean) { state = 'down'; trough = v; }
    } else {
      trough = Math.min(trough, v);
      if (v >= mean) {
        if (peak >= mean * (1 + swing) && trough <= mean * (1 - swing)) n++;
        state = 'up'; peak = v;
      }
    }
  }
  return n;
}

// ---------- child: one seed ----------
const isChild = process.argv[2] === '--child';
if (isChild) {
  const seed = Number(process.argv[3]), years = Number(process.argv[4]), over = process.argv[5];
  const { RULES } = await import('../sim/rules.js');
  const { createState } = await import('../sim/state.js');
  const { skip } = await import('../sim/sim.js');
  const rules = over ? merge(structuredClone(RULES), JSON.parse(readFileSync(over, 'utf8'))) : RULES;
  const s = createState(seed, rules), t0 = Date.now();
  skip(s, rules.time.daysPerYear * years, rules);
  const sps = Object.keys(rules.species);
  process.send({
    seed, ms: Date.now() - t0,
    years: s.stats.perYear.map((y) => ({ year: y.year, end: y.popEnd, pop: y.pop, kills: y.kills, deaths: y.deaths, arrivals: y.arrivals, traits: y.traits, layer: y.layer, fossils: y.fossils })),
    species: sps,
  }, () => process.exit(0));   // exit only once the message is out
}

// ---------- parent ----------
// (never in a child: a child that fell through here would fork children of its own)
if (!isChild) await main();

async function main() {
  const years = Number(arg('years', 500));
  const seeds = seedList(arg('seeds', '1-20'));
  const over = arg('rules', null);
  const outDir = arg('out', 'tools/out');
  const jobs = Math.max(1, Math.min(seeds.length, availableParallelism() - 1));

  function run(seed) {
    return new Promise((resolve, reject) => {
      const args = ['--child', String(seed), String(years)];
      if (over) args.push(over);
      const c = fork(me, args, { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      c.on('message', resolve);
      c.on('exit', (code, sig) => { if (code !== 0) reject(new Error(`seed ${seed} exited ${code ?? sig}`)); });
    });
  }

  const t0 = Date.now(), results = [];
  const queue = [...seeds];
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (queue.length) {
      const seed = queue.shift();
      results.push(await run(seed));
      process.stderr.write('.');
    }
  }));
  process.stderr.write('\n');
  results.sort((a, b) => a.seed - b.seed);

  const summary = { years, seeds, rules: over, perSeed: [] };
  const csv = ['seed,year,' + results[0].species.map((sp) => `${sp},${sp}_min,${sp}_max`).join(',')];
  const lines = [];
  for (const r of results) {
    const row = { seed: r.seed, ms: r.ms, species: {} };
    for (const sp of r.species) {
      const end = r.years.map((y) => y.end[sp] ?? 0);
      const from = r.years.filter((y) => y.year >= Math.min(50, years >> 1));
      const lo = Math.min(...from.map((y) => y.pop[sp][0])), hi = Math.max(...from.map((y) => y.pop[sp][1]));
      const gone = end.findIndex((v) => v === 0);
      const kills = r.years.reduce((a, y) => a + (y.kills?.[sp] || 0), 0);
      // a local extinction: the species was there at the end of one year and gone at the end of the next
      let extinctions = 0;
      for (let i = 0; i < end.length; i++) if (end[i] === 0 && (i === 0 || end[i - 1] > 0)) extinctions++;
      const rescues = r.years.filter((y) => (y.arrivals?.[sp] || 0) > 0).length;
      // trait means: the first recorded year against the mean of the last 50 (where the species was there)
      const tr = r.years.filter((y) => y.traits && y.traits[sp]);
      const late = tr.slice(-50);
      const traits = {};
      if (tr.length) for (const t of ['size', 'speed', 'colour', 'aggression'])
        traits[t] = [tr[0].traits[sp][t][0], +(late.reduce((a, y) => a + y.traits[sp][t][0], 0) / late.length).toFixed(3)];
      row.species[sp] = { alive: end[end.length - 1] > 0, held: extinctions === 0, min: lo, max: hi,
        extinctYear: gone >= 0 ? gone : null, extinctions, rescues, cycles: cycles(end.slice(50)), kills, traits };
    }
    // the record: fossils per full century, and the year types
    row.centuries = [];
    for (let c = 0; c + 100 <= r.years.length; c += 100) row.centuries.push(r.years.slice(c, c + 100).reduce((a, y) => a + (y.fossils || 0), 0));
    row.layers = r.years.reduce((m, y) => ((m[y.layer] = (m[y.layer] || 0) + 1), m), {});
    summary.perSeed.push(row);
    for (const y of r.years) csv.push(`${r.seed},${y.year},` + r.species.map((sp) => `${y.end[sp] ?? 0},${y.pop[sp][0]},${y.pop[sp][1]}`).join(','));
    lines.push(`seed ${String(r.seed).padStart(2)} (${(r.ms / 1000).toFixed(1)} s) ` + r.species.map((sp) => {
      const v = row.species[sp];
      return `${sp.slice(0, 5)} ${v.alive ? '' : '✗ '}${v.min}..${v.max}` + (v.extinctions ? ` x${v.extinctions}` : '') + (v.rescues ? ` r${v.rescues}` : '') + ` c${v.cycles}`;
    }).join(' | ') + '\n         speed ' + r.species.map((sp) => {
      const v = row.species[sp].traits.speed;
      return v ? `${sp.slice(0, 5)} ${v[0].toFixed(2)}→${v[1].toFixed(2)}` : `${sp.slice(0, 5)} -`;
    }).join('  ') + `\n         fossils per century ${row.centuries.join(' ')} · layers ${['dry', 'wet', 'flood', 'ash'].map((t) => `${t} ${row.layers[t] || 0}`).join(', ')}`);
  }
  const sps = results[0].species;
  summary.alive = Object.fromEntries(sps.map((sp) => [sp, summary.perSeed.filter((r) => r.species[sp].alive).length]));
  // prey speed: in how many seeds the late mean is above the first year's
  summary.faster = Object.fromEntries(sps.map((sp) => [sp, summary.perSeed.filter((r) => r.species[sp].traits.speed && r.species[sp].traits.speed[1] > r.species[sp].traits.speed[0]).length]));
  summary.held = Object.fromEntries(sps.map((sp) => [sp, summary.perSeed.filter((r) => r.species[sp].held).length]));
  const cent = summary.perSeed.flatMap((r) => r.centuries);
  summary.fossilsPerCentury = cent.length ? [Math.min(...cent), Math.max(...cent)] : null;
  summary.eruptions = summary.perSeed.reduce((a, r) => a + (r.layers.ash || 0), 0);
  summary.allAlive = summary.perSeed.filter((r) => sps.every((sp) => r.species[sp].alive)).length;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/headless.csv`, csv.join('\n') + '\n');
  writeFileSync(`${outDir}/headless.json`, JSON.stringify(summary, null, 1));
  console.log(lines.join('\n'));
  console.log(`alive at year ${years}: ` + sps.map((sp) => `${sp} ${summary.alive[sp]}/${seeds.length}`).join(', ')
    + ` · every species: ${summary.allAlive}/${seeds.length}\n`
    + `never locally extinct: ` + sps.map((sp) => `${sp} ${summary.held[sp]}/${seeds.length}`).join(', ')
    + `\nfaster at the end than at the start: ` + sps.map((sp) => `${sp} ${summary.faster[sp]}/${seeds.length}`).join(', ')
    + (summary.fossilsPerCentury ? `\nfossils per century: ${summary.fossilsPerCentury.join('..')} · eruptions in all seeds: ${summary.eruptions}` : '')
    + ` · x = local extinctions, r = years wanderers came · ${((Date.now() - t0) / 1000).toFixed(0)} s on ${jobs} cores`);
}
