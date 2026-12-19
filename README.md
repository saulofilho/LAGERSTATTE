# LAGERSTÄTTE

A browser simulation of a Cretaceous valley that you watch over generations. Herds graze, predators hunt, nests hatch, animals die and fossilize into that year's layer of rock, and species traits drift through inheritance with mutation.

You don't control the valley. You keep a paleontologist's notebook: tag an animal to follow its life, and dig into the strata to see who was buried there.

## Status

**Phase 1 of 7 — world and plants.** See [PLAN.md](PLAN.md) for the architecture and all phases, and [moodboard.html](moodboard.html) for the visual directions.

What works now:

- A seeded valley of 64 × 40 cells: river with mud banks, ferns, conifers, rock, and a volcano with a lava flow and an ash field. Same seed, same valley.
- Plants regrow at dawn: lush in the wet season, wilting in the dry. Ash fields slowly turn back into fertile ground.
- Time in two layers: one tick per hour, one day step at dawn. Skip a day, a season, a year or ten years without walking through the hours.
- Two themes you can switch between: **Field Plate** (bone paper and graphite-green ink, the default) and **Alpenglow Neon** (saturated blue with orange and pink rim light). Night falls in five dither steps; the lava keeps glowing.
- A plants view that shows each cell's food as dither, and a chart of plant cover per year.
- The valley saves itself to the browser every day and is checked before it is loaded again; a bad save is refused, not half-loaded.

Animals arrive in Phase 2.

### Controls

`space` pause · `1`–`4` speed · `D` skip a day · `Y` skip a year · `V` land / plants view · `T` theme. Hover the map to read a cell. Add `?seed=123` to the URL to start a given valley.

## Run locally

```bash
python3 -m http.server 9143
```

Then open http://localhost:9143/ (the moodboard is at /moodboard.html).

## Tests

```bash
node --test test/
```

They check that a seed always gives the same valley, that save → load → continue equals an uninterrupted run, that skipping never runs a dawn twice or misses one, that 200 years of plants stay within bounds and keep their seasons, that bad saves are refused, and that `sim/` never touches the DOM, the clock or `Math.random`.

## Layout

- `sim/` — the pure simulation: `rng`, `rules` (every tunable), `world`, `plants`, `state` (create, validate, save format), `sim` (`tick`, `skip`).
- `render/` — read-only drawing: `palette` (the two themes), `font` (3 × 5 pixel font), `valley`, `charts`.
- `main.js` — the real clock, input, localStorage.
- `test/` — `node:test` checks.

## Principles

- Pure seeded simulation in `sim/`: no DOM, no real clock, no `Math.random`. Same seed, same valley.
- The renderer only reads state.
- The only interaction is the notebook, which never changes the world, so saves replay identically.
- Vanilla ES modules, no frameworks, no build step.
