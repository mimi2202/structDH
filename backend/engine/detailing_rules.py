"""
Detailing rules shared by every element: bend geometry, hooks, laps, the
detailing checks, spacers / chairs / tying and site notes. Each element's
detailing builder (foundation_detailing + foundation_service, beam_detailing,
member_detailing, staircase_detailing) calls attach() on its result, which adds

  det["provisions"] = {
    "checks":  [{group, item, ref, required, provided, status}]
                 status  OK | REVIEW (good practice, or a decision for the
                 designer) | NOT OK (an EC2 limit is broken),
    "bending": [{mark, phi_mm, shape_code, mandrel_mm, radius_mm, end_mm,
                 end_min_mm, cut_length_m}]   one row per bent mark,
    "laps":    [{phi_mm, good: {...}, poor: {...}}]   per bar size used,
    "fixing":  [{item, rule, spacing, qty}],
    "notes":   [str],
    "typical": [{kind, ...}]                  data for the typical details,
    "counts":  {ok, review, not_ok}, "steel_kg_m3": float | None }

Rules:
  * EC2 8.3, Table 8.1N: mandrel 4 phi (phi <= 16), 7 phi (phi > 16); Exp. 8.1
    for a bent bar that is anchored past its bend;
  * EC2 Fig. 8.1: at least 5 phi straight after a bend -> shortest leg that can
    be formed, outside dimension = mandrel / 2 + phi + 5 phi;
  * EC2 8.5, Fig. 8.5: link hook 5 phi >= 50 mm (135 deg), or 10 phi >= 70 mm
    (90 deg);
  * EC2 8.4.2, Fig. 8.2: top bars in members deeper than 250 mm are in "poor"
    bond (eta1 = 0.7);
  * EC2 8.7: laps, alpha6 = 1.5 (all bars lapped at one section);
  * spacers, chairs and tying are not covered by EC2: the spacings are usual
    good practice (50 phi <= 1000 mm in slabs, 1000 mm in beams, 100 phi in
    columns, at least three planes per member) and are marked "Good practice".
"""
from __future__ import annotations

import math
from typing import Dict, List, Optional

GP = "Good practice"
DG_MM = 20.0            # maximum aggregate size assumed, as spacing_rules.py
CDEV_MM = 5.0           # the app's fixed cover allowance
STOCK_MM = 12000.0


# --------------------------------------------------------------- geometry
def mandrel(phi: float) -> float:
    """EC2 Table 8.1N(a), minimum mandrel diameter."""
    return (4.0 if phi <= 16 else 7.0) * phi


def min_leg(phi: float) -> float:
    """Shortest bent leg, outside dimension: inside radius + bar + 5 phi straight."""
    return mandrel(phi) / 2 + phi + 5 * phi


def link_hook(phi: float) -> float:
    """Straight length after the 135 deg bend of a link (EC2 Fig. 8.5a)."""
    return max(5 * phi, 50.0)


def round_leg(need: float, leg_max: float) -> float:
    """need rounded up to 25 mm; the room available when only the rounding does not fit."""
    leg = math.ceil(need / 25.0 - 1e-9) * 25.0
    return math.floor(leg_max) if leg > leg_max >= need else leg


def end_leg(h: float, cover: float, phi: float) -> float:
    """Leg of a top bar bent down at a slab / beam end: the depth between covers,
    to 25 mm, but not shorter than min_leg where the depth allows it."""
    room = h - 2 * cover
    leg = math.floor(room / 25.0) * 25.0
    return min(math.ceil(min_leg(phi) / 5.0) * 5.0, room) if leg < min_leg(phi) <= room else leg


def eta1_top(h: float) -> float:
    """Bond condition of top bars (EC2 Fig. 8.2): poor when the member is deeper than 250 mm."""
    return 0.7 if h > 250 else 1.0


def bend_deduction(phi: float, deg: float) -> float:
    """Sum of the two outside dimensions at a bend minus the bar's centreline length."""
    r, t = mandrel(phi) / 2, math.radians(abs(deg))
    if t < 1e-6:
        return 0.0
    return 2 * (r + phi) * math.tan(t / 2) - t * (r + phi / 2)


def _bends(row: Dict) -> List[float]:
    code = row["shape_code"]
    if code == "11":
        return [90.0]
    if code == "21":
        return [90.0, 90.0]
    if code == "99" and row.get("sketch"):
        a = [s[1] for s in row["sketch"]]
        return [abs(q - p) for p, q in zip(a, a[1:])]
    return []


def cut_length(row: Dict) -> float:
    """Centreline length in m, bends allowed for, rounded up to 5 mm."""
    phi, d = row["phi_mm"], row["dims_mm"]
    if row["shape_code"] == "51":
        r = mandrel(phi) / 2
        L = (2 * (d["A"] + d["B"]) - 8 * (r + phi) + 3 * math.pi * (r + phi / 2) + 2 * d["C"])
    else:
        L = sum(d.values()) - sum(bend_deduction(phi, a) for a in _bends(row))
    return math.ceil(L / 5.0 - 1e-6) * 5.0 / 1000


# ----------------------------------------------------------- bond and laps
def lap_table(phis: List[float], fck: float, fyk: float, gamma_c: float = 1.5, gamma_s: float = 1.15) -> List[Dict]:
    """Full-strength anchorage (alpha1..5 = 1) and laps (alpha6 = 1.5), good and poor bond."""
    from engine.foundation_detailing import bond_strength
    out = []
    for phi in phis:
        row: Dict = {"phi_mm": phi}
        for key, eta1 in (("good", 1.0), ("poor", 0.7)):
            eta2 = 1.0 if phi <= 32 else (132 - phi) / 100
            fbd = bond_strength(fck, gamma_c) * eta1 * eta2
            lb = phi / 4 * (fyk / gamma_s) / fbd
            lbd = max(lb, 10 * phi, 100)
            l0 = max(1.5 * lb, 15 * phi, 200)
            row[key] = {"fbd_MPa": round(fbd, 3), "lbd_mm": math.ceil(lbd), "l0_mm": math.ceil(l0),
                        "lbd_phi": round(lbd / phi, 1), "l0_phi": round(l0 / phi, 1)}
        out.append(row)
    return out


# ------------------------------------------------------------------ helpers
class _P:
    """Collects checks, fixing rows, notes and typical details."""

    def __init__(self):
        self.checks: List[Dict] = []
        self.fixing: List[Dict] = []
        self.notes: List[str] = []
        self.typical: List[Dict] = []

    def check(self, group: str, item: str, ref: str, required: str, provided: str, ok: bool, fail: str = "NOT OK", where: str = ""):
        c = {"group": group, "item": item, "ref": ref, "required": required, "provided": provided, "status": "OK" if ok else fail}
        same = next((x for x in self.checks if where and x.get("where") and all(x[k] == c[k] for k in c)), None)
        if same:                                    # the same check in another storey: one row
            same["where"].append(where)
        else:
            self.checks.append({**c, **({"where": [where]} if where else {})})

    def fix(self, item: str, rule: str, spacing: str, qty: Optional[int], where: str = ""):
        f = {"item": item, "rule": rule, "spacing": spacing}
        same = next((x for x in self.fixing if where and x.get("where") and all(x[k] == f[k] for k in f)), None)
        if same:
            same["where"].append(where)
            same["qty"] += qty
        else:
            self.fixing.append({**f, "qty": qty, **({"where": [where]} if where else {})})

    def name_places(self, every: int):
        """"where" lists -> text after the item: "(all storeys)", or the storeys named."""
        for x in self.checks + self.fixing:
            w = x.pop("where", None)
            if w and every > 1:
                x["item"] += " (all storeys)" if len(w) == every else f" ({', '.join(w)})"


def _n(length: float, s: float, least: int = 2) -> int:
    """Number of points over a length at spacing <= s, both ends included."""
    return max(int(math.ceil(max(length, 0) / s - 1e-9)) + 1, least)


def _gap_ok(p: _P, item: str, gap: float, phi: float, where: str = ""):
    need = max(phi, DG_MM + 5, 20)
    p.check("Spacing", item, "EC2 8.2(2)", f"clear gap ≥ max(φ, d_g + 5, 20) = {need:.0f} mm", f"{gap:.0f} mm", gap >= need - 1e-6, where=where)


def _bond_cover(p: _P, item: str, c_bar: float, phi: float):
    p.check("Cover", item, "EC2 4.4.1.2(3)", f"c_min,b = φ = {phi:.0f} mm (+ {CDEV_MM:.0f} allowance)", f"{c_bar:.0f} mm to the bar",
            c_bar - CDEV_MM >= phi - 1e-6)


def _slab_spacing(p: _P, item: str, s: float, h: float, main: bool = True):
    lim = min(2 * h, 250) if main else min(3 * h, 400)
    p.check("Spacing", item, "EC2 9.3.1.1(3)", f"s ≤ min({'2h, 250' if main else '3h, 400'}) = {lim:.0f} mm", f"{s:.0f} mm", s <= lim + 1e-6)


def _mandrel_81(p: _P, label: str, phi: float, sigma: float, ab: float, fck: float, gamma_c: float):
    """EC2 Exp. 8.1 for a bar that needs its bend to anchor."""
    F = sigma * math.pi * phi ** 2 / 4
    fcd = 0.85 * min(fck, 55) / gamma_c
    need = F * (1 / ab + 1 / (2 * phi)) / fcd
    std = mandrel(phi)
    p.check("Bending", f"Mandrel, {label}", "EC2 8.3(3) Exp. 8.1", f"φ_m ≥ F_bt(1/a_b + 1/2φ)/f_cd = {need:.0f} mm",
            f"{std:.0f} mm (Table 8.1N)" if need <= std else f"use {math.ceil(need / 10) * 10:.0f} mm, not {std:.0f} mm", need <= std, "REVIEW")


def _slab_fixing(p: _P, Lx: float, Ly: float, phi_bot: float, what: str = "slab"):
    s = min(50 * phi_bot, 1000)
    p.fix(f"Spacers under the bottom bars ({what})", "every 50φ of the supported bar, ≤ 1000 mm, both ways", f"{s:.0f} mm grid", _n(Lx, s) * _n(Ly, s))


def _chairs(p: _P, where: str, phi_top: float, runs: List[float], along: float):
    """Chairs under top bars; runs = length of each top-bar zone along the bars."""
    s = min(50 * phi_top, 1000)
    p.fix(f"Chairs under the top bars ({where})", "every 50φ of the supported bar, both ways", f"{s:.0f} mm grid",
          sum(_n(r, s) for r in runs) * _n(along, s))


def _tie_mats(p: _P, phi_min: float, phi_max: float):
    if phi_max <= 20:
        rule, sp = "every crossing round the perimeter, every second crossing elsewhere", "alternate crossings"
    else:
        rule, sp = "every crossing round the perimeter; elsewhere ≤ 50φ of the thinner bar", f"≤ {50 * phi_min:.0f} mm"
    p.fix("Tying the mats", rule + "; 1.6 mm soft wire", sp, None)


# ----------------------------------------------------------------- beams
def _beam_common(p: _P, b: float, h: float, c: float, link_phi: float, layers: List[Dict], spans: List[float],
                 top_gap_name: str, s_links: List[float]):
    """layers: [{name, n, phi, top: bool}]."""
    cb = c + link_phi
    phi_max = max(x["phi"] for x in layers)
    d = h - cb - phi_max / 2
    for x in layers:
        if x["n"] > 1:
            gap = (b - 2 * cb - x["n"] * x["phi"]) / (x["n"] - 1)
            _gap_ok(p, f"Clear gap, {x['name']}", gap, x["phi"])
            x["gap"] = gap
        _bond_cover(p, f"Cover for bond, {x['name']}", cb, x["phi"])
    tops = [x for x in layers if x.get("top") and "gap" in x]
    if tops:
        t = min(tops, key=lambda x: x["gap"])
        p.check("Placing concrete", f"Poker access through the {top_gap_name}", GP, "one clear gap ≥ 65 mm for a 50 mm poker",
                f"{t['gap']:.0f} mm between the {t['name']}", t["gap"] >= 65, "REVIEW")
    As = max(sum(x["n"] * math.pi * x["phi"] ** 2 / 4 for x in layers if bool(x.get("top")) == side) for side in (True, False))
    p.check("Quantity", "Greatest steel area in one face", "EC2 9.2.1.1(3)", f"≤ 0.04 A_c = {0.04 * b * h:.0f} mm²", f"{As:.0f} mm²", As <= 0.04 * b * h)
    p.check("Links", "Spacing along the beam", "EC2 9.2.2(6)", f"s ≤ 0.75d = {0.75 * d:.0f} mm", f"{max(s_links):.0f} mm", max(s_links) <= 0.75 * d + 1)
    legs = b - 2 * c - link_phi
    lim = min(0.75 * d, 600)
    p.check("Links", "Spacing of the two legs across the beam", "EC2 9.2.2(8)", f"s_t ≤ min(0.75d, 600) = {lim:.0f} mm", f"{legs:.0f} mm", legs <= lim + 1,
            "NOT OK")
    if h >= 1000:
        p.check("Cracking", "Side-face (skin) bars", "EC2 7.3.3(3)", "needed in beams ≥ 1000 mm deep", "not designed or scheduled here", False, "REVIEW")
    n_bot = 1 if b < 250 else (2 if b <= 500 else _n(b - 2 * c, 50 * phi_max))
    n_side = 1 if h <= 100 * phi_max else _n(h - 2 * c, 50 * phi_max)
    planes = sum(_n(L - 100, 1000, 3) for L in spans)
    p.fix("Spacers on the links", f"planes ≤ 1000 mm apart, at least 3 per span; {n_bot} under and {n_side} on each side per plane",
          f"{max((L - 100) / (_n(L - 100, 1000, 3) - 1) for L in spans):.0f} mm", planes * (n_bot + 2 * n_side))
    p.fix("End spacers", "on the bar ends that face the formwork", "each end", 2 * max(x["n"] for x in layers))
    p.fix("Tying links to the main bars", "every link at its corner bars; other bars ≤ 50φ; 1.6 mm soft wire", f"corners: all; others ≤ {50 * min(x['phi'] for x in layers):.0f} mm", None)
    p.typical.append({"kind": "section_spacers", "title": "Spacers on the section", "b": b, "h": h, "cover": c, "link_phi": link_phi, "n_bottom": n_bot,
                      "n_side": n_side, "bottom": next((x for x in layers if not x.get("top")), None), "top": next((x for x in layers if x.get("top")), None)})


BEAM_NOTES = [
    "Fix the first link 50 mm from each support face; do not run links through the bearing of a beam on a wall unless shown.",
    "Alternate the link hooks between the two top corners along the beam.",
    "Pour into the final position from above; do not move concrete along the beam with the poker.",
    "Use concrete with a slump of at least 60 mm unless the cage is very open.",
    "If the top of the beam is exposed to rain or condensation, give the top bars at least 30 mm cover.",
]


def _p_beam(p: _P, det: Dict, **_):
    g = det["drawing"]
    m, t, lk = g["main"], g["top"], g["links"]
    lay = [{"name": f"{m['position']} bars", "n": m["n"], "phi": m["phi"], "top": m["position"] == "top"},
           {"name": f"{t['position']} bars", "n": t["n"], "phi": t["phi"], "top": t["position"] == "top"}]
    _beam_common(p, g["b_mm"], g["h_mm"], g["cover_mm"], lk["phi"], lay, [g["clear_mm"]], "top bars", [lk["spacing_mm"]])
    if not g["cantilever"]:
        p.check("Curtailment", "Bottom steel carried to the supports", "EC2 9.2.1.4(1)", "≥ 25 % of the span steel", "100 % (no bars stopped off)", True)
    else:
        p.notes.append("Bend the top bars down at the free end, and form a drip if the soffit is exposed to rain.")
        p.notes.append("Keep the props under the cantilever until the concrete has reached its design strength and the back span is loaded as assumed.")
    p.notes += BEAM_NOTES
    return g["b_mm"] * g["h_mm"] * g["overall_mm"] / 1e9


def _p_cont_beam(p: _P, det: Dict, *, bottom: List[Dict], supports: List[Dict], **_):
    g = det["drawing"]
    lay, seen = [], set()
    for j, x in enumerate(bottom):
        if (x["n"], x["phi"], "b") not in seen:
            seen.add((x["n"], x["phi"], "b"))
            lay.append({"name": f"bottom bars, span {j + 1}", "n": x["n"], "phi": x["phi"]})
    for i, x in enumerate(supports):
        if (x["n"], x["phi"], "t") not in seen:
            seen.add((x["n"], x["phi"], "t"))
            lay.append({"name": f"top bars, support {i + 1}", "n": x["n"], "phi": x["phi"], "top": True})
    b, h = g["b_mm"], g["h_mm"]
    a = g["support_width_mm"]
    # areas are per section, not the sum of every distinct arrangement
    worst_t = max((x for x in lay if x.get("top")), key=lambda x: x["n"] * x["phi"] ** 2)
    worst_b = max((x for x in lay if not x.get("top")), key=lambda x: x["n"] * x["phi"] ** 2)
    _beam_common(p, b, h, g["cover_mm"], g["link_phi"], [worst_b, worst_t], [L - a for L in g["spans_mm"]], "top bars over the supports",
                 [z["spacing"] for z in g["links"]])
    for x in lay:
        if x is not worst_b and x is not worst_t and x["n"] > 1:
            _gap_ok(p, f"Clear gap, {x['name']}", (b - 2 * (g["cover_mm"] + g["link_phi"]) - x["n"] * x["phi"]) / (x["n"] - 1), x["phi"])
    p.check("Curtailment", "Bottom steel carried to the supports", "EC2 9.2.1.4(1), 9.2.1.5(1)", "≥ 25 % of the span steel", "100 % (no bars stopped off in the span)", True)
    p.notes.append("Lap the top hangers near mid-span and the bottom bars at the supports, never at the section of greatest moment.")
    p.notes += BEAM_NOTES
    return b * h * g["overall_mm"] / 1e9


# ----------------------------------------------------------------- slabs
SLAB_NOTES = [
    "Main bottom bars go in the lowest layer, distribution bars on top of them; the order is reversed at the top.",
    "Fix the top bars on chairs before the pour and keep walkways off them: lost depth over a support is the most common slab defect.",
    "Stand continuous or wire chairs on spacers, so that no steel touches the formwork.",
    "If the top is exposed to rain or condensation, give the top bars at least 30 mm cover.",
]


def _p_slab(p: _P, det: Dict, *, h: float, cover: float, main: List[Dict], dist: Optional[Dict], Lx: float, Ly: float,
            top_runs: List[float], top_along: float, edge: Optional[Dict] = None, **_):
    """main: [{name, phi, s}] principal layers; dist: {phi, spacing, As_req};
    edge: {top_As, span_As} at a discontinuous edge."""
    for x in main:
        _slab_spacing(p, f"Spacing, {x['name']}", x["s"], h)
        _gap_ok(p, f"Clear gap, {x['name']}", x["s"] - x["phi"], x["phi"])
    outer = max(main, key=lambda x: x["phi"])
    _bond_cover(p, "Cover for bond, largest bar", cover, outer["phi"])
    if dist:
        _slab_spacing(p, "Spacing, distribution bars", dist["spacing"], h, main=False)
        As = math.pi * dist["phi"] ** 2 / 4 * 1000 / dist["spacing"]
        p.check("Quantity", "Distribution steel", "EC2 9.3.1.1(2)", f"≥ 20 % of the main steel = {dist['As_req']:.0f} mm²/m", f"{As:.0f} mm²/m", As >= dist["As_req"] - 1)
    if edge:
        p.check("Quantity", "Top steel at a simple edge", "EC2 9.3.1.2(2)", f"≥ 25 % of the span steel = {0.25 * edge['span_As']:.0f} mm²/m", f"{edge['top_As']:.0f} mm²/m",
                edge["top_As"] >= 0.25 * edge["span_As"] - 1)
    if det["element"] != "cantilever_slab":
        p.check("Curtailment", "Span steel carried to the supports", "EC2 9.3.1.2(1)", "≥ 50 % of the span steel", "100 % (no bars stopped off)", True)
    tops = [x["phi"] for x in main if x.get("top")]
    bots = [x["phi"] for x in main if not x.get("top")] or [dist["phi"]]
    _slab_fixing(p, Lx, Ly, min(bots))
    if top_runs:
        _chairs(p, "supports and edges", min(tops) if tops else 10, top_runs, top_along)
    p.fix("End spacers", "on every second bar at the slab edges", "alternate bars", None)
    allp = [x["phi"] for x in main] + ([dist["phi"]] if dist else [])
    _tie_mats(p, min(allp), max(allp))
    p.typical.append({"kind": "slab_support", "title": "Slab edge: bars, spacers and chairs", "h": h, "cover": cover,
                      "phi_bottom": bots[0], "phi_top": tops[0] if tops else 10, "leg": end_leg(h, cover, tops[0] if tops else 10),
                      "spacer": min(50 * min(bots), 1000), "chair": min(50 * (min(tops) if tops else 10), 1000)})
    p.notes += SLAB_NOTES
    return h * Lx * Ly / 1e9


# ---------------------------------------------------------------- column
def _p_column(p: _P, det: Dict, *, levels: List[Dict], **_):
    """levels: bottom storey first (drawing stack)."""
    vol = 0.0
    H = det["drawing"]["storey_height_mm"]
    tie_mm = lambda v: max(6.0, v / 4)
    for k, lv in enumerate(levels):
        nm = str(lv["level"]).replace("_", " ")
        phi, lp, b, h = lv["phi"], lv["link_phi"], lv["b"], lv["h"]
        vol += b * h * H / 1e9
        A = lv["n_bars"] * math.pi * phi ** 2 / 4
        p.check("Main bars", "Number and size", "EC2 9.5.2(1), (4)", "a bar at each corner, φ ≥ 12 mm", f"{lv['n_bars']} Y{phi:.0f}", lv["n_bars"] >= 4 and phi >= 12, where=nm)
        cb = lv["cover"] + lp + phi / 2
        pitches = [(f - 2 * cb) / (n - 1) for f, n in ((b, lv["n_b_face"]), (h, lv["n_h_face"])) if n > 1]
        _gap_ok(p, "Clear gap between bars", min(pitches) - phi, phi, nm)
        p.check("Main bars", "Greatest bar pitch", GP, "≤ 350 mm round the perimeter", f"{max(pitches):.0f} mm", max(pitches) <= 350, "REVIEW", where=nm)
        p.check("Links", "Link size", "EC2 9.5.3(1)", f"≥ max(6, φ/4) = {tie_mm(phi):.0f} mm", f"Y{lp:.0f}", lp >= tie_mm(phi) - 1e-6, where=nm)
        lim = min(20 * phi, b, h, 400)
        p.check("Links", "Link spacing", "EC2 9.5.3(3), (4)", f"≤ {lim:.0f} mm; ≤ {0.6 * lim:.0f} mm at laps and next to floors", f"{lv['s']:.0f} / {lv['s_red']:.0f} mm",
                lv["s"] <= lim + 1e-6 and lv["s_red"] <= 0.6 * lim + 1e-6, where=nm)
        # the lap made in this storey: bars from below (or the foundation starters)
        below = levels[k - 1] if k else None
        l0 = below["lap_mm"] if below else lv["lap_mm"] or None
        if l0:
            n_lap = int(math.floor(max(l0 - 50, 0) / lv["s_red"])) + 1
            if phi > 14:
                p.check("Laps", "Links within the lap", "EC2 9.5.3(4)", "≥ 3, evenly spaced", f"{n_lap} in {l0:.0f} mm", n_lap >= 3, where=nm)
            if phi >= 20:
                Ast = n_lap * math.pi * lp ** 2 / 4
                As1 = math.pi * phi ** 2 / 4
                p.check("Laps", "Transverse steel at the lap", "EC2 8.7.4.1(3)", f"ΣA_st ≥ A_s of one bar = {As1:.0f} mm²", f"{n_lap} Y{lp:.0f} = {Ast:.0f} mm²", Ast >= As1, "REVIEW", where=nm)
            p.check("Laps", "Steel at the lap section", "EC2 9.5.2(3)", f"≤ 0.08 A_c = {0.08 * b * h:.0f} mm²", f"{2 * A:.0f} mm²", 2 * A <= 0.08 * b * h, where=nm)
            _gap = min(pitches) - 2 * phi
            p.check("Laps", "Clear gap between lapped pairs", "EC2 8.7.2(3)", f"≥ max(2φ, 20) = {max(2 * phi, 20):.0f} mm", f"{_gap:.0f} mm", _gap >= max(2 * phi, 20) - 1e-6, where=nm)
        if below and (below["b"] != b or below["h"] != h):
            off = max(below["b"] - b, below["h"] - h) / 2
            p.check("Main bars", "Bars cranked from the larger column below", "EC2 9.5.3(5)", f"slope ≤ 1 in 12: {12 * off:.0f} mm of joint depth for a {off:.0f} mm offset (concentric)",
                    "check the floor depth, or use separate starter bars", False, "REVIEW", where=nm)
        planes = _n(H, 100 * phi, 3)
        per = 2 * ((1 if b <= 50 * phi else _n(b - 2 * lv["cover"], 50 * phi)) + (1 if h <= 50 * phi else _n(h - 2 * lv["cover"], 50 * phi)))
        p.fix("Spacers on the links", f"planes ≤ 100φ, at least 3 per storey; {per} per plane (every face, ≤ 50φ apart)", f"{H / (planes - 1):.0f} mm", planes * per, where=nm)
    p.name_places(len(levels))
    p.fix("Tying links to the main bars", "every link at every main bar it touches; 1.6 mm soft wire", "all crossings", None)
    L0 = levels[0]
    p.typical.append({"kind": "column_splice", "title": "Column lap above the floor", "b": L0["b"], "phi": L0["phi"], "link_phi": L0["link_phi"],
                      "lap": L0["lap_mm"] or L0["z_bot"], "s_red": L0["s_red"], "s": L0["s"], "zone": L0["z_bot"]})
    p.typical.append({"kind": "section_spacers", "title": "Spacers on the section", "b": L0["b"], "h": L0["h"], "cover": L0["cover"], "link_phi": L0["link_phi"],
                      "n_bottom": 1 if L0["b"] <= 50 * L0["phi"] else _n(L0["b"] - 2 * L0["cover"], 50 * L0["phi"]),
                      "n_side": 1 if L0["h"] <= 50 * L0["phi"] else _n(L0["h"] - 2 * L0["cover"], 50 * L0["phi"]),
                      "column": True, "bottom": {"n": L0["n_b_face"], "phi": L0["phi"]}, "top": {"n": L0["n_b_face"], "phi": L0["phi"]}})
    p.notes += [
        "First link 50 mm above the floor and 50 mm below the soffit; carry links through the beam-column joint.",
        "Move the position of the link hook round the corners up the column.",
        "Clean and wet the joint at each floor, and let the surface dry before casting the column above.",
        "At the roof, turn the bent ends of the bars into the column core or the roof beams.",
        "Use the fewest, larger bars that satisfy the design: crowded links cause segregation at the foot of the column.",
    ]
    return vol


# --------------------------------------------------------------- footings
def _p_footing(p: _P, det: Dict, *, h: float, cover: float, mats: List[Dict], fck: float, fyk: float,
               gamma_c: float = 1.5, gamma_s: float = 1.15, **_):
    """mats: [{name, phi, s, top}]"""
    from engine.foundation_detailing import lb_rqd
    g = det["drawing"]
    p.check("Cover", "Cover on prepared ground", "EC2 4.4.1.3(4)", "≥ 40 mm on blinding; 75 mm if cast against the soil", f"{cover:.0f} mm", cover >= 40)
    if 40 <= cover < 75:
        p.notes.append(f"The {cover:.0f} mm cover is for a footing cast on blinding with side forms. If it is cast against the soil, 75 mm is needed.")
    for m in mats:
        _slab_spacing(p, f"Spacing, {m['name']}", m["s"], h)
        _gap_ok(p, f"Clear gap, {m['name']}", m["s"] - m["phi"], m["phi"])
    p.check("Main bars", "Smallest bar", "EC2 9.8.2.1(1)", "φ ≥ 8 mm", f"Y{min(m['phi'] for m in mats):.0f}", min(m["phi"] for m in mats) >= 8)
    st = det.get("starters")
    phi_m = mats[0]["phi"]
    if st:
        phi = st["phi_mm"]
        L4 = h - cover - 2 * phi_m
        need = 2 / 3 * max(lb_rqd(phi, fyk / gamma_s, fck, gamma_c), 10 * phi, 100)
        p.check("Starter bars", "Number per column", "EC2 9.5.2(4)", "a bar at each corner (≥ 4)", f"{st['per_column']}", st["per_column"] >= 4)
        p.check("Starter bars", "Depth in the footing", GP, f"≥ 2/3 l_bd = {need:.0f} mm (side cover well above 10φ)",
                f"{L4:.0f} mm" + ("" if L4 >= need else ": use more, thinner starters or a deeper footing"), L4 >= need, "REVIEW")
        s = max(m["s"] for m in mats if not m.get("top"))
        p.check("Starter bars", "Foot on the bottom mat", GP, f"rests on two mat bars: ≥ 2s = {2 * s:.0f} mm", f"{st['foot_mm']:.0f} mm", st["foot_mm"] >= 2 * s - 1e-6, "REVIEW")
        lk = det.get("links")
        p.check("Starter bars", "Links holding the starters in the footing", GP, "≥ 2 per column", f"{lk['in_footing']}" if lk else "not scheduled: see the column design",
                bool(lk and lk["in_footing"] >= 2), "REVIEW")
        p.fix("Tying the starters", "foot to the mat at every crossing; every link to every starter", "all crossings", None)
        p.typical.append({"kind": "starter", "title": "Starter bars in the footing", "h": h, "cover": cover, "phi": phi, "phi_mat": phi_m, "foot": st["foot_mm"],
                          "depth": L4, "lap": st["lap_mm"], "cx": g["columns"][0]["cx_mm"], "links": lk["in_footing"] if lk else 0})
    _slab_fixing(p, g["L_mm"], g["B_mm"], min(m["phi"] for m in mats), "footing")
    if any(m.get("top") for m in mats):
        p.fix("Special chairs under the top mat", "staggered, ≤ 1200 mm apart; stood on the bottom mat", "1200 × 1040 mm", _n(g["L_mm"] - 2 * cover, 1200) * _n(g["B_mm"] - 2 * cover, 1040))
    p.fix("End spacers", "on every second bar at the sides of the footing", "alternate bars", None)
    _tie_mats(p, min(m["phi"] for m in mats), max(m["phi"] for m in mats))
    p.notes += [
        "Compact the formation, then lay and level 100 mm of blinding before fixing steel.",
        "In soft ground, leave the last 250 mm of excavation until just before the blinding is poured.",
        "Float the top of the footing, except under the column: leave that area rough for the joint.",
        "Clean the joint under pressure and let it dry before the column is cast.",
        "Protect the footing with a membrane where the soil or ground water is aggressive.",
    ]
    return g["L_mm"] * g["B_mm"] * h / 1e9


# --------------------------------------------------------------- staircase
def _p_stair(p: _P, det: Dict, *, h: float, cover: float, main: Dict, top: Optional[Dict], dist: Dict, riser: float, going: float,
             L1: float, Ls: float, L2: float, **_):
    W = det["width_mm"]
    lays = [{"name": "main bottom bars", **main}] + ([{"name": "top bars at B", **top}] if top else [])
    for x in lays:
        _slab_spacing(p, f"Spacing, {x['name']}", x["s"], h)
        _gap_ok(p, f"Clear gap, {x['name']}", x["s"] - x["phi"], x["phi"])
    _slab_spacing(p, "Spacing, distribution bars", dist["s"], h, main=False)
    _bond_cover(p, "Cover for bond, main bars", cover, main["phi"])
    two = 2 * riser + going
    p.check("Geometry", "Step proportions", GP, "2 × riser + going = 550 to 700 mm", f"{two:.0f} mm", 550 <= two <= 700, "REVIEW")
    p.check("Knee", "Tension bars at the knee B", "EC2 9.3.1, Annex J.2.3", "bars cross at the inside corner; they do not follow it", f"mark 02 runs {det['x_cross_mm']:.0f} mm past B", True)
    _slab_fixing(p, Ls + L2, W, main["phi"], "flight and landing")
    dims = {r["mark"]: r["dims_mm"] for r in det["schedule"]}
    _chairs(p, "A, B and the landing", min(main["phi"], (top or main)["phi"]), [dims["04"]["B"], dims["03"]["A"], L2], W)
    _tie_mats(p, min(dist["phi"], main["phi"]), main["phi"])
    p.typical.append({"kind": "slab_support", "title": "Landing edge: bars, spacers and chairs", "h": h, "cover": cover, "phi_bottom": main["phi"], "phi_top": main["phi"],
                      "leg": end_leg(h, cover, main["phi"]), "spacer": min(50 * main["phi"], 1000), "chair": min(50 * main["phi"], 1000)})
    p.notes += [
        "Cast the flight from the bottom upwards, in one pour with its steps where they are concrete.",
        "Space the step bars, if any, to match the distribution bars so that they can be tied to them.",
        "Leave the leg bars for the next flight or floor in place before casting the landing.",
        "The construction joint at the foot of the flight is at right angles to the waist.",
    ]
    return (h * W * (Ls + L2) + 0.5 * riser * W * L1) / 1e9


_BUILD = {"beam": _p_beam, "continuous_beam": _p_cont_beam, "slab": _p_slab, "continuous_slab": _p_slab, "cantilever_slab": _p_slab,
          "column": _p_column, "pad": _p_footing, "combined": _p_footing, "staircase": _p_stair}


# ------------------------------------------------------------------- attach
def attach(det: Dict, *, fck: float, fyk: float, gamma_c: float = 1.5, gamma_s: float = 1.15, **ctx) -> Dict:
    """Adds det["provisions"]; EC2 limits that are broken also go to det["warnings"]."""
    p = _P()
    vol = _BUILD[det["element"]](p, det, fck=fck, fyk=fyk, gamma_c=gamma_c, gamma_s=gamma_s, **ctx)
    rows = det["schedule"]
    phis = sorted({r["phi_mm"] for r in rows})
    laps = lap_table(phis, fck, fyk, gamma_c, gamma_s)
    l0 = {r["phi_mm"]: r for r in laps}

    bending = []
    for r in rows:
        code, phi, d = r["shape_code"], r["phi_mm"], r["dims_mm"]
        angles = _bends(r)
        if code != "51" and not any(a > 1 for a in angles):
            continue
        dims = list(d.values())
        if code == "51":
            end, need = d["C"], link_hook(phi)
        else:
            ends = ([dims[0]] if angles[0] >= 60 else []) + ([dims[-1]] if angles[-1] >= 60 else [])
            end, need = (min(ends) if ends else None), min_leg(phi)
        bending.append({"mark": r["mark"], "phi_mm": phi, "shape_code": code, "mandrel_mm": mandrel(phi), "radius_mm": mandrel(phi) / 2,
                        "end_kind": "hook" if code == "51" else "leg", "end_mm": end, "end_min_mm": round(need, 1), "cut_length_m": round(cut_length(r), 3)})
        if end is not None:
            p.check("Bending", f"Mark {r['mark']}: {'link hook' if code == '51' else 'shortest leg'}", "EC2 8.5, Fig. 8.5" if code == "51" else "EC2 8.4.1, Fig. 8.1",
                    f"≥ max(5φ, 50) = {need:.0f} mm after the bend" if code == "51" else f"≥ r + φ + 5φ = {need:.0f} mm", f"{end:.0f} mm", end >= need - 1,
                    "NOT OK" if code == "51" else "REVIEW")
    an = det.get("anchorage") or []
    for a in (an if isinstance(an, list) else [an]):
        sig, leg = a.get("sigma_s_MPa"), a.get("leg_mm")
        if sig and leg and not a.get("straight_ok", True):
            _mandrel_81(p, a.get("label", "bars at the support"), a["phi_mm"], sig, max(a["cd_mm"] + a["phi_mm"] / 2, a["phi_mm"]), fck, gamma_c)
    top_poor = ctx.get("h", det.get("drawing", {}).get("h_mm", 0) or 0) > 250
    for r in rows:
        L = r["length_m"] * 1000
        if L > STOCK_MM:
            lap = l0[r["phi_mm"]]["poor" if top_poor and "top" in r["description"] else "good"]["l0_mm"]
            n = math.ceil((L - STOCK_MM) / (STOCK_MM - lap))
            p.check("Laps", f"Mark {r['mark']}: longer than a 12 m bar", "EC2 8.7.2, 8.7.3", f"{n} lap(s) of l0 = {lap} mm per bar, staggered",
                    f"{r['length_m']:.2f} m scheduled: add {n * lap / 1000:.2f} m per bar for the laps", False, "REVIEW")

    links = [r for r in rows if r["shape_code"] == "51"]
    if links:
        ph = links[0]["phi_mm"]
        p.typical.insert(0, {"kind": "link_hook", "title": "Link hook", "phi": ph, "mandrel": mandrel(ph), "hook": link_hook(ph)})
    mains = [r for r in rows if r["shape_code"] != "51"]
    big = max(mains, key=lambda r: r["phi_mm"])["phi_mm"]
    bond = l0[big]["good"]
    p.typical.insert(1 if links else 0, {"kind": "bar_bend", "title": "Standard 90° bend", "phi": big, "mandrel": mandrel(big), "straight": 5 * big, "min_leg": min_leg(big)})
    p.typical.insert(2 if links else 1, {"kind": "lap", "title": "Laps, staggered", "phi": big, "l0": bond["l0_mm"], "l0_poor": l0[big]["poor"]["l0_mm"], "stagger": math.ceil(0.3 * bond["l0_mm"])})
    p.notes += [
        "Keep laps apart along the member: at least 0.3 l0 clear between neighbouring laps (EC2 8.7.2(3)); bars of one lap may touch.",
        "Do not weld, heat or re-bend bars on site unless the engineer agrees.",
        "Check bar marks, cover and laps against this schedule before the concrete is ordered.",
    ]

    cnt = {"ok": sum(c["status"] == "OK" for c in p.checks), "review": sum(c["status"] == "REVIEW" for c in p.checks),
           "not_ok": sum(c["status"] == "NOT OK" for c in p.checks)}
    members = rows[0]["n_members"] if rows else 1
    det["provisions"] = {"checks": p.checks, "bending": bending, "laps": laps, "fixing": p.fixing, "notes": p.notes, "typical": p.typical, "counts": cnt,
                         "concrete_m3": round(vol, 3) if vol else None,
                         "steel_kg_m3": round(det["summary"]["total_mass_kg"] / members / vol, 1) if vol else None}
    bad = [c for c in p.checks if c["status"] == "NOT OK"]
    if bad:
        det.setdefault("warnings", []).extend(f"Detailing limit not met ({c['ref']}): {c['item']}: {c['required']}; provided {c['provided']}." for c in bad)
    return det


def report_rows(det: Dict) -> List[Dict]:
    """{ref, calc, out} rows: the checks, then bends and laps."""
    pv = det.get("provisions")
    if not pv:
        return []
    rows = [{"ref": c["ref"], "calc": f"{c['item']}: {c['required']}; provided {c['provided']}", "out": c["status"]} for c in pv["checks"]]
    for b in pv["bending"]:
        rows.append({"ref": f"Bends, mark {b['mark']}", "calc": f"mandrel {b['mandrel_mm']:.0f} mm (EC2 Table 8.1N); length along the bar centreline, bends allowed for",
                     "out": f"{b['cut_length_m']:.3f} m"})
    for l in pv["laps"]:
        g, q = l["good"], l["poor"]
        rows.append({"ref": f"EC2 8.4, 8.7, Y{l['phi_mm']:.0f}", "calc": f"full-strength l_bd / l0 (α1-α5 = 1, α6 = 1.5): good bond {g['lbd_mm']} / {g['l0_mm']} mm; "
                                                                        f"poor bond {q['lbd_mm']} / {q['l0_mm']} mm", "out": f"l0 = {g['l0_phi']}φ / {q['l0_phi']}φ"})
    return rows
