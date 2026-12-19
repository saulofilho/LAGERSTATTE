# LAGERSTÄTTE

A browser simulation of a Cretaceous valley that you watch over generations. Herds graze, predators hunt, nests hatch, animals die and fossilize into that year's layer of rock, and species traits drift through inheritance with mutation.

You don't control the valley. You keep a paleontologist's notebook: tag an animal to follow its life, and dig into the strata to see who was buried there.

## Status

**Phase 2 of 7 — one herbivore.** See [PLAN.md](PLAN.md) for the architecture and all phases, and [moodboard.html](moodboard.html) for the visual directions.

What works now:

- A seeded valley of 64 × 40 cells: river with mud banks, ferns, conifers, rock, and a volcano with a lava flow and an ash field. Same seed, same valley.
- Plants regrow at dawn: lush in the wet season, wilting in the dry. Grazers can't eat a plant down to its roots, so grazed ground always grows back. Ash fields slowly turn back into fertile ground.
- **Reedbacks**, the herd grazer. Thirty founders start on one bank of the river. They graze by day, walk to the river when thirsty, rest at night. Early in the wet season well-fed females lay eggs on the mud bank; the nests hatch about a month later. They die of hunger, thirst, old age or bad luck, and the young die more often. The population finds its own level: over 300 years on 20 seeds it stays between about 10 and 200 and never dies out.
- Time in two layers: one tick per hour, one day step at dawn. Skip a day, a season, a year or ten years: skipping runs the day steps without walking the hours, and the herd moves in bigger, coarser steps.
- Two themes you can switch between: **Field Plate** (bone paper and graphite-green ink, the default) and **Alpenglow Neon** (saturated blue with orange and pink rim light). Night falls in five dither steps; the lava keeps glowing.
- A plants view that shows each cell's food as dither, and charts of Reedbacks and plant cover per year.
- The valley saves itself to the browser every day and is checked before it is loaded again; a bad save is refused, not half-loaded. Saves from Phase 1 are upgraded, and get their founders.

Predators, flocking herds and river crossings come next.

### Controls

`space` pause · `1`–`4` speed · `D` skip a day · `Y` skip a year · `V` land / plants view · `T` theme. Hover the map to read a cell. Add `?seed=123` to the URL to start a given valley.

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

Phase 2 adds the herd's checks: founders start on dry land near water, nests go on the mud in the early wet season and hatch, 40 years hour by hour keep the herd alive without thirst deaths, and the exit test: 300 years on 20 seeds, the Reedbacks never die out or run away. The whole suite takes about 45 seconds.

For a quick look at the population without the tests: `node tools/check.mjs 300 1 2 3` (years, then seeds).

## Layout

- `sim/` — the pure simulation: `rng`, `rules` (every tunable), `world`, `plants`, `species`, `genes` (fixed traits for now), `animals` (whole lives), `derived` (cached caps, distance fields, land patches), `state` (create, validate, migrate, save format), `sim` (`tick`, `skip`).
- `render/` — read-only drawing: `palette` (the two themes), `font` (3 × 5 pixel font), `tiles`, `valley`, `creatures`, `charts`.
- `main.js` — the real clock, input, localStorage.
- `test/` — `node:test` checks.
- `tools/` — `serve.py` (a local server that never lets the browser cache modules), `check.mjs` (population over the years).

## Principles

- Pure seeded simulation in `sim/`: no DOM, no real clock, no `Math.random`. Same seed, same valley.
- The renderer only reads state.
- The only interaction is the notebook, which never changes the world, so saves replay identically.
- Vanilla ES modules, no frameworks, no build step.
