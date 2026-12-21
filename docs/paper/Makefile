# This paper, built with paper-kit (github.com/saulofilho/paper-kit).
#   make        figures -> index.html -> lagerstatte-paper.pdf, then the checks: every decimal has a source,
#               no page leaves blank space.
#   make data   re-runs every measurement the paper quotes (about 3 minutes on 9 cores), from the project root.
#   make pages  renders the pages to PNG in build/pages to look at them.
KIT ?= ../../../paper-kit
ROOT = ../..
PDF = lagerstatte-paper.pdf
# Files that hold the numbers the text quotes, relative to this folder:
SOURCES = data/specimen.json ../../sim/rules.js ../../PLAN.md data/measure.json data/headless-500.log data/headless-neutral.log data/test.log

paper:
	python3 paper_figures.py
	node $(KIT)/tools/build.mjs paper.src.html
	node $(KIT)/tools/paper-pdf.mjs index.html $(PDF)
	node $(KIT)/tools/check-numbers.mjs index.html $(addprefix --source ,$(SOURCES))
	node $(KIT)/tools/pdf-pages.mjs $(PDF) --gaps

data:
	cd $(ROOT) && node tools/headless.mjs --years 500 --seeds 1-20 --out docs/paper/data/main > docs/paper/data/headless-500.log 2>&1
	cd $(ROOT) && node tools/headless.mjs --years 500 --seeds 1-20 --rules docs/paper/data/neutral.json --out docs/paper/data/neutral > docs/paper/data/headless-neutral.log 2>&1
	cd $(ROOT) && for c in on off; do for s in $$(seq 1 20); do echo "$$s $$c"; done; done | xargs -P 9 -n 2 node docs/paper/data/series.mjs
	cd $(ROOT) && node docs/paper/data/measure.mjs > docs/paper/data/measure.json
	cd $(ROOT) && node docs/paper/data/specimen.mjs > docs/paper/data/specimen.json
	cd $(ROOT) && npm test > docs/paper/data/test.log 2>&1

pages:
	node $(KIT)/tools/pdf-pages.mjs $(PDF) build/pages 1.4

.PHONY: paper data pages
