# LAGERSTÄTTE — plan

A browser simulation of a Cretaceous valley that you watch over generations. Herds graze, predators hunt, nests hatch, animals die and fossilize, and species traits drift through inheritance with mutation. You do not play the valley. You watch it, tag animals to follow their lives, and dig into the rock it leaves behind.

*Lagerstätte*: a fossil deposit so rich that whole lives are preserved in it.

Status: **All 7 phases done (v1), with the Pages site in `docs/`** (landing page, a copy of the app, README images, share card, icon). Pages must be turned on for `main` /`docs` in the repo settings. Visual direction decided: **two themes the player can switch between**, Field Plate (bone paper, graphite-green ink) and Alpenglow Neon (saturated blue, orange/pink rim light). Riso Strata stays in `moodboard.html` only.

---

## Principles

1. **The sim is pure.** Everything in `sim/` is plain data in, plain data out. No DOM, no `Date`, no `performance.now`, no `Math.random`. The same seed always grows the same valley.
2. **The render only reads.** `render/` draws the state; it never writes it.
3. **One narrow interaction.** The paleontologist's notebook: tag an animal to follow it, choose a dig spot in the strata. Neither changes the world, so a save replays exactly the same whether or not you looked.
4. **Measure before polishing.** Population dynamics are checked by a headless runner before any visual work on predators.
5. **Original world.** Invented species, names and look. No dinosaur film or game is referenced or imitated.
6. Vanilla ES modules, no frameworks, no build step. English only.

---

## Architecture

```
lagerstatte/
  index.html            page shell, loads main.js
  main.js               wires clock → sim → render, notebook UI, save/load
  sim/
    rng.js              seeded PRNG (sfc32) + integer hash for per-cell noise
    rules.js            RULES: every tunable in one object
    state.js            createState(seed), validate(state), serialize/parse
    world.js            terrain kinds and biomass per cell
    plants.js           growth, grazing, regrowth, fire after ash
    species.js          the six species: base stats, diet, habitat
    genes.js            genome, inheritance, mutation
    animals.js          whole lives: hatch, eat, age, breed, die
    herd.js             boids for local moves, A* for long moves
    hunt.js             target choice and chase outcome
    carcass.js          scavenging, then fertilizing the cell
    climate.js          seasons, floods, rare eruption
    fossil.js           deaths near mud/water → this year's layer
    chronicle.js        notable events as plain records
    sim.js              tick(), day(), skip(n) — the only entry points
  render/
    palette.js          the two themes (Field Plate, Alpenglow Neon): map colours, heat, marks, UI colours and fonts
    font.js             3 × 5 pixel font
    valley.js           tilemap, sprites, night dither, eyes, lava
    strata.js           the layer cut, fossils, dig box
    charts.js           trait drift
    notebook.js         field card, biography, chronicle panel
  tools/
    headless.mjs        node runner: N seeds × M years → survival report
  test/
    *.test.mjs          node:test, deterministic checks
```

### State

One plain object, JSON-safe all the way down (no classes, no Maps, no functions):

```js
{
  v: 1,                    // save format version
  seed: 212,
  rng: [a, b, c, d],       // PRNG state, so a save continues the same future
  time: { hour, day, year },
  world: { w: 64, h: 40, kind: [...], biomass: [...], fert: [...] },
  animals: [ { id, sp, sex, born, mother, x, y, hunger, hp, genes, herd, state } ],
  herds:   [ { id, sp, goal, path } ],
  carcasses: [ { x, y, kg, born } ],
  nests:   [ { x, y, sp, eggs, laid, mother } ],
  strata:  [ { year, type, th, fossils: [ { sp, id, part, x } ] } ],
  chronicle: [ { year, day, kind, ids, text } ],
  stats:   { perYear: [...] },   // populations and trait means, for charts
  notebook: { tagged: [ids], dig: { x, year } }
}
```

Save is `JSON.stringify(state)` to `localStorage`. Load parses, runs `validate()` (shape, ranges, version, array lengths match `w × h`) and refuses a bad save with a message instead of half-loading it. The notebook lives inside the state but the sim never reads it.

### Two time layers

- **Tick = 1 hour.** Movement, grazing, fleeing, hunting, drinking. Only things that move.
- **Day = at dawn.** Hunger, age, hatching, births, deaths, plant regrowth, carcass decay, wet/dry season step, chronicle entries. Once per year (first dawn of the year): close the strata layer, run the climate roll.
- **`skip(days)`** fast-forward: runs the day step without walking. Grazing and predation use expected values per herd instead of per-step contact, then `settle()` places every animal in its herd's area so the valley view is valid when you come back. `skip` is how the headless runner covers 500 years in seconds.

Both layers draw from the same seeded RNG in a fixed order, so `tick × 24 + day` from one seed is reproducible. `skip` is reproducible too, but is *not* required to match the hourly path exactly; it is a different, coarser model of the same rules. Tests check both separately.

### RULES

Every number lives in `sim/rules.js`: growth rates, hunger per hour, bite size, clutch size, egg survival, lifespan, mutation σ, chase radius, flee radius, flood chance, eruption chance, fossilization chance by cell kind, layer thickness by year type. No magic numbers in other modules. The headless runner can take a RULES override, so tuning is a data change.

### Modules

- **world**: 64 × 40 cells. Kinds: ground, ferns, conifers, mud, rock, ash, river, volcano slope, lava. Each cell has biomass (food) and fertility. Terrain from value noise on the seed; river path and volcano placed by rule.
- **plants**: logistic regrowth toward a cap set by kind × season × fertility; grazing removes biomass; ash cells start bare and recover over years; floods add fertility to mud.
- **species**: six invented species.
  | name | role | notes |
  |---|---|---|
  | Reedback | herd grazer | nests on mud banks, the main prey |
  | Hillmover | solitary giant | slow, too large to hunt when adult; calves are prey |
  | Sickleclaw | pack hunter | packs of 3–6, fast, short chases |
  | Ironjaw | big predator | solitary, slow, ambushes at the ford |
  | Ashwing | flying scavenger | follows carcasses, never hunts |
  | Mudgar | river fish | schools in the river; food for Ashwings and Ironjaws in floods |
- **genes**: four traits per animal: size, speed, colour, aggression. Each is a real number; a child gets the midpoint of its parents plus Gaussian noise (σ from RULES), clamped. Traits have costs: size raises hunger, speed raises hunger and lowers lifespan a little, aggression raises hunting success and injury risk. Colour is neutral at first (drift only); later it can matter for night ambush.
- **animals**: whole lives. Hatch → juvenile → adult → old → death (starvation, predation, age, flood, ash). Breeding once a year in the wet season if well fed; eggs go into a nest, hatch after N days if not eaten.
- **herd**: boids (separation, alignment, cohesion, flee) for hourly local movement; A* on the cell grid for long moves (to water, to a fresh fern patch, away from ash). Cost per cell kind from RULES; river cells are passable but slow and risky.
- **hunt**: a predator picks the weakest reachable animal: young, old, hungry, hurt, or farthest from its herd. Success chance comes from the speed difference (predator speed × aggression vs. prey speed), plus a pack bonus. A failed chase costs the predator energy.
- **carcass**: a kill or death leaves kg of meat; scavengers eat it down; when it is gone, the cell gains fertility.
- **climate**: wet and dry seasons; floods in wet years (river cells spread to mud, drown nests, bury carcasses); a rare eruption (ash covers cells near the volcano, kills plants, sometimes animals, makes a thick ash layer).
- **fossil**: when an animal dies on or next to mud or river, or under ash, it has a chance to fossilize into the current year's layer (chance from RULES by cause and cell). Scavenged carcasses fossilize as fragments. Nests and trackways can fossilize too.
- **chronicle**: records of notable events (first and last of a lineage, oldest alive, mass deaths, eruptions, trait milestones). Records hold ids and numbers; the render turns them into sentences.

### Render

- **valley view**: the 2-colour tilemap, animal sprites, carcasses, night in five Bayer dither steps, lava and predator eyes drawn on top of the dark.
- **strata view**: the signature screen. A vertical cut, one layer per year, thickness by year type, older layers compacted. Fossils drawn where they were buried. Hover a layer to read it; click to place the dig box, which lists what is in it.
- charts, notebook card, chronicle panel: all read-only views of state.
- **six other views** (after v1, from [moodboard-views.html](moodboard-views.html)): diorama, side cut, engraving, trails, survey, characters, in `render/views/`. Each has the map's shape (`draw`, `cellAt`, `where`, `nearest`, `invalidate`), so hover and tagging work the same in all of them; each caches its still parts per day and draws the animals every frame. `test/views.test.mjs` reads their source: they never write the state, use no randomness or clock, and are all registered with a button.

### Themes

Two themes, switchable at any time from the page: **Field Plate** (default) and **Alpenglow Neon**. A theme is a palette plus page colours and a heading font; every renderer takes the palette as an argument and has no colour literals of its own. Theme choice is a UI preference stored under its own `localStorage` key, never in the sim state, so it can't affect a save or a replay. Rule for both: the map is always two colours; heat (lava, eyes) and marks (tag, predators) are the only extra colours. Alpenglow adds the rim-light outline on animals and orange bones in the strata. Each theme must pass the same render tests (sprites readable at night, eyes visible, fossils distinct from layers).

### Interaction

The notebook only: **tag** an animal (click it in the valley) to get its card and biography; **dig** (click in the strata) to see what that spot holds. Plus clock controls (pause, speed, skip a year) and the theme switch. None of these change the world.

---

## Phases

Each phase ends with tests passing, the README updated (English), and a commit on `main`. The user pushes.

### Phase 1 — World and plants ✅
- `rng`, `rules`, `state` (create, validate, save, load), `world`, `plants`, `sim.tick/day/skip` with only time and plants.
- Valley renderer for terrain in both themes, with the theme switch; day/night dither; clock and skip controls.
- Tests: same seed → same world (byte-equal JSON); save → load → continue equals uninterrupted run; biomass stays within bounds for 200 years of `skip`.
- Built with: a year of 120 days (60 wet, 60 dry); `skip(n)` runs the next n dawns and leaves the clock at dawn, so no dawn runs twice or is missed; per-cell plant caps are cached outside the state (a `WeakMap`), so 200 years of plants take well under a second.

### Phase 2 — One herbivore ✅
- `species` (Reedback only), `genes` stub (fixed traits), `animals`: hunger, aging, nests, hatching, death by starvation and age.
- Animals walk to food and water cell by cell (no flocking yet).
- **Exit test**: Reedback population stabilises (no extinction, no runaway) for 300 years across 20 seeds; the band is recorded in the test.

- Built with: Reedbacks stand on cells and step one cell per active hour (06–19); they look for food within 5 cells (then 10, 20), never further than 18 steps from the river, and only on their own patch of land (the river can't be crossed until Phase 3). A share of each cell's plants (`plants.reserve`, 15 %) can't be grazed, or overgrazing drives plants to zero and the herd starves in the wet season. Laying is limited to days 8–30, at the end of the dry season, so a hard year means fewer clutches. Crowding makes a cell's food count less for each animal on it.
- Recorded band (exit test, seeds 1–20, years 50–299): 9 to 196 Reedbacks; the test allows 5 to 300.
- Known limit: herds oscillate (up to 5× between lean and fat years) and live on one bank. Phase 3 (flocking, A*, crossings) and Phase 4 (predators) should damp this.

### Phase 3 — Herds and A* ✅
- `herd`: boids for hourly movement, A* for long moves, herd split and merge.
- Hillmover (solitary) as a second grazer.
- Tests: A* finds the shortest path on fixed maps; herds don't cross lava; `skip` + `settle()` leaves everyone in a valid cell.

- Built with: positions are continuous now (cell units, `(3.5, 7.5)` is the centre of cell 3, 7) with a velocity per animal. `path.js` is an 8-way A* (costs 10/14, octile heuristic, no cutting the corner of lava or slope; a river cell costs 4). A herd decides once an hour: graze, drink (walk down the water field), or travel by A* to the best pasture within 16 cells when the food near its centre runs low; pasture across the river must be clearly better (`crossPenalty`) and never more than 8 steps from water. Members steer with boids (cohesion, alignment, separation, seek the next waypoint, drift to the best neighbouring cell); at the river each thirsty member drops the herd's pull and walks to the bank alone, or the herd holds it a step short of the water. Animals only wade when on their way somewhere; the river halves speed and drowns, mostly the young. Above 40 a herd splits along its long axis; herds within 3 cells merge; a member 10 cells off leaves and joins the nearest herd or starts one. Animals slide along lava and slope instead of stopping dead at a corner.
- Hillmovers browse conifers (the Reedbacks reach only a tenth of them), drink deep and go days without (`thirstPerHour` 0.004), and breed every second year. Each species has a `diet` (share of each plant kind it can reach). Conifers are evergreen (`plants.wiltBy`) and hold more browse (cap 1.0), which carries the giants through the dry season; without that the dry season fed about four of them.
- In `skip()` a herd jumps to the best pasture within 4 cells, or, if all of it is poor, a day's walk (12 cells) along the A* path toward better grass; a solitary animal does the same. Crossing the river on a skipped day has a chance of drowning.
- Save v3: v2 saves are upgraded (positions centred, herds formed, per-species stats, the Hillmovers arrive).
- Recorded bands (exit test, seeds 1–20, years 50–299, skip): Reedbacks 14 to 146, Hillmovers 15 to 131; the test allows 5–300 and 3–200. Hour by hour (40 years, seeds 1–6): Reedbacks 17 to 110, Hillmovers 19 to 47, no deaths from thirst.
- Known limits: hourly and skipped runs settle at different levels (skipped Hillmovers do better, since a skipped day has no commute between water and forest); the full suite takes about 5 minutes, the exit test split over four files so they run in parallel.

### Phase 4 — Predator and carcass ✅
- `hunt`, `carcass`; Sickleclaw pack first, then Ironjaw and Ashwing.
- **`tools/headless.mjs` before any visual polish**: runs 500 years × 20 seeds with `skip`, prints per seed: survival of each species, min/max population, number of predator–prey cycles, years to extinction if any. Writes a CSV and a small summary.
- **Exit test**: predator–prey oscillation without collapse: every species alive at year 500 in at least 18 of 20 seeds; at least two clear cycles in the predator–prey series.
- Only after that: hunting visuals, carcass sprites, scavenger circles.

- Built with: `hunt.js` (packs and solitary hunters; hourly: pack modes rest, drink, feed, hunt, travel; Ironjaw waits at the bank; prey bolt from a hunter within `fleeRadius`, never into the river, unless dying of thirst) and `carcass.js` (every death but drowning leaves a body sized by species and age; it rots `carcass.rot` a day into the cell's fertility, through `setFert`, which keeps the cached caps right). In `skip()` each hungry hunting unit eats from a carcass in sight or makes one strike, else walks a day toward prey. Save v4: v3 saves get the hunters, carcasses and hunting fields.
- What it took to make hunters and prey live together (the runner showed each failure):
  1. A Reedback gave too little meat (1 unit, a pack needed a kill every 3 days). Meat per body went up (Reedback 3, Hillmover 10) and hunters' upkeep down.
  2. Choosing prey by meat had hunters kill every adult Reedback, leaving young with no breeders. Prey is now chosen by ease and weakness, size counting only as a fourth root: the young and weak first.
  3. A Holling type III response (`halfPrey`), **per prey species**: with one shared count, plentiful young Hillmovers kept Reedbacks easy to find down to the last eight.
  4. Small game (`forage`, shared from a fixed `smallGame` supply, only up to `forageUpTo`): a few hunters can live and breed between hunts; many can't.
  5. `territory`: no laying once the valley holds that many of a hunter (Sickleclaw 10, Ironjaw 3); without it packs overshot to 18 and ate the Reedbacks out.
  6. Ironjaw takes young Hillmovers; adult Reedbacks are hard for it.
  7. Wanderers (`rules.wander`): once a year a species with fewer than 2 (Reedbacks: 8) or with no breeding pair has a 0.2 chance of a small group coming in from outside. The last Sickleclaws of a seed were often all males; that, not hunger, ended them.
- Recorded (headless, 500 years × 20 seeds, skip): alive at year 500 — Reedback, Hillmover, Sickleclaw, Ironjaw 20/20, Ashwing 19/20; never locally extinct — Hillmover 20, Reedback 15, Ashwing 8, Sickleclaw 7, Ironjaw 1 of 20; Sickleclaw cycles 3–10 per seed; wanderers came in at most 41 of 500 years for any species. Bands from year 50: Reedback 0–150, Hillmover 7–93, Sickleclaw 0–21, Ironjaw 0–6, Ashwing 0–79. Hour by hour (40 years, seeds 1–4): Reedback 5–72, Hillmover 17–39, every species alive, thirst under 2% of deaths.
- The exit test is the plan's, plus: Hillmovers never lost, Reedbacks held in at least 12 seeds, wanderers in at most 10% of years, caps on every species.
- Known limits: the valley holds a handful of hunters (Ironjaw 2–5), so they live as a sink kept by wanderers more than as a closed population; Reedbacks run lower than in Phase 3 (they were 14–146 alone). Hour by hour, hunting near the ford is a little harder on Reedbacks than skipped days are. The suite is down to about 40 seconds (the herds and hunters cost less now that predators keep numbers down).

### Phase 5 — Genes and trait charts ✅
- Real `genes`: inheritance, mutation, trait costs; lineages (mother ids).
- Per-year trait means and spreads in `stats`; the trait-drift chart.
- Tests: with selection off, trait means random-walk (no drift direction); with predators on, prey speed rises in most seeds (reported by the headless runner).

- Built with: founders get base + N(0, founderSigma); a hatchling gets the parents' midpoint + N(0, sigma) (0.02 for size and speed, 0.03 for colour and aggression), clamped to each trait's range and kept to three decimals. Gaussian draws are Box–Muller on the sim's rng. Nests store both parents' genomes (`mg`, `fg`) and the mother line, so a clutch hatches right after a parent dies. `line` is the founder at the root of the mother line; wanderers start new lines. Save v5.
- Effects, all in `genes.js`, all neutral with `genes.selection` off: upkeep × size × (1 + 0.6 (speed − 1)); movement × speed; old-age mortality × (1 + 1.5 (speed − 1)); a strike × (hunters' speed / prey's speed)² × prey size^−1.5 × (1 + 0.6 (aggression − 0.5)); on a failed strike each hunter dies `hurt` with chance 0.0003 × aggression (scaled down hour by hour, where a hunt is many small tries). The Ironjaw's speed exponent is × 0.3 (`chaseScale`): it ambushes.
- What made selection show: hunters weigh each target by that same edge when they choose it, so they go for the slow and the small. With only the strike chance changing, prey speed rose in 12 of 20 seeds, no better than chance; with the choice it rose in 20 of 20.
- Recorded (500 years × 20 seeds): Reedback speed up in 20/20 seeds (by 0.03 to 0.24 over 300 years), size up too; Hillmover speed up in 18/20; the hunters' speed doesn't follow much (Sickleclaw up in 8/20: too few of them, too often renewed by wanderers). Alive at year 500: all 20/20 but Ironjaw and Ashwing 19/20; never locally extinct: Hillmover 20, Reedback 16. Neutral (300 years × 20 seeds, selection off): grazer traits up in 7–13 of 20 seeds, mean change at most 0.012.
- Known limits: the arms race is one-sided, prey evolve and hunters mostly don't; colour is neutral until night ambush can use it (Phase 6 or later).

### Phase 6 — Climate, eruption, fossils, strata view ✅
- `climate` (seasons, floods, eruption), `fossil`, strata layers in state.
- The strata view: layers, compaction, fossils, hover, dig box.
- Mudgar in the river.
- Tests: a forced eruption in a test seed makes an ash layer and a fossil cluster; fossil counts per 100 years land in a band.

- Built with: `climate.openYear` at each year's first dawn draws rain (0.8–1.2 × wet-season growth), a flood day (chance 0.14, days 12–47) and an eruption day (chance 0.008), and opens the year's layer: ash if it erupts, else flood, else dry or wet by the rain. `climateDay` runs them. A flood covers the flood plain (dry land within 2 steps of the bank): drowns 12% of the young and 2% of the adults caught there (cause `flood`), buries every nest and body there, adds 0.12 fertility, strands 12% of the Mudgar (up to 14 bodies of 0.4 meat). An eruption turns ground, ferns and conifers within 16 cells to ash (more often near the cone), remembering what grew there (`world.buried`: ash weathers back into it, not into ground); kills with chance 0.7 × (1 − d/16) under the cone plus 0.06 anywhere (fumes); kills 35% of the Mudgar, up to 12 of them into the ash layer.
- Mudgar: one number, `state.fish`, logistic growth in the wet season (cap 400), 0.4% loss a dry day; not animals, no SPECIES entry (they'd need their own movement and they'd crowd the herd code). Fish carcasses and fish fossils carry `sp: 'mudgar'`.
- Fossils (`fossil.js`): every death rolls once, at the cell where it happened: 0.18 on mud, river or bank, 0.008 elsewhere, 0.3 drowned, 0.55 in a flood, 0.9 under ash. A body that wasn't fossilized whole may leave fragments when it's gone (0.04 wet, × 0.2 dry). Lost clutches 0.3. Some 0.2% of the Mudgar a year settle in the silt. A fossil is { sp, id, part, x }; layers are { year, type, th, fossils }. Save v6.
- Strata view (`render/strata.js`): 4 px per valley column; thickness `th × e^(−age/45)`, at least 1 px (2 for ash); patterns by type (dry sparse, wet dense, flood laminae, ash pale with a hard base); fossils as bone glyphs with an ink outline, a dot when their layer is thinner than the glyph; year labels every 20 years and on ash; dig box ±6 columns and ±10 px, its finds grouped in a list. The dig lives in `state.notebook.dig` (the sim never reads it).
- What changed on the way: eruptions first killed nobody: the herds keep away from the bare cone, and the river was out of the ash's reach. The valley-wide fumes and ash on the whole river made every eruption a real cluster (13–20 fossils against a median of 1 a year).
- Recorded (500 years × 20 seeds): fossils per century 105..240; 89 eruptions; layers about 42% dry, 42% wet, 14% flood, 1% ash. Every species alive at year 500 in 18–20 seeds; Reedbacks faster in 19/20, Hillmovers 18/20.
- Known limits: the flood doesn't move the water on the map, it acts for one dawn; trackways aren't recorded yet.

### Phase 7 — Chronicle, notebook, sound, save ✅
- `chronicle` records and their sentences; the chronicle panel.
- Notebook: tag, follow, biography, dig readout.
- Sound: small Web Audio sketch (wind, river, distant calls at dusk, eruption rumble), off by default; render-side only.
- Save/load UI with validation messages; export/import of the save JSON.
- Pages site in `docs/` if wanted. Built after v1: `docs/index.html` + `site.js` (a sample valley drawn live with the app's renderers, its strata, charts, chronicle and a notebook page), `docs/app/` (copied by `tools/build-site.mjs`), images by `tools/shots.sh` (headless Chrome on `tools/shots.html`), `og.png` share card, `icon.svg` favicon.

- Built with: `sim/chronicle.js` adds the year-end records (gone, hard, elder, line, trait; thresholds in `RULES.chronicle`) and keeps what it has already said in `state.records`, so nothing repeats; floods, eruptions and wanderers were already recorded where they happen. Every death passes through `fossil.buryDeath` once, which now also calls `obituary`: if the animal is tagged, the notebook gets its page (species, sex, birth, mother, line, genes, cause, place, fossil or not). That's the one place the sim reads the notebook; it uses no randomness, and a test runs the same seed with and without tags to the same state. Save v7.
- `render/notebook.js` (pure, tested): `sentence(record)` and `card(state, id)`. `render/sound.js`: brown-noise wind through a wandering low-pass, band-passed white noise for the river, triangle calls with vibrato into a feedback delay, a sine-and-noise rumble, a river swell; built on the first click.
- Tuning on the way: "hard years" first fired 64 times in 300 years, every ordinary predation year; they now also need the year to end 40% down. Trait milestones fired at year 0 from two founders' noise; they now need 8 of a kind.
- Known limits: the chronicle panel shows the last 250 records; following an animal marks it but doesn't pan (the valley is all on screen).

---

## Open questions for the user

1. ~~Visual direction~~ — decided: Field Plate and Alpenglow Neon, switchable by the player.
2. **Map size**: 64 × 40 cells at 8 px is the moodboard's choice. Larger valleys cost performance in the hourly tick.
3. **Speed**: default 1 hour = 1 second, with 1 day, 1 season and 1 year skips?
4. **Port**: 9143 (`.claude/launch.json`).
