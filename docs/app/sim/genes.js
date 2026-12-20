// Genomes. Four traits per animal: size, speed, colour, aggression.
//
// A founder gets its species' base traits plus a little noise. A hatchling
// gets the midpoint of its mother and father plus Gaussian noise (σ per
// trait in RULES.genes), clamped to the trait's range. Every trait is kept
// to three decimals, so saves stay exact.
//
// What the traits do (only with RULES.genes.selection on; off, every
// effect below is neutral and the traits only drift):
//   size        raises upkeep; big prey is harder to bring down
//   speed       raises upkeep and ageing; fast prey escapes, fast hunters catch
//   aggression  hunters strike harder, and get hurt more on a failed strike
//   colour      nothing yet: drift only (Phase 6 may let it matter at night)

import { RULES } from './rules.js';
import { next, r3 } from './rng.js';

export const TRAITS = Object.freeze(['size', 'speed', 'colour', 'aggression']);

/** A standard normal draw from the sim's rng (Box–Muller, one value). */
export function gauss(rng) {
  const u = 1 - next(rng), v = next(rng);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const clampTo = (t, v, G) => r3(Math.min(G.range[t][1], Math.max(G.range[t][0], v)));

export function founderGenes(sp, rng, rules = RULES) {
  const G = rules.genes, base = G.base[sp], g = {};
  for (const t of TRAITS) g[t] = clampTo(t, base[t] + gauss(rng) * G.founderSigma[t], G);
  return g;
}

/** A child's genome: the parents' midpoint plus mutation. `father` may be null. */
export function inherit(mother, father, rng, rules = RULES) {
  const G = rules.genes, m = mother.genes, f = father ? father.genes : m, g = {};
  for (const t of TRAITS) g[t] = clampTo(t, (m[t] + f[t]) / 2 + gauss(rng) * G.sigma[t], G);
  return g;
}

export function validGenes(g, rules = RULES) {
  return g !== null && typeof g === 'object' && TRAITS.every((t) => typeof g[t] === 'number' && Number.isFinite(g[t])
    && g[t] >= rules.genes.range[t][0] && g[t] <= rules.genes.range[t][1]);
}

// ---------- what the traits cost and buy ----------

const on = (rules) => rules.genes.selection;

/** Multiplier on daily energy spent. */
export function upkeep(a, rules = RULES) {
  if (!on(rules)) return 1;
  const E = rules.genes.effects, g = a.genes;
  return g.size * (1 + E.speedCost * (g.speed - 1));
}

/** Multiplier on how fast the animal moves. */
export function pace(a, rules = RULES) {
  return on(rules) ? a.genes.speed : 1;
}

/** Multiplier on old-age mortality: the fast wear out a little sooner. */
export function wear(a, rules = RULES) {
  return on(rules) ? Math.max(0.2, 1 + rules.genes.effects.speedAge * (a.genes.speed - 1)) : 1;
}

/**
 * Multiplier on a strike's chance from the traits of the hunters and the
 * prey: the hunters' speed against the prey's, the prey's size, the
 * hunters' aggression.
 */
export function edge(hunters, prey, rules = RULES) {
  if (!on(rules) || !hunters.length) return 1;
  const E = rules.genes.effects;
  let sp = 0, ag = 0;
  for (const h of hunters) { sp += h.genes.speed; ag += h.genes.aggression; }
  sp /= hunters.length; ag /= hunters.length;
  // an ambush hunter needs less speed than one that runs its prey down
  const chase = E.chase * (rules.species[hunters[0].sp].chaseScale ?? 1);
  return Math.pow(sp / prey.genes.speed, chase) * Math.pow(prey.genes.size, -E.bulk) * (1 + E.fury * (ag - 0.5));
}

/** Chance a hunter is fatally hurt on a failed strike. */
export function injury(a, rules = RULES) {
  return on(rules) ? rules.genes.effects.injury * a.genes.aggression : 0;
}

// ---------- reading a population ----------

/** Mean and spread of each trait, per species, over the given animals. */
export function traitStats(animals) {
  const sum = {}, out = {};
  for (const a of animals) {
    const s = (sum[a.sp] ||= { n: 0, ...Object.fromEntries(TRAITS.map((t) => [t, [0, 0]])) });
    s.n++;
    for (const t of TRAITS) { s[t][0] += a.genes[t]; s[t][1] += a.genes[t] * a.genes[t]; }
  }
  for (const [sp, s] of Object.entries(sum)) {
    out[sp] = {};
    for (const t of TRAITS) {
      const m = s[t][0] / s.n;
      out[sp][t] = [r3(m), r3(Math.sqrt(Math.max(0, s[t][1] / s.n - m * m)))];
    }
  }
  return out;
}
