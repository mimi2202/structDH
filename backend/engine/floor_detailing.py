"""
Reinforcement detailing of a whole floor slab from its general arrangement.

The designer gives each panel a bar size and the spacing of the short-span and
long-span bars; the panel sizes and what lies beyond each edge come from the
plan. This module lays the bars out and groups them into bar marks. It is
detailing only: no loads, so it does not say whether the steel is enough.

Plan coordinates are mm with y upwards. A panel's sides are the centre lines of
its beams, or the slab edge where there is no beam ("free").

Rules
  count      (L - bw - 2d) / s + 1, rounded up (0.05 of a spacing tolerance);
             laying starts d inside the beam faces
  bottom     edge with slab beyond: to the far face of the beam, so the bar
             laps the next one over the beam width; bars that are straight at
             both ends run on through panels in line, up to the stock length
             edge without slab beyond: stops cover + 10 short of the outer
             face, bent up and returned in the top 0.2 L past the inner face
  top        one bar centred over each support, 0.3 L into the panel on each
             side. Never lapped over a support: where a panel is so narrow that
             the bars from its two sides nearly meet, both run on and lap at
             mid-panel
  cantilever top bars 1.5 x the cantilever into the slab behind, bent down at
             the tip and returned in the bottom to the far face of the beam
  top dist.  under the top bars and returned ends, (L_R - d)/s + 1 per zone
  marks      same size, spacing, face and shape = one mark, across panels
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from engine import foundation_detailing as fd

STOCK_MM = 12000
TOL = 25.0            # mm: lines of the plan closer than this are one line
END_TOL = 10.0        # bar length tolerance at a formwork face, besides cover
NARROW_GAP = 500.0    # top bars closer than this at mid-panel run on and lap
SIDES = ("left", "right", "bottom", "top")
OPP = {"left": "right", "right": "left", "top": "bottom", "bottom": "top"}


@dataclass
class Panel:
    id: str
    name: str
    x0: float
    y0: float
    x1: float
    y1: float
    bw: Dict[str, float]                       # beam width per side; 0 = free edge
    void: bool = False
    bar: Optional[float] = None                # None: not detailed
    s_short: float = 0.0
    s_long: float = 0.0
    cantilever: str = "auto"                   # auto | none | the free side
    tip: Optional[str] = field(default=None)   # resolved free side of a cantilever

    def L(self, d: str) -> float:
        return self.x1 - self.x0 if d == "x" else self.y1 - self.y0

    def is_short(self, d: str) -> bool:        # square panel: the bars going across count as the short span
        return d == ("x" if self.L("x") <= self.L("y") + 1 else "y")

    def spacing(self, d: str) -> float:
        return self.s_short if self.is_short(d) else self.s_long

    def line(self, side: str) -> float:
        return {"left": self.x0, "right": self.x1, "bottom": self.y0, "top": self.y1}[side]

    def across(self, d: str) -> Tuple[float, float]:
        """extent at right angles to bars running in direction d"""
        return (self.y0, self.y1) if d == "x" else (self.x0, self.x1)


@dataclass
class Floor:
    h: float
    cover: float
    fck: float = 25
    fyk: float = 500
    dist_bar: float = 10
    dist_spacing: float = 300


def _ends(d: str) -> Tuple[str, str]:
    return ("left", "right") if d == "x" else ("bottom", "top")


def count(width: float, s: float) -> int:
    return max(math.ceil(width / s - 0.05), 0) + 1 if width >= 0 else 1


def _r5(v: float) -> int:
    return int(round(v / 5.0) * 5)


def min_lap(phi: float, fyk: float, fck: float) -> float:
    """EC2 8.7.3(1) least lap, all bars lapped at one section (alpha6 1.5), up to the next 50 mm."""
    l0 = max(0.3 * 1.5 * fd.lb_rqd(phi, fyk / 1.15, fck), 15 * phi, 200)
    return math.ceil(l0 / 50 - 1e-9) * 50


class _Floor:
    def __init__(self, floor: Floor, panels: List[Panel]):
        self.f, self.panels = floor, panels
        self.warnings: List[str] = []
        self.bars: List[Dict] = []
        self.laps: List[Dict] = []
        for p in panels:
            p.tip = self._tip(p)

    # ---- what lies beyond an edge ------------------------------------------
    def beyond(self, p: Panel, side: str, at: float, beams: bool = True) -> Optional[Panel]:
        """the slab panel beyond `side` of p at position `at` along that side
        (beams: its flanking beams count as part of it)"""
        lo, hi = ("y0", "y1") if side in ("left", "right") else ("x0", "x1")
        for q in self.panels:
            if q is p or q.void or abs(q.line(OPP[side]) - p.line(side)) > TOL:
                continue
            a, b = getattr(q, lo), getattr(q, hi)
            s0, s1 = ("bottom", "top") if side in ("left", "right") else ("left", "right")
            if a - beams * q.bw[s0] / 2 - 1 <= at <= b + beams * q.bw[s1] / 2 + 1:
                return q
        return None

    def _tip(self, p: Panel) -> Optional[str]:
        if p.void or p.cantilever == "none":
            return None
        if p.cantilever in SIDES:
            return p.cantilever
        found = []
        for side in SIDES:
            if p.bw[side] == 0 and p.bw[OPP[side]] > 0:
                d = "x" if side in ("left", "right") else "y"
                mid = sum(p.across(d)) / 2
                if self.beyond(p, OPP[side], mid):
                    found.append((p.L(d), side))
        return min(found)[1] if found else None

    def cant_dir(self, p: Panel) -> Optional[str]:
        return None if not p.tip else ("x" if p.tip in ("left", "right") else "y")

    def d_eff(self, phi: float) -> float:
        return self.f.h - self.f.cover - phi / 2

    def layout(self, a: float, b: float, off_a: float, off_b: float, s: float) -> List[float]:
        lo, hi = a + off_a, b - off_b
        n = count(hi - lo, s)
        if n == 1:
            return [(a + b) / 2]
        return [lo + i * (hi - lo) / (n - 1) for i in range(n)]

    def _offset(self, p: Panel, side: str, phi: float) -> float:
        return p.bw[side] / 2 + self.d_eff(phi) if p.bw[side] else self.f.cover + phi / 2

    def add(self, kind, phi, s, d, pos, dims, sketch, segs, panels, layer, code):
        dims = {k: _r5(v) for k, v in dims.items()}
        self.bars.append(dict(kind=kind, phi=phi, s=s, dir=d, pos=pos, dims=dims, sketch=sketch, segs=segs,
                              panels=panels, layer=layer, code=code))

    # ---- bottom bars --------------------------------------------------------
    def bottom(self):
        straight: List[Dict] = []
        f = self.f
        up = _r5(f.h - 2 * f.cover)
        for p in self.panels:
            if p.void or not p.bar:
                continue
            for d in ("x", "y"):
                if self.cant_dir(p) == d:
                    self.cantilever(p, d)
                    continue
                phi, s = p.bar, p.spacing(d)
                a, b = p.across(d)
                sa, sb = _ends("y" if d == "x" else "x")
                pos = self.layout(a, b, self._offset(p, sa, phi), self._offset(p, sb, phi), s)
                e0, e1 = _ends(d)
                groups: List[Tuple[Tuple[bool, bool], List[float]]] = []
                for v in pos:
                    c = (bool(self.beyond(p, e0, v)) and p.bw[e0] > 0, bool(self.beyond(p, e1, v)) and p.bw[e1] > 0)
                    if groups and groups[-1][0] == c:
                        groups[-1][1].append(v)
                    else:
                        groups.append((c, [v]))
                layer = "B" if p.is_short(d) else "NB"
                L = p.L(d)
                for (c0, c1), v in groups:
                    x0 = p.line(e0) - p.bw[e0] / 2 + (0 if c0 else f.cover + END_TOL)
                    x1 = p.line(e1) + p.bw[e1] / 2 - (0 if c1 else f.cover + END_TOL)
                    g = dict(p=p, phi=phi, s=s, d=d, pos=v, x0=x0, x1=x1, layer=layer, whole=len(groups) == 1)
                    if c0 and c1:
                        straight.append(g)
                        continue
                    r0 = 0 if c0 else p.bw[e0] + 0.2 * L - (f.cover + END_TOL if p.bw[e0] else 0)
                    r1 = 0 if c1 else p.bw[e1] + 0.2 * L - (f.cover + END_TOL if p.bw[e1] else 0)
                    run = x1 - x0
                    if r0 and r1:
                        dims, sk = {"A": r0, "B": up, "C": run, "D": up, "E": r1}, [["A", 180], ["B", 270], ["C", 0], ["D", 90], ["E", 180]]
                    else:
                        dims = {"A": r0 or r1, "B": up, "C": run}
                        sk = [["A", 180], ["B", 270], ["C", 0]] if r0 else [["A", 0], ["B", 270], ["C", 180]]
                    segs = [dict(a=x0, b=x1, top=False)]
                    if r0:
                        segs.append(dict(a=x0, b=x0 + r0, top=True, hook="a"))
                    if r1:
                        segs.append(dict(a=x1 - r1, b=x1, top=True, hook="b"))
                    self.add("bottom", phi, s, d, v, dims, sk, segs, [p.name], layer, "99" if r0 and r1 else "21")
        self._run_through(straight)

    def _run_through(self, straight: List[Dict]):
        """straight bars of panels in line become one bar, up to the stock length"""
        used = set()
        straight.sort(key=lambda g: (g["d"], g["x0"]))
        for i, g in enumerate(straight):
            if i in used:
                continue
            p, x1, names = g["p"], g["x1"], [g["p"].name]
            while g["whole"]:
                e1 = _ends(g["d"])[1]
                nxt = next((j for j, k in enumerate(straight) if j not in used and j != i and k["d"] == g["d"] and k["whole"]
                            and abs(k["p"].line(OPP[e1]) - p.line(e1)) <= TOL and k["phi"] == g["phi"] and k["s"] == g["s"]
                            and all(abs(u - w) <= TOL for u, w in zip(k["p"].across(g["d"]), p.across(g["d"])))
                            and len(k["pos"]) == len(g["pos"]) and k["x1"] - g["x0"] <= STOCK_MM), None)
                if nxt is None:
                    break
                used.add(nxt)
                p, x1 = straight[nxt]["p"], straight[nxt]["x1"]
                names.append(p.name)
            self.add("bottom", g["phi"], g["s"], g["d"], g["pos"], {"A": x1 - g["x0"]}, None,
                     [dict(a=g["x0"], b=x1, top=False)], names, g["layer"], "00")

    # ---- top bars -----------------------------------------------------------
    def _cant_reach(self, p: Panel, q: Optional[Panel], d: str) -> float:
        return max(1.5 * p.L(d), 0.3 * q.L(d) if q else 0)

    def cantilever(self, p: Panel, d: str):
        f, phi, s = self.f, p.bar, p.spacing(d)
        root = OPP[p.tip]
        sgn = 1 if p.tip in ("right", "top") else -1
        a, b = p.across(d)
        sa, sb = _ends("y" if d == "x" else "x")
        pos = self.layout(a, b, self._offset(p, sa, phi), self._offset(p, sb, phi), s)
        groups: List[Tuple[Optional[Panel], List[float]]] = []
        for v in pos:
            q = self.beyond(p, root, v)
            if groups and groups[-1][0] is q:
                groups[-1][1].append(v)
            else:
                groups.append((q, [v]))
        bw, up = p.bw[root], _r5(f.h - 2 * f.cover)
        tip = p.line(p.tip) - sgn * (f.cover + END_TOL) + sgn * p.bw[p.tip] / 2
        far = p.line(root) - sgn * bw / 2
        for q, v in groups:
            R = self._cant_reach(p, q, d)
            if q is None or q.void:
                self.warnings.append(f"{p.name}: no slab behind part of this cantilever, so its top bars have nothing to hold them down. Check the support.")
                R = 0
            elif R > q.L(d) - q.bw[root if q.bw.get(root) is not None else OPP[root]]:
                self.warnings.append(f"{p.name}: the cantilever's top bars ({R:.0f} mm into {q.name}) are longer than that panel. Check the slab behind.")
            back = far - sgn * R
            A, C = abs(tip - back), abs(tip - far)
            sk = [["A", 0], ["B", 270], ["C", 180]] if sgn > 0 else [["A", 180], ["B", 270], ["C", 0]]
            self.add("cantilever", phi, s, d, v, {"A": A, "B": up, "C": C}, sk,
                     [dict(a=min(tip, back), b=max(tip, back), top=True, hook="b" if sgn > 0 else "a"),
                      dict(a=min(tip, far), b=max(tip, far), top=False)], [p.name], "T", "21")

    def _hog(self, p: Panel, side: str, at: float) -> Optional[Tuple[str, float]]:
        """how the top steel of p starts at `side`: ("top", 0.3L) | ("cant", reach) | ("return", 0.2L) | ("tip", 0)"""
        d = "x" if side in ("left", "right") else "y"
        if p.tip == side:
            return ("tip", 0.0)
        q = self.beyond(p, side, at) if p.bw[side] else None
        if q is None:
            return ("return", 0.2 * p.L(d))
        if q.tip == OPP[OPP[side]] and q.tip == side:
            return ("cant", self._cant_reach(q, p, d))
        return ("top", 0.3 * p.L(d))

    def reach(self, p: Panel, side: str, at: float, phi: float) -> float:
        """from the face of the beam at `side` to the end of its top bar inside p"""
        d = "x" if side in ("left", "right") else "y"
        kind, R = self._hog(p, side, at)
        if kind != "top":
            return R
        clear = p.L(d) - (p.bw[side] + p.bw[OPP[side]]) / 2
        k2, R2 = self._hog(p, OPP[side], at)
        if k2 not in ("top", "cant") or clear - R - R2 >= NARROW_GAP:
            return R
        lap = min_lap(phi, self.f.fyk, self.f.fck)
        out = (clear + lap) / 2 if k2 == "top" else max(R, clear - R2 + lap)
        out = math.ceil(out / 5 - 1e-9) * 5
        lo, hi = clear - (out if k2 == "top" else R2), out          # lap zone, from the face
        if hi - lo >= lap - 1:
            self.laps.append(dict(panel=p.name, dir=d, lap_mm=round(hi - lo), face_clear_mm=round(min(lo, clear - hi)),
                                  ok=lo >= 0 and hi <= clear))
        return out

    def top(self):
        for d in ("x", "y"):
            e0, e1 = _ends(d)
            strips: List[List] = []                       # [line, a, b, P, Q]
            for p in self.panels:
                if p.void or not p.bw[e1]:
                    continue
                for q in self.panels:
                    if q is p or q.void or abs(q.line(e0) - p.line(e1)) > TOL:
                        continue
                    a, b = max(p.across(d)[0], q.across(d)[0]), min(p.across(d)[1], q.across(d)[1])
                    if b - a > TOL:
                        strips.append([p.line(e1), a, b, p, q])
            strips.sort(key=lambda t: (round(t[0]), t[1]))
            # a strip too short to hold a bar joins its shorter neighbour on the same line
            i = 0
            while i < len(strips):
                t = strips[i]
                if t[2] - t[1] >= 2 * (t[3].bw[e1] / 2 + self.d_eff(10)) + 50:
                    i += 1
                    continue
                near = [u for u in strips if u is not t and abs(u[0] - t[0]) <= TOL and (abs(u[1] - t[2]) <= TOL or abs(u[2] - t[1]) <= TOL)
                        and (u[3] is t[3] or u[4] is t[4])]
                if near:
                    u = min(near, key=lambda u: u[2] - u[1])
                    u[1], u[2] = min(u[1], t[1]), max(u[2], t[2])
                strips.pop(i)
            for line, a, b, p, q in strips:
                if p.tip == e1 or q.tip == e0 or p.tip == e0 or q.tip == e1:
                    if p.tip == e0 or q.tip == e1:        # the cantilever's own bars cross this support
                        continue
                spec = [(r.bar, r.spacing(d)) for r in (p, q) if r.bar]
                if not spec:
                    continue
                phi, s = max(t[0] for t in spec), min(t[1] for t in spec)
                bw, mid = p.bw[e1], (a + b) / 2
                sa, sb = _ends("y" if d == "x" else "x")
                r0, r1 = self.reach(p, e1, mid, phi), self.reach(q, e0, mid, phi)
                off0 = (max(p.bw[sa], q.bw[sa]) / 2 + self.d_eff(phi)) if (p.bw[sa] or q.bw[sa]) else self.f.cover + phi / 2
                off1 = (max(p.bw[sb], q.bw[sb]) / 2 + self.d_eff(phi)) if (p.bw[sb] or q.bw[sb]) else self.f.cover + phi / 2
                pos = self.layout(a, b, off0, off1, s)
                x0, x1 = line - bw / 2 - r0, line + bw / 2 + r1
                self.add("top", phi, s, d, pos, {"A": x1 - x0}, None, [dict(a=x0, b=x1, top=True)], [p.name, q.name], "T", "00")

    # ---- distribution bars under the top steel --------------------------------
    def distribution(self):
        f = self.f
        phi, s = f.dist_bar, f.dist_spacing
        lap = min_lap(phi, f.fyk, f.fck)
        for p in self.panels:
            if p.void or not p.bar:
                continue
            for d in ("x", "y"):                          # direction of the distribution bars
                e0, e1 = _ends(d)
                z0, z1 = _ends("y" if d == "x" else "x")  # the supports whose top bars they carry
                a, b = p.across(d)
                mid_d, mid_z = (p.x0 + p.x1) / 2 if d == "x" else (p.y0 + p.y1) / 2, (a + b) / 2
                # along their length they fill the gap between the top bars of the other two sides
                i0 = p.line(e0) + p.bw[e0] / 2 + (self.reach(p, e0, mid_z, p.bar) if self._hog(p, e0, mid_z)[0] != "tip" else 0)
                i1 = p.line(e1) - p.bw[e1] / 2 - (self.reach(p, e1, mid_z, p.bar) if self._hog(p, e1, mid_z)[0] != "tip" else 0)
                if i1 - i0 <= 0:
                    continue                              # those bars already lap across the whole panel
                x0 = max(i0 - lap, p.line(e0) - p.bw[e0] / 2 + f.cover)
                x1 = min(i1 + lap, p.line(e1) + p.bw[e1] / 2 - f.cover)
                dd = self.d_eff(p.bar)
                whole = self.cant_dir(p) == ("y" if d == "x" else "x")
                zones = []
                if whole:                                 # cantilever: top bars cover all of it
                    root = OPP[p.tip]
                    zones.append((root, p.L("y" if d == "x" else "x") - p.bw[root] / 2 - f.cover))
                else:
                    zones += [(z, self.reach(p, z, mid_d, p.bar)) for z in (z0, z1)]
                for z, R in zones:
                    if R <= dd:
                        continue
                    n = count(R - dd, s)
                    face = p.line(z) + (1 if z == z0 else -1) * p.bw[z] / 2
                    sg = 1 if z == z0 else -1
                    first, last = face + sg * dd, face + sg * R
                    pos = sorted(first + i * (last - first) / max(n - 1, 1) for i in range(n))
                    self.add("dist", phi, s, d, pos, {"A": x1 - x0}, None, [dict(a=x0, b=x1, top=True)], [p.name], "NT", "00")


TEXT = {"bottom": "bottom bar", "cantilever": "cantilever top bar, returned in the bottom", "top": "top bar over the support",
        "dist": "distribution bar under the top bars"}


def _natural(name: str):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", name)]


def detail_floor(floor: Floor, panels: List[Panel]) -> Dict:
    f = _Floor(floor, sorted(panels, key=lambda p: _natural(p.name)))
    f.bottom()
    f.top()
    f.distribution()
    order = {p.name: i for i, p in enumerate(f.panels)}
    rank = {"bottom": 0, "cantilever": 0, "top": 1, "dist": 1}
    f.bars.sort(key=lambda b: (rank[b["kind"]], min(order[n] for n in b["panels"]), b["kind"] == "dist", b["dir"], b["pos"][0]))

    marks: Dict[Tuple, List[Dict]] = {}
    for b in f.bars:
        face = b["kind"]
        marks.setdefault((face, b["phi"], b["s"], b["code"], tuple(sorted(b["dims"].items()))), []).append(b)
    rows = []
    for i, (key, group) in enumerate(marks.items(), 1):
        big = max(group, key=lambda b: len(b["pos"]))
        n, mark = sum(len(b["pos"]) for b in group), f"{i:02d}"
        where = list(dict.fromkeys("/".join(b["panels"]) for b in group))
        row = fd.schedule_row(mark, big["phi"], n, 1, big["code"], big["dims"], f"{TEXT[big['kind']]}: {', '.join(where)}")
        row.update(spacing_mm=big["s"], layer=big["layer"], kind=big["kind"], callout=f"{n}Y{big['phi']:.0f}-{mark}-{big['s']:.0f}{big['layer']}",
                   groups=[dict(panels=b["panels"], n=len(b["pos"]), dir=b["dir"], pos=[round(v) for v in b["pos"]],
                                segs=[{**s, "a": round(s["a"]), "b": round(s["b"])} for s in b["segs"]]) for b in group])
        if big["sketch"]:
            row["sketch"] = big["sketch"]
        if row["length_m"] * 1000 > STOCK_MM:
            f.warnings.append(f"Mark {mark} is {row['length_m']:.2f} m long, over the 12 m stock length: it needs a lap.")
        rows.append(row)

    checks = _checks(f)
    return {"element": "floor_slab", "schedule": rows, "callouts": [r["callout"] for r in rows], "summary": fd.summarise(rows) if rows else None,
            "warnings": list(dict.fromkeys(f.warnings)), "checks": checks,
            "top_laps": list({(l["panel"], l["dir"]): l for l in f.laps}.values()),
            "panels": [dict(id=p.id, name=p.name, lx_mm=round(min(p.L("x"), p.L("y"))), ly_mm=round(max(p.L("x"), p.L("y"))), void=p.void,
                            cantilever=p.tip, detailed=bool(p.bar and not p.void),
                            edges={s: ("void" if p.void else "free" if not p.bw[s] else _edge_state(f, p, s)) for s in SIDES}) for p in f.panels]}


def _edge_state(f: _Floor, p: Panel, side: str) -> str:
    a, b = p.across("x" if side in ("left", "right") else "y")
    hits = {bool(f.beyond(p, side, a + (b - a) * t / 20, False)) for t in range(1, 20)}
    return "part continuous" if len(hits) == 2 else "continuous" if True in hits else "discontinuous"


def _checks(f: _Floor) -> List[Dict]:
    fl, out = f.f, []
    fctm = 0.30 * fl.fck ** (2 / 3) if fl.fck <= 50 else 2.12 * math.log(1 + (fl.fck + 8) / 10)
    smax, dmax = min(2 * fl.h, 250), min(3 * fl.h, 400)
    for p in f.panels:
        if p.void or not p.bar:
            continue
        for name, s in (("short-span", p.s_short), ("long-span", p.s_long)):
            d = fl.h - fl.cover - p.bar / 2
            need = max(0.26 * fctm / fl.fyk, 0.0013) * 1000 * d
            As = math.pi * p.bar ** 2 / 4 * 1000 / s
            out.append(dict(item=f"{p.name}, {name} bars: spacing", ref="EC2 9.3.1.1(3)", required=f"<= {smax:.0f} mm", provided=f"{s:.0f} mm", ok=s <= smax))
            out.append(dict(item=f"{p.name}, {name} bars: minimum steel", ref="EC2 9.2.1.1(1)", required=f">= {need:.0f} mm2/m", provided=f"{As:.0f} mm2/m", ok=As >= need - 0.5))
    out.append(dict(item="Distribution bars: spacing", ref="EC2 9.3.1.1(3)", required=f"<= {dmax:.0f} mm", provided=f"{fl.dist_spacing:.0f} mm", ok=fl.dist_spacing <= dmax))
    for l in {(l["panel"], l["dir"]): l for l in f.laps}.values():
        out.append(dict(item=f"{l['panel']}: top bars lap at mid-panel, clear of the supports", ref="EC2 8.7.2(2), 8.7.3", required="lap between the beam faces",
                        provided=f"{l['lap_mm']} mm lap, {l['face_clear_mm']} mm from the nearer face", ok=l["ok"]))
    return out
