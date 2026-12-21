# LAGERSTÄTTE

A browser simulation of a Cretaceous valley that you watch over generations. Herds graze, predators hunt, nests hatch, animals die and fossilize into that year's layer of rock, and species traits drift through inheritance with mutation.

You don't control the valley. You keep a paleontologist's notebook: tag an animal to follow its life, and dig into the strata to see who was buried there.

**[Open the valley →](https://saulofilho.github.io/LAGERSTATTE/app/)** · [about](https://saulofilho.github.io/LAGERSTATTE/) · [paper](https://saulofilho.github.io/LAGERSTATTE/paper/) ([PDF](docs/paper/lagerstatte-paper.pdf))

<p>
  <img src="docs/img/valley-plate.png" width="49%" alt="The valley in the Field Plate theme: a two-colour pixel map with a river, ferns, conifers, rock and a volcano with its lava flow.">
  <img src="docs/img/valley-alpen.png" width="49%" alt="The same valley in the Alpenglow Neon theme: blue ground, light blue ink, orange lava.">
</p>

## Status

**All 7 phases built (v1).** See [PLAN.md](PLAN.md) for the architecture and all phases, and [moodboard.html](moodboard.html) for the visual directions.

What works now:

- A seeded valley of 64 × 40 cells: river with mud banks, ferns, conifers, rock, and a volcano with a lava flow and an ash field. Same seed, same valley.
- Plants regrow at dawn: lush in the wet season, wilting in the dry. Grazers can't eat a plant down to its roots, so grazed ground always grows back. Ash fields slowly turn back into fertile ground.
- **Reedbacks**, the herd grazer. Each member steers itself (keeping close, matching pace, giving its neighbours room) while the herd decides together: graze here, walk to the river to drink, or travel by the shortest safe path (A\*) to fresh pasture. They can wade the river, slowly, and the young sometimes drown. A herd over 40 splits in two; herds that meet merge.
- **Hillmovers**, solitary giants that browse the conifers the Reedbacks can't reach, drink deep and then go days without, and take years to grow up.
- Early in the wet season well-fed females lay eggs on the mud bank; the nests hatch weeks later. Animals die of hunger, thirst, drowning, old age or bad luck, and the young die more often. Both species find their own level: over 300 years on 20 seeds neither dies out or runs away.
- Time in two layers: one tick per hour, one day step at dawn. Skip a day, a season, a year or ten years: skipping runs the day steps without walking the hours; a herd jumps to good pasture nearby, or a day's walk toward better grass.
- Two themes you can switch between: **Field Plate** (bone paper and graphite-green ink, the default) and **Alpenglow Neon** (saturated blue with orange and pink rim light). Night falls in five dither steps; the lava keeps glowing.
- A plants view that shows each cell's food as dither, and charts of both species and of plant cover per year.
- The valley saves itself to the browser every day and is checked before it is loaded again; a bad save is refused, not half-loaded. Older saves are upgraded: Phase 1 saves get their founders, Phase 2 saves get herds and the Hillmovers, Phase 3 saves get the hunters, Phase 4 saves get lineages and nest genomes, Phase 5 saves get a calm climate, the Mudgar and a plain layer for every year so far, Phase 6 saves get the chronicle's records and the notebook's page for the dead.

- **Sickleclaws** hunt in packs of three to six. A hungry pack picks the weakest animal it can see (the young and slow first), runs it down and shares the kill. **Ironjaws** hunt alone and wait at the ford, where everyone comes to drink; they take young Hillmovers too. Prey bolt from a hunter that comes close. Rare prey is hard to find (a Holling type III response, per prey species), so a hunter can't eat a herd to the last. Between kills hunters live on small game, which feeds only a few of them. A full valley holds only so many hunters: past that they stop laying.
- Every death leaves a body that rots into the soil, which grows richer where something died. **Ashwings** never hunt: they fly, circle over carcasses and eat what's left. At night the hunters' eyes glow.
- The valley is small and holds a handful of hunters, so a kind sometimes dies out here, or is left with no pair to breed. Now and then a small group of wanderers comes in from outside; the chronicle notes it, and the runner counts it.
- Charts for the grazers and the hunters, a HUD count of every species and of carcasses, and the cell readout names a body and its meat.

- **Genes.** Every animal carries four traits: size, speed, colour and aggression. Founders vary a little around their kind; a hatchling gets the midpoint of its mother and father plus a small random mutation. Size and speed cost food and the fast wear out sooner, but fast and big prey are harder to bring down, hunters pick the slow and the small, fast hunters catch more and bold ones strike harder (and get hurt more). Colour does nothing yet: it only drifts. Over 500 years Reedbacks get faster in 20 of 20 seeds and Hillmovers in 18; with selection switched off (`RULES.genes.selection`) every trait only wanders, up in some seeds and down in others.
- Each animal belongs to a mother line (`line`, the founder at its root); nests carry both parents' genomes.
- A trait chart: pick size, speed, colour or aggression and see each kind's yearly mean over the whole record, with the Reedbacks' spread as a band.

- **Climate.** Every year draws its rain, which sets how fast the wet season grows. About one year in seven the river floods, once, some day in the wet season: it drowns the nests and some of the young on the flood plain, buries the bodies there, strands fish on the mud and leaves silt. About one year in 125 the volcano erupts: ash buries the land around the cone (ferns and conifers grow back as the ash weathers), kills what stands under it, and thinner ash and fumes reach the whole valley and the river.
- **The Mudgar**, the river's fish, are counted, not walked: they breed in the wet season, thin out in the dry, and glint in the river. Stranded by a flood they are food for Ashwings and Ironjaws.
- **Fossils and the strata.** Each year lays down a layer, typed by its climate: dry, wet, flood or ash. A death on mud, in the river or on its bank fossilizes far more often than one on dry ground; floods and ash bury bodies and nests whole; scavenged bodies sometimes leave their last bones, and some of the river's fish settle into its silt every year. A fossil keeps what died, which part is left (skeleton, young skeleton, fragments, eggs, fish) and where across the valley the body lay. An eruption leaves a thick pale ash band with a cluster of fossils (13 to 20 against one or two in an ordinary year).
<p>
  <img src="docs/img/strata-plate.png" width="40%" alt="The strata of a sample valley over 300 years: one layer per year, the newest on top, ash layers marked in red with clusters of fossils.">
  <img src="docs/img/strata-alpen.png" width="40%" alt="The same strata in the Alpenglow Neon theme.">
</p>

- **The strata view**: the cut, newest layer on top, older layers pressed thinner until a year is one line; fossils where they lie. Hover a layer to read it (its year, kind, fossils and what happened that year); click to dig, and the box lists what it holds.

- **The chronicle** notes what happened, as plain records (ids and numbers) that the page turns into sentences: the founding, wanderers, floods, eruptions, a kind gone from the valley, a hard year (half of a kind dead and the year ending 40% down), the oldest animal yet (once per animal, again every 5 years it adds), every living animal of a kind descended from one founder, and a trait mean moving every 5% from where the kind started.
- **The notebook**: click an animal in the valley to tag it (up to six). Tagged animals wear corner brackets on the map, above the night; the selected one blinks. Its card gives its origin (founder, wanderer, or hatched on a given day to a given mother), its line, its genes, its age, energy and herd, its young and its kin alive; after it dies, how, where and at what age, and whether its bones were kept. If they were, "dig up its bones" puts the dig box on them. Tagging never changes the valley: the sim only writes the page for a tagged animal's death, and draws nothing from the random stream for it.
- **Sound** (off until you turn it on; Web Audio, render side only): wind that rises in the afternoon and at night, the river, calls at dusk echoing up the valley and the hunters' at night, a rumble when the volcano erupts and a swell when the river floods.
- **Save files**: "save to file" downloads the valley as JSON; "open a file" loads one, and a file that isn't a valid valley is refused with the reason, leaving the valley you had.

### Eight ways to look at it

Besides the map (`land`) and its `plants` view, the valley can be drawn six other ways. Every view reads the same state and none changes it; each keeps night, the animals, hover and the notebook's tags, and works in both themes. The choice is remembered in the browser, like the theme. The six were picked from sketches in [moodboard-views.html](moodboard-views.html).

- **diorama**: the valley as a block in a museum case. Every cell is a column with its height, the cone stands up, the river is cut into the ground, and the two front faces are cut through the rock, so the strata and the fossils show under the valley. At night only the block goes dark; the case stays lit.
- **side cut**: the valley from the side, along one row. Plants, river and animals on the ground line, the land behind as a pale far ridge (the cone shows even when the cut misses it), and under the ground the layers of the years, with their fossils. The cut follows the selected tagged animal; with none, the row the most animals are near.
- **engraving**: a plate from an old monograph. Hatching in place of dither, cross-hatched forest, stippled mud, wavy water, hachures down the cone, inked edges, a ruled frame and a caption; tagged animals are labelled FIG. 1, FIG. 2 … and named in it.
- **trails**: telemetry. Every animal leaves the track of its last 48 hours (the last day solid, the day before fading) over a ghost of the map; hunters in the mark colour, a cross where a track ended in a death. Tracks build up while the valley runs, in any view; a skip starts them over.
- **survey**: a surveyor's chart. Contour lines from the relief (every fifth heavier), the river as a double line, map signs for forest, fern, mud, rock and ash, a numbered grid; grazers are dots, Hillmovers rings, hunters triangles, Ashwings a v.
- **characters**: the valley as a terminal would print it, one glyph of a 5 × 7 font per cell (`~` water, `^` conifer, `"` fern, `#` rock, `*` lava, `/ \` the cone), animals as their letters (R H S I A, lower case for the young), `+` a body, `o` a nest.

<p>
  <img src="docs/img/view-diorama.png" width="49%" alt="Diorama: the valley as an isometric block with its relief, the cone and lava at the back, herds on top, and the strata on the two cut faces.">
  <img src="docs/img/view-side.png" width="49%" alt="Side cut: a herd walking on the ground line, a far ridge with the cone behind, and the layers of the years under them.">
</p>
<p>
  <img src="docs/img/view-engraving.png" width="49%" alt="Engraving: the valley hatched like an old plate, with a ruled frame, a caption and three tagged animals labelled FIG. 1 to 3.">
  <img src="docs/img/view-survey.png" width="49%" alt="Survey: contour lines with a tight ring of them around the cone, the river as a double line, tree signs and a numbered grid.">
</p>
<p>
  <img src="docs/img/view-trails.png" width="49%" alt="Trails: the tracks of the last two days over a faint map, hunters' tracks in red.">
  <img src="docs/img/view-glyphs.png" width="49%" alt="Characters: the valley printed in glyphs, the river in tildes, the cone in slashes, animals as letters.">
</p>

### Controls

`space` pause · `1`–`4` speed · `D` skip a day · `Y` skip a year · `V` next view (`shift+V` the one before) · `T` theme. Hover the map to read a cell; click an animal to tag it. Hover the strata to read a layer; click to dig. Add `?seed=123` to the URL to start a given valley.

## Run locally

```bash
python3 tools/serve.py 9143
```

Then open http://localhost:9143/ (the moodboard is at /moodboard.html).

## Tests

```bash
node --test test/
```

They check that a seed always gives the same valley, that save → load → continue equals an uninterrupted run, that skipping never runs a dawn twice or misses one, that 200 years of plants stay within bounds and keep their seasons, that bad saves are refused, and that `sim/` never touches the DOM, the clock or `Math.random`.

Phase 2 adds the animals' checks: founders start on dry land near water, nests go on the mud in the early wet season and hatch, 30 years hour by hour keep both species alive without thirst deaths.

Phase 3 adds A\* on hand-made maps (shortest path, around a lava wall, wading versus walking round, no way through, same answer every time), and checks that nobody ever stands on lava or slope, herds stay valid (one species, never over 40, split and merge), herds travel and animals cross the river, a skip leaves everyone on dry land, and Phase 2 saves upgrade. 

Phase 4 checks founders of every hunter, bodies sized by species and age (the drowned leave none), rot feeding the soil, kills counted for the hunter, hunting hour by hour, wanderers, Phase 3 saves upgrading, bad carcasses refused, and save → load → continue with hunting. The exit test (`test/exit.test.mjs`) runs the headless runner, 500 years × 20 seeds: every species alive at year 500 in at least 18 seeds, at least two predator–prey cycles in at least 18, Hillmovers never lost and Reedbacks rarely, wanderers needed in at most a tenth of the years, and nothing running away. 

Phase 5 checks the Gaussian draws, inheritance (midpoint, mutation spread, never out of range), founders' variation, lineages and nest genomes, that every trait effect is neutral with selection off and points the right way with it on (the Ironjaw, an ambush hunter, minds prey speed less), the yearly trait means, Phase 4 saves upgrading and bad genomes refused. `test/drift.test.mjs` runs 300 years × 20 seeds with selection off: no grazer trait may go up in fewer than 4 or more than 16 seeds, or move more than 0.02 on average. The exit test now also wants Reedbacks faster in at least 16 seeds and Hillmovers in 14. 

Phase 6 checks one layer per year in order with the right thickness and the same record from the same seed; a forced eruption (ash on the land, a cluster of at least 8 fossils with fish among them, and the ash growing back into exactly the ferns and conifers it buried); a forced flood (nests on the plain lost, fish stranded, silt); fossils per century within 60..320 in three seeds and every kind of part found; the Mudgar's seasons; Phase 5 saves upgrading; and bad records refused. The exit test also wants every century of every seed within 60..320 fossils (recorded: 105..240) and at least 20 eruptions over 20 × 500 years (recorded: 89). 

Phase 7 checks that the chronicle starts with the founding, holds only plain records in year order and is the same from the same seed; that every kind of record happens over 900 years and reads as a sentence with nothing missing; a kind dying out noted, and the oldest yet not repeated; that tagging and digging never change the valley (the same seed with and without tags gives the same state, notebook aside); that a tagged animal's page of death agrees with the fossil record and its card; Phase 6 saves upgrading and bad notebooks or chronicles refused; and that `sim/` never imports from `render/` or touches the page. The whole suite takes about a minute.

For a quick look at the populations without the tests: `node tools/check.mjs 300 1 2 3` (years, then seeds), or `node tools/check.mjs --hourly 40 1` to walk every hour.

The headless runner runs many seeds at once, one process each, and writes `tools/out/headless.csv` and `headless.json`:

```bash
node tools/headless.mjs --years 500 --seeds 1-20
```

Add `--rules over.json` to try other values without touching `sim/rules.js`.

## Site

`docs/` is the GitHub Pages site (from `main`, folder `/docs`): a landing page that runs a sample valley with the app's own renderers, and a copy of the app in `docs/app/`. After changing the app, rebuild it, and the images if the look changed:

```bash
node tools/build-site.mjs
```

```bash
sh tools/shots.sh
```

`build-site.mjs` copies the app and writes `docs/specimen.json` (the first seed from 212 with an eruption in its last 150 of 300 years). `shots.sh` needs the dev server and Google Chrome; it renders `tools/shots.html` headless into `docs/img/` (the README pictures), `docs/og.png` (the 1200 × 630 share card) and `docs/apple-touch-icon.png`. The tab icon is `icon.svg`, linked by path.

## Paper

[docs/paper/](docs/paper/) holds a technical paper on the valley (ACM style, 7 pages, built with [paper-kit](https://github.com/saulofilho/paper-kit)): the architecture, the predation and fossil models, and what the headless runner measured over 500 years and 20 seeds, with selection on and off. `make -C docs/paper data` re-runs every measurement it quotes; `make -C docs/paper` draws the figures, prints `lagerstatte-paper.pdf` and checks every number in the text against its source.

## Layout

- `render/views/` — the six other views (`diorama`, `side`, `engraving`, `trails`, `survey`, `glyphs`), their shared parts (`common`: relief, layer stack, gliding positions, night on drawn pixels) and the registry (`index`).
- `moodboard-views.html` — the sketches the six views were chosen from.
- `sim/` — the pure simulation: `rng`, `rules` (every tunable), `world`, `plants`, `species`, `genes` (inheritance, mutation, what traits cost and buy, trait means), `animals` (whole lives, wanderers), `herd` (boids, herd decisions, split and merge), `hunt` (packs, ambush, strikes, prey choice), `carcass` (bodies, rot, feeding), `climate` (rain, floods, eruptions, the Mudgar), `fossil` (layers and what gets buried), `chronicle` (yearly records, the page for tagged dead), `path` (A\*), `derived` (cached caps, distance fields, land patches), `stats`, `state` (create, validate, migrate, save format), `sim` (`tick`, `skip`).
- `render/` — read-only drawing: `palette` (the two themes), `font` (3 × 5 pixel font), `tiles`, `valley`, `creatures`, `charts`, `strata` (the cut, fossils, dig box), `notebook` (chronicle sentences and field cards), `sound` (the Web Audio sketch).
- `main.js` — the real clock, input, localStorage.
- `test/` — `node:test` checks.
- `tools/` — `serve.py` (a local server that never lets the browser cache modules), `check.mjs` (population over the years), `headless.mjs` (the many-seed runner).

## Principles

- Pure seeded simulation in `sim/`: no DOM, no real clock, no `Math.random`. Same seed, same valley.
- The renderer only reads state.
- The only interaction is the notebook, which never changes the world, so saves replay identically.
- Vanilla ES modules, no frameworks, no build step.
