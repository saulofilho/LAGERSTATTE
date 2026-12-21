# Paper notes

Facts for the paper, collected before writing (paper-kit step 2).

- Template: system (acm), English, 7 pages.
- Every number in the text comes from `fig/numbers.json` (written by `paper_figures.py` from `data/`) or from the
  files in the Makefile's `SOURCES`; `make` checks them all (`check-numbers`), `--ints` leaves only 450–499
  (the runner's last-50-years window).

## Where the numbers come from

| Data | Made by | Holds |
|---|---|---|
| `data/main/`, `data/headless-500.log` | `tools/headless.mjs --years 500 --seeds 1-20` | survival, local extinctions, wanderers, cycles, trait change, fossils per century |
| `data/neutral/`, `data/headless-neutral.log` | the same with `--rules data/neutral.json` (`genes.selection` off) | the neutral control |
| `data/series/<on\|off>-<seed>.json` | `data/series.mjs` | yearly trait means, layers, fossils, counts |
| `data/measure.json` | `data/measure.mjs` | skip/tick speed (Apple M2 Pro, Node 26), save size, determinism, round trip, RULES size, code size |
| `data/specimen.json` | `data/specimen.mjs` | the site's sample valley (seed 213): its eruptions |
| `data/test.log` | `npm test` | 69 tests, all passing |
| `../../PLAN.md` | by hand during the phases | development records: 12/20 with the edge in the strike only, hourly vs skip bands |

## Figures

overview (diagram), valley-plate and strata-plate (the app's own renders in `../img/`), fossils per layer type,
the six views, populations of seed 4, Reedback speed per seed and by year (selection on/off).

## Claims checked by hand

- "the exception was the Ironjaw": alive at 500 is 18/20 for Ironjaw, 20/20 for the others.
- "the sim reads the notebook in one place": `fossil.buryDeath` → `chronicle.obituary` (PLAN Phase 7, test/phase7).
