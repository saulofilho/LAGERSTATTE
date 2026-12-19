// Genomes. Four traits per animal: size, speed, colour, aggression.
// Phase 2 is a stub: every animal carries its species' base traits.
// Inheritance with mutation arrives in Phase 5.

import { RULES } from './rules.js';

export const TRAITS = Object.freeze(['size', 'speed', 'colour', 'aggression']);

export function founderGenes(sp, rng, rules = RULES) {
  return { ...rules.genes.base[sp] };
}

export function inherit(mother, father, rng, rules = RULES) {
  return { ...mother.genes };
}

export function validGenes(g) {
  return g !== null && typeof g === 'object' && TRAITS.every((t) => typeof g[t] === 'number' && Number.isFinite(g[t]));
}
