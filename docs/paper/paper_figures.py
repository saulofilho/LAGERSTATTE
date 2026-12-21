"""Figures for the LAGERSTÄTTE paper, drawn from the project's own runs. Run by `make` from this folder.
Data: data/main and data/neutral (tools/headless.mjs, 500 years x 20 seeds, selection on / off),
data/series/<on|off>-<seed>.json (data/series.mjs: yearly traits, layers, fossils, counts), data/measure.json.
Every number a figure shows, and every number the text quotes from these runs, goes into fig/numbers.json."""
import json
import os
import statistics as st
import sys

KIT = os.environ.get("KIT", "../../../paper-kit")
ROOT = "../.."
sys.path.insert(0, os.path.join(KIT, "tools"))
from figures import Fig, nice_axis, fmt, save_numbers, COLOURS, GREY, LIGHT, INK  # noqa: E402

ACC, SEC, THIRD = "#4f6b3c", "#b8321f", "#b08a2a"   # the Field Plate green, its mark red, an ochre
SEEDS = range(1, 21)
SP = ["reedback", "hillmover", "sickleclaw", "ironjaw", "ashwing"]
NAME = {"reedback": "Reedback", "hillmover": "Hillmover", "sickleclaw": "Sickleclaw", "ironjaw": "Ironjaw", "ashwing": "Ashwing"}
numbers = {}


def load(p):
    with open(p) as f:
        return json.load(f)


main, neutral = load("data/main/headless.json"), load("data/neutral/headless.json")
series = {c: {s: load(f"data/series/{c}-{s}.json") for s in SEEDS} for c in ("on", "off")}
meas = load("data/measure.json")
import re  # noqa: E402
with open(os.path.join(ROOT, "sim/rules.js")) as fh:
    numbers["measure"] = dict(meas, daysPerYear=int(re.search(r"daysPerYear: (\d+)", fh.read()).group(1)))
with open("data/test.log") as fh:
    numbers["tests"] = int(next(l for l in fh if l.startswith("ℹ tests")).split()[-1])

# ---------- the runner's summary ----------
for key, run in (("main", main), ("neutral", neutral)):
    numbers[key] = {
        "alive": run["alive"], "held": run["held"], "faster": run["faster"], "allAlive": run["allAlive"],
        "fossilsPerCentury": run["fossilsPerCentury"], "eruptions": run["eruptions"],
        "seconds": round(sum(r["ms"] for r in run["perSeed"]) / 1000),
    }
    rescues = {sp: max(r["species"][sp]["rescues"] for r in run["perSeed"]) for sp in SP}
    numbers[key]["rescuesMax"] = rescues
    numbers[key]["alive"] = {sp: {"n": run["alive"][sp], "missing": 20 - run["alive"][sp]} for sp in SP}
    numbers[key]["notHeld"] = {sp: 20 - run["held"][sp] for sp in SP}
    numbers[key]["band"] = {sp: [min(r["species"][sp]["min"] for r in run["perSeed"]),
                                 max(r["species"][sp]["max"] for r in run["perSeed"])] for sp in SP}
    numbers[key]["cycles"] = {sp: [min(r["species"][sp]["cycles"] for r in run["perSeed"]),
                                   max(r["species"][sp]["cycles"] for r in run["perSeed"])] for sp in SP}

# series runs agree with the runner (same rules, same seeds)
on_up = sum(1 for s in SEEDS if st.mean(series["on"][s]["reedback"]["speed"][-50:]) > series["on"][s]["reedback"]["speed"][0])
assert on_up == main["faster"]["reedback"], (on_up, main["faster"]["reedback"])


# ---------- trait drift ----------
def change(c, sp, t):
    out = []
    for s in SEEDS:
        ys = [v for v in series[c][s][sp][t] if v is not None]
        out.append(round(st.mean(ys[-50:]) - ys[0], 3))
    return out


drift = {}
for c in ("on", "off"):
    for sp in ("reedback", "hillmover"):
        for t in ("speed", "size"):
            d = change(c, sp, t)
            drift.setdefault(c, {}).setdefault(sp, {})[t] = {"up": sum(1 for x in d if x > 0), "mean": round(st.mean(d), 3),
                                      "min": min(d), "max": max(d)}
numbers["drift"] = drift

f = Fig(340, 200)
x0, x1, y0, y1 = 40, 330, 172, 24
years = list(range(500))
lo, hi = 0.95, 1.40
sx = lambda v: x0 + (x1 - x0) * v / 499
sy = lambda v: y0 - (y0 - y1) * (v - lo) / (hi - lo)
v = lo
while v <= hi + 1e-9:
    f.line(x0, sy(v), x1, sy(v), LIGHT if v > lo else INK, 0.5 if v > lo else 0.8)
    f.text(x0 - 4, sy(v) + 3, f"{v:.2f}", 8, "end", fill=GREY)
    v = round(v + 0.15, 2)
for yv in range(0, 501, 100):
    f.line(sx(min(yv, 499)), y0, sx(min(yv, 499)), y0 + 3, INK, 0.6)
    f.text(sx(min(yv, 499)), y0 + 12, str(yv), 8, "middle", fill=GREY)
f.text((x0 + x1) / 2, 197, "year", 8, "middle", fill=GREY)
f.text(x0 - 4, y1 - 9, "Reedback mean speed", 8, "start", fill=GREY)
for c, col in (("off", GREY), ("on", ACC)):
    rows = [series[c][s]["reedback"]["speed"] for s in SEEDS]
    at = [[r[i] for r in rows if r[i] is not None] for i in years]   # a year with no Reedbacks has no mean
    mins = [min(a) for a in at]
    maxs = [max(a) for a in at]
    means = [st.mean(a) for a in at]
    band = [(sx(i), sy(maxs[i])) for i in years] + [(sx(i), sy(mins[i])) for i in reversed(years)]
    d = " ".join(("M" if i == 0 else "L") + f"{x:.1f},{y:.1f}" for i, (x, y) in enumerate(band)) + " Z"
    f.add(f"<path d='{d}' fill='{col}' fill-opacity='0.16' stroke='none'/>")
    f.path([(sx(i), sy(means[i])) for i in years], col, 1.4)
    numbers.setdefault("speedMean", {})[c] = {"y0": round(means[0], 3), "y499": round(means[-1], 3)}
f.line(x1 - 128, y1 + 6, x1 - 116, y1 + 6, ACC, 2); f.text(x1 - 112, y1 + 9, "selection on", 8)
f.line(x1 - 128, y1 + 18, x1 - 116, y1 + 18, GREY, 2); f.text(x1 - 112, y1 + 21, "selection off", 8)
f.save("fig/drift.svg")

# per-seed change, on vs off, as two dot strips
f = Fig(340, 118)
ch = {c: change(c, "reedback", "speed") for c in ("on", "off")}
lo2, hi2 = -0.1, 0.5
x0, x1 = 70, 330
sx = lambda v: x0 + (x1 - x0) * (v - lo2) / (hi2 - lo2)
for v in [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5]:
    f.line(sx(v), 14, sx(v), 84, INK if v == 0 else LIGHT, 0.8 if v == 0 else 0.5)
    f.text(sx(v), 96, fmt(v), 8, "middle", fill=GREY)
f.text((x0 + x1) / 2, 112, "change in Reedback speed, year 0 to the mean of years 450–499", 8, "middle", fill=GREY)
for row, (c, col, lab) in enumerate((("on", ACC, "selection on"), ("off", GREY, "selection off"))):
    y = 32 + row * 36
    f.text(x0 - 6, y + 3, lab, 8, "end")
    for k, v in enumerate(sorted(ch[c])):
        jitter = (k % 3 - 1) * 5
        f.add(f"<circle cx='{sx(v):.1f}' cy='{y + jitter:.1f}' r='2.6' fill='{col}' fill-opacity='0.8'/>")
f.save("fig/drift-seeds.svg")

# ---------- one valley's populations ----------
SEED = 4
pop = series["on"][SEED]["pop"]
numbers["popSeed"] = SEED


def popfig(path, sps, cols, h, ymax=None):
    f = Fig(680, h)
    x0, x1, y0, y1 = 40, 670, h - 26, 16
    vmax = ymax or max(p.get(sp, 0) for p in pop for sp in sps)
    top, step = nice_axis(vmax, 4)
    sx = lambda v: x0 + (x1 - x0) * v / 499
    sy = lambda v: y0 - (y0 - y1) * v / top
    v = 0
    while v <= top + 1e-9:
        f.line(x0, sy(v), x1, sy(v), LIGHT if v else INK, 0.5 if v else 0.8)
        f.text(x0 - 4, sy(v) + 3, fmt(v), 8, "end", fill=GREY)
        v += step
    for yv in range(0, 501, 50):
        f.line(sx(min(yv, 499)), y0, sx(min(yv, 499)), y0 + 3, INK, 0.6)
        f.text(sx(min(yv, 499)), y0 + 12, str(yv), 8, "middle", fill=GREY)
    for i, layer in enumerate(series["on"][SEED]["layer"]):
        if layer == "ash":
            f.rect(sx(i) - 1.5, y1, 3, y0 - y1, SEC, rx=0)
    for sp, col in zip(sps, cols):
        f.path([(sx(i), sy(p.get(sp, 0))) for i, p in enumerate(pop)], col, 1.0)
    lx = x1 - 96 * len(sps)
    for k, (sp, col) in enumerate(zip(sps, cols)):
        f.line(lx + 96 * k, 8, lx + 96 * k + 12, 8, col, 2)
        f.text(lx + 96 * k + 16, 11, NAME[sp], 8)
    return f


popfig("fig/pop-grazers.svg", ["reedback", "hillmover"], [ACC, THIRD], 130).save("fig/pop-grazers.svg")
f = popfig("fig/pop-hunters.svg", ["sickleclaw", "ironjaw", "ashwing"], [SEC, INK, GREY], 130)
f.save("fig/pop-hunters.svg")
numbers["popSeedAsh"] = [i for i, l in enumerate(series["on"][SEED]["layer"]) if l == "ash"]

# ---------- the record ----------
types = {"dry": 0, "wet": 0, "flood": 0, "ash": 0}
by = {"dry": [], "wet": [], "flood": [], "ash": []}
for s in SEEDS:
    for layer, n in zip(series["on"][s]["layer"], series["on"][s]["fossils"]):
        types[layer] += 1
        by[layer].append(n)
total = sum(types.values())
numbers["layers"] = {t: {"n": types[t], "pct": round(100 * types[t] / total),
                         "median": st.median(by[t]), "min": min(by[t]), "max": max(by[t]),
                         "mean": round(st.mean(by[t]), 2)} for t in types}
numbers["layersTotal"] = total

f = Fig(340, 190)
labels = ["dry", "wet", "flood", "ash"]
means = [st.mean(by[t]) for t in labels]
x0, x1, y0, y1 = 40, 330, 160, 24
top, step = nice_axis(max(max(by["ash"]), 1), 5)
sy = lambda v: y0 - (y0 - y1) * v / top
v = 0
while v <= top + 1e-9:
    f.line(x0, sy(v), x1, sy(v), LIGHT if v else INK, 0.5 if v else 0.8)
    f.text(x0 - 4, sy(v) + 3, fmt(v), 8, "end", fill=GREY)
    v += step
f.text(x0 - 4, y1 - 9, "fossils in the layer", 8, "start", fill=GREY)
slot = (x1 - x0) / 4
for i, t in enumerate(labels):
    cx = x0 + slot * (i + 0.5)
    col = SEC if t == "ash" else ACC
    f.rect(cx - slot * 0.28, sy(means[i]), slot * 0.56, y0 - sy(means[i]), col)
    f.line(cx, sy(min(by[t])), cx, sy(max(by[t])), INK, 0.7)
    f.line(cx - 4, sy(max(by[t])), cx + 4, sy(max(by[t])), INK, 0.7)
    f.text(cx, sy(max(by[t])) - 4, f"max {max(by[t])}", 8, "middle")
    f.text(cx, y0 + 12, t, 8, "middle")
    f.text(cx, y0 + 23, f"{types[t]} layers", 8, "middle", fill=GREY)
f.save("fig/fossils.svg")

# ---------- overview diagram ----------
f = Fig(680, 250)


def box(x, y, w, h, title, lines_, fill="#fff", col=INK, bold=True):
    f.rect(x, y, w, h, fill, col, 0.9)
    f.text(x + 7, y + 14, title, 9.5, weight="bold" if bold else "normal", fill=col)
    for k, s in enumerate(lines_):
        f.text(x + 7, y + 27 + 11 * k, s, 8, fill=INK)


f.text(12, 14, "sim/  (pure: no DOM, no clock, no Math.random)", 9, weight="bold", fill=ACC)
f.rect(8, 20, 452, 222, "none", ACC, 0.8)
box(18, 30, 132, 64, "createState(seed)", ["world 64 × 40, river,", "volcano, founders,", "sfc32 state in the save"])
box(18, 104, 132, 64, "tick(state)  1 h", ["boids, A* moves, drink,", "graze, hunt, flee,", "drown; dawn → day"])
box(18, 178, 132, 56, "skip(state, n)", ["n dawns, no walking:", "expected grazing and", "strikes, then settle()"])
box(168, 30, 140, 100, "dayStep  at dawn", ["climate: rain, flood, ash", "plants: logistic regrowth", "carcasses rot → fertility", "animals: age, eat, lay,", "hatch, die → fossil roll", "year end: layer, records"])
box(168, 140, 140, 94, "state  (plain JSON)", ["time, rng, world,", "animals + genes, herds,", "nests, carcasses, fish,", "strata, chronicle,", "stats, notebook"], "#eef1e8")
box(326, 30, 124, 100, "RULES", [f"{meas['rulesNumbers']} numbers, frozen;", "every tunable lives", "here; the runner", "deep-merges an", "override file"])
box(326, 140, 124, 94, "save / load", ["JSON.stringify;", "validate() refuses a", "bad file whole;", "migrate() v1 → v7"])
f.arrow(150, 62, 168, 62); f.arrow(150, 136, 168, 100); f.arrow(150, 206, 168, 110)
f.arrow(238, 130, 238, 140); f.arrow(326, 80, 308, 80); f.arrow(308, 187, 326, 187)
f.text(484, 14, "render/ + main.js  (read only)", 9, weight="bold", fill=SEC)
f.rect(476, 20, 196, 150, "none", SEC, 0.8)
box(486, 30, 176, 64, "8 views, 2 themes", ["land, plants, diorama, side,", "engraving, trails, survey,", "characters; night dither"], col=SEC)
box(486, 102, 176, 60, "strata, charts, chronicle", ["layers compacted by age,", "fossils where they lay,", "records → sentences"], col=SEC)
box(476, 180, 196, 54, "notebook (the only input)", ["tag ≤ 6 animals, dig a layer;", "the sim reads it only to write", "a tagged animal's obituary"], "#fbf3ee", SEC)
f.path([(308, 150), (316, 150), (316, 135), (466, 135)], SEC, 0.9); f.arrow(466, 135, 476, 135, SEC, 0.9)
f.text(392, 133, "read", 8, "middle", fill=SEC)
f.text(12, 249, "", 8)
f.save("fig/overview.svg")

save_numbers("fig/numbers.json", numbers)
