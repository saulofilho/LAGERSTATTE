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

  // wanderers from outside the valley: once a year, a species with fewer
  // than `below` animals gets a group of its `wanderers` with this chance
  wander: { chance: 0.2, below: 2 },

  species: {
    reedback: {
      herd: true,             // lives in herds that flock (boids) and travel together (A*)
      fleeRadius: 3,          // bolts from a hunter this close
      // share of each plant kind it can reach: a low grazer, ferns and ground cover
      diet: { ground: 1, fern: 1, conifer: 0.1, mud: 1, rock: 1, ash: 1 },
      founders: 30,
      wanderers: 8,           // group size when the species comes back from outside (rules.wander)
      wanderBelow: 8,         // a herd this small no longer recovers on its own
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
      eggSurviveMud: 0.55,
      eggSurviveOther: 0.3,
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
      fleeRadius: 2,
      // a tall browser: conifers first, ferns if it must
      diet: { ground: 0.02, fern: 0.1, conifer: 1, mud: 0.02, rock: 0.1, ash: 0 },
      founders: 10,
      wanderers: 3,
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

    // ----- meat eaters (Phase 4). They don't graze: hunt.js feeds them. -----
    // prey: who they can take and how easily, young and adult; 0 = never.
    // meat (on every species): what a body leaves, adult and young.
    sickleclaw: {
      eats: 'meat',
      herd: true,             // hunts in packs
      prey: { reedback: { young: 1, adult: 0.45 }, hillmover: { young: 0.2, adult: 0 } },
      founders: 4,
      wanderers: 4,
      spawnOn: 'ground',
      founderSpread: 4,
      founderMaxAge: 8,
      matureYears: 3,
      oldYears: 14,
      oldMort: 0.0008,
      baseMort: 0.0002,
      juvMort: 0.0015,
      meatValue: 1.0,         // energy per unit of meat
      bite: 0.15,             // meat per hour when feeding
      dailyCost: 0.012,
      forage: 0.014,          // energy a day from small game (lizards, insects), a little more than it burns...
      smallGame: 0.06,         // ...but the valley holds only this much a day, shared by all of them
      forageUpTo: 0.72,       // small game alone feeds only a few, just enough for them to breed
      juvCost: 0.6,
      juvBite: 0.6,
      huntBelow: 0.85,         // a pack hunts when its mean energy is below this
      sight: 12,              // cells: how far a pack or hunter looks for prey and carcasses
      strike: 0.35,           // chance a day's hunt succeeds against an easy target (ease 1, full pack)
      strikeHour: 0.05,       // the same, per hour of contact, hour by hour
      strikeDist: 1.2,        // cells: contact
      packBonus: 0.15,        // each member past the first adds this share to the strike
      halfPrey: 35,           // prey of one species (weighted by ease) at which it is half as easy to find as at plenty
      failCost: 0.01,         // energy each member loses on a failed hunt
      restAfterFail: 3,       // hours before the pack tries again
      thirstPerHour: 0.008,
      drinkAt: 0.45,
      waterRange: 18,
      breedEnergy: 0.7,
      territory: 10,          // no laying once the valley holds this many (young too): its hunting grounds are all held
      breedFrom: 8,
      breedTo: 30,
      breedEveryYears: 1,
      layCost: 0.25,
      mateRange: 14,
      clutchMin: 2,
      clutchMax: 4,
      nestOn: 'mud',
      nestRange: 20,
      incubationDays: 24,
      eggSurviveMud: 0.6,
      eggSurviveOther: 0.4,
      hatchEnergy: 0.6,
      drownScale: 0.3,
      speedGraze: 0.4,
      speedTravel: 1.0,
      speedHunt: 1.6,
      maxHerd: 6,             // packs of 3 to 6
      mergeDist: 2,
      joinDist: 10,
      strayDist: 8,
      herdRadius: 1.2,
      cohesion: 0.1,
      alignment: 0.3,
      separation: 0.12,
      sepDist: 0.7,
      seek: 0.8,
      jitter: 0.08,
      dayWalk: 14,
    },
    ironjaw: {
      eats: 'meat',
      herd: false,            // alone; waits at the ford for animals that come to drink
      prey: { reedback: { young: 0.7, adult: 0.3 }, hillmover: { young: 0.6, adult: 0.06 }, sickleclaw: { young: 0.5, adult: 0.2 } },
      ambush: 2,              // prey this many steps or fewer from the water are in reach
      founders: 2,
      wanderers: 2,
      spawnOn: 'ground',
      founderSpread: 10,
      founderMaxAge: 20,
      matureYears: 4,
      oldYears: 30,
      oldMort: 0.0005,
      baseMort: 0.0001,
      juvMort: 0.001,
      meatValue: 0.8,
      bite: 0.3,
      dailyCost: 0.012,
      forage: 0.014,
      smallGame: 0.04,
      forageUpTo: 0.72,
      juvCost: 0.5,
      juvBite: 0.5,
      huntBelow: 0.85,
      sight: 10,
      strike: 0.15,
      strikeHour: 0.05,
      strikeDist: 1.5,
      packBonus: 0,
      halfPrey: 25,
      chaseScale: 0.3,        // it waits and lunges: the prey's speed counts for less (genes.effects.chase)
      failCost: 0.01,
      restAfterFail: 4,
      thirstPerHour: 0.005,
      drinkAt: 0.5,
      waterRange: 6,
      breedEnergy: 0.7,
      territory: 3,
      breedFrom: 8,
      breedTo: 30,
      breedEveryYears: 2,
      layCost: 0.3,
      mateRange: 40,
      clutchMin: 1,
      clutchMax: 3,
      nestOn: 'mud',
      nestRange: 20,
      incubationDays: 36,
      eggSurviveMud: 0.45,
      eggSurviveOther: 0.3,
      hatchEnergy: 0.6,
      drownScale: 0.1,
      speedGraze: 0.3,
      speedTravel: 0.7,
      speedHunt: 1.4,
      wanderChance: 0.02,
      dayWalk: 10,
    },
    ashwing: {
      eats: 'meat',
      herd: false,
      flies: true,            // crosses river, slope and rock; never lands on lava
      prey: {},               // never hunts: lives on carcasses
      founders: 4,
      wanderers: 3,
      spawnOn: 'rock',
      founderSpread: 6,
      founderMaxAge: 10,
      matureYears: 2,
      oldYears: 12,
      oldMort: 0.001,
      baseMort: 0.0002,
      juvMort: 0.003,
      meatValue: 1.2,
      bite: 0.05,
      dailyCost: 0.008,
      forage: 0.01,          // fish and insects along the river
      smallGame: 0.05,
      forageUpTo: 0.55,
      juvCost: 0.6,
      juvBite: 0.6,
      huntBelow: 0.9,         // looks for carrion below this
      sight: 30,              // sees a carcass from far up
      thirstPerHour: 0,       // water from its food
      drinkAt: 2,
      waterRange: 99,
      breedEnergy: 0.6,
      breedFrom: 8,
      breedTo: 30,
      breedEveryYears: 1,
      layCost: 0.2,
      mateRange: 30,
      clutchMin: 1,
      clutchMax: 2,
      nestOn: 'rock',
      nestRange: 30,
      incubationDays: 20,
      eggSurviveMud: 0.5,     // on its own nest ground
      eggSurviveOther: 0.3,
      hatchEnergy: 0.6,
      drownScale: 0,
      speedGraze: 0.6,
      speedTravel: 2.0,
      wanderChance: 0.2,
      dayWalk: 30,
    },
  },

  carcass: {
    rot: 0.02,              // meat lost per day
    keepDays: 30,           // then only bones: gone from the food supply
    fertilize: 0.05,        // fertility a cell gains per unit of meat that rotted there
    meat: { reedback: [3, 0.6], hillmover: [10, 1.5], sickleclaw: [1.2, 0.3], ironjaw: [6, 1], ashwing: [0.3, 0.1], mudgar: [0.4, 0.4] },
  },

  genes: {
    // Off: the traits only drift (no costs, no effects). The test of
    // neutral drift runs with this off.
    selection: true,
    range: { size: [0.6, 1.6], speed: [0.6, 1.6], colour: [0, 1], aggression: [0, 1] },
    sigma: { size: 0.02, speed: 0.02, colour: 0.03, aggression: 0.03 },          // mutation per hatchling
    founderSigma: { size: 0.03, speed: 0.03, colour: 0.05, aggression: 0.05 },   // spread among founders
    effects: {
      speedCost: 0.6,   // upkeep × (1 + this × (speed - 1)), on top of × size
      speedAge: 1.5,    // old-age mortality × (1 + this × (speed - 1))
      chase: 2,         // a strike × (hunters' speed / prey's speed) ^ this
      bulk: 1.5,        // ... × prey size ^ -this
      fury: 0.6,        // ... × (1 + this × (hunters' aggression - 0.5))
      injury: 0.0003,   // a hunter's chance of a fatal hurt on a failed strike, × its aggression (they fail often)
    },
    base: {
      reedback: { size: 1, speed: 1, colour: 0.5, aggression: 0.2 },
      hillmover: { size: 1, speed: 1, colour: 0.3, aggression: 0.1 },
      sickleclaw: { size: 1, speed: 1, colour: 0.6, aggression: 0.7 },
      ironjaw: { size: 1, speed: 1, colour: 0.4, aggression: 0.8 },
      ashwing: { size: 1, speed: 1, colour: 0.2, aggression: 0.1 },
    },
  },

  climate: {
    rain: [0.8, 1.2],       // each year's wet-season growth × a draw from this range
    dryBelow: 1,            // a year with less rain than this lays down a dry layer
    flood: 0.14,            // chance a year floods, once, some day in the wet season
    floodDays: [12, 48],    // ...between these days
    floodReach: 2,          // steps from the river bank the water spreads
    floodDrownYoung: 0.12,  // chance to drown for a juvenile caught on the flood plain
    floodDrownAdult: 0.02,
    floodFertility: 0.12,   // silt added to every flooded cell
    erupt: 0.008,           // chance a year the volcano erupts (about one in 125)
    ashRadius: 16,          // cells; ash falls thinner toward this edge
    ashKill: 0.7,           // chance to die right under the cone, falling to 0 at the edge
    ashFall: 0.06,          // chance to die anywhere in the valley under the thin ash and the fumes
    ashFish: 0.35,          // share of the Mudgar killed when ash falls on the river
    ashFishFossils: 12,     // most of those that settle into the ash layer
  },

  fish: {                   // the Mudgar: schools in the river, counted not walked
    start: 240,
    cap: 400,
    growWet: 0.03,          // logistic rate per wet day
    lossDry: 0.004,         // share lost per dry day (the river shrinks)
    strand: 0.12,           // share stranded on the flood plain by a flood
    strandBodies: 14,       // most bodies a flood leaves (each holds `meat`)
    meat: 0.4,
  },

  fossil: {
    // chance a death becomes a fossil in this year's layer, by where it happened
    wet: 0.18,              // on mud, in the river or on its bank
    dry: 0.008,             // anywhere else
    drowned: 0.3,           // carried off and sunk in river silt
    flood: 0.55,            // bodies and nests buried by a flood
    ash: 0.9,               // buried by an eruption
    frag: 0.04,             // a scavenged body's last bones, on wet ground (× 0.2 on dry)
    eggs: 0.3,              // a drowned or buried clutch
    fishYear: 0.002,        // share of the Mudgar that end up in the silt each year
    thick: { dry: 3, wet: 4, flood: 6, ash: 9 },   // a layer's thickness, before compaction
  },

  chronicle: {
    hardMin: 8,             // a hard year: at least this many of a kind died,
    hardShare: 0.5,         // at least this share of the most there were that year,
    hardDrop: 0.4,          // and the year ended with at least this share fewer than the last
    elderEvery: 5,          // the oldest yet is said again only every this many more years
    lineMin: 5,             // "one line left" only for a kind at least this many
    traits: ['size', 'speed'],
    traitMin: 8,            // trait milestones only for a kind at least this many
    step: 0.05,             // a trait milestone every this much change from the kind's base
  },

  fertility: {
    ground: 0.4, fern: 0.6, conifer: 0.5, mud: 0.9, rock: 0.1, ash: 0.8, water: 0, slope: 0.05, lava: 0,
    riverBonus: 0.25,     // added near the river, fading over riverReach cells
    riverReach: 8,
  },
});
