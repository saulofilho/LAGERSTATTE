// The six species of the valley. Their tunable numbers live in RULES.species;
// this file only says who they are. Reedback and Hillmover from Phase 3.

export const SPECIES = Object.freeze({
  reedback: Object.freeze({ name: 'Reedback', role: 'herd grazer', diet: 'plants', nests: 'mud' }),
  hillmover: Object.freeze({ name: 'Hillmover', role: 'solitary giant', diet: 'plants', nests: 'mud' }),
  // sickleclaw (pack hunter)        — Phase 4
  // ironjaw    (big predator)       — Phase 4
  // ashwing    (flying scavenger)   — Phase 4
  // mudgar     (river fish)         — Phase 6
});

export const isSpecies = (sp) => Object.prototype.hasOwnProperty.call(SPECIES, sp);

export const SPECIES_IDS = Object.freeze(Object.keys(SPECIES));
