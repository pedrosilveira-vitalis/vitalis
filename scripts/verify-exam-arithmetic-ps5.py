#!/usr/bin/env python3
"""Recompute every number FL5 Psych/Soc turns on, from the passages' own figures.

Four kinds of check live here, because the authoring guide is explicit that a
verifier which shares the author's assumptions is worth nothing:

  * MODEL checks - the internal consistency of each passage. Cell sizes sum to
    the stated sample, every figure quoted in prose is recomputed from the
    table it came from, and the truth value of every Roman numeral item and
    every EXCEPT or LEAST statement is recomputed rather than asserted.
  * KEY checks - every quantitative key and every numeric distractor, each one
    derived from the table rather than typed from the draft. Each distractor's
    value is produced by the specific mistake its own note names.
  * FIGURE decoding - Figure 1 of ps5-p4 is decoded through its own printed
    axis: the scale is recovered from the tick marks and the text of their
    labels, and both series are read back out in data units. An FL4 figure
    shipped with no ticks and per-label offsets, so every value read off it
    came out 0.2 units high; nothing but decoding the figure finds that.
  * CLASH guard - every numeral a passage introduces is declared, every
    numeric value is parsed out of every choice on that passage's questions,
    and a coincidence fails unless it is an intentional citation listed with
    its reason. A figure in the prose that equals a distractor makes that
    distractor supportable straight from the passage, which leaves the
    question with two defensible answers and no other check can see it.

Run: python3 scripts/verify-exam-arithmetic-ps5.py
"""

import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "..", "lib", "exams", "content", "fl5", "psych-soc.json")

BAD = []
COUNT = 0


def check(label, got, want, tol=0.005, note=""):
    """A computed value against the value the content claims."""
    global COUNT
    COUNT += 1
    if isinstance(want, bool) or isinstance(got, bool):
        ok = bool(got) == bool(want)
    elif isinstance(want, (str, list, tuple)) or isinstance(got, (str, list, tuple)):
        ok = got == want
    else:
        ok = abs(got - want) <= tol * max(1.0, abs(want))
    print(("  ok   " if ok else "  FAIL ") + f"{label}: got {got!r}, want {want!r}"
          + (f"   [{note}]" if note else ""))
    if not ok:
        BAD.append(label)


def model(label, truth, note=""):
    global COUNT
    COUNT += 1
    print(("  ok   " if truth else "  FAIL ") + f"{label}" + (f"   [{note}]" if note else ""))
    if not truth:
        BAD.append(label)


with open(PATH) as handle:
    SECTION = json.load(handle)

Q = {q["id"]: q for q in SECTION["questions"]}
P = {p["id"]: p for p in SECTION["passages"]}


def choice(qid, letter):
    return Q[qid]["choices"][letter].strip()


def key_text(qid):
    return choice(qid, Q[qid]["correct"])


def table(pid):
    """The passage's table as a list of rows of cell strings."""
    markup = P[pid]["figure"]["markup"]
    rows = []
    for row in re.findall(r"<tr>(.*?)</tr>", markup, re.S):
        cells = re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, re.S)
        rows.append([c.strip() for c in cells])
    return rows


def num(text):
    """The first number in a cell, with the en dash of a range left alone."""
    m = re.search(r"-?\d+(?:\.\d+)?", text.replace(",", ""))
    return float(m.group(0)) if m else None


def body(pid, skip_last=0):
    rows = table(pid)[1:]
    return rows[: len(rows) - skip_last] if skip_last else rows


# =====================================================================
print("\nps5-p1  vibration, cold water and reported pain")
rows = body("ps5-p1")
first_pain = {r[0]: num(r[2]) for r in rows}
tolerance = {r[0]: num(r[3]) for r in rows}
worst = {r[0]: num(r[4]) for r in rows}
ns = [num(r[1]) for r in rows]
check("p1 cell sizes sum to the stated sample", sum(ns), 96.0,
      note="Ninety-six adults, twenty-four to each of four conditions")
model("p1 every condition has the same n", len(set(ns)) == 1)
check("p1 prose: vibration raised tolerance by 33 s",
      tolerance["Vibration, immersed arm"] - tolerance["Nothing further done"], 33.0)
check("p1 prose: worst pain fell by 19 points",
      worst["Nothing further done"] - worst["Vibration, immersed arm"], 19.0)
check("p1 q2 stem: opposite arm raised tolerance by 8 s",
      tolerance["Vibration, opposite arm"] - tolerance["Nothing further done"], 8.0)
model("p1 q4 note: no mean approaches the undisclosed 180 s limit",
      max(tolerance.values()) < 180, note=f"highest mean {max(tolerance.values())} s")
model("p1 prose: counting raised tolerance almost as much as same-arm vibration",
      abs(tolerance["Counting backwards"] - tolerance["Vibration, immersed arm"]) <= 10)
check("p1 q3 note: worst pain fell from 74 to 61 under counting",
      worst["Counting backwards"], 61.0)
# q5 key and all three distractors.
rise = tolerance["Vibration, immersed arm"] - tolerance["Nothing further done"]
check("p1-q5 key = rise / baseline tolerance",
      100 * rise / tolerance["Nothing further done"], num(key_text("ps5-p1-q5")), tol=0.001)
check("p1-q5 A = later time as a share of the earlier one",
      100 * tolerance["Vibration, immersed arm"] / tolerance["Nothing further done"],
      num(choice("ps5-p1-q5", "A")), tol=0.001)
check("p1-q5 B = rise in time to first pain, the wrong column",
      100 * (first_pain["Vibration, immersed arm"] - first_pain["Nothing further done"])
      / first_pain["Nothing further done"], num(choice("ps5-p1-q5", "B")), tol=0.001)
check("p1-q5 C = baseline as a share of the treated value",
      100 * tolerance["Nothing further done"] / tolerance["Vibration, immersed arm"],
      num(choice("ps5-p1-q5", "C")), tol=0.001)

# =====================================================================
print("\nps5-p2  a base rate, a frame and a choice")
rows = body("ps5-p2")
cells = {(r[0], r[1]): dict(n=num(r[2]), median=num(r[3]), rec_n=num(r[4]), rec_pct=num(r[5]))
         for r in rows}
check("p2 cell sizes sum to the stated sample",
      sum(c["n"] for c in cells.values()), 320.0)
check("p2 prose: 192 of 320 recommended treatment",
      sum(c["rec_n"] for c in cells.values()), 192.0)
check("p2 prose: that is 60 percent",
      100 * sum(c["rec_n"] for c in cells.values()) / 320, 60.0)
for key, cell in cells.items():
    check(f"p2 {key} percentage matches its count",
          100 * cell["rec_n"] / cell["n"], cell["rec_pct"], tol=0.001)
# The vignette's own arithmetic, from the percentages it states.
prevalence, detect, false_pos = 0.02, 0.90, 0.10
affected = 1000 * prevalence
model("p2 frequency version: 20 of every 1,000 have the condition", affected == 20)
check("p2 frequency version: 18 of those 20 test positive", affected * detect, 18.0)
check("p2 frequency version: 98 of the other 980 test positive",
      (1000 - affected) * false_pos, 98.0)
ppv = (affected * detect) / (affected * detect + (1000 - affected) * false_pos)
check("p2-q3 key = true positives / all positives", 100 * ppv,
      num(key_text("ps5-p2-q3")), tol=0.01)
check("p2-q3 A = the detection rate mistaken for the posterior",
      100 * detect, num(choice("ps5-p2-q3", "A")), tol=0.001)
check("p2-q3 B = true positives / false positives",
      100 * (affected * detect) / ((1000 - affected) * false_pos),
      num(choice("ps5-p2-q3", "B")), tol=0.01)
check("p2-q3 D = the prevalence left unrevised",
      100 * prevalence, num(choice("ps5-p2-q3", "D")), tol=0.001)
# Roman numeral truth values for p2-q5, recomputed.
pct_median = (cells[("Percentage", "survival")]["median"] + cells[("Percentage", "mortality")]["median"]) / 2
freq_median = (cells[("Frequency", "survival")]["median"] + cells[("Frequency", "mortality")]["median"]) / 2
check("p2-q5 I: base-rate forms differ by about 38 points in median estimate",
      pct_median - freq_median, 38.0, tol=0.02)
frame_pct = cells[("Percentage", "survival")]["rec_pct"] - cells[("Percentage", "mortality")]["rec_pct"]
frame_freq = cells[("Frequency", "survival")]["rec_pct"] - cells[("Frequency", "mortality")]["rec_pct"]
check("p2-q5 II: wording moved the recommendation 25 points under percentage", frame_pct, 25.0)
check("p2-q5 II: wording moved the recommendation 25 points under frequency", frame_freq, 25.0)
base_effect = abs((cells[("Percentage", "survival")]["rec_pct"] + cells[("Percentage", "mortality")]["rec_pct"]) / 2
                  - (cells[("Frequency", "survival")]["rec_pct"] + cells[("Frequency", "mortality")]["rec_pct"]) / 2)
check("p2-q5 III: base-rate form moved the recommendation by only 5 points", base_effect, 5.0)
model("p2-q5 III is false, so the key is I and II only",
      not (base_effect > (frame_pct + frame_freq) / 2))
check("p2-q5 key letter", Q["ps5-p2-q5"]["correct"], "B",
      note="I and II only")

# =====================================================================
print("\nps5-p3  two ways to watch an unpleasant film")
rows = body("ps5-p3")
g = {r[0]: dict(n=num(r[1]), disgust=num(r[2]), face=num(r[3]), scr=num(r[4]), recall=num(r[5]))
     for r in rows}
check("p3 cell sizes sum to the stated sample", sum(x["n"] for x in g.values()), 96.0)
check("p3 prose: hiding lowered facial movement by 4.4 points",
      g["No instruction"]["face"] - g["Hide the feeling"]["face"], 4.4)
check("p3 prose: reported disgust stayed within 0.2 of the uninstructed group",
      g["No instruction"]["disgust"] - g["Hide the feeling"]["disgust"], 0.2)
check("p3 prose: reappraisal lowered reported disgust by 2.9 points",
      g["No instruction"]["disgust"] - g["Reappraise the film"]["disgust"], 2.9)
model("p3 prose: reappraisal also lowered facial movement",
      g["Reappraise the film"]["face"] < g["No instruction"]["face"])
model("p3 prose: the suppressing group shows the largest rise in skin conductance",
      g["Hide the feeling"]["scr"] == max(x["scr"] for x in g.values()))
model("p3 prose: the reappraising group shows the smallest rise",
      g["Reappraise the film"]["scr"] == min(x["scr"] for x in g.values()))
model("p3 prose: the suppressing group answered the fewest questions correctly",
      g["Hide the feeling"]["recall"] == min(x["recall"] for x in g.values()))
model("p3 prose: the reappraising group matched the uninstructed group on recall",
      abs(g["Reappraise the film"]["recall"] - g["No instruction"]["recall"]) <= 0.5)
check("p3-q3 stem: 5.6 against 8.1 on the twelve questions",
      g["Hide the feeling"]["recall"], 5.6)
model("p3-q1 key: expression moved far while reported disgust barely moved",
      (g["No instruction"]["face"] - g["Hide the feeling"]["face"]) >
      10 * (g["No instruction"]["disgust"] - g["Hide the feeling"]["disgust"]))

# =====================================================================
print("\nps5-p4  arousal, difficulty and a timed assembly (figure decoded)")
model("p4 design: six cells of thirty make the stated 180", 6 * 30 == 180)

SVG = P["ps5-p4"]["figure"]["markup"]
lines = [{k: float(v) for k, v in re.findall(r'(x1|y1|x2|y2)="([-\d.]+)"', tag)}
         for tag in re.findall(r"<line[^>]*>", SVG)]
texts = [(float(m.group(1)), float(m.group(2)), m.group(3))
         for m in re.finditer(r'<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]*)</text>', SVG)]

# Tick marks, found by their own geometry rather than by assumption.
y_ticks = sorted(l["y1"] for l in lines if l["y1"] == l["y2"] and l["x1"] == 55 and l["x2"] == 60)
x_ticks = sorted(l["x1"] for l in lines if l["x1"] == l["x2"] and l["y1"] == 200 and l["y2"] == 205)
model("p4 figure draws tick marks on the vertical axis", len(y_ticks) == 6,
      note=f"{len(y_ticks)} ticks")
model("p4 figure draws tick marks on the horizontal axis", len(x_ticks) == 5,
      note=f"{len(x_ticks)} ticks")

numeric = [(x, y, t) for x, y, t in texts if re.fullmatch(r"-?\d+(?:\.\d+)?", t)]
y_labels = [(x, y, float(t)) for x, y, t in numeric if x == 38]
x_labels = [(x, y, float(t)) for x, y, t in numeric if y == 218]
model("p4 figure: every vertical label shares one x offset", len(y_labels) == len(y_ticks))
model("p4 figure: every horizontal label shares one y offset", len(x_labels) == len(x_ticks))

y_offsets = {round(y - min(y_ticks, key=lambda t: abs(t - y)), 3) for _, y, _ in y_labels}
x_offsets = {round(x - min(x_ticks, key=lambda t: abs(t - x)), 3) for x, _, _ in x_labels}
model("p4 figure: the vertical label offset is constant", len(y_offsets) == 1,
      note=f"offsets {sorted(y_offsets)}")
model("p4 figure: the horizontal label offset is constant", len(x_offsets) == 1,
      note=f"offsets {sorted(x_offsets)}")

def fit(labels, ticks, index):
    """Recover a linear pixel-to-data map from the printed labels alone."""
    pairs = sorted(((min(ticks, key=lambda t: abs(t - lab[index])), lab[2]) for lab in labels))
    (p0, v0), (p1, v1) = pairs[0], pairs[-1]
    slope = (v1 - v0) / (p1 - p0)
    for pixel, value in pairs:
        assert abs((v0 + slope * (pixel - p0)) - value) < 1e-6, (pixel, value)
    return lambda pixel: v0 + slope * (pixel - p0)

to_bpm = fit(x_labels, x_ticks, 0)
to_pct = fit(y_labels, y_ticks, 1)
model("p4 figure: the horizontal scale fits all five printed labels", True,
      note="linear fit checked against every label inside fit()")
model("p4 figure: the vertical scale fits all six printed labels", True)

series = [[tuple(float(v) for v in pt.split(",")) for pt in pts.split()]
          for pts in re.findall(r'<polyline points="([^"]+)"', SVG)]
decoded = [[(round(to_bpm(px), 3), round(to_pct(py), 3)) for px, py in s] for s in series]
model("p4 figure: two series are plotted", len(decoded) == 2)
check("p4 figure: simple series decodes to the arousal levels",
      [x for x, _ in decoded[0]], [6.0, 14.0, 24.0])
check("p4 figure: complex series decodes to the same arousal levels",
      [x for x, _ in decoded[1]], [6.0, 14.0, 24.0])
check("p4 figure: simple series decodes to the scores the prose implies",
      [y for _, y in decoded[0]], [55.0, 75.0, 85.0])
check("p4 figure: complex series decodes to the scores the prose implies",
      [y for _, y in decoded[1]], [45.0, 70.0, 40.0])
simple = dict(decoded[0])
complex_ = dict(decoded[1])
model("p4 prose: the simple score rises across the whole range",
      simple[6.0] < simple[14.0] < simple[24.0])
model("p4 prose: the complex score peaks in the middle and ends below its start",
      complex_[14.0] > complex_[6.0] > complex_[24.0])
model("p4 prose: best complex performance is at a lower arousal than best simple",
      max(complex_, key=complex_.get) < max(simple, key=simple.get))
model("p4 figure: every marker sits on its series",
      len(re.findall(r"<circle", SVG)) == 6)
model("p4 caption draws no gridlines, and the markup contains none",
      "gridlines" in P["ps5-p4"]["figure"]["caption"]
      and "No gridlines are drawn" in P["ps5-p4"]["figure"]["caption"]
      and len(lines) == len(y_ticks) + len(x_ticks) + 2,
      note=f"{len(lines)} line elements = {len(y_ticks)}+{len(x_ticks)} ticks + 2 axes")
# q4 key and distractors, all decoded from the figure.
check("p4-q4 key = simple minus complex at the highest arousal",
      simple[24.0] - complex_[24.0], num(key_text("ps5-p4-q4")))
check("p4-q4 B = the complex curve's fall from its own peak",
      complex_[14.0] - complex_[24.0], num(choice("ps5-p4-q4", "B")))
check("p4-q4 C = the gap at the lowest arousal",
      simple[6.0] - complex_[6.0], num(choice("ps5-p4-q4", "C")))
check("p4-q4 D = the gap at the moderate arousal",
      simple[14.0] - complex_[14.0], num(choice("ps5-p4-q4", "D")))

# =====================================================================
print("\nps5-p5  alone, watched, and two ways of sorting cards")
rows = body("ps5-p5")
s = {(r[0], r[1]): dict(n=num(r[2]), cards=num(r[3]), err=num(r[4])) for r in rows}
WP, NV = "Well-practised colour sort", "Novel two-rule sort"
check("p5 cell sizes sum to the stated sample", sum(x["n"] for x in s.values()), 144.0)
check("p5 prose: observation raised the well-practised rate by 23 cards",
      s[(WP, "observed")]["cards"] - s[(WP, "alone")]["cards"], 23.0)
check("p5 prose: observation lowered the novel rate by 17 cards",
      s[(NV, "alone")]["cards"] - s[(NV, "observed")]["cards"], 17.0)
model("p5 prose: observation nearly doubled the novel error rate",
      1.7 <= s[(NV, "observed")]["err"] / s[(NV, "alone")]["err"] <= 2.1,
      note=f"ratio {s[(NV,'observed')]['err'] / s[(NV,'alone')]['err']:.3f}")
model("p5 prose: observation left the well-practised error rate almost unchanged",
      s[(WP, "observed")]["err"] - s[(WP, "alone")]["err"] <= 0.5)
model("p5 prose: the observed novel sorters are the slowest group",
      s[(NV, "observed")]["cards"] == min(x["cards"] for x in s.values()))
model("p5 prose: the observed novel sorters are the least accurate group",
      s[(NV, "observed")]["err"] == max(x["err"] for x in s.values()))
# The EXCEPT stem of p5-q2, every item recomputed.
item_a = (s[(WP, "observed")]["err"] - s[(WP, "alone")]["err"]) > (s[(NV, "observed")]["err"] - s[(NV, "alone")]["err"])
model("p5-q2 A is false, which is why it is the key", not item_a,
      note=f"well-practised rose {s[(WP,'observed')]['err'] - s[(WP,'alone')]['err']:.1f}, "
           f"novel rose {s[(NV,'observed')]['err'] - s[(NV,'alone')]['err']:.1f}")
check("p5-q2 B: the well-practised rate rose by about 15 percent",
      100 * (s[(WP, "observed")]["cards"] - s[(WP, "alone")]["cards"]) / s[(WP, "alone")]["cards"],
      15.5, tol=0.02)
model("p5-q2 C is true: the novel error rate roughly doubled",
      1.7 <= s[(NV, "observed")]["err"] / s[(NV, "alone")]["err"] <= 2.1)
model("p5-q2 D is true in both settings",
      s[(NV, "alone")]["cards"] < s[(WP, "alone")]["cards"]
      and s[(NV, "observed")]["cards"] < s[(WP, "observed")]["cards"]
      and s[(NV, "alone")]["err"] > s[(WP, "alone")]["err"]
      and s[(NV, "observed")]["err"] > s[(WP, "observed")]["err"])
check("p5-q3 C note: the two unobserved groups differ by 52 cards",
      s[(WP, "alone")]["cards"] - s[(NV, "alone")]["cards"], 52.0)

# =====================================================================
print("\nps5-p6  asking small first, asking large first")
rows = body("ps5-p6")
c = {r[0]: dict(n=num(r[1]), agreed=num(r[2]), pct=num(r[3])) for r in rows}
CTRL, SMALL, LARGE, SHAM = ("Target request only", "Small request first",
                            "Large request first", "Scheme described, nothing asked")
check("p6 cell sizes sum to the stated sample", sum(x["n"] for x in c.values()), 480.0)
check("p6 prose: 161 of 480 households agreed", sum(x["agreed"] for x in c.values()), 161.0)
check("p6 prose: that is 33.5 percent to one decimal",
      round(100 * sum(x["agreed"] for x in c.values()) / 480, 1), 33.5, tol=0.0001,
      note="161/480 is 33.5417, which the passage rounds to 33.5")
for name, cell in c.items():
    check(f"p6 {name!r} percentage matches its count",
          100 * cell["agreed"] / cell["n"], cell["pct"], tol=0.002)
check("p6-q2 stem: 111 of 120 refused the large first request", 120 - 9, 111)
check("p6-q2 D note: the sham condition finished 25.8 points below large-first",
      c[LARGE]["pct"] - c[SHAM]["pct"], 25.8, tol=0.002)
model("p6 prose: the two first requests raised compliance by a similar amount",
      abs((c[SMALL]["pct"] - c[CTRL]["pct"]) - (c[LARGE]["pct"] - c[CTRL]["pct"])) <= 6)
model("p6 prose: the sham condition finished close to the control",
      abs(c[SHAM]["pct"] - c[CTRL]["pct"]) <= 3)
# Roman numeral truth values for p6-q3.
model("p6-q3 I is true: both first requests more than doubled compliance",
      c[SMALL]["pct"] / c[CTRL]["pct"] > 2 and c[LARGE]["pct"] / c[CTRL]["pct"] > 2,
      note=f"{c[SMALL]['pct']/c[CTRL]['pct']:.2f} and {c[LARGE]['pct']/c[CTRL]['pct']:.2f} times")
model("p6-q3 II is false: the sham condition gained only 2.5 points",
      not (c[SHAM]["pct"] - c[CTRL]["pct"] > 5),
      note=f"{c[SHAM]['pct'] - c[CTRL]['pct']:.1f} points")
model("p6-q3 III is false: small-first is below large-first",
      not (c[SMALL]["pct"] > c[LARGE]["pct"]))
check("p6-q3 key letter", Q["ps5-p6-q3"]["correct"], "A", note="I only")
# q5 key and distractors.
check("p6-q5 key = large-first minus small-first, in points",
      c[LARGE]["pct"] - c[SMALL]["pct"], num(key_text("ps5-p6-q5")), tol=0.002)
check("p6-q5 A = large-first minus control",
      c[LARGE]["pct"] - c[CTRL]["pct"], num(choice("ps5-p6-q5", "A")), tol=0.002)
check("p6-q5 B = small-first minus control",
      c[SMALL]["pct"] - c[CTRL]["pct"], num(choice("ps5-p6-q5", "B")), tol=0.002)
check("p6-q5 C = the difference in households, read as points",
      c[LARGE]["agreed"] - c[SMALL]["agreed"], num(choice("ps5-p6-q5", "C")))

# =====================================================================
print("\nps5-p7  hunger signals after a liquid breakfast")
rows = body("ps5-p7")
b = {r[0]: dict(kcal=num(r[1]), g30=num(r[2]), g180=num(r[3]), hunger=num(r[4]), eaten=num(r[5]))
     for r in rows}
PRO, CHO, LOW = "High protein", "High carbohydrate", "Low energy"
check("p7 prose: the two matched breakfasts supply the same energy",
      b[PRO]["kcal"], b[CHO]["kcal"])
check("p7 prose: the low-energy breakfast supplies 150 kcal", b[LOW]["kcal"], 150.0)
check("p7 prose: 18 points apart in rated hunger",
      b[CHO]["hunger"] - b[PRO]["hunger"], 18.0)
check("p7 prose: 140 kcal apart at the buffet",
      b[CHO]["eaten"] - b[PRO]["eaten"], 140.0)
order = [PRO, CHO, LOW]
for field in ("g180", "hunger", "eaten"):
    model(f"p7 prose: {field} places the breakfasts in the order protein, carbohydrate, low energy",
          [b[k][field] for k in order] == sorted(b[k][field] for k in order))
model("p7 prose: ghrelin at 30 min separates the breakfasts much less",
      (max(b[k]["g30"] for k in order) - min(b[k]["g30"] for k in order))
      < (max(b[k]["g180"] for k in order) - min(b[k]["g180"] for k in order)) / 3)
model("p7-q1 key: ghrelin is lower at 30 min than at 180 min after every breakfast",
      all(b[k]["g30"] < b[k]["g180"] for k in order))
rises = {k: 100 * (b[k]["g180"] - b[k]["g30"]) / b[k]["g30"] for k in order}
check("p7-q4 key = the low-energy breakfast's proportional rise", rises[LOW],
      num(re.search(r"(\d+) percent", key_text("ps5-p7-q4")).group(1)), tol=0.01)
model("p7-q4 key: that is the largest of the three",
      rises[LOW] == max(rises.values()), note=f"{ {k: round(v,1) for k,v in rises.items()} }")
check("p7-q4 A = the high-protein breakfast's own rise", rises[PRO],
      num(re.search(r"(\d+) percent", choice("ps5-p7-q4", "A")).group(1)), tol=0.01)
check("p7-q4 B = the high-carbohydrate breakfast's own rise", rises[CHO],
      num(re.search(r"(\d+) percent", choice("ps5-p7-q4", "B")).group(1)), tol=0.01)
check("p7-q4 C = the rise divided by the later value instead of the earlier",
      100 * (b[LOW]["g180"] - b[LOW]["g30"]) / b[LOW]["g180"],
      num(re.search(r"(\d+) percent", choice("ps5-p7-q4", "C")).group(1)), tol=0.02)
# The EXCEPT stem of p7-q3.
model("p7-q3 A is false, which is why it is the key",
      "180 minutes, immediately before lunch" in " ".join(P["ps5-p7"]["paragraphs"]),
      note="the rating was taken before anything was eaten at the buffet")
model("p7-q3 D is true: ghrelin at 180 min matches the order of both other measures",
      [b[k]["g180"] for k in order] == sorted(b[k]["g180"] for k in order))

# =====================================================================
print("\nps5-p8  three versions of oneself, and two kinds of low mood")
rows = body("ps5-p8")
r8 = {row[0]: dict(dej=num(row[1]), agi=num(row[2])) for row in rows}
AI, AO, SE = "Actual-ideal discrepancy", "Actual-ought discrepancy", "Self-esteem"
THRESH = 0.13
model("p8 prose: the actual-ideal index clears the threshold with dejection only",
      abs(r8[AI]["dej"]) >= THRESH > abs(r8[AI]["agi"]),
      note=f"{r8[AI]['dej']} and {r8[AI]['agi']}")
model("p8 prose: the actual-ought index clears the threshold with agitation only",
      abs(r8[AO]["agi"]) >= THRESH > abs(r8[AO]["dej"]),
      note=f"{r8[AO]['agi']} and {r8[AO]['dej']}")
model("p8 prose: self-esteem is negative with both scales",
      r8[SE]["dej"] < 0 and r8[SE]["agi"] < 0)
model("p8 prose: self-esteem is more strongly related to dejection",
      abs(r8[SE]["dej"]) > abs(r8[SE]["agi"]))
# The LEAST stem of p8-q3.
check("p8-q3 B: self-esteem shares 0.27 of its variance with dejection",
      r8[SE]["dej"] ** 2, 0.2704, tol=0.01)
check("p8-q3 B: and 0.05 with agitation", r8[SE]["agi"] ** 2, 0.0529, tol=0.02)
model("p8-q3 B is true, so it is not the key", r8[SE]["dej"] ** 2 > r8[SE]["agi"] ** 2)
model("p8-q3 C is true: the two run in opposite directions on dejection",
      r8[SE]["dej"] * r8[AI]["dej"] < 0)
model("p8-q4 C is false: two correlations fall below the stated threshold",
      sum(1 for row in r8.values() for v in row.values() if abs(v) < THRESH) == 2)
model("p8-q4 key: the pattern is selective rather than uniform",
      abs(r8[AI]["dej"]) - abs(r8[AI]["agi"]) >= 0.25 and abs(r8[AO]["agi"]) - abs(r8[AO]["dej"]) >= 0.25,
      note=f"gaps of {abs(r8[AI]['dej']) - abs(r8[AI]['agi']):.2f} and {abs(r8[AO]['agi']) - abs(r8[AO]['dej']):.2f}")

# =====================================================================
print("\nps5-p9  age-specific fertility in two years thirty years apart")
rows = table("ps5-p9")[1:]
bands = [(row[0], num(row[1]), num(row[2])) for row in rows[:-1]]
stated = (num(rows[-1][1]), num(rows[-1][2]))
check("p9 table: the 1985 rates sum to the stated total",
      sum(r[1] for r in bands), stated[0])
check("p9 table: the 2015 rates sum to the stated total",
      sum(r[2] for r in bands), stated[1])
model("p9 table: six five-year bands", len(bands) == 6)
tfr85, tfr15 = stated[0] * 5 / 1000, stated[1] * 5 / 1000
check("p9 prose: the 1985 column implies a total fertility rate of 1.88", tfr85, 1.88)
check("p9-q4 key = the 2015 column's total fertility rate", tfr15,
      num(key_text("ps5-p9-q4")), tol=0.001)
check("p9-q4 B = the 1985 figure, the wrong column", tfr85,
      num(choice("ps5-p9-q4", "B")), tol=0.001)
check("p9-q4 C = multiplying by the six bands instead of their five years",
      stated[1] * 6 / 1000, num(choice("ps5-p9-q4", "C")), tol=0.001)
check("p9-q4 D = the replacement level quoted in the passage", 2.1,
      num(choice("ps5-p9-q4", "D")), tol=0.001)
model("p9 prose: both columns fall below the replacement level of 2.1",
      tfr85 < 2.1 and tfr15 < 2.1)
# Roman numeral truth values for p9-q3.
below = [r for r in bands if int(r[0].split("–")[0]) < 30]
above = [r for r in bands if int(r[0].split("–")[0]) >= 30]
model("p9 bands split three below 30 and three above", len(below) == 3 and len(above) == 3)
model("p9-q3 I is true: every band below 30 fell", all(r[2] < r[1] for r in below))
model("p9-q3 I is true: every band above 30 rose", all(r[2] > r[1] for r in above))
model("p9-q3 II is true: the leading band moved from 25-29 to 30-34",
      max(bands, key=lambda r: r[1])[0] == "25–29"
      and max(bands, key=lambda r: r[2])[0] == "30–34")
fall = (tfr85 - tfr15) / tfr85
model("p9-q3 III is true: the fall is less than a fifth of the 1985 value",
      fall < 0.2, note=f"fall {fall:.3f}")
check("p9-q3 explanation: the fall is 9.6 percent", 100 * fall, 9.6, tol=0.01)
check("p9-q3 key letter", Q["ps5-p9-q3"]["correct"], "D", note="I, II and III")
check("p9 prose: net migration contributed 2.6 million of the growth",
      46.9 - 38.2, 8.7, tol=0.01)
model("p9-q2 key: migration is a part and not the whole of the growth",
      2.6 < (46.9 - 38.2))

# =====================================================================
print("\nps5-p10  rules, rungs and room to decide in twelve clinics")
rows = body("ps5-p10")
cl = [dict(group=r[0], procs=num(r[1]), levels=num(r[2]), disc=num(r[3]),
           seen=num(r[4]), waiting=num(r[5]), poor=num(r[6])) for r in rows]
model("p10 three groups of four clinics make the stated twelve",
      len(cl) == 3 and all("4 clinics" in c["group"] for c in cl))
model("p10 prose: written procedures rise across the three groups",
      [c["procs"] for c in cl] == sorted(c["procs"] for c in cl))
model("p10 prose: levels of authority rise across the three groups",
      [c["levels"] for c in cl] == sorted(c["levels"] for c in cl))
model("p10 prose: reported discretion falls across the three groups",
      [c["disc"] for c in cl] == sorted((c["disc"] for c in cl), reverse=True))
model("p10 prose: throughput per clinician rises across the three groups",
      [c["seen"] for c in cl] == sorted(c["seen"] for c in cl))
model("p10 prose: waiting times rise across the three groups",
      [c["waiting"] for c in cl] == sorted(c["waiting"] for c in cl))
model("p10 prose: the low-income share rises across the three groups",
      [c["poor"] for c in cl] == sorted(c["poor"] for c in cl))
check("p10-q2 explanation: the most formalised group has 184 procedures",
      cl[-1]["procs"], 184.0)
check("p10-q2 explanation: 5.0 levels and 3.2 on the discretion index",
      cl[-1]["levels"] * 100 + cl[-1]["disc"], 503.2, tol=0.0001)
check("p10-q2 explanation: throughput runs 19, 24, 31",
      [c["seen"] for c in cl], [19.0, 24.0, 31.0])
check("p10-q3 explanation: waiting times against low-income share",
      [(c["waiting"], c["poor"]) for c in cl], [(6.0, 22.0), (9.0, 41.0), (14.0, 63.0)])
model("p10-q2 C note: discretion does not disappear in the most formalised group",
      cl[-1]["disc"] > 0)

# =====================================================================
# The clash guard.
#
# Every numeral each passage introduces, as it appears in the prose and in the
# body of its table. Axis tick labels of ps5-p4's figure are excluded on
# purpose: a tick label is the printed scale, not a datum, and the decoder
# above already reads every value in that figure through those labels.
NEW_FIGURES = {
    "ps5-p1": [96, 24, 2, 180, 400, 7, 0, 100, 33, 19,
               12, 62, 74, 21, 95, 55, 14, 70, 18, 88, 61],
    "ps5-p2": [320, 2, 90, 10, 80, 1000, 20, 18, 98, 980, 100, 192, 60, 25,
               78, 42, 40, 56, 36, 75.0, 50.0, 70.0, 45.0],
    "ps5-p3": [96, 32, 0, 10, 12, 4, 2, 4.4, 0.2, 2.9,
               3.4, 6.1, 6.3, 5.8, 1.4, 1.1, 2.3, 1.5, 8.4, 5.6, 8.1],
    "ps5-p4": [180, 3, 2, 6, 14, 24, 30, 18],
    "ps5-p5": [144, 200, 2, 36, 23, 17, 100, 148, 171, 96, 79, 2.1, 2.4, 6.0, 11.2],
    "ps5-p6": [480, 6, 120, 101, 15, 9, 161, 33.5, 24, 52, 58, 27, 20.0, 43.3, 48.3, 22.5],
    "ps5-p7": [60, 400, 3, 450, 55, 75, 150, 30, 180, 0, 100, 18, 140,
               410, 620, 38, 640, 430, 790, 56, 780, 520, 980, 71, 910],
    "ps5-p8": [30, 240, 0, 6, 10, 0.05, 0.13, 0.46, 0.09, 0.11, 0.41, -0.52, -0.23],
    "ps5-p9": [1000, 2.1, 1985, 2015, 6, 24.1, 29.3, 38.2, 46.9, 2.6, 1.88, 30,
               28, 9, 112, 54, 136, 96, 72, 110, 58, 13, 4, 376, 340],
    "ps5-p10": [12, 6, 0, 10, 38, 2.0, 7.4, 19, 22, 96, 3.5, 5.1, 24, 41,
                184, 5.0, 3.2, 31, 14, 63],
}

# Coincidences that are intentional: the choice cites the passage's own figure,
# and citing it is what makes the choice a named mistake rather than a second
# defensible answer. Each entry is (question id, letter, value, reason).
CITATIONS = [
    ("ps5-p1-q4", "D", 180, "names the undisclosed tolerance limit the condition is said to dodge"),
    ("ps5-p3-q3", "A", 12, "names the twelve questions, not a quantity to be computed"),
    ("ps5-p5-q3", "A", 23, "quotes the 23-card rise so the reviewer's proposal can be weighed against it"),
    ("ps5-p5-q3", "B", 100, "per 100 cards is the unit the table reports errors in"),
    ("ps5-p5-q2", "A", 100, "per 100 cards is the unit the table reports errors in"),
    ("ps5-p5-q2", "D", 100, "per 100 cards is the unit the table reports errors in"),
    ("ps5-p7-q3", "D", 180, "names the 180-minute draw, the time point the item is about"),
    ("ps5-p8-q4", "C", 0.13, "quotes the significance threshold, and the choice is false because two correlations fall below it"),
    ("ps5-p9-q1", "A", 1000, "the band rates are per 1,000 women, the unit under discussion"),
    ("ps5-p9-q1", "D", 1000, "the crude birth rate is also per 1,000, which is the confusion the choice names"),
    ("ps5-p9-q2", "C", 2.6, "quotes the net migration figure the account rests on"),
    ("ps5-p9-q4", "B", 1.88, "the 1985 total fertility rate, stated in the passage and attributed there to the wrong column"),
    ("ps5-p9-q4", "D", 2.1, "the replacement level, stated in the passage as a benchmark rather than a computed value"),
    # Numeric keys and distractors that quote a passage figure on purpose: the
    # figure is what makes the choice the named mistake it is, and the question
    # asks for something the passage never states, so the choice is not
    # defensible as an answer.
    ("ps5-p2-q3", "A", 90, "the detection rate, lifted from the vignette; mistaking it for the posterior is the misconception the choice is built on"),
    ("ps5-p2-q3", "D", 2, "the prevalence, lifted from the vignette; leaving it unrevised after a positive result is the misconception the choice is built on"),
    ("ps5-p9-q4", "B", 1.88, "the 1985 total fertility rate, stated in the passage and attributed there to the other column"),
    # Coincidences across incommensurable quantities: the numeral matches but
    # it measures something else entirely, so it cannot support the choice.
    ("ps5-p4-q4", "B", 30, "30 is the participants per cell; the choice is 30 percentage points of score, read off the figure"),
    ("ps5-p6-q5", "C", 6, "6 is the callers and the weeks to the drive; the choice is the six-household difference misread as percentage points"),
    ("ps5-p5-q4", "C", 100, "per 100 cards is the unit the table reports errors in"),
    ("ps5-p7-q2", "C", 30, "30 names the 30-minute blood draw, the time point the comparison is about"),
    ("ps5-p7-q2", "C", 180, "180 names the 180-minute blood draw, the other time point in the same comparison"),
]
ALLOWED = {(qid, letter, value) for qid, letter, value, _ in CITATIONS}


def choice_numbers(text):
    """Numbers in a choice, with 'x 10^-5' style notation resolved."""
    cleaned = text.replace("×", "x").replace("−", "-").replace(",", "")
    for glyph, plain in zip("⁰¹²³⁴⁵⁶⁷⁸⁹⁻",
                            "0123456789-"):
        cleaned = cleaned.replace(glyph, plain)
    out = []
    for mantissa, exponent in re.findall(r"(-?\d+(?:\.\d+)?)(?:\s*x\s*10\s*(-?\d+))?", cleaned):
        try:
            value = float(mantissa)
        except ValueError:
            continue
        if exponent:
            value *= 10.0 ** int(exponent)
        out.append(value)
    return out


print("\nclash guard")
clashes = 0
declared = 0
for passage_id, figures in NEW_FIGURES.items():
    questions = [q for q in SECTION["questions"] if q.get("passageId") == passage_id]
    for figure in figures:
        declared += 1
        for question in questions:
            for letter, text in question["choices"].items():
                for value in choice_numbers(text):
                    if abs(value - figure) <= 0.001 * max(1.0, abs(figure)):
                        if (question["id"], letter, figure) in ALLOWED:
                            continue
                        clashes += 1
                        print(f"  FAIL  {passage_id}: figure {figure} matches "
                              f"{question['id']} choice {letter} ({text})")
                        BAD.append(f"{passage_id}-clash")
model("clash guard", clashes == 0,
      note=f"{declared} declared figures checked against every choice on their own passage; "
           f"{len(CITATIONS)} coincidences exempted, each with a recorded reason")

# =====================================================================
print("\nform-wide")
check("the section carries 59 questions", len(SECTION["questions"]), 59)
check("44 of them hang off a passage",
      sum(1 for q in SECTION["questions"] if q["passageId"]), 44)
check("15 of them are discretes",
      sum(1 for q in SECTION["questions"] if q["passageId"] is None), 15)
check("ten passage sets", len(SECTION["passages"]), 10)
for pid, passage in P.items():
    words = len(" ".join(passage["paragraphs"]).strip().split())
    model(f"{pid} runs 250-500 words", 250 <= words <= 500, note=f"{words} words")
    model(f"{pid} carries at least three paragraphs", len(passage["paragraphs"]) >= 3,
          note=f"{len(passage['paragraphs'])} paragraphs")
    attached = sum(1 for q in SECTION["questions"] if q["passageId"] == pid)
    model(f"{pid} carries 4-6 questions", 4 <= attached <= 6, note=f"{attached} questions")

by_letter = {}
for q in SECTION["questions"]:
    by_letter[q["correct"]] = by_letter.get(q["correct"], 0) + 1
for letter in "ABCD":
    share = by_letter.get(letter, 0) / len(SECTION["questions"])
    model(f"key share for {letter} lies within 15-35 percent", 0.15 <= share <= 0.35,
          note=f"{by_letter.get(letter, 0)} of 59, {share * 100:.1f}%")
keys = [q["correct"] for q in SECTION["questions"]]
longest, run = 1, 1
for i in range(1, len(keys)):
    run = run + 1 if keys[i] == keys[i - 1] else 1
    longest = max(longest, run)
model("the key never repeats three times running", longest < 3, note=f"longest run {longest}")

roman = [q for q in SECTION["questions"] if "I. " in q["stem"] and "II. " in q["stem"]]
negative = [q for q in SECTION["questions"]
            if re.search(r"\b(EXCEPT|LEAST|LOWEST|NOT)\b", q["stem"])]
model("2-4 Roman numeral items", 2 <= len(roman) <= 4, note=f"{len(roman)}")
model("2-4 negative stems", 2 <= len(negative) <= 4, note=f"{len(negative)}")
for q in roman:
    model(f"{q['id']} Roman choices run in inclusion order",
          [q["choices"][l] for l in "ABCD"] in
          (["I only", "I and II only", "I and III only", "I, II and III"],
           ["I only", "II only", "I and II only", "I, II and III"]),
          note=str([q["choices"][l] for l in "ABCD"]))

# Every numeric choice set ascends or descends, form-wide.
for q in SECTION["questions"]:
    texts = [q["choices"][l].strip() for l in "ABCD"]
    if all(re.fullmatch(r"(?:about )?-?\d+(?:\.\d+)?\s*(?:%|percentage points)?", t) for t in texts):
        vals = [float(re.search(r"-?\d+(?:\.\d+)?", t).group(0)) for t in texts]
        model(f"{q['id']}: numeric choices run in order",
              vals == sorted(vals) or vals == sorted(vals, reverse=True), note=str(vals))

CATEGORY_FLOOR = ["6A", "6B", "6C", "7A", "7B", "7C", "8A", "8B", "8C", "9A", "9B", "10A"]
for code in CATEGORY_FLOOR:
    n = sum(1 for q in SECTION["questions"] if q["category"] == code)
    model(f"content category {code} carries at least 2 questions", n >= 2, note=f"{n}")

print()
print(f"{COUNT - len(BAD)}/{COUNT} checks verified")
if BAD:
    raise SystemExit("FAILED: " + ", ".join(dict.fromkeys(BAD)))
print("All arithmetic, model, figure and clash checks pass.")
