"""Recompute every quantitative key and distractor in fl5 Bio/Biochem.

Three kinds of check live here, and only the first is arithmetic.

  check()   recomputes a value written into the content from the numbers the
            passage itself supplies. No value is copied from the choice it is
            meant to confirm, and every distractor is recomputed from the
            specific mistake its own note names, so no distractor can be
            accidentally right as well.

  model()   checks the passages rather than the questions: that a table's rows
            are internally consistent, that a figure quoted in prose is the
            figure the table holds, that the bar charts encode the values their
            captions claim THROUGH THEIR OWN AXIS TICKS, and that the truth
            value of every Roman numeral item and every EXCEPT statement is
            what the key says it is. These are recomputed, never asserted.

  reality   model() blocks headed "against reality" compare the invented data
            with the ranges real proteins, red cells, livers, cilia, phage,
            rods and lungs occupy. This is the check that caught a defect a
            previous verifier had passed: a urine composition that was
            arithmetically consistent with the question resting on it, and
            that no kidney could produce. Arithmetic consistency with one's
            own model proves nothing about the world, so the ceilings are
            asserted here and cannot quietly reopen. The sharpest one in this
            section is the alveolar ventilation of the two men in p10, which
            fixes their arterial carbon dioxide: a rapid shallow pattern that
            looked plausible in prose implied a PCO2 of over 70 mmHg, which no
            ambulatory patient with lung fibrosis has, and the breathing
            pattern was rewritten until the implied value was one a real
            patient of that kind shows.

Finally, a clash guard: every numeral the passages introduce as a datum is
declared, the numeric value of every choice on that passage's questions is
parsed out, and any coincidence fails. A figure in a passage that happens to
equal a distractor makes that distractor supportable straight from the
passage, so the question has two defensible answers and no other check in the
repository can see it.
"""
import io
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "..", "lib", "exams", "content", "fl5", "bio-biochem.json")
DATA = json.load(io.open(PATH, encoding="utf-8"))
PASSAGE = {p["id"]: p for p in DATA["passages"]}
QUESTION = {q["id"]: q for q in DATA["questions"]}

BAD = []
COUNT = 0


def check(qid, claimed, got, tol=0.02, note=""):
    """Compare a value written into the content with a value computed here."""
    global COUNT
    COUNT += 1
    ok = abs(got - claimed) <= tol * abs(claimed) if claimed else abs(got) <= tol
    print(("  ok  " if ok else "  FAIL") + f"  {qid:24s} claimed={claimed:<13.6g} computed={got:<13.6g} {note}")
    if not ok:
        BAD.append(qid)


def model(label, condition, note=""):
    global COUNT
    COUNT += 1
    print(("  ok  " if condition else "  FAIL") + f"  {label:24s} {note}")
    if not condition:
        BAD.append(label)


def choice(qid, letter):
    """The numeric value of one choice, as it stands in the shipped file."""
    text = QUESTION[qid]["choices"][letter]
    cleaned = text.replace("×", "x").replace("−", "-").replace(",", "")
    for digit, sup in zip("0123456789-", "⁰¹²³⁴⁵⁶⁷⁸⁹⁻"):
        cleaned = cleaned.replace(sup, digit)
    cleaned = re.sub(r"\s*x\s*10\s*(-?\d+)", r"e\1", cleaned)
    match = re.search(r"[-+]?\d+(?:\.\d+)?(?:e-?\d+)?", cleaned)
    assert match, f"{qid} {letter}: no number in {text!r}"
    return float(match.group(0))


def key(qid):
    return choice(qid, QUESTION[qid]["correct"])


def rows(pid):
    """A passage table, row by row, as stripped cell text."""
    markup = PASSAGE[pid]["figure"]["markup"]
    out = []
    for row in re.findall(r"<tr>(.*?)</tr>", markup, re.S):
        cells = re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, re.S)
        out.append([re.sub(r"<[^>]+>", "", c).strip() for c in cells])
    return out[1:]


def svg_scale(pid, baseline_label, ticks):
    """Decode a bar chart's pixel scale from its own axis tick labels.

    The caption's claim about pixels per unit is never taken on trust: the
    tick text is read out of the markup, the gridline each label sits on is
    recovered, and the scale implied by every tick must agree. A caption that
    described gridlines its SVG did not draw shipped once on this project.
    """
    markup = PASSAGE[pid]["figure"]["markup"]
    labels = {}
    for tag in re.findall(r"<text[^>]*>[^<]*</text>", markup):
        attrs = dict(re.findall(r'(\w+)="([^"]*)"', tag))
        body = re.sub(r"<[^>]+>", "", tag).strip()
        labels.setdefault(body, []).append((float(attrs["x"]), float(attrs["y"])))
    axis = {}
    for text, places in labels.items():
        for x, y in places:
            if x < 45:  # left of the vertical axis: a tick label
                axis[text] = y
    # Text baselines sit 4 px below the gridline they label, as drawn.
    base = axis[baseline_label] - 4.0
    scales = []
    for text, value in ticks:
        gridline = axis[text] - 4.0
        scales.append((base - gridline) / value)
    model(f"{pid} axis", max(scales) - min(scales) < 1e-9,
          note=f"every tick implies the same scale: {scales[0]:.3f} px per unit, baseline y={base:.0f}")
    # A caption that claims the axis is ticked must be describing marks the SVG
    # actually draws. The defect this closes shipped once on this project: a
    # caption described gridlines its figure did not contain, and no check read
    # the drawing against the words. Each labelled value needs a short
    # horizontal line at its own gridline.
    drawn = []
    for tag in re.findall(r"<line[^>]*>", markup):
        at = dict(re.findall(r'(\w+)="([^"]*)"', tag))
        x1, x2, y1, y2 = (float(at["x1"]), float(at["x2"]), float(at["y1"]), float(at["y2"]))
        if y1 == y2 and abs(x2 - x1) <= 10.0:
            drawn.append(y1)
    wanted = [base] + [base - value * scales[0] for _, value in ticks]
    model(f"{pid} tickmarks", all(any(abs(y - w) < 1e-9 for y in drawn) for w in wanted),
          note=f"a tick mark is drawn at each of the {len(wanted)} labelled values, as the caption says")
    return base, scales[0]


def svg_bars(pid):
    out = []
    for tag in re.findall(r"<rect[^>]*>", PASSAGE[pid]["figure"]["markup"]):
        attrs = dict(re.findall(r'(\w+)="([^"]*)"', tag))
        out.append((float(attrs["x"]), float(attrs["y"]), float(attrs["height"])))
    return [bar for _, _, bar in sorted(out)], sorted(out)


def text(pid):
    return " ".join(PASSAGE[pid]["paragraphs"])


# ---------------------------------------------------------------- p1
print("P1  chaperonin-assisted refolding")
TM = {"wt": 62.0, "ion": 54.0, "dis": 49.0}
ALONE = {"wt": 45.0, "ion": 30.0, "dis": 12.0}
ATP = {"wt": 92.0, "ion": 85.0, "dis": 40.0}
ANALOGUE = {"wt": 48.0, "ion": 32.0, "dis": 14.0}
AGG = {"wt": 50.0, "ion": 65.0, "dis": 85.0}
ORDER = ["wt", "ion", "dis"]
table = rows("bb5-p1")
for name, row in zip(ORDER, table):
    assert [float(row[1]), float(row[2]), float(row[3]), float(row[4]), float(row[5])] == \
        [TM[name], ALONE[name], ATP[name], ANALOGUE[name], AGG[name]], row
model("bb5-p1 table", len(table) == 3, note="Table 1 holds exactly the values used below")
# model: no row may claim more protein than it started with
for name in ORDER:
    model(f"bb5-p1 mass {name}", ALONE[name] + AGG[name] <= 100.0,
          note=f"active {ALONE[name]:.0f}% + aggregated {AGG[name]:.0f}% leaves "
               f"{100 - ALONE[name] - AGG[name]:.0f}% soluble but inactive")
# model: the analogue must leave recovery where refolding alone leaves it, or q1 has no answer
for name in ORDER:
    model(f"bb5-p1 analogue {name}", abs(ANALOGUE[name] - ALONE[name]) <= 4.0,
          note=f"analogue {ANALOGUE[name]:.0f}% against {ALONE[name]:.0f}% alone")
    model(f"bb5-p1 atp {name}", ATP[name] > ALONE[name] + 20.0,
          note=f"ATP {ATP[name]:.0f}% well above {ALONE[name]:.0f}% alone")
# model: the melting-point drops q2's stem quotes
check("bb5-p1-q2 stem/8", 8.0, TM["wt"] - TM["ion"], tol=0.0, note="model: ion-pair drop quoted in the stem")
check("bb5-p1-q2 stem/13", 13.0, TM["wt"] - TM["dis"], tol=0.0, note="model: disulfide drop quoted in the stem")
# model, against reality: a secreted esterase of a mesophilic bacterium melts
# between about 45 and 80 deg C; a protein melting below body temperature or
# above a thermophile's range would not behave as this experiment assumes
for name in ORDER:
    model(f"bb5-p1 reality {name}", 45.0 <= TM[name] <= 80.0,
          note=f"melting temperature {TM[name]:.0f} deg C is in the mesophilic range")
check("bb5-p1-q3", key("bb5-p1-q3"), ATP["dis"] / ALONE["dis"], tol=0.02,
      note="key: chaperonin with ATP against refolding alone, for the form lacking a disulfide")
check("bb5-p1-q3/A", choice("bb5-p1-q3", "A"), ALONE["dis"] / ATP["dis"], tol=0.01,
      note="distractor: the ratio inverted")
check("bb5-p1-q3/B", choice("bb5-p1-q3", "B"), ATP["wt"] / ALONE["wt"], tol=0.03,
      note="distractor: the wild type's own improvement")
check("bb5-p1-q3/D", choice("bb5-p1-q3", "D"), ATP["dis"] - ALONE["dis"], tol=0.0,
      note="distractor: the difference in percentage points")
# model: the Roman item's three statements, recomputed rather than asserted
I = ALONE["wt"] > 0.0
II = TM["dis"] < TM["wt"]
III = AGG["dis"] > max(ALONE["dis"], 100.0 - ALONE["dis"] - AGG["dis"])
model("bb5-p1-q4 roman", (I, II, III) == (True, True, True),
      note=f"I={I} II={II} III={III}; key is 'I, II and III' -> {QUESTION['bb5-p1-q4']['correct']}")
model("bb5-p1-q4 letter", QUESTION["bb5-p1-q4"]["choices"]["D"].startswith("I, II and III"))

# ---------------------------------------------------------------- p2
print()
print("P2  a microRNA and its target")
MRNA = {"none": 100.0, "partial": 70.0, "oligo": 98.0, "seed": 100.0, "full": 10.0}
PROT = {"none": 100.0, "partial": 25.0, "oligo": 95.0, "seed": 97.0, "full": 8.0}
ORDER = ["none", "partial", "oligo", "seed", "full"]
table = rows("bb5-p2")
for name, row in zip(ORDER, table):
    assert [float(row[1]), float(row[2])] == [MRNA[name], PROT[name]], row
model("bb5-p2 table", len(table) == 5, note="Table 1 holds exactly the values used below")
# model: partial pairing must hit protein far harder than message, and complete
# pairing must hit the two together, or q1 and q2 have the same answer
eff = {k: (PROT[k] / MRNA[k]) / (PROT["none"] / MRNA["none"]) for k in ORDER}
model("bb5-p2 partial", eff["partial"] < 0.5,
      note=f"translational efficiency at the partial site is {eff['partial']:.2f} of the no-site construct")
model("bb5-p2 full", eff["full"] > 0.7,
      note=f"efficiency at the fully complementary site is {eff['full']:.2f}: the message is gone, not silenced")
for name in ORDER:
    model(f"bb5-p2 range {name}", 0.0 <= MRNA[name] <= 100.0 and 0.0 <= PROT[name] <= 100.0,
          note="percentages of the no-site construct stay within range")
check("bb5-p2-q3", key("bb5-p2-q3"), PROT["partial"] / MRNA["partial"], tol=0.01,
      note="key: protein per unit message at the partial site, relative to the no-site construct")
check("bb5-p2-q3/A", choice("bb5-p2-q3", "A"), PROT["full"] / MRNA["none"], tol=0.01,
      note="distractor: the fully complementary construct's protein read as a ratio")
check("bb5-p2-q3/B", choice("bb5-p2-q3", "B"), PROT["partial"] / MRNA["none"], tol=0.01,
      note="distractor: protein alone, uncorrected for message")
check("bb5-p2-q3/D", choice("bb5-p2-q3", "D"), PROT["full"] / MRNA["full"], tol=0.01,
      note="distractor: the ratio for the fully complementary site")
# model: the EXCEPT item. Three options must raise protein above the partial
# site's 25%, and the key must be the one that cannot.
model("bb5-p2-q5 except", PROT["oligo"] > PROT["partial"] and PROT["seed"] > PROT["partial"],
      note=f"oligonucleotide {PROT['oligo']:.0f}% and seed mutation {PROT['seed']:.0f}% both exceed "
           f"{PROT['partial']:.0f}%, so the key must be the option that adds microRNA")
model("bb5-p2-q5 key", QUESTION["bb5-p2-q5"]["correct"] == "A"
      and "extra copies of the microRNA gene" in QUESTION["bb5-p2-q5"]["choices"]["A"])

# ---------------------------------------------------------------- p3
print()
print("P3  heteroplasmy in one family")
BLOOD = {"gm": 30.0, "son": 25.0, "dau": 55.0, "dauson": 75.0, "daudau": 20.0, "sondau": 0.0}
MUSCLE = {"gm": 40.0, "son": 35.0, "dau": 63.0, "dauson": 85.0, "daudau": 25.0, "sondau": 0.0}
SYMPT = {"dauson"}
ORDER = ["gm", "son", "dau", "dauson", "daudau", "sondau"]
table = rows("bb5-p3")
for name, row in zip(ORDER, table):
    assert [float(row[1]), float(row[2])] == [BLOOD[name], MUSCLE[name]], row
model("bb5-p3 table", len(table) == 6, note="Table 1 holds exactly the values used below")
# model: maternal inheritance. The son carries the variant and his daughter
# must carry none, or q1 has no answer; the daughter's children must both
# carry it, or q3 has none.
model("bb5-p3 maternal", BLOOD["son"] > 0 and MUSCLE["son"] > 0 and BLOOD["sondau"] == 0 and MUSCLE["sondau"] == 0,
      note="the variant passes through the daughter's line and not the son's")
model("bb5-p3 bottleneck", BLOOD["dauson"] / max(BLOOD["daudau"], 1.0) >= 3.0,
      note=f"sibs at {BLOOD['dauson']:.0f}% and {BLOOD['daudau']:.0f}% differ by more than threefold")
carriers = [n for n in ORDER if BLOOD[n] > 0]
model("bb5-p3 tissue", all(MUSCLE[n] > BLOOD[n] for n in carriers),
      note="muscle exceeds blood in every carrier, as a post-mitotic tissue should")
# model, against reality: a pathogenic mitochondrial tRNA variant expresses
# itself in muscle above roughly 60-90% mutant load. The one symptomatic
# member must sit in that band and every unaffected member below it.
model("bb5-p3 reality/threshold", 60.0 <= MUSCLE["dauson"] <= 95.0,
      note=f"the affected boy is at {MUSCLE['dauson']:.0f}% in muscle, inside the observed threshold band")
model("bb5-p3 reality/unaffected",
      max(MUSCLE[n] for n in ORDER if n not in SYMPT) < MUSCLE["dauson"],
      note=f"the highest unaffected muscle load is {max(MUSCLE[n] for n in ORDER if n not in SYMPT):.0f}%, below it")
diffs = [MUSCLE[n] - BLOOD[n] for n in carriers]
check("bb5-p3-q4", key("bb5-p3-q4"), sum(diffs) / len(diffs), tol=0.01,
      note="key: mean of the muscle-minus-blood differences over the five carriers")
check("bb5-p3-q4/A", choice("bb5-p3-q4", "A"), sum(diffs) / len(ORDER), tol=0.01,
      note="distractor: divided by all six members, including the non-carrier")
check("bb5-p3-q4/C", choice("bb5-p3-q4", "C"), max(set(diffs), key=diffs.count), tol=0.0,
      note="distractor: the commonest single difference")
check("bb5-p3-q4/D", choice("bb5-p3-q4", "D"), sum(diffs), tol=0.0,
      note="distractor: the sum, undivided")
model("bb5-p3-q4 explanation", "10, 10, 8, 10 and 5" in QUESTION["bb5-p3-q4"]["explanation"],
      note="the explanation lists the five differences the table actually gives")

# ---------------------------------------------------------------- p4
print()
print("P4  NADPH, glutathione and oxidant stress")
G6PD = {"A": 1.0, "B": 7.8, "C": 8.0}
GSH0 = {"A": 1.9, "B": 0.6, "C": 2.2}
GSH1 = {"A": 0.4, "B": 0.2, "C": 2.0}
LACT = {"A": 5.0, "B": 5.1, "C": 5.2}
LYSED = {"A": 35.0, "B": 28.0, "C": 2.0}
ORDER = ["A", "B", "C"]
table = rows("bb5-p4")
for name, row in zip(ORDER, table):
    assert [float(row[1]), float(row[2]), float(row[3]), float(row[4]), float(row[5])] == \
        [G6PD[name], GSH0[name], GSH1[name], LACT[name], LYSED[name]], row
model("bb5-p4 table", len(table) == 3, note="Table 1 holds exactly the values used below")
# model: glycolysis must be equal across donors, or q4 has no answer
model("bb5-p4 lactate", max(LACT.values()) - min(LACT.values()) <= 0.3,
      note=f"lactate spans {min(LACT.values())}-{max(LACT.values())} mmol/L cells: ATP supply is not what differs")
model("bb5-p4 lysis", min(LYSED["A"], LYSED["B"]) > 10 * LYSED["C"],
      note=f"both defective donors lyse ({LYSED['A']:.0f}%, {LYSED['B']:.0f}%) far above the healthy {LYSED['C']:.0f}%")
model("bb5-p4 relay", G6PD["B"] > 0.9 * G6PD["C"] and GSH0["B"] < 0.5 * GSH0["C"],
      note="donor B fails at the second step of the relay with the first intact, which is what q2 rests on")
# model, against reality: red-cell glucose 6-phosphate dehydrogenase runs at
# about 7-10 U/g haemoglobin, a deficient variant well under 2; reduced
# glutathione in red cells is 1.5-3.0 mmol/L of cells; and red-cell glycolysis
# releases roughly 2-10 mmol of lactate per litre of cells over two hours.
model("bb5-p4 reality/enzyme", 7.0 <= G6PD["C"] <= 10.0 and 7.0 <= G6PD["B"] <= 10.0 and G6PD["A"] < 2.0,
      note="healthy activities in range, the variant well below it")
model("bb5-p4 reality/glutathione", 1.5 <= GSH0["C"] <= 3.0 and 1.5 <= GSH0["A"] <= 3.0 and GSH0["B"] < 1.0,
      note="starting glutathione normal in donors A and C, low in the donor who cannot make it")
model("bb5-p4 reality/lactate", all(2.0 <= v <= 10.0 for v in LACT.values()),
      note="lactate release over two hours is what a red cell's glycolysis can produce")
model("bb5-p4 reality/haematocrit", "haematocrit of 0.20" in text("bb5-p4"),
      note="a 0.20 suspension is the dilute incubation such an assay uses")
check("bb5-p4-q3", key("bb5-p4-q3"), 100.0 * (GSH0["A"] - GSH1["A"]) / GSH0["A"], tol=0.01,
      note="key: the fall in donor A's glutathione against its starting value")
check("bb5-p4-q3/A", choice("bb5-p4-q3", "A"), 100.0 * (GSH0["C"] - GSH1["C"]) / GSH0["C"], tol=0.01,
      note="distractor: the healthy donor's fall")
check("bb5-p4-q3/B", choice("bb5-p4-q3", "B"), 100.0 * GSH1["A"] / GSH0["A"], tol=0.01,
      note="distractor: the share remaining rather than the share lost")
check("bb5-p4-q3/D", choice("bb5-p4-q3", "D"), 100.0 * (GSH0["A"] - GSH1["A"]) / GSH1["A"], tol=0.01,
      note="distractor: divided by the final value")

# ---------------------------------------------------------------- p5
print()
print("P5  nitrogen disposal in a urea-cycle defect")
AMM = {"healthy": 25.0, "high": 150.0, "low": 55.0, "drug": 30.0}
GLN = {"healthy": 600.0, "high": 1250.0, "low": 820.0, "drug": 650.0}
OROT = {"healthy": 1.5, "high": 18.0, "low": 9.0, "drug": 8.0}
UREAN = {"healthy": 3.8, "high": 3.0, "low": 1.6, "drug": 1.1}
ORDER = ["healthy", "high", "low", "drug"]
table = rows("bb5-p5")
for name, row in zip(ORDER, table):
    assert [float(row[1]), float(row[2]), float(row[3]), float(row[4])] == \
        [AMM[name], GLN[name], OROT[name], UREAN[name]], row
model("bb5-p5 table", len(table) == 4, note="Table 1 holds exactly the values used below")
WEIGHT, FRACTION_N, UREA_MASS = 20.0, 0.16, 60.0
intake_n = {"healthy": WEIGHT * 1.5 * FRACTION_N, "high": WEIGHT * 1.5 * FRACTION_N,
            "low": WEIGHT * 0.7 * FRACTION_N, "drug": WEIGHT * 0.7 * FRACTION_N}
# model, against reality: nitrogen out cannot exceed nitrogen in, in a child
# who gained weight on every regimen and so broke down none of its own
# protein. This is the ceiling that the earlier defect in this section ignored.
for name in ORDER:
    model(f"bb5-p5 balance {name}", UREAN[name] < intake_n[name],
          note=f"urea nitrogen {UREAN[name]} g/day against {intake_n[name]:.2f} g/day eaten")
model("bb5-p5 defect", UREAN["high"] < UREAN["healthy"],
      note=f"on the same intake the patient makes less urea ({UREAN['high']} against {UREAN['healthy']} g N/day)")
model("bb5-p5 monotone", AMM["high"] > AMM["low"] > AMM["drug"] and GLN["high"] > GLN["low"] > GLN["drug"],
      note="ammonia and glutamine both fall with diet and fall further with the drug")
model("bb5-p5 orotate", min(OROT["high"], OROT["low"], OROT["drug"]) > OROT["healthy"],
      note=f"the patient's lowest orotate, {OROT['drug']}, still exceeds the healthy {OROT['healthy']}")
# model, against reality: plasma ammonia is under about 40 micromol/L in a
# healthy child and 100-400 in symptomatic hyperammonaemia; plasma glutamine
# is 400-800 normally and rises to 900-1500 when nitrogen is being held as
# glutamine; urinary urea nitrogen for a 20 kg child runs about 1-5 g/day.
model("bb5-p5 reality/ammonia", AMM["healthy"] <= 40.0 and 100.0 <= AMM["high"] <= 400.0,
      note=f"healthy {AMM['healthy']:.0f}, patient {AMM['high']:.0f} micromol/L")
model("bb5-p5 reality/glutamine", 400.0 <= GLN["healthy"] <= 800.0 and 900.0 <= GLN["high"] <= 1500.0,
      note=f"healthy {GLN['healthy']:.0f}, patient {GLN['high']:.0f} micromol/L")
model("bb5-p5 reality/urea", all(1.0 <= UREAN[n] <= 5.0 for n in ORDER),
      note="urinary urea nitrogen is in the range a 20 kg child excretes")
protein = WEIGHT * 0.7
mol_n = protein * FRACTION_N / 14.0
check("bb5-p5-q3 stem", 14.0, protein, tol=0.0, note="model: 0.7 g/kg for a 20 kg child is the 14 g the stem states")
check("bb5-p5-q3", key("bb5-p5-q3"), (mol_n / 2.0) * UREA_MASS, tol=0.01,
      note="key: 14 g protein -> 2.24 g N -> 0.08 mol urea -> grams of urea")
check("bb5-p5-q3/A", choice("bb5-p5-q3", "A"), protein * FRACTION_N, tol=0.01,
      note="distractor: the mass of nitrogen reported as the mass of urea")
check("bb5-p5-q3/C", choice("bb5-p5-q3", "C"), mol_n * UREA_MASS, tol=0.01,
      note="distractor: one nitrogen atom per urea instead of two")
check("bb5-p5-q3/D", choice("bb5-p5-q3", "D"), protein, tol=0.0,
      note="distractor: the protein eaten, as though all of it left as urea")
I = AMM["low"] < AMM["high"]
II = GLN["drug"] < GLN["low"]
III = min(OROT["high"], OROT["low"], OROT["drug"]) > OROT["healthy"]
model("bb5-p5-q4 roman", (I, II, III) == (True, True, True),
      note=f"I={I} II={II} III={III}; key is 'I, II and III' -> {QUESTION['bb5-p5-q4']['correct']}")

# ---------------------------------------------------------------- p6
print()
print("P6  ciliary beating and mucus clearance")
CLEAR = {"control": 6.0, "D": 0.2, "N": 1.0, "V": 1.5}
FREQ = {"control": 12.0, "D": 0.0, "N": 11.0, "V": 12.0}
SOLIDS = {"control": 2.0, "D": 2.0, "N": 2.0, "V": 8.0}
base, scale = svg_scale("bb5-p6", "0", [("3.0", 3.0), ("6.0", 6.0)])
heights, _ = svg_bars("bb5-p6")
decoded = [h / scale for h in heights]
model("bb5-p6 caption", "20 pixels per mm/min" in PASSAGE["bb5-p6"]["figure"]["caption"]
      and "ticked at 0, 3.0 and 6.0" in PASSAGE["bb5-p6"]["figure"]["caption"],
      note=f"caption's claimed scale matches the {scale:.0f} px per unit the ticks imply")
for name, got in zip(["control", "D", "N", "V"], decoded):
    check(f"bb5-p6 bar/{name}", CLEAR[name], got, tol=0.001,
          note="model: bar height decoded through the figure's own axis ticks")
    model(f"bb5-p6 label/{name}", f">{CLEAR[name]}<" in PASSAGE["bb5-p6"]["figure"]["markup"],
          note=f"the value {CLEAR[name]} is printed on its bar")
# model: prose and figure must agree about which cultures beat normally
model("bb5-p6 prose", "12 Hz in the control culture" in text("bb5-p6") and "beat at 11 Hz" in text("bb5-p6"),
      note="the beat frequencies the questions use are the ones the prose states")
model("bb5-p6 confound", FREQ["V"] == FREQ["control"] and SOLIDS["V"] > SOLIDS["control"],
      note="culture V differs from the control in its mucus and not in its cilia, which q3 requires")
# model, against reality: human airway cilia beat at about 8-20 Hz at 37 deg C
# and clear mucus at roughly 2-15 mm/min; a control outside either range would
# make the whole comparison unrepresentative.
model("bb5-p6 reality/frequency", all(8.0 <= FREQ[k] <= 20.0 for k in ("control", "N", "V")),
      note=f"motile cultures beat at {FREQ['N']:.0f}-{FREQ['control']:.0f} Hz")
model("bb5-p6 reality/clearance", 2.0 <= CLEAR["control"] <= 15.0,
      note=f"control clearance {CLEAR['control']} mm/min is what an airway achieves")
check("bb5-p6-q4", key("bb5-p6-q4"), 100.0 * CLEAR["N"] / CLEAR["control"], tol=0.03,
      note="key: culture N's clearance as a percentage of the control's")
check("bb5-p6-q4/B", choice("bb5-p6-q4", "B"), 100.0 - 100.0 * CLEAR["N"] / CLEAR["control"], tol=0.01,
      note="distractor: the shortfall rather than what remains")
check("bb5-p6-q4/C", choice("bb5-p6-q4", "C"), 100.0 * FREQ["N"] / FREQ["control"], tol=0.01,
      note="distractor: the ratio of beat frequencies")
check("bb5-p6-q4/D", choice("bb5-p6-q4", "D"), 100.0 * CLEAR["control"] / CLEAR["N"], tol=0.0,
      note="distractor: the ratio inverted")

# ---------------------------------------------------------------- p7
print()
print("P7  lysis and lysogeny")
CELLS, BURST_RICH, BURST_STARVED = 2.0e7, 80.0, 30.0
LYSOGENS = {"low": 5.0, "high": 60.0, "starved": 35.0}
TITRE = {"low": 1.5e8, "high": 6.4e8, "starved": 3.9e7}
MOI = {"low": 0.1, "high": 5.0, "starved": 0.1}
ORDER = ["low", "high", "starved"]
table = rows("bb5-p7")
for name, row in zip(ORDER, table):
    assert float(row[1]) == LYSOGENS[name], row
    mantissa, exponent = re.match(r"([\d.]+)\s*×\s*10([⁰-⁹]+)", row[2]).groups()
    power = int("".join(str("⁰¹²³⁴⁵⁶⁷⁸⁹".index(c)) for c in exponent))
    assert float(mantissa) * 10.0 ** power == TITRE[name], row
model("bb5-p7 table", len(table) == 3, note="Table 1 holds exactly the values used below")
# model: each tabulated titre must be the yield its own row implies, or the
# table and the burst size the prose gives describe different experiments
infected = {name: min(MOI[name], 1.0) * CELLS for name in ORDER}
burst = {"low": BURST_RICH, "high": BURST_RICH, "starved": BURST_STARVED}
for name in ORDER:
    lytic = (100.0 - LYSOGENS[name]) / 100.0
    check(f"bb5-p7 titre/{name}", TITRE[name], infected[name] * lytic * burst[name], tol=0.02,
          note=f"model: {lytic:.2f} of {infected[name]:.1e} infected cells at a burst of {burst[name]:.0f}")
model("bb5-p7 decision", LYSOGENS["high"] > LYSOGENS["starved"] > LYSOGENS["low"],
      note="lysogeny rises both with multiplicity and with starvation, which is q2's key")
model("bb5-p7 lytic", min(TITRE.values()) > 10.0 * CELLS * 0.1,
      note="free phage rose in every condition, which is what rules out q2's first distractor")
# model, against reality: burst sizes for a temperate phage of an enteric host
# run from a few dozen to a few hundred, and are smaller in a starved cell.
model("bb5-p7 reality/burst", 20.0 <= BURST_STARVED < BURST_RICH <= 500.0,
      note=f"burst {BURST_RICH:.0f} rich, {BURST_STARVED:.0f} starved")
model("bb5-p7 reality/cells", 1.0e6 <= CELLS <= 1.0e9,
      note=f"{CELLS:.0e} cells/mL is a mid-exponential culture")
check("bb5-p7-q3", key("bb5-p7-q3"), MOI["low"] * CELLS * BURST_RICH, tol=0.01,
      note="key: the infected tenth of the culture, each cell releasing 80 particles")
check("bb5-p7-q3/A", choice("bb5-p7-q3", "A"), CELLS * BURST_RICH, tol=0.01,
      note="distractor: every cell in the culture rather than the infected tenth")
check("bb5-p7-q3/C", choice("bb5-p7-q3", "C"), 0.01 * CELLS * BURST_RICH, tol=0.01,
      note="distractor: multiplicity taken as 0.01")
check("bb5-p7-q3/D", choice("bb5-p7-q3", "D"), MOI["low"] * CELLS, tol=0.01,
      note="distractor: the infected cells, not the phage they release")
model("bb5-p7 no-titre", "1.6" not in text("bb5-p7"),
      note="the induction paragraph states no titre, so no distractor is readable from the prose")

# ---------------------------------------------------------------- p8
print()
print("P8  the spindle assembly checkpoint")
TIME = {"parental": 45.0, "deficient": 28.0, "deficient_drug": 30.0}
INDEX = {"parental": 4.0, "parental_drug": 62.0, "deficient": 3.0, "deficient_drug": 6.0}
LAG = {"parental": 1.0, "deficient": 18.0, "deficient_drug": 30.0}
ANEU = {"parental": 1.0, "deficient": 22.0, "deficient_drug": 60.0}
table = rows("bb5-p8")
assert [row[1] for row in table] == ["45", "not reached", "28", "30"], table
assert [float(row[2]) for row in table] == [4.0, 62.0, 3.0, 6.0], table
assert [row[3] for row in table] == ["1", "no anaphase seen", "18", "30"], table
assert [row[4] for row in table] == ["1", "no daughters formed", "22", "60"], table
model("bb5-p8 table", len(table) == 4, note="Table 1 holds exactly the values used below")
model("bb5-p8 arrest", INDEX["parental_drug"] > 10.0 * INDEX["parental"],
      note=f"the drug takes the parental mitotic index from {INDEX['parental']:.0f}% to {INDEX['parental_drug']:.0f}%")
model("bb5-p8 no-daughters", "no daughters formed" in PASSAGE["bb5-p8"]["figure"]["markup"],
      note="the arrested row scores no daughters, which is what q2's key rests on")
model("bb5-p8 dose", ANEU["deficient_drug"] > ANEU["deficient"] > ANEU["parental"],
      note="missegregation rises with loss of the checkpoint and again when the spindle is removed")
# model, against reality: mitosis in a cultured mammalian line takes about
# 30-90 minutes from nuclear envelope breakdown to anaphase, and an untreated
# asynchronous culture is 2-8% mitotic at any moment.
model("bb5-p8 reality/duration", 25.0 <= TIME["parental"] <= 90.0 and TIME["deficient"] >= 20.0,
      note=f"{TIME['parental']:.0f} min with the checkpoint, {TIME['deficient']:.0f} min without it")
model("bb5-p8 reality/index", all(2.0 <= INDEX[k] <= 8.0 for k in ("parental", "deficient")),
      note="untreated mitotic indices are what an asynchronous culture shows")
I = TIME["deficient"] > TIME["parental"]
II = ANEU["deficient"] > 0.0
III = INDEX["deficient_drug"] > 0.2 * INDEX["parental_drug"]
model("bb5-p8-q3 roman", (I, II, III) == (False, True, False),
      note=f"I={I} II={II} III={III}; key is 'II only' -> {QUESTION['bb5-p8-q3']['correct']}")
model("bb5-p8-q3 letter", QUESTION["bb5-p8-q3"]["choices"]["B"] == "II only")

# ---------------------------------------------------------------- p9
print()
print("P9  phototransduction in rods")
DARK = {"control": 40.0, "pde": 55.0, "analogue": 60.0, "kinase": 40.0}
RESPONSE = {"control": 8.0, "pde": 1.0, "analogue": 0.5, "kinase": 9.0}
RECOVERY = {"control": 0.3, "kinase": 2.5}
base, scale = svg_scale("bb5-p9", "0", [("30", 30.0), ("60", 60.0)])
heights, _ = svg_bars("bb5-p9")
decoded = [h / scale for h in heights]
model("bb5-p9 caption", "2 pixels per pA" in PASSAGE["bb5-p9"]["figure"]["caption"]
      and "ticked at 0, 30 and 60 pA" in PASSAGE["bb5-p9"]["figure"]["caption"],
      note=f"caption's claimed scale matches the {scale:.0f} px per unit the ticks imply")
for name, got in zip(["control", "pde", "analogue", "kinase"], decoded):
    check(f"bb5-p9 bar/{name}", DARK[name], got, tol=0.001,
          note="model: bar height decoded through the figure's own axis ticks")
# model: a flash can withdraw no more current than is flowing in the dark
for name in DARK:
    model(f"bb5-p9 bound {name}", RESPONSE[name] < DARK[name],
          note=f"response {RESPONSE[name]} pA against a dark current of {DARK[name]:.0f} pA")
model("bb5-p9 clamp", DARK["pde"] > DARK["control"] and RESPONSE["pde"] < 0.2 * RESPONSE["control"],
      note="inhibiting the phosphodiesterase raises the dark current and all but abolishes the response, as q2 requires")
model("bb5-p9 control", DARK["kinase"] == DARK["control"] and RESPONSE["kinase"] >= RESPONSE["control"],
      note="the kinase inhibitor leaves the dark current and the peak alone, which is the whole of q3")
model("bb5-p9 recovery", RECOVERY["kinase"] > 5.0 * RECOVERY["control"],
      note=f"recovery {RECOVERY['control']} s against {RECOVERY['kinase']} s with no shut-off")
# model, against reality: a mammalian rod's circulating dark current is about
# 15-70 pA, a dim-flash response a small fraction of it, and recovery from a
# dim flash is half complete within about a second.
model("bb5-p9 reality/current", all(15.0 <= v <= 70.0 for v in DARK.values()),
      note=f"dark currents {min(DARK.values()):.0f}-{max(DARK.values()):.0f} pA")
model("bb5-p9 reality/dim", RESPONSE["control"] < 0.5 * DARK["control"],
      note="the flash is dim: it withdraws a fifth of the dark current, not all of it")
model("bb5-p9 reality/recovery", 0.1 <= RECOVERY["control"] <= 1.0 and RECOVERY["kinase"] <= 10.0,
      note="recovery half-times are those of a rod rather than of a cone or of a dead cell")

# ---------------------------------------------------------------- p10
print()
print("P10  spirometry and gas transfer")
FVC = {1: 4.8, 2: 3.5, 3: 2.4}
FEV1 = {1: 3.9, 2: 1.5, 3: 2.0}
RATIO = {1: 0.81, 2: 0.43, 3: 0.83}
RV = {1: 1.7, 2: 4.1, 3: 1.0}
TLC = {1: 6.5, 2: 7.6, 3: 3.4}
TF = {1: 98.0, 2: 55.0, 3: 60.0}
table = rows("bb5-p10")
for n, row in zip([1, 2, 3], table):
    assert [float(row[1]), float(row[2]), float(row[3]), float(row[4]), float(row[5]), float(row[6])] == \
        [FVC[n], FEV1[n], RATIO[n], RV[n], TLC[n], TF[n]], row
model("bb5-p10 table", len(table) == 3, note="Table 1 holds exactly the values used below")
# model: the table's own identities. Total lung capacity is the sum of the
# residual volume and the vital capacity, and the ratio is the quotient.
for n in (1, 2, 3):
    check(f"bb5-p10 tlc/{n}", TLC[n], RV[n] + FVC[n], tol=0.001,
          note="model: total lung capacity is residual volume plus vital capacity")
    check(f"bb5-p10 ratio/{n}", RATIO[n], FEV1[n] / FVC[n], tol=0.01,
          note="model: the tabulated ratio is the quotient of the two volumes")
model("bb5-p10 obstructive", RATIO[2] < 0.70 and RV[2] / TLC[2] > 0.5 and TLC[2] > TLC[1],
      note=f"subject 2: ratio {RATIO[2]}, residual fraction {RV[2] / TLC[2]:.2f}, trapped gas")
model("bb5-p10 restrictive", TLC[3] < 0.7 * TLC[1] and RATIO[3] > 0.75 and RV[3] < RV[1],
      note=f"subject 3: capacity {TLC[3]} L with the ratio preserved at {RATIO[3]}")
TIDAL = {1: 500.0, 3: 400.0}
RATE = {1: 12.0, 3: 24.0}
DEAD = 150.0
alveolar = {n: RATE[n] * (TIDAL[n] - DEAD) / 1000.0 for n in TIDAL}
minute = {n: RATE[n] * TIDAL[n] / 1000.0 for n in TIDAL}
model("bb5-p10 prose", "500 mL twelve times a minute" in text("bb5-p10")
      and "400 mL twenty-four times a minute" in text("bb5-p10")
      and "about 150 mL in an adult" in text("bb5-p10"),
      note="the breathing pattern and dead space the arithmetic uses are the ones the prose states")
model("bb5-p10 dead", all(DEAD < TIDAL[n] for n in TIDAL),
      note="the dead space is smaller than either tidal volume, as it must be")
# model, against reality, and the sharpest check in this section: alveolar
# ventilation fixes arterial carbon dioxide, PCO2 = 0.863 x VCO2 / VA at a
# resting carbon dioxide output of about 200 mL/min. A healthy man must come
# out at 35-45 mmHg, and a breathless man with lung fibrosis must come out
# BELOW him, because such patients are hypocapnic, not hypercapnic. An earlier
# draft gave subject 3 a 250 mL breath at 24/min, which is arithmetically
# tidy and implies a PCO2 over 70 mmHg: no ambulatory patient of this kind.
VCO2 = 200.0
pco2 = {n: 0.863 * VCO2 / alveolar[n] for n in alveolar}
model("bb5-p10 reality/pco2-healthy", 35.0 <= pco2[1] <= 45.0,
      note=f"subject 1: alveolar {alveolar[1]:.1f} L/min implies PCO2 {pco2[1]:.0f} mmHg")
model("bb5-p10 reality/pco2-fibrosis", 20.0 <= pco2[3] <= 38.0 and pco2[3] < pco2[1],
      note=f"subject 3: alveolar {alveolar[3]:.1f} L/min implies PCO2 {pco2[3]:.0f} mmHg, hypocapnic as expected")
model("bb5-p10 reality/pattern", all(300.0 <= TIDAL[n] <= 700.0 for n in TIDAL)
      and all(8.0 <= RATE[n] <= 30.0 for n in RATE),
      note="both breathing patterns are ones a resting adult shows")
model("bb5-p10 reality/volumes", 4.0 <= FVC[1] <= 6.0 and 5.5 <= TLC[1] <= 7.5 and 1.2 <= RV[1] <= 2.4,
      note="the healthy man's volumes are those of an adult male of average height")
model("bb5-p10 reality/transfer", TF[1] >= 80.0 and all(0.0 < TF[n] <= 120.0 for n in TF),
      note="transfer factors are percentages of predicted, the healthy man near 100")
check("bb5-p10-q2", key("bb5-p10-q2"), alveolar[3], tol=0.01,
      note="key: subject 3's alveolar ventilation")
check("bb5-p10-q2/A", choice("bb5-p10-q2", "A"), RATE[3] * DEAD / 1000.0, tol=0.01,
      note="distractor: ventilation of the dead space itself")
check("bb5-p10-q2/B", choice("bb5-p10-q2", "B"), alveolar[1], tol=0.01,
      note="distractor: subject 1's alveolar ventilation")
check("bb5-p10-q2/D", choice("bb5-p10-q2", "D"), minute[3], tol=0.01,
      note="distractor: the volume moved at the mouth, before the dead space")
# model: the two figures q6's explanation quotes
check("bb5-p10-q6/frac3", 37.5, 100.0 * DEAD / TIDAL[3], tol=0.001,
      note="model: the dead-space share of subject 3's breath, quoted in the explanation")
check("bb5-p10-q6/frac1", 30.0, 100.0 * DEAD / TIDAL[1], tol=0.001,
      note="model: the dead-space share of subject 1's breath, quoted in the explanation")
model("bb5-p10-q6 key", minute[3] > minute[1] and alveolar[3] > alveolar[1]
      and DEAD / TIDAL[3] > DEAD / TIDAL[1],
      note="the key's three claims all hold: more at the mouth, more at the alveoli, a larger wasted share")

# ---------------------------------------------------------------- discretes
print()
print("Discretes")
DG_PHOS, DG_ATP = 13.8, -30.5
check("bb5-d10", key("bb5-d10"), DG_PHOS + DG_ATP, tol=0.01,
      note="key: the coupled reaction is the sum of the two written reactions")
check("bb5-d10/A", choice("bb5-d10", "A"), -(DG_PHOS - DG_ATP), tol=0.01,
      note="distractor: the two magnitudes added, as though both released energy")
check("bb5-d10/B", choice("bb5-d10", "B"), DG_ATP, tol=0.0,
      note="distractor: ATP hydrolysis alone")
check("bb5-d10/D", choice("bb5-d10", "D"), DG_PHOS, tol=0.0,
      note="distractor: the phosphorylation alone, uncoupled")
# model, against reality: the hexokinase reaction's standard free energy change
# is about -16.7 kJ/mol, and it must be negative or the enzyme would not run.
model("bb5-d10 reality", -25.0 <= DG_PHOS + DG_ATP <= -10.0,
      note=f"{DG_PHOS + DG_ATP:.1f} kJ/mol is the textbook value for the hexokinase step")

# ------------------------------------------------------------------------------
# Clash guard.
#
# Every numeral the passages introduce as a datum is declared below. The guard
# parses the numeric value out of every choice on that passage's questions and
# fails on any coincidence, because a figure a student can read straight out of
# a passage must not also be a choice: that makes the choice supportable from
# the text, and no other check in this repository compares the two.
#
# Two classes of digit in a choice are identifiers rather than quantities and
# are stripped before parsing: a label ("subject 2", "culture N", "Table 1")
# and the locant in a chemical name ("glucose 6-phosphate"). Counts of
# experimental items in a passage ("three forms", "four constructs") are not
# declared, for the same reason: no student answers a quantitative question
# with the number of dishes.
FIGURES = {
    # urea molarity, dilution, concentration refolded at, minutes, residual urea
    "bb5-p1": [6, 100, 20, 60, 0.1,
               62, 54, 49, 45, 30, 12, 92, 85, 40, 48, 32, 14, 50, 65],
    # mature length, seed length, substitutions, control variation, hours
    "bb5-p2": [22, 6, 8, 3, 5, 24,
               100, 70, 25, 98, 95, 97, 10],
    # copy-number agreement
    "bb5-p3": [15, 30, 40, 25, 35, 55, 63, 75, 85, 20, 0],
    # haematocrit, temperature, drug concentration, hours
    "bb5-p4": [0.20, 37, 0.5, 2,
               1.0, 1.9, 0.4, 5.0, 35, 7.8, 0.6, 0.2, 5.1, 28, 8.0, 2.2, 2.0, 5.2],
    # weight, intakes, nitrogen fraction, molar mass
    "bb5-p5": [20, 1.5, 0.7, 16, 60,
               25, 600, 3.8, 150, 1250, 18, 3.0, 55, 820, 9, 1.6, 30, 650, 8, 1.1],
    # doublets, beat frequencies, solids content, scale and ticks
    "bb5-p6": [9, 12, 11, 2, 8, 20, 3.0, 6.0, 0.2, 1.0, 1.5],
    # cells, multiplicities, minutes, burst sizes, thousand
    "bb5-p7": [2e7, 0.1, 5, 90, 120, 80, 30, 1000,
               1.5e8, 6.4e8, 3.9e7],
    # hours filmed
    "bb5-p8": [16, 45, 4, 1, 62, 28, 3, 18, 22, 30, 6, 60],
    # resting potential, dark currents, responses, recovery times, scale, ticks
    "bb5-p9": [40, 55, 60, 8, 1, 0.5, 9, 0.3, 2.5, 2, 30],
    # dead space, years smoked, tidal volumes and rates, spirometry
    "bb5-p10": [150, 40, 500, 12, 400, 24,
                4.8, 3.9, 0.81, 1.7, 6.5, 98, 3.5, 1.5, 0.43, 4.1, 7.6, 55,
                2.4, 2.0, 0.83, 1.0, 3.4, 60],
}

LABEL = re.compile(r"\b(?:subject|donor|culture|line|table|figure|compound|member|form|variant)\s+\d+",
                   re.I)
LOCANT = re.compile(r"\b(?:glucose|fructose|glycerol|mannose|galactose)\s+\d+-", re.I)


def choice_numbers(raw):
    """Every quantity in a choice, with scientific notation resolved."""
    cleaned = raw.replace("×", "x").replace("−", "-")
    for glyph, plain in zip("⁰¹²³⁴⁵⁶⁷⁸⁹⁻",
                            "0123456789-"):
        cleaned = cleaned.replace(glyph, plain)
    cleaned = LABEL.sub(" ", cleaned)
    cleaned = LOCANT.sub(" ", cleaned)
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


print()
clashes = 0
declared = 0
for pid, figures in FIGURES.items():
    questions = [q for q in DATA["questions"] if q.get("passageId") == pid]
    for figure in figures:
        declared += 1
        for question in questions:
            for letter, raw in question["choices"].items():
                for value in choice_numbers(raw):
                    if abs(value - figure) <= 1e-9 + 0.001 * abs(figure):
                        clashes += 1
                        print(f"  FAIL  {pid}: declared figure {figure} matches "
                              f"{question['id']} choice {letter} ({raw})")
                        BAD.append(f"{pid}-clash")
model("clash guard", clashes == 0,
      note=f"no passage datum coincides with a numeric choice on its own questions "
           f"({declared} figures checked against {sum(1 for q in DATA['questions'] if q['passageId'])} questions)")

# Passage length, measured rather than estimated.
print()
for pid, passage in PASSAGE.items():
    words = len(" ".join(passage["paragraphs"]).strip().split())
    model(f"{pid} length", 250 <= words <= 500 and len(passage["paragraphs"]) >= 3,
          note=f"{words} words in {len(passage['paragraphs'])} paragraphs")

print()
print(f"{COUNT - len(BAD)}/{COUNT} values verified")
if BAD:
    raise SystemExit("FAILED: " + ", ".join(sorted(set(BAD))))
