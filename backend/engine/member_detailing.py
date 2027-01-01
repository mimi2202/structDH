"""
Reinforcement detailing and bar schedules for the continuous beam, the
continuous one-way slab, the one-/two-way slab panel and the column, laid out
like the footing and beam detailing (engine/foundation_detailing.py,
engine/beam_detailing.py): bar marks, callouts, a BS 8666-style schedule
(cut length = sum of the shape dimensions, no bend deduction), report rows and
drawing data.

Simplified curtailment rules (uniformly loaded members, spans within about
15 % of each other); stated in every report:
  * top bars over an internal support: 0.30 x the longer adjacent span each
    side of the support centreline;
  * top bars at a simple end support (partial fixity, EC2 9.2.1.2(1) beams,
    9.3.1.2(2) slabs): 0.20 x the end span beyond the support face, bent down
    into the support;
  * bottom bars: into internal supports max(10 phi, 100) beyond the face (EC2
    9.2.1.5(1)); at simple end supports anchored for F_E = V_Ed / 2 (EC2
    9.2.1.4), bent up when a straight bar does not fit;
  * slab distribution steel >= 20 % of the main steel, spacing <= min(3h,
    400), the limit at sections of greatest moment (EC2 9.3.1.1(2), (3)).
Support widths default to 230 mm (a block wall); spans are between support
centrelines.
"""
import math
from typing import Dict, List, Optional

from engine.foundation_detailing import (
    lb_rqd, bond_strength, _alpha2_straight, lap_length, schedule_row, closed_link, summarise, bar_count,
)
from engine import detailing_rules as dr
from engine.beam_detailing import end_anchorage

LINK_START_MM = 50    # first link from the support face


def _c25(x: float) -> float:
    return math.ceil(x / 25.0) * 25.0


def _f25(x: float) -> float:
    return math.floor(x / 25.0) * 25.0


def _mark(i: int) -> str:
    return f"{i:02d}"


def _slab_count(length_mm: float, s: float) -> int:
    """Bars in a slab layer: number of spaces over the dimension (rounded up so
    the spacing is never exceeded) + 1, e.g. 5000 / 250 = 20 spaces -> 21 bars."""
    return int(math.ceil(max(length_mm, 0) / s - 1e-9)) + 1


def _bays(length_mm: float, d: float, s: float) -> int:
    """Bars in a layer that starts and stops one effective depth d from the
    support faces: (length - d at each supported end, taken off by the caller)
    / s + 1. A remainder under 5 % of a spacing does not earn another bar."""
    return int(math.ceil(max(length_mm, 0) / s - 0.05)) + 1


def _call(n: int, phi: float, mark: str, s: float, where: str) -> str:
    """Slab callout, e.g. 15Y12-02-250B: number, size, mark, spacing, layer
    (B outer bottom, NB inner bottom, T outer top, NT inner top)."""
    return f"{n}Y{phi:.0f}-{mark}-{s:.0f}{where}"


def _returned(run: float, h: float, cover: float, phi: float, rets: List[float], under: float = 0.0):
    """Bottom bar bent up at its simple ends and returned in the top of the slab.
    rets = return lengths past the end cover, [start, end], 0 = straight end.
    -> (shape, dims, sketch) or None when the slab is too thin for the two bends."""
    v = math.floor((h - 2 * cover - under) / 5.0) * 5.0
    if v < dr.mandrel(phi) + 2 * phi:
        return None
    if all(rets):
        return "99", {"A": rets[0], "B": v, "C": run, "D": v, "E": rets[1]}, [["A", 180], ["B", 270], ["C", 360], ["D", 450], ["E", 540]]
    return "21", {"A": max(rets), "B": v, "C": run}, [["A", 180], ["B", 270], ["C", 360]]


def _area(phi: float) -> float:
    return math.pi * phi ** 2 / 4


def _report(det: Dict, rules: List[str]) -> List[Dict]:
    rows = [{"ref": "Rules", "calc": r, "out": "adopted"} for r in rules]
    for a in det.get("anchorage", []) or []:
        if a.get("straight_ok") is None:
            continue
        rows.append({"ref": "EC2 9.2.1.4", "calc": f"{a['label']}: F_E = V_Ed/2 = {a['F_E_kN']:.2f} kN; σ = {a['sigma_s_MPa']:.1f} MPa; "
                                                   f"l_b,rqd = {a['lb_rqd_mm']:.0f}, l_b,min = {a['lb_min_mm']:.0f}; straight l_bd = {a['lbd_straight_mm']:.0f} vs {a['available_mm']:.0f} available",
                     "out": ("straight OK" if a["straight_ok"] else f"bent up, leg {a['leg_mm']:.0f} mm") + f": {a['status']}"})
    for r in det["schedule"]:
        dims = ", ".join(f"{k} {v}" for k, v in r["dims_mm"].items())
        rows.append({"ref": f"Mark {r['mark']}", "calc": f"{r.get('callout', '')}: {r['description']}; shape {r['shape_code']} ({dims}); {r['length_m']:.3f} m each",
                     "out": f"{r['total_length_m']:.2f} m, {r['mass_kg']:.2f} kg"})
    rows.append({"ref": "Schedule", "calc": "Total reinforcement (cut length = sum of shape dimensions, no bend deduction)",
                 "out": f"{det['summary']['total_mass_kg']:.2f} kg"})
    for w in det.get("warnings", []):
        rows.append({"ref": "Note", "calc": w, "out": "-"})
    return rows + dr.report_rows(det)


# --------------------------------------------------------------------- beams
def continuous_beam_detailing(*, spans_mm: List[float], b: float, h: float, cover: float, link_phi: float,
                              bottom: List[Dict], supports: List[Dict], end_fixed: bool,
                              fck: float, fyk: float, support_width_mm: float = 230.0,
                              n_members: int = 1, hanger_phi: float = 12.0) -> Dict:
    """bottom[j] = {n, phi} per span; supports[i] = {n, phi, link_s, V_kN} for i = 0..n_spans."""
    n = len(spans_mm)
    a = support_width_mm
    xs = [a / 2]
    for L in spans_mm:
        xs.append(xs[-1] + L)
    overall = xs[-1] + a / 2
    c_bar = cover + link_phi
    warnings: List[str] = []
    rows: List[Dict] = []
    bars: List[Dict] = []
    anchorage: List[Dict] = []
    mk = 1
    lap12 = lap_length(hanger_phi, fyk, fck) / dr.eta1_top(h)     # top bars: poor bond when h > 250 (EC2 Fig. 8.2)

    # bottom bars, one mark per span
    for j, L in enumerate(spans_mm):
        nb, phi = bottom[j]["n"], bottom[j]["phi"]
        ext_int = max(10 * phi, 100.0)
        legs = {}
        ends = []
        for side, i in (("L", j), ("R", j + 1)):
            face = xs[i] + (a / 2 if side == "L" else -a / 2)
            is_end = i in (0, n)
            if is_end and not end_fixed:
                gap = (b - 2 * c_bar - nb * phi) / max(nb - 1, 1)
                an = end_anchorage(phi=phi, n_bars=nb, VEd_kN=supports[i]["V_kN"], cover=cover, support_mm=a,
                                   h=h, link_phi=link_phi, fck=fck, fyk=fyk, spacing_clear=gap)
                an["label"] = f"Span {j + 1} bottom bars at support {i + 1}"
                anchorage.append(an)
                legs[side] = an["leg_mm"]
                ends.append(cover if i == 0 else overall - cover)
            elif is_end:
                ends.append(cover if i == 0 else overall - cover)
            else:
                ends.append(face - ext_int if side == "L" else face + ext_int)
        run = ends[1] - ends[0]
        lL, lR = legs.get("L", 0), legs.get("R", 0)
        if lL or lR:
            dims = {"A": lL or 0, "B": run, "C": lR or 0}
            shape = "21" if (lL and lR) else "11"
            if shape == "11":
                dims = {"A": max(lL, lR), "B": run}
        else:
            dims, shape = {"A": run}, "00"
        m = _mark(mk); mk += 1
        r = schedule_row(m, phi, nb, n_members, shape, dims, f"span {j + 1} bottom bars")
        r["callout"] = f"{nb}-Y{phi:.0f}-{m}"
        rows.append(r)
        bars.append({"mark": m, "layer": "bottom", "x1": ends[0], "x2": ends[1], "legL": lL, "legR": lR, "label": f"{r['callout']} (B)", "span": j})

    # top bars over every support
    top_ext = []
    for i in range(n + 1):
        nt, phi = supports[i]["n"], supports[i]["phi"]
        if i in (0, n):
            L = spans_mm[0] if i == 0 else spans_mm[-1]
            reach = (0.30 if end_fixed else 0.20) * L
            if i == 0:
                x1, x2 = cover, xs[0] + a / 2 + reach
            else:
                x1, x2 = xs[-1] - a / 2 - reach, overall - cover
            leg = dr.end_leg(h, c_bar, phi)
            dims, shape = {"A": leg, "B": x2 - x1}, "11"
            desc = f"top bars at end support {i + 1} ({'fixed' if end_fixed else 'partial fixity'}), bent down"
            legL, legR = (leg, 0) if i == 0 else (0, leg)
        else:
            Lmax = max(spans_mm[i - 1], spans_mm[i])
            x1, x2 = xs[i] - 0.30 * Lmax, xs[i] + 0.30 * Lmax
            dims, shape = {"A": x2 - x1}, "00"
            desc = f"top bars over support {i + 1}, 0.30 x {Lmax:.0f} each side"
            legL = legR = 0
        m = _mark(mk); mk += 1
        r = schedule_row(m, phi, nt, n_members, shape, dims, desc)
        r["callout"] = f"{nt}-Y{phi:.0f}-{m}"
        rows.append(r)
        bars.append({"mark": m, "layer": "top", "x1": x1, "x2": x2, "legL": legL, "legR": legR, "label": f"{r['callout']} (T)", "support": i})
        top_ext.append((x1, x2))

    # hangers between the support top bars (2 bars, lapped)
    for j in range(n):
        left_end = top_ext[j][1]
        right_start = top_ext[j + 1][0]
        if right_start - left_end <= 0:
            continue
        x1, x2 = left_end - lap12, right_start + lap12
        m = _mark(mk); mk += 1
        r = schedule_row(m, hanger_phi, 2, n_members, "00", {"A": x2 - x1}, f"span {j + 1} hangers, lapped {lap12:.0f} with the support bars")
        r["callout"] = f"2-Y{hanger_phi:.0f}-{m}"
        rows.append(r)
        bars.append({"mark": m, "layer": "top", "x1": x1, "x2": x2, "legL": 0, "legR": 0, "label": f"{r['callout']} (T)", "dashed": True, "span": j})

    # links: one mark, spacing per span = the closer of its two supports
    la, lb = b - 2 * cover, h - 2 * cover
    link_zones = []
    total_links = 0
    for j, L in enumerate(spans_mm):
        s = min(supports[j]["link_s"], supports[j + 1]["link_s"])
        clear = L - a
        cnt = int(math.floor(max(clear - 2 * LINK_START_MM, 0) / s + 1e-9)) + 1
        total_links += cnt
        x1 = xs[j] + a / 2 + LINK_START_MM
        link_zones.append({"x1": x1, "x2": x1 + (cnt - 1) * s, "spacing": s, "n": cnt, "span": j})
    m = _mark(mk); mk += 1
    r = closed_link(m, link_phi, total_links, n_members, la, lb, "closed links, 2 legs")
    r.update(callout=", ".join(f"{z['n']}-Y{link_phi:.0f}-{m}-{z['spacing']:.0f}" for z in link_zones))
    rows.append(r)
    for z in link_zones:
        z["label"] = f"{z['n']}-Y{link_phi:.0f}-{m}-{z['spacing']:.0f}"

    if end_fixed:
        warnings.append("Continuous (monolithic) end supports: the end top bars are anchored into the supporting member; detail their anchorage there.")
    status = "OK" if all(x["status"] == "OK" for x in anchorage) else "NOT OK"
    det = {
        "element": "continuous_beam", "status": status, "warnings": warnings, "anchorage": anchorage,
        "schedule": rows, "summary": summarise(rows),
        "drawing": {"kind": "elevation", "overall_mm": overall, "h_mm": h, "b_mm": b, "cover_mm": cover,
                    "support_width_mm": a, "supports_x": xs, "spans_mm": spans_mm, "bars": bars,
                    "links": link_zones, "link_phi": link_phi,
                    "section": {"bottom": bottom[0], "top": {"n": 2, "phi": hanger_phi}}},
    }
    dr.attach(det, fck=fck, fyk=fyk, h=h, bottom=bottom, supports=supports)
    det["report_rows"] = _report(det, [
        "Spans between support centrelines; overall length = sum of spans + support width.",
        "Top bars over internal supports: 0.30 x longer adjacent span each side of the centreline.",
        f"Top bars at {'fixed' if end_fixed else 'simple'} end supports: {'0.30' if end_fixed else '0.20 (partial fixity, EC2 9.2.1.2(1))'} x end span beyond the face, bent down.",
        "Bottom bars into internal supports max(10φ, 100) beyond the face (EC2 9.2.1.5(1)); at simple ends anchored for F_E = V_Ed/2 (EC2 9.2.1.4).",
        f"Hangers 2Y{hanger_phi:.0f} in each span, lapped l0 = {lap12:.0f} mm with the support bars (EC2 8.7.3; η1 = {dr.eta1_top(h)} for top bars, Fig. 8.2).",
        "Links from 50 mm inside each support face, at the closer spacing of the span's two supports.",
    ])
    return det


# ---------------------------------------------------------- continuous slab
def _dist_bars(As_main_per_m: float, h: float, phi: float = 10.0, spacing: Optional[float] = None, s_cap: float = 400.0) -> Dict:
    """Distribution steel. spacing = the designer's, used as entered: the
    smallest bar that then gives 20 % of the main steel (EC2 9.3.1.1(2))."""
    need = 0.2 * As_main_per_m
    if spacing:
        phi = next((p for p in (10.0, 12.0, 16.0) if _area(p) * 1000 / spacing >= need), 16.0)
        return {"phi": phi, "spacing": float(spacing), "As_req": need, "user": True}
    s_max = min(3.0 * h, 400.0, s_cap)
    s = _f25(min(_area(phi) * 1000 / need if need else s_max, s_max))
    if s < 100:
        phi = 12.0
        s = _f25(min(_area(phi) * 1000 / need, s_max))
    return {"phi": phi, "spacing": max(s, 75.0), "As_req": need}


def continuous_slab_detailing(*, spans_mm: List[float], h: float, cover: float, spans: List[Dict], supports: List[Dict],
                              end_fixed: List[bool], fck: float, fyk: float, slab_width_mm: float = 1000.0,
                              support_width_mm: float = 230.0, n_members: int = 1, dist_spacing: Optional[float] = None) -> Dict:
    """spans[j] = {phi, s}; supports[i] = {phi, s, V_kN (per m)}; end_fixed = [start, end].
    At a simple end whose top steel is the span's own bar and spacing, the
    bottom bars are bent up and returned 0.2 L in the top instead of fixing
    separate top bars."""
    n = len(spans_mm)
    a = support_width_mm
    W = slab_width_mm
    xs = [a / 2]
    for L in spans_mm:
        xs.append(xs[-1] + L)
    overall = xs[-1] + a / 2
    rows, bars, anchorage, warnings = [], [], [], []
    mk = 1
    d_eff = h - cover - spans[0]["phi"] / 2
    returned = {}                    # end support index -> return length past the face
    for i, j in ((0, 0), (n, n - 1)):
        same = (supports[i]["phi"], supports[i]["s"]) == (spans[j]["phi"], spans[j]["s"])
        if not end_fixed[0 if i == 0 else 1] and same and _returned(1, h, cover, spans[j]["phi"], [1, 0]):
            returned[i] = 0.20 * spans_mm[j]
    for j, L in enumerate(spans_mm):
        phi, s = spans[j]["phi"], spans[j]["s"]
        nb = _slab_count(W, s)
        ext_int = max(10 * phi, 100.0)
        ends, legs = [], {}
        for side, i in (("L", j), ("R", j + 1)):
            face = xs[i] + (a / 2 if side == "L" else -a / 2)
            is_end = i in (0, n)
            if is_end:
                ends.append(cover if i == 0 else overall - cover)
                if not end_fixed[0 if i == 0 else 1]:
                    As_m = _area(phi) * 1000 / s
                    # per metre: F_E = V/2 on the steel per metre; one bar carries sigma = F_E / A_s,m
                    F_E = supports[i]["V_kN"] / 2
                    sigma = F_E * 1000 / As_m
                    an2 = end_anchorage(phi=phi, n_bars=1, VEd_kN=2 * sigma * _area(phi) / 1000, cover=cover, support_mm=a,
                                        h=h, link_phi=0, fck=fck, fyk=fyk, spacing_clear=s - phi)
                    an2.update(F_E_kN=round(F_E, 2), As_mm2=round(As_m, 0), sigma_s_MPa=round(sigma, 1),
                               label=f"Span {j + 1} bottom bars at support {i + 1} (per m)")
                    anchorage.append(an2)
                    legs[side] = an2["leg_mm"]
            else:
                ends.append(face - ext_int if side == "L" else face + ext_int)
        run = ends[1] - ends[0]
        lL, lR = legs.get("L", 0), legs.get("R", 0)
        if lL and lR:
            dims, shape = {"A": lL, "B": run, "C": lR}, "21"
        elif lL or lR:
            dims, shape = {"A": max(lL, lR), "B": run}, "11"
        else:
            dims, shape = {"A": run}, "00"
        rets = [(a - cover) + returned[i] if i in returned else 0 for i in (j if j == 0 else -1, j + 1 if j == n - 1 else -1)]
        sketch = None
        if any(rets):
            shape, dims, sketch = _returned(run, h, cover, phi, rets)
            lL, lR = (0 if rets[0] else lL), (0 if rets[1] else lR)
        m = _mark(mk); mk += 1
        r = schedule_row(m, phi, nb, n_members, shape, dims,
                         f"span {j + 1} bottom bars (main)" + (", bent up and returned 0.2 L in the top at the simple end" if any(rets) else ""))
        if sketch:
            r["sketch"] = sketch
        r["callout"] = _call(nb, phi, m, s, "B")
        r["spacing_mm"] = s
        rows.append(r)
        bars.append({"mark": m, "layer": "bottom", "x1": ends[0], "x2": ends[1], "legL": lL, "legR": lR, "retL": rets[0], "retR": rets[1],
                     "label": r["callout"], "n": nb, "span": j})

    top_ranges = []
    zones = []                       # where the top distribution bars go: [face, far end], count
    for i in range(n + 1):
        phi, s = supports[i]["phi"], supports[i]["s"]
        faces = ([] if i == 0 else [(xs[i] - a / 2, -1)]) + ([] if i == n else [(xs[i] + a / 2, 1)])
        if i in returned:
            top_ranges.append((cover, a + returned[i]) if i == 0 else (overall - a - returned[i], overall - cover))
            zones += [{"x1": min(f, f + q * returned[i]), "x2": max(f, f + q * returned[i]), "support": i} for f, q in faces]
            continue
        if not phi or not s:
            continue
        nt = _slab_count(W, s)
        if i in (0, n):
            L = spans_mm[0] if i == 0 else spans_mm[-1]
            fixed = end_fixed[0 if i == 0 else 1]
            reach = (0.30 if fixed else 0.20) * L
            x1, x2 = (cover, xs[0] + a / 2 + reach) if i == 0 else (xs[-1] - a / 2 - reach, overall - cover)
            leg = dr.end_leg(h, cover, phi)
            dims, shape = {"A": leg, "B": x2 - x1}, "11"
            desc = f"top bars at end support {i + 1} ({'fixed' if fixed else 'partial fixity, EC2 9.3.1.2(2)'})"
            legL, legR = (leg, 0) if i == 0 else (0, leg)
        else:
            Lmax = max(spans_mm[i - 1], spans_mm[i])
            x1, x2 = xs[i] - 0.30 * Lmax, xs[i] + 0.30 * Lmax
            dims, shape = {"A": x2 - x1}, "00"
            desc = f"top bars over support {i + 1}, 0.30 x {Lmax:.0f} each side"
            legL = legR = 0
        m = _mark(mk); mk += 1
        r = schedule_row(m, phi, nt, n_members, shape, dims, desc)
        r["callout"] = _call(nt, phi, m, s, "T")
        r["spacing_mm"] = s
        rows.append(r)
        bars.append({"mark": m, "layer": "top", "x1": x1, "x2": x2, "legL": legL, "legR": legR, "label": r["callout"], "n": nt, "support": i})
        top_ranges.append((x1, x2))
        zones += [{"x1": min(f, x2 if q > 0 else x1), "x2": max(f, x2 if q > 0 else x1), "support": i} for f, q in faces]

    # distribution bars: bottom over the whole length, top under each top-bar group
    As_main = max(_area(sp["phi"]) * 1000 / sp["s"] for sp in spans)
    dist = _dist_bars(As_main, h, spacing=dist_spacing)
    ds = dist["spacing"]
    bot_n = [_bays(L - a - 2 * d_eff, 0, ds) for L in spans_mm]     # each span, d from the support faces
    nd_bot = sum(bot_n)
    for z in zones:
        z["n"] = _bays(z["x2"] - z["x1"] - d_eff, 0, ds)
    m = _mark(mk); mk += 1
    r = schedule_row(m, dist["phi"], nd_bot, n_members, "00", {"A": W - 2 * cover}, "bottom distribution bars (across the width)")
    r["callout"] = _call(nd_bot, dist["phi"], m, ds, "NB")
    r["spacing_mm"] = ds
    rows.append(r)
    dist_draw = {"bottom": {"mark": m, "label": r["callout"],
                            "zones": [{"x1": xs[j] + a / 2, "x2": xs[j + 1] - a / 2, "n": bot_n[j]} for j in range(n)]}}
    nd_top = sum(z["n"] for z in zones)
    if nd_top:
        m2 = _mark(mk); mk += 1
        r2 = schedule_row(m2, dist["phi"], nd_top, n_members, "00", {"A": W - 2 * cover}, "top distribution bars (under the top bars)")
        r2["callout"] = _call(nd_top, dist["phi"], m2, ds, "NT")
        r2["spacing_mm"] = ds
        rows.append(r2)
        dist_draw["top"] = {"mark": m2, "label": r2["callout"], "zones": zones}

    status = "OK" if all(x["status"] == "OK" for x in anchorage) else "NOT OK"
    det = {
        "element": "continuous_slab", "status": status, "warnings": warnings, "anchorage": anchorage,
        "schedule": rows, "summary": summarise(rows), "distribution": dist, "slab_width_mm": W,
        "drawing": {"kind": "elevation", "slab": True, "overall_mm": overall, "h_mm": h, "cover_mm": cover,
                    "support_width_mm": a, "supports_x": xs, "spans_mm": spans_mm, "bars": bars, "links": [],
                    "width_mm": W, "d_mm": d_eff, "end_fixed": list(end_fixed),
                    "dist": {"phi": dist["phi"], "spacing": ds, "top_ranges": top_ranges, **dist_draw}},
    }
    edges = [(supports[i], spans[0 if i == 0 else -1]) for i in (0, n) if supports[i]["phi"] and supports[i]["s"]]
    edge = None
    if edges:
        sp, bt = min(edges, key=lambda e: _area(e[0]["phi"]) / e[0]["s"])
        edge = {"top_As": _area(sp["phi"]) * 1000 / sp["s"], "span_As": _area(bt["phi"]) * 1000 / bt["s"]}
    dr.attach(det, fck=fck, fyk=fyk, h=h, cover=cover, dist={**dist}, Lx=overall, Ly=W, edge=edge,
              main=_distinct([{"name": f"bottom bars, span {j + 1}", **sp} for j, sp in enumerate(spans)]
                             + [{"name": f"top bars, support {i + 1}", "phi": sp["phi"], "s": sp["s"], "top": True} for i, sp in enumerate(supports) if sp["phi"] and sp["s"]]),
              top_runs=[x2 - x1 for x1, x2 in top_ranges], top_along=W)
    det["report_rows"] = _report(det, [
        f"Schedule for a slab width of {W:.0f} mm{' (per metre strip: enter the real width for a full schedule)' if W == 1000 else ''}; spans between support centrelines.",
        "Top bars over internal supports: 0.30 x longer adjacent span each side of the centreline.",
        ("Simple end supports: the bottom bars are bent up and returned 0.20 x end span beyond the face in the top (partial fixity, EC2 9.3.1.2(2))." if returned
         else "Top bars at simple end supports: 0.20 x end span beyond the face (partial fixity, EC2 9.3.1.2(2)), bent down."),
        "Distribution bars start one effective depth d from the support faces: number = (length - d at each face) / spacing + 1.",
        "Bottom bars into internal supports max(10φ, 100) beyond the face; at simple ends anchored for F_E = V_Ed/2 per metre (EC2 9.2.1.4).",
        f"Distribution bars Y{dist['phi']:.0f} @ {dist['spacing']:.0f}{' (spacing set by the designer)' if dist.get('user') else ''}: ≥ 0.2 A_s,main = {dist['As_req']:.0f} mm²/m, spacing ≤ min(3h, 400) (EC2 9.3.1.1).",
    ])
    return det


def _distinct(layers: List[Dict]) -> List[Dict]:
    """One entry per bar size, spacing and face (a slab repeats the same bars in many spans)."""
    out: Dict = {}
    for x in layers:
        key = (x["phi"], x["s"], bool(x.get("top")))
        if key in out:
            out[key]["alike"] += 1
        else:
            out[key] = {**x, "alike": 0}
    return [{**x, "name": x["name"] + (f" and {x['alike']} alike" if x["alike"] else "")} for x in out.values()]


# --------------------------------------------------------- cantilever slab
def cantilever_slab_detailing(*, span_mm: float, width_mm: Optional[float], h: float, cover: float, top: Dict,
                              fck: float, fyk: float, support_width_mm: float = 230.0, n_members: int = 1,
                              dist_spacing: Optional[float] = None) -> Dict:
    """Cantilever one-way slab. The main bars are at the top: bent down at the
    free end and run back over the support into the slab behind it by
    1.5 x the cantilever or l_bd at full stress, whichever is longer. Nominal
    bottom bars (not an EC2 requirement) carry the soffit in shrinkage and
    while the props are in."""
    a, L, W = support_width_mm, span_mm, width_mm or 1000.0
    phi, s = top["phi"], top["s"]
    cd = min(cover, (s - phi) / 2)
    lb = lb_rqd(phi, fyk / 1.15, fck) / dr.eta1_top(h)
    lbd = max(_alpha2_straight(phi, cd) * lb, 0.3 * lb, 10 * phi, 100.0)
    back = _c25(max(1.5 * L, lbd + a / 2))
    overall = back + L
    leg = dr.end_leg(h, cover, phi)
    dist = _dist_bars(_area(phi) * 1000 / s, h, spacing=dist_spacing)
    ds = dist["spacing"]
    rows: List[Dict] = []

    def add(ph, n, shape, dims, desc, sp, where):
        m = _mark(len(rows) + 1)
        r = schedule_row(m, ph, n, n_members, shape, dims, desc)
        r["callout"], r["spacing_mm"] = _call(n, ph, m, sp, where), sp
        rows.append(r)
        return r

    face_in = back + a / 2 - max(10 * dist["phi"], 100.0)
    tip = overall - cover
    r1 = add(phi, _slab_count(W, s), "11", {"A": leg, "B": tip}, f"main top bars, {back:.0f} behind the support, bent down at the free end", s, "T")
    r2 = add(dist["phi"], _slab_count(W, ds), "00", {"A": tip - face_in}, "nominal bottom bars, from the support to the free end", ds, "B")
    nt, nb = _slab_count(tip, ds), _slab_count(tip - back - a / 2, ds)
    r3 = add(dist["phi"], nt, "00", {"A": W - 2 * cover}, "top distribution bars, under the main bars, one in the bend at the free end", ds, "NT")
    r4 = add(dist["phi"], nb, "00", {"A": W - 2 * cover}, "bottom distribution bars, one at the free end", ds, "NB")
    det = {
        "element": "cantilever_slab", "status": "OK", "anchorage": [], "distribution": dist, "slab_width_mm": W,
        "warnings": [f"The top bars need {back:.0f} mm of slab behind the support centreline. Check that the slab behind has that length, "
                     "and that it is held down against the cantilever moment.",
                     "Keep the cantilever propped until the concrete has reached its design strength."]
        + ([] if width_mm else ["Schedule for a 1 m wide strip (no panel width entered)."]),
        "schedule": rows, "summary": summarise(rows),
        "drawing": {"kind": "elevation", "slab": True, "cantilever": True, "overall_mm": overall, "h_mm": h, "cover_mm": cover,
                    "support_width_mm": a, "supports_x": [0, back, overall], "hatch_x": [back], "spans_mm": [back, L], "links": [],
                    "bars": [{"mark": r1["mark"], "layer": "top", "x1": 0, "x2": tip, "legL": 0, "legR": leg, "label": r1["callout"], "n": r1["n_bars"]},
                             {"mark": r2["mark"], "layer": "bottom", "x1": face_in, "x2": tip, "legL": 0, "legR": 0, "label": r2["callout"], "n": r2["n_bars"]}],
                    "width_mm": W, "d_mm": h - cover - phi / 2,
                    "dist": {"phi": dist["phi"], "spacing": ds, "bottom_from": back + a / 2, "top_ranges": [(cover, tip)],
                             "top": {"mark": r3["mark"], "label": r3["callout"], "zones": [{"x1": cover, "x2": tip, "n": nt}]},
                             "bottom": {"mark": r4["mark"], "label": r4["callout"], "zones": [{"x1": back + a / 2, "x2": tip, "n": nb}]}}},
    }
    dr.attach(det, fck=fck, fyk=fyk, h=h, cover=cover, main=[{"name": "main top bars", "phi": phi, "s": s, "top": True}], dist=dist,
              Lx=L, Ly=W, top_runs=[tip], top_along=W)
    det["provisions"]["checks"].insert(0, {
        "group": "Anchorage", "item": "Main top bars behind the support", "ref": "EC2 8.4.4", "status": "OK",
        "required": f"l_bd at f_yd = {lbd:.0f} mm from the support face", "provided": f"{back - a / 2:.0f} mm"})
    det["provisions"]["counts"]["ok"] += 1
    det["report_rows"] = _report(det, [
        f"Schedule for a slab width of {W:.0f} mm; cantilever measured from the support centreline.",
        f"Main top bars run back max(1.5 L, l_bd + half the support) = {back:.0f} mm (l_bd = {lbd:.0f} mm at f_yd).",
        f"Distribution bars Y{dist['phi']:.0f} @ {ds:.0f}: ≥ 0.2 A_s,main = {dist['As_req']:.0f} mm²/m, spacing ≤ min(3h, 400) (EC2 9.3.1.1).",
        "Nominal bottom bars at the distribution spacing: good practice, not an EC2 requirement.",
    ])
    return det


# ------------------------------------------------------------- slab panels
def slab_panel_detailing(*, slab_type: str, lx_mm: float, ly_mm: Optional[float], h: float, cover: float,
                         bottom_x: Dict, bottom_y: Optional[Dict], top_x: Optional[Dict], top_y: Optional[Dict],
                         x_cont_ends: int, y_cont_ends: int, fck: float, fyk: float, V_kN: float = 0.0,
                         support_width_mm: float = 230.0, n_members: int = 1, edge_top: Optional[Dict] = None,
                         dist_spacing: Optional[float] = None) -> Dict:
    """One-way: bars span x (lx); ly = width of the panel (1000 if not given).
    Two-way: x = short span, in the outer layers. *_ends = number of continuous
    edges (0, 1, 2) for the bars spanning that direction; a single continuous
    edge is at the end (right / bottom of the plan).

    Simple (discontinuous) edges: the bottom bars are bent up and returned
    0.2 L in the top, so the top steel there is the span bar at the span
    spacing. Separate top bars only when a different top bar or spacing was
    designed or entered (one-way top_x, two-way edge_top), or the slab is too
    thin for the two bends. Top bars over continuous edges: 0.3 L each side.
    Distribution bars go under every top-bar zone. Bars start d from the faces."""
    a = support_width_mm
    one_way = slab_type == "one_way"
    Ly = ly_mm or 1000.0
    span = {"x": lx_mm, "y": Ly}
    bottom = {"x": bottom_x, "y": None if one_way else bottom_y}
    top = {"x": top_x, "y": None if one_way else top_y}
    ends = {"x": x_cont_ends, "y": 0 if one_way else y_cont_ends}
    dirs = ["x"] if one_way else ["y", "x"]                 # two-way: the long bars first (mark 01), then the short
    other = {"x": "y", "y": "x"}
    d_eff = h - cover - bottom_x["phi"] / 2
    cont = lambda dirn, k: ends[dirn] == 2 or (ends[dirn] == 1 and k == 1)
    rows, warnings, anchorage, groups = [], [], [], []

    def add(phi, n, shape, dims, desc, s, where, sketch=None):
        m = _mark(len(rows) + 1)
        r = schedule_row(m, phi, n, n_members, shape, dims, desc)
        r["callout"], r["spacing_mm"] = _call(n, phi, m, s, where), s
        if sketch:
            r["sketch"] = sketch
        rows.append(r)
        return r

    def across(dirn, s):
        """Bars spanning dirn, laid out over the other direction."""
        w = span[other[dirn]]
        return _slab_count(w, s) if one_way else _bays(w - a - 2 * d_eff, 0, s)

    # ---- bottom bars, returned at the simple edges
    edge_bars = {}                                          # (dirn, k) -> separate top bar at a simple edge
    for dirn in dirs:
        phi, s = bottom[dirn]["phi"], bottom[dirn]["s"]
        under = bottom_x["phi"] if dirn == "y" else 0.0     # the long bars lie on the short ones
        sep = top_x if one_way else edge_top
        ret_ok = (not sep or (sep["phi"], sep["s"]) == (phi, s)) and _returned(1, h, cover, phi, [1, 0], under) is not None
        ext, rets = [], []
        for k in range(2):
            ext.append(max(10 * phi, 100.0) if cont(dirn, k) else a - cover)
            simple = not cont(dirn, k)
            rets.append((a - cover) + 0.20 * span[dirn] if simple and ret_ok else 0)
            if simple and not ret_ok:
                edge_bars[(dirn, k)] = sep or {"phi": phi, "s": s}
        run = (span[dirn] - a) + sum(ext)
        shape, dims, sketch = ("00", {"A": run}, None) if not any(rets) else _returned(run, h, cover, phi, rets, under)
        name = "main bottom bars" if one_way else f"bottom bars, {'short' if dirn == 'x' else 'long'} span"
        n = across(dirn, s)
        r = add(phi, n, shape, dims, name + (f", returned 0.2 L in the top at {'both edges' if all(rets) else 'the simple edge'}" if any(rets) else ""),
                s, "B" if dirn == "x" else "NB", sketch)
        groups.append({"mark": r["mark"], "layer": "bottom", "dir": dirn, "label": r["callout"], "ext": ext, "returns": rets, "n": n})

    dist = None
    if one_way:
        dist = _dist_bars(_area(bottom_x["phi"]) * 1000 / bottom_x["s"], h, spacing=dist_spacing)
        nd = _bays(lx_mm - a - 2 * d_eff, 0, dist["spacing"])
        r = add(dist["phi"], nd, "00", {"A": Ly - 2 * cover}, "bottom distribution bars (along the width)", dist["spacing"], "NB")
        groups.append({"mark": r["mark"], "layer": "bottom", "dir": "y", "label": r["callout"], "ext": [0, 0], "returns": [0, 0], "n": nd, "dist": True})

    # ---- top bars; the same bar at both edges of a direction shares a mark
    zones = {"x": [], "y": []}                              # top zones of the bars spanning dirn
    for dirn in dirs:
        L = span[dirn]
        made = []
        for k, which in ((0, "start"), (1, "end")):
            fixed = cont(dirn, k)
            zones[dirn].append({"edge": which, "len": (0.30 if fixed else 0.20) * L})
            bar = (top[dirn] or bottom[dirn]) if fixed else edge_bars.get((dirn, k))
            if bar:
                made.append((which, fixed, bar))
        for fixed in (True, False):
            same = [m for m in made if m[1] == fixed]
            if not same:
                continue
            phi, s = same[0][2]["phi"], same[0][2]["s"]
            reach = (0.30 if fixed else 0.20) * L
            n = across(dirn, s)
            where = "" if one_way else f", {'short' if dirn == 'x' else 'long'} span"
            if fixed:
                r = add(phi, n * len(same), "00", {"A": a + 2 * reach}, f"top bars over the continuous edge{'s' if len(same) > 1 else ''}{where}, 0.3 L each side", s, "T")
            else:
                r = add(phi, n * len(same), "11", {"A": dr.end_leg(h, cover, phi), "B": (a - cover) + reach},
                        f"top bars at the simple edge{'s' if len(same) > 1 else ''}{where}, 0.2 L, bent down (EC2 9.3.1.2(2))", s, "T")
            for which, _, _ in same:
                groups.append({"mark": r["mark"], "layer": "top", "dir": dirn, "edge": which, "reach": reach, "fixed": fixed, "label": r["callout"], "n": n,
                               "phi": phi, "s": s})

    # ---- distribution bars under every top zone, tied across the top bars
    if not one_way:
        tops = [_area(b["phi"]) * 1000 / b["s"] for b in [bottom_x, bottom_y] + [g for g in groups if g["layer"] == "top"]]
        dist = _dist_bars(max(tops), h, spacing=dist_spacing, s_cap=300.0)
    for dirn in dirs:
        for z in zones[dirn]:
            z["n"] = _bays(z["len"] - d_eff, 0, dist["spacing"])
        o = other[dirn]
        length = Ly - 2 * cover if one_way else (span[o] - a) + sum(max(10 * dist["phi"], 100.0) if cont(o, k) else a - cover for k in range(2))
        n = sum(z["n"] for z in zones[dirn])
        r = add(dist["phi"], n, "00", {"A": length}, f"top distribution bars, under the top bars{'' if one_way else ' of the ' + ('short' if dirn == 'x' else 'long') + ' span'}",
                dist["spacing"], "NT")
        groups.append({"mark": r["mark"], "layer": "dist_top", "dir": o, "label": r["callout"], "zones": zones[dirn], "n": n})

    # ---- anchorage of the main bars at the simple supports (one-way)
    if one_way and x_cont_ends < 2:
        phi, s = bottom_x["phi"], bottom_x["s"]
        As_m = _area(phi) * 1000 / s
        sigma = (V_kN / 2) * 1000 / As_m if As_m else 0
        an = end_anchorage(phi=phi, n_bars=1, VEd_kN=2 * sigma * _area(phi) / 1000, cover=cover, support_mm=a,
                           h=h, link_phi=0, fck=fck, fyk=fyk, spacing_clear=s - phi)
        an.update(F_E_kN=round(V_kN / 2, 2), As_mm2=round(As_m, 0), sigma_s_MPa=round(sigma, 1), label="Main bottom bars at the simple support (per m)")
        anchorage.append(an)
        if not an["straight_ok"] and not any(groups[0]["returns"]):
            warnings.append(f"Main bottom bars at the simple support need a bent end (leg {an['leg_mm']:.0f} mm), or a wider support.")
    if one_way and not ly_mm:
        warnings.append("One-way slab: schedule for a 1 m wide strip (no panel width entered).")
    if not one_way and x_cont_ends < 2 and y_cont_ends < 2:
        warnings.append("Corners where two discontinuous edges meet: provide torsion reinforcement (EC2 9.3.1.3) if the corner is held down; not scheduled here.")

    status = "OK" if all(x["status"] == "OK" for x in anchorage) else "NOT OK"
    det = {
        "element": "slab", "status": status, "warnings": warnings, "anchorage": anchorage, "distribution": dist,
        "schedule": rows, "summary": summarise(rows),
        "drawing": {"kind": "panel", "style": 2, "one_way": one_way, "lx_mm": lx_mm, "ly_mm": Ly, "h_mm": h, "cover_mm": cover, "d_mm": d_eff,
                    "support_width_mm": a, "x_cont_ends": x_cont_ends, "y_cont_ends": y_cont_ends, "groups": groups,
                    "dist": {"phi": dist["phi"], "spacing": dist["spacing"]}},
    }
    mains = [{"name": "bottom bars" if one_way else f"bottom bars, {'short' if d_ == 'x' else 'long'} span", **bottom[d_]} for d_ in dirs]
    tops_ = [g for g in groups if g["layer"] == "top"]
    mains += [{"name": f"top bars, {'span' if one_way else 'short span' if g['dir'] == 'x' else 'long span'} {g['edge']} edge", "phi": g["phi"], "s": g["s"], "top": True} for g in tops_]
    edge = None
    for dirn in dirs:
        for k in range(2):
            if not cont(dirn, k):
                b_, t_ = bottom[dirn], edge_bars.get((dirn, k), bottom[dirn])
                e_ = {"top_As": _area(t_["phi"]) * 1000 / t_["s"], "span_As": _area(b_["phi"]) * 1000 / b_["s"]}
                if edge is None or e_["top_As"] / e_["span_As"] < edge["top_As"] / edge["span_As"]:
                    edge = e_
    dr.attach(det, fck=fck, fyk=fyk, h=h, cover=cover, main=_distinct(mains), dist=dist, Lx=lx_mm, Ly=Ly, edge=edge,
              top_runs=[z["len"] for dirn in dirs for z in zones[dirn]], top_along=Ly if one_way else max(lx_mm, Ly))
    det["report_rows"] = _report(det, [
        "Panel dimensions between support centrelines; bars stop at the end cover at discontinuous edges and max(10φ, 100) beyond the face at continuous edges.",
        "Discontinuous edges: bottom bars bent up and returned 0.2 L beyond the face in the top (partial fixity, EC2 9.3.1.2(2))"
        + ("; separate top bars, bent down, where the top bar or spacing differs." if edge_bars else "."),
        "Top bars over continuous edges: 0.3 L of the span they follow, beyond each face (simplified rule).",
        "Where a direction has one continuous edge, it is drawn at the right / bottom of the plan.",
        (f"Main bars: panel width / spacing, rounded up, + 1." if one_way else
         f"Number of bars = (clear span − 2d) / spacing + 1: laying starts one effective depth d = {d_eff:.0f} mm from each support face."),
        f"Distribution bars Y{dist['phi']:.0f} @ {dist['spacing']:.0f}{' (spacing set by the designer)' if dist.get('user') else ''} under the top bars: number in each zone = (L_R − d) / spacing + 1, L_R = length of the top bar past the face.",
        "Layers: B outer bottom, NB inner bottom, T outer top, NT inner top.",
    ])
    return det


# ------------------------------------------------------------------ column
def column_detailing(*, levels: List[Dict], storey_height_mm: float, fck: float, fyk: float, n_members: int = 1) -> Dict:
    """levels: top storey first (as the engine returns them), each
    {level, b, h, cover, n_bars, phi, n_b_face, n_h_face, link_phi, s_max, s_red}."""
    rows, warnings, stack = [], [], []
    mk = 1
    H = storey_height_mm
    order = list(reversed(levels))            # bottom storey first
    for k, lv in enumerate(order):
        top_storey = k == len(order) - 1
        phi_above = order[k + 1]["phi"] if not top_storey else lv["phi"]
        l0 = _c25(lap_length(max(lv["phi"], phi_above), fyk, fck))
        bmax = max(lv["b"], lv["h"])
        name = str(lv["level"]).replace("_", " ")
        # main bars: storey height + lap into the storey above (top storey: to the
        # cover, then a 90 degree bend into the core or the roof beams)
        bob = 0
        if top_storey:
            bob = _c25(dr.min_leg(lv["phi"]))
            shape, dims = "11", {"A": H - lv["cover"], "B": bob}
            desc = f"{name}: main bars, top storey, bent over at the roof"
        else:
            shape, dims = "00", {"A": H + l0}
            desc = f"{name}: main bars, storey height + lap {l0:.0f} into the storey above"
        m = _mark(mk); mk += 1
        r = schedule_row(m, lv["phi"], lv["n_bars"], n_members, shape, dims, desc)
        r["callout"] = f"{lv['n_bars']}-Y{lv['phi']:.0f}-{m}"
        rows.append(r)
        # links: reduced spacing over the lap / floor zone at the bottom and below the floor at the top
        z_bot = max(l0, bmax)          # lap at the base (bottom storey: onto the foundation starters)
        z_top = bmax
        s, sr = lv["s_max"], lv["s_red"]
        mid = max(H - z_bot - z_top, 0)
        n_links = int(math.ceil(z_bot / sr)) + int(math.ceil(z_top / sr)) + int(math.ceil(mid / s)) + 1
        la, lb = lv["b"] - 2 * lv["cover"], lv["h"] - 2 * lv["cover"]
        m2 = _mark(mk); mk += 1
        r2 = closed_link(m2, lv["link_phi"], n_links, n_members, la, lb, f"{name}: links")
        r2.update(callout=f"{n_links}-Y{lv['link_phi']:.0f}-{m2}-{s:.0f}/{sr:.0f}")
        rows.append(r2)
        # EC2 9.5.3(6): no compression bar further than 150 mm from a restrained bar
        c_bar = lv["cover"] + lv["link_phi"] + lv["phi"] / 2
        ties = 0
        tie_across = 0.0          # a cross-tie spans the dimension across the face it restrains
        for face_len, nf, other in ((lv["b"], lv["n_b_face"], lv["h"]), (lv["h"], lv["n_h_face"], lv["b"])):
            if nf <= 2:
                continue
            pitch = (face_len - 2 * c_bar) / (nf - 1)
            restrained = [0, nf - 1]
            for i in range(1, nf - 1):
                if min(abs(i - j) for j in restrained) * pitch > 150:
                    restrained.append(i)
                    ties += 2            # one per opposite face pair -> a cross-tie restrains two bars
                    tie_across = max(tie_across, other)
        cross = None
        if ties:
            ties_per_set = ties // 2
            n_ct = ties_per_set * n_links
            length_ct = tie_across - 2 * lv["cover"] + 2 * 10 * lv["link_phi"]
            m3 = _mark(mk); mk += 1
            r3 = schedule_row(m3, lv["link_phi"], n_ct, n_members, "00", {"A": length_ct},
                              f"{name}: cross-ties (135° hooks, 10φ each end incl.), EC2 9.5.3(6)")
            r3["callout"] = f"{n_ct}-Y{lv['link_phi']:.0f}-{m3}"
            rows.append(r3)
            cross = ties_per_set
        stack.append({"level": lv["level"], "b": lv["b"], "h": lv["h"], "cover": lv["cover"], "n_bars": lv["n_bars"], "phi": lv["phi"],
                      "n_b_face": lv["n_b_face"], "n_h_face": lv["n_h_face"], "link_phi": lv["link_phi"], "s": s, "s_red": sr,
                      "bob_mm": bob, "lap_mm": 0 if top_storey else l0, "z_bot": z_bot, "z_top": z_top, "cross_ties": cross,
                      "main_mark": m, "link_mark": m2, "main_callout": r["callout"], "link_callout": r2["callout"]})
    warnings.append("Starter bars from the foundation are scheduled with the foundation; the bottom storey laps onto them.")
    det = {
        "element": "column", "status": "OK", "warnings": warnings, "anchorage": [],
        "schedule": rows, "summary": summarise(rows),
        "drawing": {"kind": "column", "storey_height_mm": H, "stack": stack},
    }
    dr.attach(det, fck=fck, fyk=fyk, levels=stack)
    det["report_rows"] = _report(det, [
        f"Storey height {H:.0f} mm for every storey; main bars = storey height + lap l0 (EC2 8.7.3, α6 = 1.5) into the storey above.",
        "Links at s_cl,tmax between, and at 0.6 s_cl,tmax over the larger of the lap and the larger column dimension at the bottom, and the larger dimension below the floor (EC2 9.5.3(4)).",
        "No compression bar further than 150 mm from a restrained bar; cross-ties added where needed (EC2 9.5.3(6)).",
        "Top storey: bars bent over at the roof, leg = inside radius + φ + 5φ (EC2 Fig. 8.1), to 25 mm.",
    ])
    return det
