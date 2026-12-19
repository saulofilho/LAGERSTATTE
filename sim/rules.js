// Every tunable number in the simulation lives here. Other modules take
// `rules` as an argument (defaulting to RULES), so the headless runner can
// try overrides without editing code.

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export const RULES = deepFreeze({
  world: {
    w: 64,
    h: 40,
    volcanoCrater: 1.7,   // cells of lava at the cone's top
    volcanoSlope: 5.8,    // cone radius
    ashRing: 9.5,         // ash field radius around the cone
    lavaFlowLength: 13,   // cells
    riverHalfWidth: 1.9,
    mudBank: 3.3,         // distance from the river's centre line
  },

  time: {
    hoursPerDay: 24,
    dawn: 6,              // the day step runs at this hour
    daysPerYear: 120,
    wetDays: 60,          // days 0..wetDays-1 are the wet season
  },

  plants: {
    // Food a cell can hold at full fertility, by terrain kind.
    cap: { ground: 0.3, fern: 1.0, conifer: 0.6, mud: 0.4, rock: 0.05, ash: 0, water: 0, slope: 0.02, lava: 0 },
    capFloor: 0.5,        // cap = cap[kind] * (capFloor + (1 - capFloor) * fert)
    growWet: 0.08,        // logistic rate per day, wet season
    growDry: 0.02,        // logistic rate per day, dry season
    wiltDry: 0.012,       // share of biomass lost per dry day
    seedRain: 0.002,      // share of cap that arrives per day on any cell, so bare cells recover
    ashRecover: 0.04,     // chance per year that an ash cell turns to ground
    ashFertility: 0.8,    // fertility of ground that was ash
  },

  fertility: {
    ground: 0.4, fern: 0.6, conifer: 0.5, mud: 0.9, rock: 0.1, ash: 0.8, water: 0, slope: 0.05, lava: 0,
    riverBonus: 0.25,     // added near the river, fading over riverReach cells
    riverReach: 8,
  },
});
