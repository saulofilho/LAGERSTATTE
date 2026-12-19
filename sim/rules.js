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
    cap: { ground: 0.3, fern: 1.0, conifer: 1.0, mud: 0.4, rock: 0.05, ash: 0, water: 0, slope: 0.02, lava: 0 },
    capFloor: 0.5,        // cap = cap[kind] * (capFloor + (1 - capFloor) * fert)
    growWet: 0.08,        // logistic rate per day, wet season
    growDry: 0.02,        // logistic rate per day, dry season
    wiltDry: 0.012,       // share of biomass lost per dry day
    wiltBy: { conifer: 0.15 }, // conifers are evergreen: they hardly wilt (share of wiltDry)
    seedRain: 0.002,      // share of cap that arrives per day on any cell, so bare cells recover
    reserve: 0.15,        // share of cap grazers can't reach (roots, stems): regrowth always has a base
    ashRecover: 0.04,     // chance per year that an ash cell turns to ground
    ashFertility: 0.8,    // fertility of ground that was ash
  },

  river: {
    costMul: 4,             // A*: a river cell costs this many land cells
    speed: 0.5,             // share of walking speed while wading
    drownYoung: 0.0015,     // chance per hour in the water, juveniles
    drownAdult: 0.0004,     // chance per hour in the water, adults
    drownCrossYoung: 0.05,  // in skip(): chance per crossing, juveniles
    drownCrossAdult: 0.005, // in skip(): chance per crossing, adults
  },

  species: {
    reedback: {
      herd: true,             // lives in herds that flock (boids) and travel together (A*)
      // share of each plant kind it can reach: a low grazer, ferns and ground cover
      diet: { ground: 1, fern: 1, conifer: 0.1, mud: 1, rock: 1, ash: 1 },
      founders: 30,
      spawnOn: 'fern',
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
      searchRadius: 5,        // cells scanned when looking for food (solo animals)
      crowding: 0.5,          // a cell's food counts less for each animal already on it
      thirstPerHour: 0.01,    // 1 = death
      drinkAt: 0.45,          // head for the river from this thirst on
      waterRange: 18,         // never graze further than this from the river (steps)
      breedEnergy: 0.6,       // a female lays only when this well fed
      breedFrom: 8,           // laying days of the year: early wet season, so a
      breedTo: 30,            //   hard dry season means fewer clutches
      breedEveryYears: 1,
      layCost: 0.25,
      mateRange: 12,          // an adult male must be this close (cells)
      clutchMin: 3,
      clutchMax: 6,
      nestRange: 20,          // she looks for mud this far for the nest
      incubationDays: 24,
      eggSurviveMud: 0.35,
      eggSurviveOther: 0.2,
      hatchEnergy: 0.5,
      skipRadius: 4,          // in skip(), a herd moves to the best pasture this close
      dayWalk: 12,            // ... or, if all of it is poor, this far toward better pasture
      drownScale: 1,          // multiplies river.drown*
      // movement, in cells per hour
      speedGraze: 0.35,
      speedTravel: 1.0,
      // herds
      maxHerd: 40,            // a bigger herd splits in two
      mergeDist: 3,           // herds whose centres are this close merge (if not too big)
      joinDist: 8,            // a lone animal joins a herd this close, or starts one
      strayDist: 10,          // a member this far from its herd's centre leaves it
      herdRadius: 2,          // no pull toward the centre inside this
      leaveBelow: 0.06,       // edible food per member near the centre that makes the herd move on
      pastureRadius: 16,      // how far a herd looks for new pasture
      pastureWater: 8,        // ... never more than this many steps from the river (a herd is slow to drink)
      crossPenalty: 1.5,      // pasture across the river must be this much better (food in 3 × 3 per 9 animals)
      // boids weights
      cohesion: 0.06,
      alignment: 0.3,
      separation: 0.12,
      sepDist: 0.8,
      seek: 0.6,
      graze: 0.25,
      jitter: 0.06,
    },
    hillmover: {
      herd: false,            // walks alone, with A* for long moves
      // a tall browser: conifers first, ferns if it must
      diet: { ground: 0.02, fern: 0.1, conifer: 1, mud: 0.02, rock: 0.1, ash: 0 },
      founders: 10,
      spawnOn: 'conifer',
      founderSpread: 12,
      founderMaxAge: 25,
      matureYears: 8,
      oldYears: 45,
      oldMort: 0.0004,
      baseMort: 0.00005,
      juvMort: 0.0004,
      bite: 0.07,
      foodValue: 0.5,
      dailyCost: 0.045,     // big, but slow to burn
      juvCost: 0.5,
      juvBite: 0.5,
      moveIfBelow: 0.1,
      searchRadius: 10,
      crowding: 0.5,
      thirstPerHour: 0.004,   // drinks deep, then goes days without
      drinkAt: 0.5,
      waterRange: 24,
      breedEnergy: 0.75,
      breedFrom: 8,
      breedTo: 30,
      breedEveryYears: 2,
      layCost: 0.3,
      mateRange: 40,
      clutchMin: 1,
      clutchMax: 3,
      nestRange: 20,
      incubationDays: 40,
      eggSurviveMud: 0.4,
      eggSurviveOther: 0.25,
      hatchEnergy: 0.5,
      skipRadius: 8,
      dayWalk: 10,
      drownScale: 0.1,        // too big to drown, mostly
      speedGraze: 0.25,
      speedTravel: 0.6,
      wanderChance: 0.03,
    },
  },

  genes: {
    // Phase 2: fixed traits. Variation and mutation arrive in Phase 5.
    base: {
      reedback: { size: 1, speed: 1, colour: 0.5, aggression: 0.2 },
      hillmover: { size: 1, speed: 1, colour: 0.3, aggression: 0.1 },
    },
  },

  fertility: {
    ground: 0.4, fern: 0.6, conifer: 0.5, mud: 0.9, rock: 0.1, ash: 0.8, water: 0, slope: 0.05, lava: 0,
    riverBonus: 0.25,     // added near the river, fading over riverReach cells
    riverReach: 8,
  },
});
