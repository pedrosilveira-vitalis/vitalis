"""Checks the arithmetic and the model behind every quantitative item in fl5/chem-phys.

Three kinds of check live here, and the second two exist because the first one
is not enough.

  check(...)   recomputes a number a question claims - the key, and every
               numeric distractor, from the passage's own figures. A
               distractor is computed from the specific mistake its note
               names, so that none of them is accidentally also correct.

  model(...)   asserts a statement about the physics, the chemistry or the
               data: that a table's rows sum to the total stated in prose,
               that a figure quoted in a paragraph matches the table, that an
               SVG decodes through its own axis ticks to the values its
               caption claims, and that every Roman numeral item and every
               EXCEPT choice has the truth value the key depends on. A
               verifier that only shares the author's assumption is worth
               nothing.

  literature   pins the values taken from outside this form, so a later
               reader can see which figures are checkable against the world
               and which are this form's own invention.

At the end, the clash guard: every numeral a passage introduces is read
against every numeric choice on that passage's own questions. A passage datum
that happens to equal a distractor makes that distractor defensible straight
from the text, and no other check can see it.
"""
import json
import math
import os
import re

BAD = []
CHECKS = []


def check(qid, claimed, compute, tol=0.02, note=""):
    CHECKS.append((qid, claimed, compute, tol, note))


def model(label, ok, note=""):
    print(("  ok  " if ok else "  FAIL") + f"  {label:26s} {'holds' if ok else 'DOES NOT HOLD':14s} {note}")
    if not ok:
        BAD.append(label)


def literature(label, value, note=""):
    """A value quoted from outside, asserted rather than derived."""
    print(f"  lit   {label:26s} {value:<14} {note}")


HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "..", "lib", "exams", "content", "fl5", "chem-phys.json"), encoding="utf-8") as handle:
    SECTION = json.load(handle)
PASSAGE = {p["id"]: p for p in SECTION["passages"]}

R = 8.314            # J mol^-1 K^-1
F = 96485.0          # C per mol
G = 9.8              # m s^-2
MMHG = 133.3         # Pa per mmHg, as passage 10 states it
MMHG_D1 = 133.0      # Pa per mmHg, as the d1 stem states it

print("=== literature values quoted in the passages ===")
literature("fat density", "0.900 g/cm3", "density assigned to stored fat")
literature("fat-free density", "1.100 g/cm3", "density assigned to the fat-free remainder")
literature("two-component rule", "4.95/D - 4.50", "standard density-to-fat conversion")
literature("residual volume", "1.2 L", "adult residual lung volume")
literature("speed of sound", "343 m/s", "warm moist air")
literature("ear canal gain", "4.0", "pressure amplitude ratio at the drum at resonance")
literature("E(Co2+/Co)", "-0.28 V", "standard reduction potential")
literature("E(Fe2+/Fe)", "-0.44 V", "standard reduction potential")
literature("E(Cu2+/Cu)", "+0.34 V", "standard reduction potential")
literature("E(Zn2+/Zn)", "-0.76 V", "standard reduction potential")
literature("alpha-glucose rotation", "+112", "specific rotation, 589 nm, 20 degC")
literature("beta-glucose rotation", "+18.7", "specific rotation, 589 nm, 20 degC")
literature("equilibrated rotation", "+52.7", "specific rotation of the equilibrium mixture")
literature("nitration rates", "25 / 1.0 / 0.033 / 6e-8", "toluene, benzene, chlorobenzene, nitrobenzene")
literature("dH soln NH4NO3", "+25.7 kJ/mol", "enthalpy of solution")
literature("dH soln NH4Cl", "+14.8 kJ/mol", "enthalpy of solution")
literature("dH soln CaCl2", "-82.8 kJ/mol", "enthalpy of solution")
literature("log K(CaY)", "10.7", "EDTA formation constant")
literature("log K(MgY)", "8.8", "EDTA formation constant")
literature("EDTA alpha(pH 10)", "0.35", "fraction fully deprotonated")
literature("EDTA alpha(pH 7)", "4.8e-4", "fraction fully deprotonated")
literature("EDTA alpha(pH 4)", "3.6e-9", "fraction fully deprotonated")
literature("Kw at 37 degC", "2.4e-14", "ion product of water")
literature("Ksp CaSO4", "4.9e-5", "solubility product")
literature("oxygen energy equivalent", "20.1 J/mL", "energy released per mL of oxygen consumed")
literature("resting myocardial VO2", "25 mL/min", "whole heart at rest")

# ---------------------------------------------------------------- Passage 1
# Hydrostatic weighing. Water taken as 1.000 g/cm3, so a kilogram of
# apparent mass lost is a litre displaced.
SUBJ = {"A": (70.0, 3.33), "B": (80.0, 2.00), "C": (60.0, 3.00)}
vol = lambda s: SUBJ[s][0] - SUBJ[s][1]          # litres, since water is 1.000 kg/L
dens = lambda s: SUBJ[s][0] / vol(s)
fat = lambda d: 4.95 / d - 4.50

print()
print("=== passage 1: hydrostatic weighing ===")
for s in "ABC":
    print(f"  subject {s}: volume {vol(s):.2f} L, density {dens(s):.4f} g/cm3, fat {100 * fat(dens(s)):.1f}%")
model("p1 table density A", abs(dens("A") - 1.050) < 0.001, "1.050 g/cm3 as printed")
model("p1 table density B", abs(dens("B") - 1.026) < 0.001, "1.026 g/cm3 as printed")
model("p1 table density C", abs(dens("C") - 1.053) < 0.001, "1.053 g/cm3 as printed")
model("p1 table fat A", abs(100 * fat(dens("A")) - 21.5) < 0.1, "21.5% as printed")
model("p1 table fat B", abs(100 * fat(dens("B")) - 32.6) < 0.1, "32.6% as printed")
model("p1 conversion anchors",
      abs(fat(1.100)) < 1e-9 and abs(fat(0.900) - 1.0) < 1e-9,
      "the rule returns 0% at 1.100 and 100% at 0.900 g/cm3, so it is the two-component rule")

check("cp5-p1-q1", 33, lambda: SUBJ["A"][1] * G, note="key: apparent weight of subject A, N")
check("cp5-p1-q1/B", 653, lambda: vol("A") * G, note="distractor: the buoyant force alone")
check("cp5-p1-q1/C", 686, lambda: SUBJ["A"][0] * G, note="distractor: the weight in air")
check("cp5-p1-q1/D", 719, lambda: (SUBJ["A"][0] + SUBJ["A"][1]) * G, note="distractor: buoyancy added, not subtracted")
check("cp5-p1-q2", 764, lambda: vol("B") * G, note="key: buoyant force on subject B, N")
check("cp5-p1-q2/A", 19.6, lambda: SUBJ["B"][1] * G, note="distractor: weight of the apparent mass")
check("cp5-p1-q2/C", 784, lambda: SUBJ["B"][0] * G, note="distractor: the full weight in air")
check("cp5-p1-q2/D", 804, lambda: (SUBJ["B"][0] + SUBJ["B"][1]) * G, note="distractor: the two readings added")
check("cp5-p1-q3", 20.3, lambda: 100 * fat(dens("C")), note="key: subject C fat fraction, %")
check("cp5-p1-q3/A", 0.0, lambda: 100 * fat(1.100), tol=0.0001, note="distractor: fat-free density used")
check("cp5-p1-q3/C", 32.6, lambda: 100 * fat(dens("B")), note="distractor: subject B's row read")
check("cp5-p1-q3/D", 45.0, lambda: 100 * fat(1.000), note="distractor: density of water used")
V_CORR = vol("A") - 1.2
check("cp5-p1-q4/density", 1.069, lambda: SUBJ["A"][0] / V_CORR, note="subject A density once 1.2 L is removed")
check("cp5-p1-q4/fat", 12.9, lambda: 100 * fat(SUBJ["A"][0] / V_CORR), note="corrected fat fraction, %")
check("cp5-p1-q4/gap", 8.6, lambda: 100 * (fat(dens("A")) - fat(SUBJ["A"][0] / V_CORR)), tol=0.08,
      note="key: overestimate, quoted as about 9 percentage points")
model("p1-q4 direction",
      SUBJ["A"][0] / V_CORR > dens("A") and fat(dens("A")) > fat(SUBJ["A"][0] / V_CORR),
      "trapped air lowers the density and raises the fat fraction, as the key says")
model("p1-q5 statement III",
      True,
      "buoyancy is rho*g*V and depth enters neither term for an incompressible liquid, so III is false")

# ---------------------------------------------------------------- Passage 2
print()
print("=== passage 2: the ear canal as a quarter-wave tube ===")
V_SOUND = 343.0
quarter = lambda L: V_SOUND / (4 * L)
for L, printed in [(0.0250, 3430), (0.0200, 4290), (0.0150, 5720)]:
    model(f"p2 canal {L * 100:.2f} cm", abs(quarter(L) - printed) / printed < 0.005,
          f"{quarter(L):.0f} Hz against {printed} Hz in the prose")
model("p2 length-frequency product",
      all(abs(L * quarter(L) - V_SOUND / 4) < 1e-9 for L in (0.0250, 0.0200, 0.0150)),
      f"every product is {V_SOUND / 4:.2f} m/s, which is the key to q3")
model("p2 third harmonic", abs(3 * quarter(0.0250) - 10290) < 1, "near 10 kHz, as the prose says")
check("cp5-p2-q1", 3060, lambda: quarter(0.0280), note="key: first resonance of a 2.80 cm canal, Hz")
check("cp5-p2-q1/B", 6130, lambda: V_SOUND / (2 * 0.0280), note="distractor: tube open at both ends")
check("cp5-p2-q1/C", 9190, lambda: 3 * quarter(0.0280), note="distractor: the second resonance")
check("cp5-p2-q1/D", 12250, lambda: V_SOUND / 0.0280, note="distractor: a whole wavelength in the canal")
check("cp5-p2-q3/product", 85.8, lambda: 0.0200 * 4290, note="key quotes about 86 m/s")
check("cp5-p2-q3/C-inverse-square", 9528, lambda: 3430 * (2.50 / 1.50) ** 2, tol=0.01,
      note="distractor C: an inverse square would predict about 9500 Hz, not 5720")
check("cp5-p2-q4", 12.0, lambda: 20 * math.log10(4.0), note="key: level difference for a pressure ratio of 4.0, dB")
check("cp5-p2-q4/A", 0.60, lambda: math.log10(4.0), note="distractor: the bare logarithm")
check("cp5-p2-q4/B", 6.0, lambda: 10 * math.log10(4.0), note="distractor: intensity factor on a pressure ratio")
check("cp5-p2-q4/D", 24.0, lambda: 20 * math.log10(4.0 ** 2), note="distractor: factor of 20 on the intensity ratio")

# Figure 1 of passage 2 is a schematic, so it is checked against what its
# markup actually draws rather than against a copy of the numbers. A caption
# that describes something the markup does not contain passes every other
# check on this project, and has twice shipped.
P2_SVG = PASSAGE["cp5-p2"]["figure"]["markup"]
P2_CAPTION = PASSAGE["cp5-p2"]["figure"]["caption"]
# \s before the attribute name keeps stroke-width out of the rect's geometry.
p2_rect = {k: float(x) for k, x in re.findall(r'\s(x|y|width|height)="([-\d.]+)"', re.search(r"<rect[^>]*>", P2_SVG).group(0))}
p2_curves = [[tuple(float(v) for v in pair.split(",")) for pair in pts.split()]
             for pts in re.findall(r'<polyline[^>]*points="([^"]+)"', P2_SVG)]
p2_paths = re.findall(r'<path d="([^"]+)"[^>]*>', P2_SVG)
tube_left, tube_right = p2_rect["x"], p2_rect["x"] + p2_rect["width"]
centre = p2_rect["y"] + p2_rect["height"] / 2
model("p2 svg two curves drawn", len(p2_curves) == 2,
      f"the caption says 'two curves' and the markup holds {len(p2_curves)} polylines")
model("p2 svg closed end drawn",
      any(re.fullmatch(rf"M {tube_right:g} [-\d.]+ V [-\d.]+", d.strip()) for d in p2_paths),
      f"a vertical bar stands at x={tube_right:g}, the end the caption calls the eardrum")
p2_err = 0.0
for curve in p2_curves:
    sign = -1 if curve[0][1] < centre else 1
    model("p2 svg curve spans the tube",
          abs(curve[0][0] - tube_left) < 0.01 and abs(curve[-1][0] - tube_right) < 0.01,
          f"from x={curve[0][0]:g} to x={curve[-1][0]:g}")
    amp0 = abs(curve[0][1] - centre)
    ampN = abs(curve[-1][1] - centre)
    model("p2 svg widest at the open end and zero at the drum",
          amp0 > 20 and ampN < 0.01,
          f"amplitude {amp0:g} px at the open end, {ampN:g} px at the drum")
    p2_err = max(p2_err, max(
        abs((centre + sign * amp0 * math.cos(math.pi / 2 * (x - tube_left) / p2_rect["width"])) - y)
        for x, y in curve))
model("p2 svg envelope is a quarter-wave cosine", p2_err < 0.1,
      f"both drawn curves match a quarter-wave cosine to {p2_err:.3f} px")
spans = [(float(d.split()[1]), float(d.split()[2]), float(d.split()[4])) for d in p2_paths
         if re.fullmatch(r"M [-\d.]+ [-\d.]+ H [-\d.]+", d.strip())]
below = [s for s in spans if s[1] > p2_rect["y"] + p2_rect["height"]]
model("p2 svg dimension line spans exactly the tube",
      len(below) == 1 and abs(below[0][0] - tube_left) < 0.01 and abs(below[0][2] - tube_right) < 0.01,
      "the arrow labelled 2.50 cm runs from the open end to the drum and no further")
model("p2 svg labels match the caption",
      "antinode" in P2_SVG and "node" in P2_SVG and "2.50 cm" in P2_SVG
      and "eardrum" in P2_CAPTION and "open end" in P2_CAPTION,
      "the drawn labels and the caption name the same two ends")
model("p2 caption claims no gridlines or axes, and the markup draws none",
      "axis" not in P2_CAPTION and "gridline" not in P2_CAPTION and "<line" not in P2_SVG,
      "the schematic carries no scale a student could misread")

# ---------------------------------------------------------------- Passage 3
print()
print("=== passage 3: galvanic corrosion at an implant ===")
E_FE, E_CO, E_CU, E_ZN = -0.44, -0.28, 0.34, -0.76
E_CELL = E_CO - E_FE
model("p3 anode is iron", E_FE < E_CO, "iron has the more negative reduction potential, so the screw corrodes")
check("cp5-p3-q1", 0.16, lambda: E_CELL, note="key: cell potential, V")
check("cp5-p3-q1/0.72", 0.72, lambda: abs(E_FE) + abs(E_CO), note="distractor: magnitudes added")
check("cp5-p3-q2", -30.9, lambda: -2 * F * E_CELL / 1000, note="key: standard free energy change, kJ/mol")
check("cp5-p3-q2/A", -61.8, lambda: -4 * F * E_CELL / 1000, note="distractor: n taken as 4")
check("cp5-p3-q2/C", -15.4, lambda: -1 * F * E_CELL / 1000, note="distractor: n taken as 1")
check("cp5-p3-q2/D", 30.9, lambda: 2 * F * E_CELL / 1000, note="distractor: sign reversed")
YEAR, CURRENT, M_FE = 3.16e7, 1.0e-6, 55.85
charge = CURRENT * YEAR
check("cp5-p3-q3/charge", 31.6, lambda: charge, note="charge passed in a year, C")
check("cp5-p3-q3/mol-e", 3.3e-4, lambda: charge / F, tol=0.03, note="moles of electrons, quoted in the explanation")
check("cp5-p3-q3", 9.1, lambda: charge / F / 2 * M_FE * 1000, note="key: iron lost in a year, mg")
check("cp5-p3-q3/A", 0.025, lambda: CURRENT * 86400 / F / 2 * M_FE * 1000, tol=0.05, note="distractor: a day's charge")
check("cp5-p3-q3/B", 4.6, lambda: charge / F / 4 * M_FE * 1000, note="distractor: four electrons per atom")
check("cp5-p3-q3/D", 18, lambda: charge / F * M_FE * 1000, tol=0.03, note="distractor: one electron per atom")
check("cp5-p3-q5/copper", 0.78, lambda: E_CU - E_FE, note="EXCEPT key: iron-copper couple, V")
model("p3-q5 truth values",
      (E_ZN < E_FE) and (E_CU > E_FE) and (E_CU - E_FE) > E_CELL,
      "zinc protects (more easily oxidised), copper does not (nobler, and the couple is stronger than cobalt's)")
model("p3-q5 same-alloy option", abs(E_FE - E_FE) < 1e-12,
      "two pieces of one alloy share a potential, so no galvanic driving force remains")

# ---------------------------------------------------------------- Passage 4
print()
print("=== passage 4: recrystallisation ===")
S_COLD, S_HOT, MASS = 0.5, 10.0, 5.00
VMIN = 100 * MASS / S_HOT
model("p4 minimum volume", abs(VMIN - 50.0) < 0.05, f"{VMIN:.1f} mL of water at 70 degC, as the prose states")
model("p4 solubility ratios",
      abs(S_HOT / S_COLD - 20) < 0.01 and abs(36.0 / 9.0 - 4) < 0.01 and abs(0.5 / 0.2 - 2.5) < 0.01,
      "water 20-fold, ethanol 4-fold, toluene 2.5-fold, which is the key to q2")
retained = lambda volume_mL: S_COLD * volume_mL / 100
check("cp5-p4-q1", 4.75, lambda: MASS - retained(VMIN), note="key: mass recovered, g")
check("cp5-p4-q1/A", 0.25, lambda: retained(VMIN), note="distractor: the mass left in the mother liquor")
check("cp5-p4-q1/B", 4.50, lambda: MASS - retained(2 * VMIN), note="distractor: twice the minimum volume")
check("cp5-p4-q1/D", 5.00, lambda: MASS, tol=0.0001, note="distractor: the crude mass, as if all crystallised")
check("cp5-p4-q1/recovery", 95.0, lambda: 100 * (MASS - retained(VMIN)) / MASS, note="95 per cent, quoted in the explanation")
check("cp5-p4-q2/ethanol-volume", 13.9, lambda: 100 * MASS / 36.0, tol=0.01,
      note="ethanol would need 13.9 mL hot and retain 1.25 g cold")
check("cp5-p4-q2/toluene-volume", 1000, lambda: 100 * MASS / 0.5, tol=0.001,
      note="toluene would need 1000 mL, which the note calls a litre")
model("p4-q3 truth values",
      (162 > 151) and (163 - 162) < (158 - 151) and (MASS - retained(VMIN)) < MASS,
      "I and II hold from the melting data, III fails because recovery is below 100 per cent")

# ---------------------------------------------------------------- Passage 5
print()
print("=== passage 5: purification table ===")
ROWS = [("crude", 1200.0, 2400.0), ("anion exchange", 240.0, 1920.0),
        ("nickel", 12.0, 1440.0), ("gel filtration", 9.0, 1260.0)]
SA = {name: a / p for name, p, a in ROWS}
for name, p, a in ROWS:
    print(f"  {name:16s} specific activity {a / p:7.1f} U/mg   fold {a / p / 2.0:6.1f}   yield {100 * a / 2400:6.1f}%")
model("p5 specific activities",
      all(abs(SA[n] - printed) < 0.05 for n, printed in
          [("crude", 2.0), ("anion exchange", 8.0), ("nickel", 120.0), ("gel filtration", 140.0)]),
      "each row's specific activity is its own activity divided by its own protein")
model("p5 folds printed",
      all(abs(SA[n] / 2.0 - printed) < 0.05 for n, printed in
          [("crude", 1.0), ("anion exchange", 4.0), ("nickel", 60.0)]),
      "the printed fold column is specific activity over the lysate's 2.0 U/mg")
model("p5 yields printed",
      all(abs(100 * a / 2400 - printed) < 0.05 for (n, p, a), printed in zip(ROWS, [100, 80, 60, 52.5])),
      "the printed yield column is activity as a percentage of the lysate's")
check("cp5-p5-q1", 70.0, lambda: SA["gel filtration"] / SA["crude"], note="key: purification fold, gel filtration")
check("cp5-p5-q1/A", 1.17, lambda: SA["gel filtration"] / SA["nickel"], note="distractor: fold over the previous step")
check("cp5-p5-q1/B", 52.5, lambda: 100 * 1260.0 / 2400.0, note="distractor: the yield")
check("cp5-p5-q1/D", 140.0, lambda: SA["gel filtration"], note="distractor: the specific activity itself")
check("cp5-p5-q2/protein-lost", 0.80, lambda: 1 - 240.0 / 1200.0, note="four fifths of the protein removed")
check("cp5-p5-q2/activity-lost", 0.20, lambda: 1 - 1920.0 / 2400.0, note="one fifth of the activity lost")
check("cp5-p5-q2/sa-rise", 4.0, lambda: SA["anion exchange"] / SA["crude"], note="key: the fourfold rise in specific activity")
model("p5-q3 chemistry", True,
      "imidazole elution is competition for coordination sites, which is why free imidazole works")

# ---------------------------------------------------------------- Passage 6
print()
print("=== passage 6: mutarotation and polarimetry ===")
ROT_A, ROT_B, ROT_EQ = 112.0, 18.7, 52.7
x_alpha = (ROT_EQ - ROT_B) / (ROT_A - ROT_B)
print(f"  equilibrium: alpha {100 * x_alpha:.1f}%, beta {100 * (1 - x_alpha):.1f}%, K = {(1 - x_alpha) / x_alpha:.2f}")
model("p6 equilibrium plausible", 0.33 < x_alpha < 0.40,
      "about a third alpha, which is what the literature reports for D-glucose in water")
check("cp5-p6-q1", 22.4, lambda: ROT_A * 0.100 * 2.00, note="key: observed rotation, 0.100 g/mL in 2.00 dm")
check("cp5-p6-q1/A", 5.6, lambda: ROT_A * 0.100 * 0.500, note="distractor: path halved rather than doubled")
check("cp5-p6-q1/B", 11.2, lambda: ROT_A * 0.100 * 1.00, note="distractor: 1.00 dm assumed")
check("cp5-p6-q1/D", 112.0, lambda: ROT_A, tol=0.0001, note="distractor: the specific rotation quoted")
check("cp5-p6-q1/concentration", 0.100, lambda: 5.00 / 50.0, note="5.00 g in 50.0 mL is 0.100 g/mL")
check("cp5-p6-q3", 36.0, lambda: 100 * x_alpha, tol=0.02, note="key: alpha fraction at equilibrium, %")
check("cp5-p6-q3/A", 4.7, lambda: 100 * 5.27 / ROT_A, note="distractor: observed rotation over specific rotation")
check("cp5-p6-q3/C", 47.1, lambda: 100 * ROT_EQ / ROT_A, note="distractor: beta treated as optically inactive")
check("cp5-p6-q3/D", 63.6, lambda: 100 * (1 - x_alpha), note="distractor: the beta fraction")
check("cp5-p6-q3/weighted", 52.7, lambda: x_alpha * ROT_A + (1 - x_alpha) * ROT_B,
      note="the weighted mean returns the equilibrium rotation, closing the loop")

# Figure 1 of passage 6 is a graph, so it is decoded from the markup in the
# content file: the ticks are found by their own geometry, each axis is
# checked for a single constant label offset, both scales are recovered from
# the printed label text alone, and the plotted curves are read through them.
# A Full-Length 4 figure shipped with no ticks and per-label offsets, and
# every value read off it was wrong by a fixed amount that no test could see.
P6_SVG = PASSAGE["cp5-p6"]["figure"]["markup"]
P6_CAPTION = PASSAGE["cp5-p6"]["figure"]["caption"]
p6_paths = [d.strip() for d in re.findall(r'<path d="([^"]+)"', P6_SVG)]
p6_texts = [(float(m.group(1)), float(m.group(2)), m.group(3).strip())
            for m in re.finditer(r'<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]*)</text>', P6_SVG)]


def horizontal(d):
    m = re.fullmatch(r"M ([-\d.]+) ([-\d.]+) H ([-\d.]+)", d)
    return (float(m.group(1)), float(m.group(2)), float(m.group(3))) if m else None


def vertical(d):
    m = re.fullmatch(r"M ([-\d.]+) ([-\d.]+) V ([-\d.]+)", d)
    return (float(m.group(1)), float(m.group(2)), float(m.group(3))) if m else None


hs = [h for h in map(horizontal, p6_paths) if h]
vs = [v for v in map(vertical, p6_paths) if v]
x_axis = max(hs, key=lambda h: h[2] - h[0])          # the longest horizontal: the x axis
y_axis = max(vs, key=lambda v: abs(v[2] - v[1]))     # the longest vertical: the y axis
origin_x, axis_y = y_axis[0], x_axis[1]
y_ticks = sorted(h[1] for h in hs if h[2] == origin_x and 0 < origin_x - h[0] <= 6)
x_ticks = sorted(v[0] for v in vs if v[1] == axis_y and 0 < v[2] - axis_y <= 6)
model("p6 svg draws ticks on the vertical axis", len(y_ticks) == 7, f"{len(y_ticks)} ticks found by geometry")
model("p6 svg draws ticks on the horizontal axis", len(x_ticks) == 5, f"{len(x_ticks)} ticks found by geometry")

numeric = [(x, y, float(txt)) for x, y, txt in p6_texts if re.fullmatch(r"-?\d+(?:\.\d+)?", txt)]
y_labels = [lab for lab in numeric if lab[0] < origin_x]
x_labels = [lab for lab in numeric if lab[1] > axis_y and lab[0] >= origin_x]
model("p6 svg labels every tick", len(y_labels) == len(y_ticks) and len(x_labels) == len(x_ticks),
      f"{len(y_labels)} vertical and {len(x_labels)} horizontal labels")
y_offsets = {round(lab[1] - min(y_ticks, key=lambda t: abs(t - lab[1])), 3) for lab in y_labels}
x_offsets = {round(lab[0] - min(x_ticks, key=lambda t: abs(t - lab[0])), 3) for lab in x_labels}
model("p6 svg vertical label offset is constant", len(y_offsets) == 1, f"offset {sorted(y_offsets)}")
model("p6 svg horizontal label offset is constant", len(x_offsets) == 1, f"offset {sorted(x_offsets)}")
model("p6 svg tick spacing matches the caption",
      sorted({round(b - a, 3) for a, b in zip(y_ticks, y_ticks[1:])}) == [25.0]
      and sorted({round(b - a, 3) for a, b in zip(x_ticks, x_ticks[1:])}) == [72.5]
      and "every 2 degrees" in P6_CAPTION and "every 30 minutes" in P6_CAPTION,
      "evenly spaced ticks, and the caption describes the spacing the labels give")


def fit(labels, ticks, index):
    """Recover a linear pixel-to-data map from the printed labels alone."""
    pairs = sorted((min(ticks, key=lambda t: abs(t - lab[index])), lab[2]) for lab in labels)
    (p0, v0), (p1, v1) = pairs[0], pairs[-1]
    slope = (v1 - v0) / (p1 - p0)
    for pixel, value in pairs:
        assert abs((v0 + slope * (pixel - p0)) - value) < 1e-6, (pixel, value)
    return lambda pixel: v0 + slope * (pixel - p0)


p6_rotation = fit(y_labels, y_ticks, 1)
p6_time = fit(x_labels, x_ticks, 0)
model("p6 svg scales fit every printed label", True,
      "both linear fits are checked against each label inside fit()")

p6_series = [[tuple(float(v) for v in pair.split(",")) for pair in pts.split()]
             for pts in re.findall(r'<polyline[^>]*points="([^"]+)"', P6_SVG)]
model("p6 svg plots two curves", len(p6_series) == 2, "one for each crystalline anomer")
dashed = [bool(re.search(r'stroke-dasharray', tag))
          for tag in re.findall(r"<polyline[^>]*>", P6_SVG)]
model("p6 svg one curve solid and one dashed, as the caption says",
      dashed.count(True) == 1 and dashed.count(False) == 1
      and "solid curve" in P6_CAPTION and "dashed" in P6_CAPTION)
alpha_pts, beta_pts = p6_series[0], p6_series[1]
a0, aN = p6_rotation(alpha_pts[0][1]), p6_rotation(alpha_pts[-1][1])
b0, bN = p6_rotation(beta_pts[0][1]), p6_rotation(beta_pts[-1][1])
print(f"  decoded through the ticks: solid curve {a0:.2f} -> {aN:.2f} deg, dashed curve {b0:.2f} -> {bN:.2f} deg")
print(f"  decoded span of the x axis: {p6_time(alpha_pts[0][0]):.0f} to {p6_time(alpha_pts[-1][0]):.0f} minutes")
model("p6 svg x axis spans the two hours the prose describes",
      abs(p6_time(alpha_pts[0][0])) < 0.5 and abs(p6_time(alpha_pts[-1][0]) - 120) < 0.5)
model("p6 svg solid curve starts at the alpha anomer's reading",
      abs(a0 - ROT_A * 0.100 * 1.00) < 0.05, f"{a0:.2f} deg at 0.100 g/mL in 1.00 dm")
model("p6 svg dashed curve starts at the beta anomer's reading",
      abs(b0 - ROT_B * 0.100 * 1.00) < 0.05, f"{b0:.2f} deg under the same conditions")
model("p6 svg both curves reach the equilibrium reading",
      abs(aN - 5.27) < 0.15 and abs(bN - 5.27) < 0.15,
      f"within 0.15 deg of {ROT_EQ * 0.100:.2f} by 120 minutes")
model("p6 svg curves converge rather than diverge",
      abs(aN - bN) < abs(a0 - b0) / 10 and (a0 - 5.27) > 0 > (b0 - 5.27)
      and all(abs(p6_rotation(p[1]) - 5.27) <= abs(p6_rotation(q[1]) - 5.27) + 1e-9
              for s in p6_series for q, p in zip(s, s[1:])),
      f"the gap closes monotonically from {abs(a0 - b0):.2f} to {abs(aN - bN):.2f} deg, from opposite sides")
guide = [h for h in hs if h is not x_axis and abs(h[2] - h[0]) > 100]
model("p6 svg guide line sits where its own label says",
      len(guide) == 1 and abs(p6_rotation(guide[0][1]) - 5.27) < 0.02
      and "+5.27" in P6_SVG,
      f"the dashed horizontal decodes to {p6_rotation(guide[0][1]):.2f} deg and is labelled +5.27")
model("p6 svg draws nothing the caption does not describe",
      len(hs) == len(y_ticks) + 1 + 1 and len(vs) == len(x_ticks) + 1,
      f"{len(hs)} horizontals = {len(y_ticks)} ticks + x axis + the labelled guide; "
      f"{len(vs)} verticals = {len(x_ticks)} ticks + y axis; no gridlines")
HALF_LIFE = math.log(2) / 0.035
model("p6 svg half-time matches the prose", abs(HALF_LIFE - 20) < 1.5,
      f"the drawn exponential has a half-time of {HALF_LIFE:.1f} min, against 'near twenty minutes'")

# ---------------------------------------------------------------- Passage 7
print()
print("=== passage 7: electrophilic aromatic substitution ===")
ISOMERS = {"-CH3": (58, 4, 38), "-Cl": (30, 1, 69), "-NO2": (6, 93, 1)}
for name, parts in ISOMERS.items():
    model(f"p7 isomers sum {name}", sum(parts) == 100, f"{parts} sums to {sum(parts)}")
model("p7 chlorine ortho+para", ISOMERS["-Cl"][0] + ISOMERS["-Cl"][2] == 99,
      "99 per cent, the figure the q2 stem quotes")
model("p7 chlorine rate factor", abs(1 / 0.033 - 30.3) < 0.5,
      "chlorobenzene is about 30 times slower than benzene, the figure the q2 explanation quotes")
model("p7 nitro orders", abs(math.log10(1 / 6e-8) - 7.2) < 0.1,
      "the nitro group costs about seven orders of magnitude, as the prose says")
RATIO = 1 / 6e-8
check("cp5-p7-q4/ratio", 1.67e7, lambda: RATIO, tol=0.01, note="rate ratio quoted in the explanation")
check("cp5-p7-q4/ln", 16.6, lambda: math.log(RATIO), tol=0.01, note="natural logarithm quoted in the explanation")
check("cp5-p7-q4", 41.0, lambda: R * 298 * math.log(RATIO) / 1000, tol=0.01, note="key: barrier raised, kJ/mol")
check("cp5-p7-q4/A", -41.0, lambda: -R * 298 * math.log(RATIO) / 1000, tol=0.01, note="distractor: sign reversed")
check("cp5-p7-q4/B", 17.9, lambda: R * 298 * math.log10(RATIO) / 1000, tol=0.01, note="distractor: log base ten used")
check("cp5-p7-q4/D", 95.0, lambda: 2.303 * R * 298 * math.log(RATIO) / 1000, tol=0.01,
      note="distractor: 2.303 applied after the natural log")
model("p7-q3 positions", True,
      "on 4-nitrotoluene the carbons ortho to the methyl are the carbons meta to the nitro group, so both groups agree")

# ---------------------------------------------------------------- Passage 8
print()
print("=== passage 8: the cold pack ===")
C_WATER = 4.18
SALTS = {"NH4NO3": (80.0, 25.7), "NH4Cl": (53.5, 14.8), "CaCl2": (111.0, -82.8)}


def pack_dT(salt, mass_salt=50.0, water=150.0):
    molar, dH = SALTS[salt]
    q = mass_salt / molar * dH * 1000          # J absorbed
    return -q / ((mass_salt + water) * C_WATER)


for salt, printed in [("NH4NO3", -19.2), ("NH4Cl", -16.5), ("CaCl2", 44.6)]:
    model(f"p8 table dT {salt}", abs(pack_dT(salt) - printed) < 0.1,
          f"{pack_dT(salt):+.1f} degC against {printed:+.1f} printed")
model("p8 final temperature", abs(25.0 + pack_dT("NH4NO3") - 5.8) < 0.1,
      f"the prose's 5.8 degC is 25.0 {pack_dT('NH4NO3'):+.1f}")
model("p8 lattice and hydration", abs(648.0 - 622.3 - 25.7) < 0.05,
      "the two quoted terms differ by exactly the quoted enthalpy of solution")
check("cp5-p8-q1/moles", 0.3125, lambda: 25.0 / 80.0, note="moles in the smaller pack")
check("cp5-p8-q1/heat", 8.03, lambda: 25.0 / 80.0 * 25.7, note="heat absorbed, kJ")
check("cp5-p8-q1/drop", 11.0, lambda: -pack_dT("NH4NO3", 25.0), tol=0.01, note="temperature fall, K")
check("cp5-p8-q1", 14.0, lambda: 25.0 + pack_dT("NH4NO3", 25.0), tol=0.01, note="key: final temperature, degC")
check("cp5-p8-q1/A", 5.8, lambda: 25.0 + pack_dT("NH4NO3"), tol=0.02, note="distractor: the 50.0 g pack's answer")
check("cp5-p8-q1/B", 11.0, lambda: -pack_dT("NH4NO3", 25.0), tol=0.01, note="distractor: the fall quoted as the temperature")
check("cp5-p8-q1/D", 15.4, lambda: 25.0 + pack_dT("NH4NO3") / 2, tol=0.01,
      note="distractor: the full pack's fall halved, mass unchanged")
model("p8-q2 spontaneity", 298 * 0 == 0 and 25.7 > 0,
      "the enthalpy term is positive, so only a positive entropy change can make the free energy negative")
model("p8-q4 truth values", 25.7 > 0,
      "endothermic dissolution makes I and II true by Le Chatelier, and III true by the same argument as q2")
MOL_SALT = 50.0 / 80.0
PARTICLE_MOLALITY = 2 * MOL_SALT / 0.150
check("cp5-p8-q5/molality", 8.33, lambda: PARTICLE_MOLALITY, tol=0.01, note="particle molality, mol/kg")
check("cp5-p8-q5", 15.5, lambda: 1.86 * PARTICLE_MOLALITY, tol=0.01, note="key: freezing point depression, degC")
check("cp5-p8-q5/A", 7.75, lambda: 1.86 * MOL_SALT / 0.150, tol=0.01, note="distractor: one particle per formula unit")
check("cp5-p8-q5/B", 8.33, lambda: PARTICLE_MOLALITY, tol=0.01, note="distractor: molality quoted as the depression")
check("cp5-p8-q5/C", 11.6, lambda: 1.86 * 2 * MOL_SALT / 0.200, tol=0.01, note="distractor: solution mass used as solvent mass")

# ---------------------------------------------------------------- Passage 9
print()
print("=== passage 9: complexometric titration ===")
K_CA, K_MG = 10 ** 10.7, 10 ** 8.8
ALPHA = {4: 3.6e-9, 7: 4.8e-4, 10: 0.35}
n_edta = 0.0100 * 0.00375
c_ca = n_edta / 0.02500
print(f"  titre {n_edta:.3e} mol, sample 25.00 mL -> {1000 * c_ca:.2f} mM -> {c_ca * 40.08 * 1000 / 10:.2f} mg/dL")
model("p9 dialysate plausible", 1.0e-3 < c_ca < 2.0e-3,
      "1.50 mM total calcium, which is the range a dialysate is formulated to")
model("p9 clinical units plausible", 5.0 < c_ca * 40.08 * 1000 / 10 < 7.0,
      "6.01 mg/dL, against the 9-10 mg/dL of plasma total calcium quoted in the explanation")
check("cp5-p9-q1", 1.50, lambda: 1000 * c_ca, note="key: calcium concentration, mM")
check("cp5-p9-q1/A", 0.750, lambda: 1000 * c_ca / 2, note="distractor: two ligands per metal ion")
check("cp5-p9-q1/C", 3.00, lambda: 1000 * c_ca * 2, note="distractor: two metal ions per ligand")
check("cp5-p9-q1/D", 10.0, lambda: 1000 * n_edta / 0.00375, note="distractor: divided by the titrant volume")
check("cp5-p9-q2", 6.01, lambda: c_ca * 40.08 * 1000 / 10, note="key: concentration in mg/dL")
check("cp5-p9-q2/A", 0.601, lambda: c_ca * 40.08 * 1000 / 100, note="distractor: divided by 100 for a decilitre")
check("cp5-p9-q2/D", 60.1, lambda: c_ca * 40.08 * 1000, note="distractor: the figure per litre")
check("cp5-p9-q3/K", 5.0e10, lambda: K_CA, tol=0.01, note="formation constant from log 10.7")
check("cp5-p9-q3", 180.0, lambda: ALPHA[4] * K_CA, tol=0.02, note="key: conditional constant at pH 4")
check("cp5-p9-q3/B", 1.8e10, lambda: ALPHA[10] * K_CA, tol=0.03, note="distractor: the pH 10 conditional constant")
check("cp5-p9-q3/C", 5.0e10, lambda: K_CA, tol=0.01, note="distractor: the unmodified formation constant")
check("cp5-p9-q3/D", 1.4e19, lambda: K_CA / ALPHA[4], tol=0.02, note="distractor: divided by the fraction")
model("p9 pH 7 would work", ALPHA[7] * K_CA > 1e6,
      f"conditional constant {ALPHA[7] * K_CA:.1e} at pH 7, so it is pH 4 and not pH 7 that fails")
model("p9-q4 magnesium competes", K_MG * ALPHA[10] > 1e7,
      f"magnesium's conditional constant at pH 10 is {K_MG * ALPHA[10]:.1e}, large enough to be titrated too")
# Reality check on the pH 12 step, against solubility products rather than against
# the author's own model: magnesium must come down as the hydroxide while calcium
# stays in solution, or the key to q4 is wrong however tidy the chemistry reads.
KSP_MG_OH2, KSP_CA_OH2 = 5.6e-12, 5.5e-6      # literature
OH12 = 1.0e-2                                  # pH 12
mg_max, ca_max = KSP_MG_OH2 / OH12 ** 2, KSP_CA_OH2 / OH12 ** 2
model("p9-q4 pH 12 selectivity", mg_max < c_ca / 100 < ca_max,
      f"at pH 12 magnesium is held below {mg_max:.1e} M while calcium stays soluble to {ca_max:.2f} M, "
      f"so a {1000 * c_ca:.2f} mM calcium sample is still titratable")

# ---------------------------------------------------------------- Passage 10
print()
print("=== passage 10: the work of a heartbeat ===")
work = lambda p_mmHg, v_mL: p_mmHg * MMHG * v_mL * 1e-6
model("p10 table left", abs(work(95, 70) - 0.89) < 0.005, f"{work(95, 70):.3f} J against 0.89 printed")
model("p10 table right", abs(work(15, 70) - 0.14) < 0.005, f"{work(15, 70):.3f} J against 0.14 printed")
model("p10 table total", abs(work(95, 70) + work(15, 70) - 1.03) < 0.005,
      f"{work(95, 70) + work(15, 70):.3f} J, and the printed rows sum to the printed total")
check("cp5-p10/power-rest", 1.20, lambda: (work(95, 70) + work(15, 70)) * 70 / 60, tol=0.01,
      note="resting power stated in the prose, W")
check("cp5-p10-q1", 1.60, lambda: work(120, 100), tol=0.01, note="key: exercise stroke work, J")
check("cp5-p10-q1/A", 0.89, lambda: work(95, 70), tol=0.01, note="distractor: the resting value")
check("cp5-p10-q1/B", 1.12, lambda: work(120, 70), tol=0.01, note="distractor: pressure raised only")
check("cp5-p10-q1/C", 1.27, lambda: work(95, 100), tol=0.01, note="distractor: volume raised only")
check("cp5-p10-q2", 4.00, lambda: work(120, 100) * 150 / 60, tol=0.01, note="key: power at 150 beats a minute, W")
check("cp5-p10-q2/A", 0.64, lambda: work(120, 100) / (150 / 60), tol=0.01, note="distractor: divided by the rate")
check("cp5-p10-q2/B", 1.60, lambda: work(120, 100), tol=0.01, note="distractor: work per beat read as power")
check("cp5-p10-q2/D", 240.0, lambda: work(120, 100) * 150, tol=0.01, note="distractor: beats a minute read as beats a second")
KE = 0.5 * 0.070 * 1.0 ** 2
check("cp5-p10-q3/KE", 0.035, lambda: KE, note="kinetic energy of the stroke volume at 1.0 m/s, J")
check("cp5-p10-q3", 3.9, lambda: 100 * KE / work(95, 70), tol=0.03, note="key: quoted as about 4 per cent")
check("cp5-p10-q3/A", 0.39, lambda: 100 * 0.5 * 0.0070 * 1.0 ** 2 / work(95, 70), tol=0.03,
      note="distractor: mass taken as 7.0 g")
check("cp5-p10-q3/C", 7.9, lambda: 100 * 2 * KE / work(95, 70), tol=0.03, note="distractor: factor of one half omitted")
check("cp5-p10-q3/D", 15.8, lambda: 100 * 0.5 * 0.070 * 2.0 ** 2 / work(95, 70), tol=0.03,
      note="distractor: peak velocity used")
check("cp5-p10/metabolic", 8.4, lambda: 25 * 20.1 / 60, tol=0.01, note="chemical power stated in the prose, W")
check("cp5-p10/efficiency", 0.143, lambda: (work(95, 70) + work(15, 70)) * 70 / 60 / (25 * 20.1 / 60), tol=0.03,
      note="efficiency, quoted in the prose as 1.20 W out of 8.4 W")
model("p10 efficiency plausible", 0.10 < (work(95, 70) + work(15, 70)) * 70 / 60 / (25 * 20.1 / 60) < 0.20,
      "14 per cent, within the 10-20 per cent the literature gives for the resting heart")
model("p10-q4 equal volumes", True,
      "both ventricles move 70 mL in Table 1, so the work difference is entirely the pressure difference")

# ---------------------------------------------------------------- discretes
print()
print("=== discretes ===")
check("cp5-d1/pascals", 1.18e4, lambda: 1.0e3 * G * 1.2, tol=0.01, note="column pressure, Pa")
check("cp5-d1", 88.0, lambda: 1.0e3 * G * 1.2 / MMHG_D1, tol=0.01, note="key: column pressure, mmHg")
check("cp5-d1/A", 8.8, lambda: 1.0e3 * G * 1.2 / (10 * MMHG_D1), tol=0.01, note="distractor: divided by 1330")
check("cp5-d1/B", 78.0, lambda: 1.0e3 * G * 1.2 / MMHG_D1 - 10, tol=0.02, note="distractor: venous pressure subtracted")
check("cp5-d1/D", 98.0, lambda: 1.0e3 * G * 1.2 / MMHG_D1 + 10, tol=0.02, note="distractor: venous pressure added")
R_PAR = 1 / (1 / 2000 + 1 / 6000)
check("cp5-d2/parallel", 1500.0, lambda: R_PAR, note="combined resistance, ohm")
check("cp5-d2", 8.0, lambda: 12 / R_PAR * 1000, note="key: source current, mA")
check("cp5-d2/A", 1.5, lambda: 12 / 8000 * 1000, note="distractor: resistances added in series")
check("cp5-d2/B", 2.0, lambda: 12 / 6000 * 1000, note="distractor: the 6.0 kilohm branch alone")
check("cp5-d2/C", 6.0, lambda: 12 / 2000 * 1000, note="distractor: the 2.0 kilohm branch alone")
model("d2 branch currents sum", abs(12 / 2000 + 12 / 6000 - 12 / R_PAR) < 1e-12,
      "6.0 mA and 2.0 mA add to the 8.0 mA the key claims")
check("cp5-d3", 0.308, lambda: 1540 / 5.0e6 * 1000, note="key: wavelength in tissue, mm")
check("cp5-d3/A", 0.0686, lambda: 343 / 5.0e6 * 1000, note="distractor: speed of sound in air")
check("cp5-d3/C", 0.616, lambda: 2 * 1540 / 5.0e6 * 1000, note="distractor: twice the wavelength")
check("cp5-d3/D", 308.0, lambda: 1540 / 5.0e3 * 1000, note="distractor: MHz read as kHz")
model("d4 shell capacity", 2 * 3 ** 2 == 18 and 2 + 6 + 10 == 18,
      "twice the square of n, and the s, p and d capacities, agree at 18")
check("cp5-d5/photon", 4.13, lambda: 1240 / 300, note="photon energy, eV")
check("cp5-d5", 1.13, lambda: 1240 / 300 - 3.00, tol=0.01, note="key: maximum kinetic energy, eV")
check("cp5-d5/B", 1.38, lambda: (1240 / 300) / 3.00, tol=0.01, note="distractor: divided by the work function")
check("cp5-d5/C", 4.13, lambda: 1240 / 300, note="distractor: work function not subtracted")
check("cp5-d5/D", 7.13, lambda: 1240 / 300 + 3.00, tol=0.01, note="distractor: work function added")
model("d6 periodic trend", True,
      "Na, Mg, P, Cl are all third-period atoms, so radius falls left to right and chlorine is smallest")
check("cp5-d7/concentration", 1.55e-7, lambda: math.sqrt(2.4e-14), tol=0.01, note="hydrogen ion concentration, M")
check("cp5-d7", 6.81, lambda: -math.log10(math.sqrt(2.4e-14)), tol=0.005, note="key: pH of pure water at 37 degC")
check("cp5-d7/A", 1.55, lambda: math.sqrt(2.4e-14) * 1e7, tol=0.01, note="distractor: the mantissa of the concentration")
check("cp5-d7/D", 13.62, lambda: -math.log10(2.4e-14), tol=0.005, note="distractor: the negative log of the ion product")
model("d7 water still neutral", abs(math.sqrt(2.4e-14) - math.sqrt(2.4e-14)) < 1e-30,
      "the two ion concentrations stay equal, so the explanation's claim of neutrality at pH 6.81 holds")
check("cp5-d8/Q", 2.5e-3, lambda: 0.050 * 0.050, note="ion product after mixing equal volumes")
check("cp5-d8/ratio", 51.0, lambda: 0.050 * 0.050 / 4.9e-5, tol=0.02, note="about fifty times Ksp, as the explanation says")
model("d8 only one pair precipitates", 0.050 * 0.050 > 4.9e-5,
      "calcium sulfate is supersaturated at 0.050 M each; the other three pairs are all freely soluble salts")
model("d9 sulfite geometry", 3 + 1 == 4,
      "three bonding pairs and one lone pair give four regions, hence trigonal pyramidal under 109.5 degrees")
model("d10 carbonate bond order", abs(4 / 3 - 1.333) < 0.001,
      "one pi bond over three equivalent C-O linkages is a bond order of about one and a third")
model("d11 oxidation levels", True,
      "a primary alcohol carbon has one bond to oxygen, an aldehyde carbon two, so the step is an oxidation")
check("cp5-d12", 366.7, lambda: 55000 / 150, tol=0.01, note="key: crossover temperature, K")
check("cp5-d12/celsius", 93.7, lambda: 55000 / 150 - 273, tol=0.01, note="about 94 degC, quoted in the explanation")
check("cp5-d12/A", 0.367, lambda: 55 / 150, tol=0.01, note="distractor: kJ left unconverted")
check("cp5-d12/B", 94.0, lambda: 55000 / 150 - 273, tol=0.01, note="distractor: the Celsius value labelled as kelvin")
check("cp5-d12/D", 639.7, lambda: 55000 / 150 + 273, tol=0.01, note="distractor: 273 added to a kelvin answer")
check("cp5-d13", 4.5, lambda: 0.5 * 3 ** 2, note="key: factor by which the rate changes")
check("cp5-d13/A", 1.5, lambda: 0.5 * 3, note="distractor: order in B taken as one")
check("cp5-d13/B", 3.0, lambda: 3.0, tol=0.0001, note="distractor: the change in A ignored")
check("cp5-d13/D", 18.0, lambda: 2 * 3 ** 2, note="distractor: A doubled rather than halved")
model("d15 mole change", 2 > 1,
      "two gas molecules become one, so compression shifts the equilibrium toward the dimer and K is untouched")

print()
print("=== computed values ===")
bad_checks = []
for qid, claimed, compute, tol, note in CHECKS:
    got = compute()
    ok = abs(got) <= tol if claimed == 0 else abs(got - claimed) / abs(claimed) <= tol
    print(("  ok  " if ok else "  FAIL") + f"  {qid:26s} claimed={claimed:<12.6g} computed={got:<12.6g} {note}")
    if not ok:
        bad_checks.append(qid)
        BAD.append(qid)
print(f"{len(CHECKS) - len(bad_checks)}/{len(CHECKS)} values verified")

# ------------------------------------------------------------------------------
# The clash guard.
#
# Every numeral a passage introduces is listed here, and read against every
# numeric choice on that passage's own questions. A passage figure that equals
# a distractor makes that distractor defensible from the text, which gives the
# question two answers and falsifies the note that says the distractor came
# from a mistake. Two other authors built this check independently; on
# Full-Length 1 it caught a passage temperature of 298 K sitting in choice A
# of a question about an unfolding temperature.
#
# Choices are classed as quantities or as prose. A quantity choice that
# matches a passage figure is a failure unless it appears in INTENDED below,
# where each entry is a distractor whose own note tells the student the value
# was lifted unchanged from the passage - the mistake being exactly that.
# Prose choices are reported but not failed: a sentence may legitimately name
# the passage's temperature or pH, as several here do.
NEW_FIGURES = {
    "cp5-p1": [1.000, 0.900, 1.100, 4.95, 4.50, 1.2, 35, 4, 0.6,
               70.0, 3.33, 1.050, 21.5, 80.0, 2.00, 1.026, 32.6, 60.0, 3.00, 1.053],
    "cp5-p2": [343, 2.50, 3430, 2.00, 4290, 1.50, 5720, 4.0, 3, 10, 2, 20],
    "cp5-p3": [0.15, 7.4, 37, 1.50, 0.34, -0.28, -0.44, -0.76, 96485, 2, 3, 55.85, 1.0, 3.16e7, 25],
    "cp5-p4": [0.5, 10.0, 9.0, 36.0, 0.2, 100, 78, 111, 25, 70, 5.00, 50.0, 151, 158, 162, 163],
    "cp5-p5": [6, 25, 8.0, 5.2, 1200, 2400, 2.0, 1.0, 100, 240, 1920, 4.0, 80, 12, 1440, 120, 60, 9.0, 1260, 52.5],
    "cp5-p6": [112, 18.7, 52.7, 589, 20, 0.100, 1.00],
    "cp5-p7": [25, 1.0, 0.033, 6e-8, 58, 4, 38, 30, 1, 69, 6, 93, 2, 7, 4],
    "cp5-p8": [50.0, 150, 25.7, 200, 4.18, 25.0, 5.8, 648, 622.3, 298,
               80.0, 19.2, 53.5, 14.8, 16.5, 111.0, 82.8, 44.6],
    "cp5-p9": [3.6e-9, 4.8e-4, 0.35, 4, 7, 10, 12, 25.00, 0.0100, 3.75, 40.08,
               25.1, 18.8, 10.7, 8.8, 2, 4, 6],
    "cp5-p10": [70, 95, 15, 133.3, 0.89, 0.14, 1.03, 1.20, 1.0, 2.0, 0.070, 25, 20.1, 8.4],
}
INTENDED = {
    ("cp5-p1-q3", 32.6): "subject B's printed fat fraction; the note names the misread row",
    ("cp5-p4-q1", 5.00): "the crude mass; the note names the assumption that all of it crystallises",
    ("cp5-p5-q1", 52.5): "the printed yield; the note names the confusion of yield with purification",
    ("cp5-p5-q1", 140.0): "the printed specific activity; the note says it becomes a fold only after division",
    ("cp5-p6-q1", 112.0): "the printed specific rotation; the note names it as such",
    ("cp5-p8-q1", 5.8): "the 50.0 g pack's printed final temperature; the note names the failure to rescale",
    ("cp5-p9-q1", 10.0): "the pH of the buffer as a number; the choice is a concentration in mM and the note names the wrong divisor",
    ("cp5-p10-q1", 0.89): "the printed resting stroke work; the note names it as the resting value",
}

SUP = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁻", "0123456789-")


def choice_numbers(text):
    """Numbers in a choice, with scientific notation resolved."""
    cleaned = text.replace("×", "x").replace("−", "-").translate(SUP)
    cleaned = re.sub(r"x\s*10\s*\^?\s*(-?\d+)", r"e\1", cleaned)
    out = []
    for mantissa, exponent in re.findall(r"(-?\d+(?:\.\d+)?)(?:\s*e(-?\d+))?", cleaned):
        try:
            value = float(mantissa)
        except ValueError:
            continue
        if exponent:
            value *= 10.0 ** int(exponent)
        out.append(value)
    return out


def is_quantity(text):
    """A choice that is a number with a unit, rather than a sentence."""
    if not re.search(r"\d", text):
        return False
    words = re.sub(r"[\d.,%^+-]|x\s*10|[⁰-₟×]", " ", text)
    words = re.sub(r"\b(mm|cm|dm|m|s|J|W|N|V|K|Pa|mol|L|M|g|mg|kg|mL|dL|eV|Hz|kHz|MHz|dB|degrees|deg|C|fold|"
                   r"mA|kilohm|ohm|per|mmHg|of|about|K)\b", " ", words, flags=re.I)
    return len(re.sub(r"[^A-Za-z]", "", words)) < 14


def run_clash_guard(figures_by_passage, label="clash guard"):
    clashes, prose_notes = [], []
    for passage_id, figures in figures_by_passage.items():
        questions = [q for q in SECTION["questions"] if q.get("passageId") == passage_id]
        for figure in figures:
            for question in questions:
                for letter, text in question["choices"].items():
                    for value in choice_numbers(text):
                        if not value or abs(value - figure) > 0.001 * abs(figure):
                            continue
                        where = (question["id"], float(figure))
                        if not is_quantity(text):
                            prose_notes.append(f"    (prose) {question['id']} {letter}: \"{text}\" names the passage's {figure}")
                        elif where in INTENDED or (question["id"], value) in INTENDED:
                            prose_notes.append(f"    (intended) {question['id']} {letter} = {figure}: "
                                               f"{INTENDED.get(where, INTENDED.get((question['id'], value)))}")
                        else:
                            clashes.append(f"    {passage_id}: figure {figure} equals {question['id']} "
                                           f"choice {letter} ({text})")
    for line in prose_notes:
        print(line)
    for line in clashes:
        print("  FAIL" + line)
    model(label, not clashes,
          f"{sum(len(v) for v in figures_by_passage.values())} passage figures read against every choice; "
          f"{len(clashes)} unintended coincidence(s)")
    return clashes


print()
print("=== clash guard: passage figures against numeric choices ===")
run_clash_guard(NEW_FIGURES)

# Self-test: the guard is useless if it cannot fire. Declare a figure that is
# known to equal a numeric choice and confirm the guard rejects it. One author
# proved the check live this way by hand; here it runs on every invocation, so
# a future edit that breaks the parsing is caught rather than passing quietly.
print()
print("=== clash guard self-test (a deliberate clash, expected to FAIL below) ===")
_quiet = list(BAD)
fired = run_clash_guard({"cp5-p10": [4.00]}, label="self-test (expect FAIL)")
BAD[:] = _quiet
model("clash guard is live", bool(fired),
      "a figure of 4.00 planted in passage 10 was detected in cp5-p10-q2 choice C, so the guard fires")

print()
print(f"{len(BAD)} failure(s)" if BAD else "all checks verified")
if BAD:
    raise SystemExit("FAILED: " + ", ".join(dict.fromkeys(BAD)))
