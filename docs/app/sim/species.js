// The six species of the valley. Their tunable numbers live in RULES.species;
// this file only says who they are. Reedback and Hillmover from Phase 3; the meat eaters from Phase 4.

export const SPECIES = Object.freeze({
  reedback: Object.freeze({ name: 'Reedback', role: 'herd grazer', diet: 'plants', nests: 'mud' }),
  hillmover: Object.freeze({ name: 'Hillmover', role: 'solitary giant', diet: 'plants', nests: 'mud' }),
  sickleclaw: Object.freeze({ name: 'Sickleclaw', role: 'pack hunter', diet: 'meat', nests: 'mud' }),
  ironjaw: Object.freeze({ name: 'Ironjaw', role: 'ambush predator', diet: 'meat', nests: 'mud' }),
  ashwing: Object.freeze({ name: 'Ashwing', role: 'flying scavenger', diet: 'carrion', nests: 'rock' }),
  // mudgar (river fish) are not animals here: a count in state.fish (sim/climate.js)
});

export const isSpecies = (sp) => Object.prototype.hasOwnProperty.call(SPECIES, sp);

export const SPECIES_IDS = Object.freeze(Object.keys(SPECIES));
