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
    activeFrom: 6,        // animals move and eat from this hour...
    activeTo: 19,         // ...until this one; the rest of the day they rest
  },

  plants: {
    // Food a cell can hold at full fertility, by terrain kind.
    cap: { ground: 0.3, fern: 1.0, conifer: 0.6, mud: 0.4, rock: 0.05, ash: 0, water: 0, slope: 0.02, lava: 0 },
    capFloor: 0.5,        // cap = cap[kind] * (capFloor + (1 - capFloor) * fert)
    growWet: 0.08,        // logistic rate per day, wet season
    growDry: 0.02,        // logistic rate per day, dry season
    wiltDry: 0.012,       // share of biomass lost per dry day
    seedRain: 0.002,      // share of cap that arrives per day on any cell, so bare cells recover
    reserve: 0.15,        // share of cap grazers can't reach (roots, stems): regrowth always has a base
    ashRecover: 0.04,     // chance per year that an ash cell turns to ground
    ashFertility: 0.8,    // fertility of ground that was ash
  },

  species: {
    reedback: {
      founders: 30,
      founderSpread: 4,       // founders start within this many cells of a fern patch
      founderMaxAge: 16,      // years
      matureYears: 4,         // adult from this age: breeds, full appetite
      oldYears: 20,           // past this, the chance of dying rises each year
      oldMort: 0.0006,        // extra daily death chance per year past oldYears
      baseMort: 0.0001,       // adult daily death chance (accidents, illness)
      juvMort: 0.003,         // juvenile daily death chance
      bite: 0.03,             // food taken per active hour
      foodValue: 0.5,         // energy gained per unit of food
      dailyCost: 0.035,       // energy spent per day (scaled by size)
      juvCost: 0.5,           // juveniles' share of the adult cost
      juvBite: 0.6,           // juveniles' share of the adult bite
      moveIfBelow: 0.05,      // look for food when the cell holds less than this
      searchRadius: 5,        // cells scanned when looking for food
      crowding: 0.5,          // a cell's food counts less for each animal already on it
      wanderChance: 0.05,     // chance per active hour of a random step
      thirstPerHour: 0.01,    // 1 = death
      drinkAt: 0.45,          // head for the river from this thirst on
      waterRange: 18,         // never graze further than this from the river (steps)
      breedEnergy: 0.6,       // a female lays only when this well fed
      breedFrom: 8,           // laying days of the year: early wet season, so a
      breedTo: 30,            //   hard dry season means fewer clutches
      layCost: 0.25,
      mateRange: 12,          // an adult male must be this close (cells)
      clutchMin: 3,
      clutchMax: 6,
      nestRange: 20,          // she looks for mud this far for the nest (past waterRange, so a bank is always in reach)
      incubationDays: 24,
      eggSurviveMud: 0.35,
      eggSurviveOther: 0.2,
      hatchEnergy: 0.5,
      skipRadius: 3,          // in skip(), animals move to the best cell this close
    },
  },

  genes: {
    // Phase 2: fixed traits. Variation and mutation arrive in Phase 5.
    base: {
      reedback: { size: 1, speed: 1, colour: 0.5, aggression: 0.2 },
    },
  },

  fertility: {
    ground: 0.4, fern: 0.6, conifer: 0.5, mud: 0.9, rock: 0.1, ash: 0.8, water: 0, slope: 0.05, lava: 0,
    riverBonus: 0.25,     // added near the river, fading over riverReach cells
    riverReach: 8,
  },
});
