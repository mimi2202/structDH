"""
Reads a general arrangement (DXF, or a PDF exported from CAD) and finds its slab
panels: the areas enclosed by beam and slab-edge lines. Everything is returned
in mm with y upwards, for the designer to check before detailing.

read_ga(data, filename)            -> drawing (lines by layer, texts, circles, scale)
find_panels(drawing, layers, ...)  -> panels, grid lines, columns
"""
from __future__ import annotations

import bisect
import io
import math
import re
from collections import Counter, defaultdict
from typing import Dict, List, Optional, Tuple

from engine.ga_art import dxf_art, pdf_art

MAX_BEAM = 500.0       # mm: enclosed strips up to this wide are beams
MIN_PANEL = 500.0
JOIN = 320.0           # gaps in a line (dashes, columns, crossing beams) bridged
SNAP = 6.0
MAX_LINES = 40000
NOT_STRUCTURE = re.compile(r"grid|axis|axes|dim|text|anno|hatch|cent(re|er)|title|border|frame|furn|door|window|note|bubble|defpoint|viewport|symbol|section|rebar|reinf", re.I)
STRUCTURE = re.compile(r"beam|slab|edge|conc|struct|outline|wall|floor", re.I)
UNITS = {1: 25.4, 2: 304.8, 4: 1.0, 5: 10.0, 6: 1000.0, 8: 25.4e-3, 14: 100.0}


class GAError(ValueError):
    pass


# ---------------------------------------------------------------- reading
def read_ga(data: bytes, filename: str, page: Optional[int] = None) -> Dict:
    """page: which page of a PDF set (0 = first); None = the one that looks most like a floor plan"""
    low = filename.lower()
    if data[:4] == b"%PDF":
        return _read_pdf(data, page)
    if data[:6] in (b"AC1012", b"AC1014", b"AC1015", b"AC1018", b"AC1021", b"AC1024", b"AC1027", b"AC1032") or low.endswith(".dwg"):
        raise GAError("DWG files cannot be read directly. In your CAD program use Save As and choose DXF, or export the drawing to PDF.")
    if low.endswith(".dxf") or data[:22] == b"AutoCAD Binary DXF\r\n\x1a\x00" or b"SECTION" in data[:400]:
        return _read_dxf(data)
    raise GAError("Upload a DXF file, or a PDF exported from your CAD program.")


def _read_dxf(data: bytes) -> Dict:
    import ezdxf
    from ezdxf import recover
    try:
        doc, _ = recover.read(io.BytesIO(data))
    except (ezdxf.DXFError, OSError, ValueError, UnicodeDecodeError) as e:
        raise GAError("This DXF file could not be opened. Save it again from your CAD program (AutoCAD 2013 DXF or later).") from e
    segs, texts, circles, solids, dims = [], [], [], [], []
    ltypes = {l.dxf.name: l.dxf.linetype for l in doc.layers}

    def poly(pts, layer, closed=False):
        pts = [(float(p[0]), float(p[1])) for p in pts]
        if closed and pts:
            pts = pts + pts[:1]
        for a, b in zip(pts, pts[1:]):
            if a != b:
                segs.append((*a, *b, layer))

    def walk(e, depth=0, parent=None):
        if len(segs) > MAX_LINES * 2 or depth > 6:
            return
        t = e.dxftype()
        layer = e.dxf.get("layer", "0")
        if layer == "0" and parent:
            layer = parent
        try:
            if t == "LINE":
                lt = e.dxf.get("linetype", "BYLAYER")
                lt = ltypes.get(layer, "") if lt.upper() == "BYLAYER" else lt
                name = layer if not re.search("cent", lt or "", re.I) or re.search("cent", layer, re.I) else f"{layer} (centre lines)"
                poly([e.dxf.start, e.dxf.end], name)
            elif t == "LWPOLYLINE":
                if any(abs(v[4]) > 1e-9 for v in e):
                    for v in e.virtual_entities():
                        walk(v, depth + 1, layer)
                else:
                    pts = [(v[0], v[1]) for v in e]
                    poly(pts, layer, e.closed)
                    _solid(pts, e.closed)
            elif t == "POLYLINE" and e.is_2d_polyline:
                pts = [v.dxf.location for v in e.vertices]
                poly(pts, layer, e.is_closed)
                _solid(pts, e.is_closed)
            elif t == "ARC":
                poly(list(e.flattening(15)), layer)
            elif t == "CIRCLE":
                circles.append((e.dxf.center.x, e.dxf.center.y, e.dxf.radius))
            elif t in ("ELLIPSE", "SPLINE"):
                poly(list(e.flattening(15)), layer)
            elif t == "TEXT":
                p = e.get_placement()[1]
                p = e.dxf.insert if e.dxf.get("halign", 0) == 0 and e.dxf.get("valign", 0) == 0 else p
                h = e.dxf.get("height", 1)
                w = h * 0.8 * len(e.plain_text()) if e.dxf.get("halign", 0) == 0 else 0
                r = math.radians(e.dxf.get("rotation", 0))
                texts.append((p.x + w / 2 * math.cos(r), p.y + w / 2 * math.sin(r), e.plain_text().strip(), e.dxf.get("rotation", 0) % 180 > 45))
            elif t == "MTEXT":
                h, s = e.dxf.get("char_height", 1), e.plain_text().strip()
                at = e.dxf.get("attachment_point", 1)
                wid = h * 0.8 * max([len(x) for x in s.split("\n")] or [0])
                dx = {1: wid / 2, 2: 0, 0: -wid / 2}[at % 3]
                texts.append((e.dxf.insert.x + dx, e.dxf.insert.y, s, e.get_rotation() % 180 > 45))
            elif t == "DIMENSION":
                m = e.get_measurement()
                if isinstance(m, (int, float)):
                    s = re.sub(r"[^\d.]", "", e.dxf.get("text", "") or "")
                    dims.append((float(m), float(s) if s and s != "." else None))
            elif t in ("HATCH", "SOLID"):
                if t == "SOLID":
                    _solid(list(e.wcs_vertices()), True)
                else:
                    for path in e.paths:
                        v = getattr(path, "vertices", None)
                        if v:
                            _solid([(q[0], q[1]) for q in v], True)
            elif t == "INSERT":
                for v in e.virtual_entities():
                    walk(v, depth + 1, layer)
                for a in e.attribs:
                    texts.append((a.dxf.insert.x, a.dxf.insert.y, a.dxf.text.strip(), False))
        except (ezdxf.DXFError, ValueError, AttributeError, TypeError, ZeroDivisionError):
            return                                                    # one unreadable entity does not stop the drawing

    def _solid(pts, closed):
        if closed and 4 <= len(pts) <= 5:
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            solids.append((min(xs), min(ys), max(xs), max(ys)))

    for e in doc.modelspace():
        walk(e)
    if not segs:
        raise GAError("No lines were found in the model space of this DXF file.")
    k, how = UNITS.get(doc.header.get("$INSUNITS", 0)), "drawing units"
    ratios = [t / m for m, t in dims if t and m > 0]
    if ratios:                                                        # typed-over dimensions tell the true size
        r, n = Counter(round(v, 3) for v in ratios).most_common(1)[0]
        if n >= 2 and not (k and abs(r / k - 1) < 0.02):
            k, how = r, "the dimensions written on the drawing"
    span = _extent(segs)
    if not k or not 2500 < span * k < 400000:
        k = next((u for u in (1.0, 10.0, 1000.0, 25.4, 304.8) if 5000 < span * u < 150000), 1.0)
        how = "the overall size of the drawing (the file does not state its units)"
    dr = _drawing("dxf", segs, texts, circles, solids, k, how)
    try:
        dr["art"] = dxf_art(doc, *dr["origin"], k)
    except Exception:                                                  # shown with plain lines instead
        dr["art"] = None
    return dr


PLAN = re.compile(r"(framing|general arrangement|slab|beam|floor|structural|roof|foundation|layout)[^\n]{0,30}\b(plan|layout|arrangement)\b|\bG\.?A\.?\b", re.I)
NOT_PLAN = re.compile(r"\bsections?\b|\belevations?\b|\bdetails?\b|for reference only|general notes|bar bending|bending schedule", re.I)
MAX_PAGES = 60


def _pdf_pages(data: bytes) -> Tuple[List[Dict], int]:
    """a title for each page, and the page that looks most like a floor plan"""
    import pypdfium2
    pdf = pypdfium2.PdfDocument(data)
    pages, best = [], (-1e9, 0)
    try:
        for i in range(min(len(pdf), MAX_PAGES)):
            tp = pdf[i].get_textpage()
            text = tp.get_text_range()[:20000]
            tp.close()
            hit = PLAN.search(text)
            line = next((l.strip() for l in text.splitlines() if PLAN.search(l)), "") or next((l.strip() for l in text.splitlines() if len(l.strip()) > 6), "")
            pages.append(dict(n=i, title=line[:60]))
            dims = len(re.findall(r"(?m)^\s*\d{3,5}\s*$|(?<![\d.+])\b[1-9]\d{3}\b(?![\d.])", text))
            score = (40 if hit else 0) + min(dims, 60) - 8 * min(len(NOT_PLAN.findall(text)), 8)
            best = max(best, (score, -i))
    finally:
        pdf.close()
    return pages, -best[1]


def _read_pdf(data: bytes, want: Optional[int] = None) -> Dict:
    import pdfplumber
    try:
        pages, pick = _pdf_pages(data)
        pick = want if want is not None and 0 <= want < len(pages) else pick
        pdf = pdfplumber.open(io.BytesIO(data), pages=[pick + 1])
        page = pdf.pages[0]
        pens = defaultdict(set)
        for o in page.lines + page.rects + page.curves:
            pens[str(o.get("stroking_color"))].add(_pen(o))
    except Exception as e:
        raise GAError("This PDF could not be opened.") from e
    H = float(page.height)
    segs, circles, solids, texts = [], [], [], []

    def col(o):                                                       # the "layer": colour, and pen where one colour is drawn with several
        c, pen = o.get("stroking_color"), ""
        if len(pens.get(str(c), ())) > 1 and "linewidth" in o:
            pen = " " + _pen(o)
        return _rgb(c) + pen

    for o in page.lines:
        (xa, ya), (xb, yb) = o["pts"][0], o["pts"][-1]
        segs.append((xa, H - ya, xb, H - yb, col(o)))
    for o in page.rects:
        if o.get("fill") and not o.get("stroke"):
            solids.append((o["x0"], H - o["bottom"], o["x1"], H - o["top"]))
            w, h = o["x1"] - o["x0"], o["bottom"] - o["top"]
            if min(w, h) < 1.2 < max(w, h):                           # a thin filled box is a drawn line
                c = o.get("non_stroking_color")
                mx, my = (o["x0"] + o["x1"]) / 2, H - (o["top"] + o["bottom"]) / 2
                segs.append((o["x0"], my, o["x1"], my, col({"stroking_color": c})) if w > h else (mx, H - o["bottom"], mx, H - o["top"], col({"stroking_color": c})))
            continue
        x0, x1, y0, y1, c = o["x0"], o["x1"], H - o["bottom"], H - o["top"], col(o)
        segs += [(x0, y0, x1, y0, c), (x1, y0, x1, y1, c), (x1, y1, x0, y1, c), (x0, y1, x0, y0, c)]
        solids.append((x0, y0, x1, y1))
    for o in page.curves:
        pts = [(x, H - y) for x, y in o["pts"]]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        w, h = max(xs) - min(xs), max(ys) - min(ys)
        closed = math.dist(pts[0], pts[-1]) < 0.05 * max(w, h, 1)
        if closed and w and abs(w / max(h, 1e-6) - 1) < 0.06 and _round(o, pts, w):
            circles.append(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, w / 2))
            continue
        if closed and len(pts) <= 6:
            solids.append((min(xs), min(ys), max(xs), max(ys)))
        segs += [(*a, *b, col(o)) for a, b in zip(pts, pts[1:]) if a != b]
    if len(segs) < 8:
        raise GAError("This PDF holds a picture of the drawing, not lines (a scan or an image). Export the drawing to PDF from your CAD program, or upload the DXF.")
    for upright in (True, False):
        words = page.filter(lambda o, u=upright: o["object_type"] != "char" or bool(o.get("upright", True)) == u)
        for w in words.extract_words(keep_blank_chars=True, x_tolerance=2, **({} if upright else {"char_dir": "btt", "line_dir": "ltr"})):
            texts.append(((w["x0"] + w["x1"]) / 2, H - (w["top"] + w["bottom"]) / 2, w["text"].strip(), not upright))
    k, votes = _scale_from_dims(segs, texts)
    if k:                                                             # drawings are plotted at whole-number scales (1:50, 1:100)
        n = k * 72 / 25.4
        k = round(n) * 25.4 / 72 if n > 10 and abs(round(n) / n - 1) < 0.002 else k
    how = f"{votes} dimensions written on the drawing" if k else "not found"
    dr = {**_drawing("pdf", segs, texts, circles, solids, k or 1.0, how, scale_known=bool(k)), "pages": pages, "page": pick}
    try:
        dr["art"] = pdf_art(page, *dr["origin"], k or 1.0, _rgb)
    except Exception:
        dr["art"] = None
    return dr


def _rgb(c) -> str:
    c = (c,) if isinstance(c, (int, float)) else tuple(v for v in c or (0,) if isinstance(v, (int, float))) or (0,)
    if len(c) == 4:
        c = tuple((1 - v) * (1 - c[3]) for v in c[:3])
    elif len(c) < 3:
        c = c[:1] * 3
    return "#" + "".join(f"{max(0, min(255, round(v * 255))):02x}" for v in c[:3])


def _pen(o) -> str:
    d = o.get("dash")
    d = d[0] if isinstance(d, (tuple, list)) and d and isinstance(d[0], (tuple, list)) else d
    return f"{float(o.get('linewidth') or 0) * 25.4 / 72:.2f} mm{' dashed' if d and any(isinstance(v, (int, float)) and v for v in d) else ''}"


def _round(o, pts, w) -> bool:
    """a closed curve of Bezier arcs, or a polygon with many sides, is a grid bubble"""
    arcs = sum(1 for c in (o.get("path") or []) if c[0] in ("c", "v", "y"))
    cx, cy = (min(p[0] for p in pts) + max(p[0] for p in pts)) / 2, (min(p[1] for p in pts) + max(p[1] for p in pts)) / 2
    return arcs >= 2 or (len(pts) > 7 and all(abs(math.hypot(x - cx, y - cy) - w / 2) < 0.08 * w for x, y in pts))


def _extent(segs) -> float:
    xs = sorted(v for s in segs for v in (s[0], s[2]))
    ys = sorted(v for s in segs for v in (s[1], s[3]))
    return max(xs[-1] - xs[0], ys[-1] - ys[0])


def _scale_from_dims(segs, texts) -> Tuple[Optional[float], int]:
    """mm per drawing unit: each written dimension sits midway between two lines; the scale most of them agree on wins"""
    vx = sorted({round(s[0], 1) for s in segs if abs(s[0] - s[2]) < 0.3 and abs(s[1] - s[3]) > 3})
    hy = sorted({round(s[1], 1) for s in segs if abs(s[1] - s[3]) < 0.3 and abs(s[0] - s[2]) > 3})
    votes = defaultdict(set)
    for i, (x, y, t, rot) in enumerate(texts):
        s = t.replace(",", "").replace(" ", "")
        if not re.fullmatch(r"\d{3,5}|\d{1,2}\.\d{2,3}", s):
            continue
        V = float(s) * (1000 if "." in s else 1)
        if not 300 <= V <= 60000:
            continue
        L, c = (hy, y) if rot else (vx, x)
        for a in L[: bisect.bisect_left(L, c)][-40:]:
            j = bisect.bisect_left(L, 2 * c - a - 2.5)
            while j < len(L) and L[j] <= 2 * c - a + 2.5:
                if L[j] - a > 5:
                    votes[round(math.log(V / (L[j] - a)) / 0.006)].add((i, V / (L[j] - a)))
                j += 1
    best = (0, None)
    for k in votes:
        got = votes[k] | votes.get(k - 1, set()) | votes.get(k + 1, set())
        n = len({i for i, _ in got})
        if n > best[0]:
            best = (n, sorted(r for _, r in got)[len(got) // 2])
    if best[0] < 2:
        return None, 0
    return best[1], best[0]


def _drawing(kind, segs, texts, circles, solids, k, how, scale_known=True) -> Dict:
    x0 = min(min(s[0], s[2]) for s in segs)
    y0 = min(min(s[1], s[3]) for s in segs)
    f = lambda x, y: (round((x - x0) * k, 1), round((y - y0) * k, 1))
    lines = [(*f(a, b), *f(c, d), str(l)) for a, b, c, d, l in segs][:MAX_LINES]
    return {"kind": kind, "lines": lines, "scale": k, "scale_from": how, "scale_known": scale_known, "origin": (x0, y0),
            "texts": [(*f(x, y), t, bool(r)) for x, y, t, r in texts if t][:5000],
            "circles": [(*f(x, y), round(r * k, 1)) for x, y, r in circles][:3000],
            "solids": [(*f(a, b), *f(c, d)) for a, b, c, d in solids][:5000]}


# ---------------------------------------------------------------- panels
def _bubbles(dr) -> List[Tuple[float, float, float, str]]:
    out = []
    for x, y, r in dr["circles"]:
        if r < 20:
            continue
        t = [t for tx, ty, t, _ in dr["texts"] if math.hypot(tx - x, ty - y) < r * 0.9 and len(t) <= 4 and re.fullmatch(r"[A-Za-z]{0,2}\d{0,2}['a-z]?", t)]
        if t:
            out.append((x, y, r, t[0]))
    return out


def _plan_area(bub):
    """(box, x axes, y axes) of the plan with the widest grid: a sheet may also hold key plans, schedules and a title block"""
    def row(k, o):
        best = []
        for b in bub:
            got = {}
            for c in bub:
                if abs(c[o] - b[o]) < b[2] and c[3] not in got and c[3][0].isdigit() == b[3][0].isdigit():
                    got[c[3]] = c
            at = [c[k] for c in got.values()]
            size = (len(at), max(at) - min(at))                        # most labels in line, then the widest
            if len(at) >= 2 and (not best or size > best[0]):
                best = (size, list(got.values()))
        return best[1] if best else []
    X, Y = row(0, 1), row(1, 0)
    if not X or not Y or {id(b) for b in X} == {id(b) for b in Y}:
        return None
    xs, ys, more = [b[0] for b in X], [b[1] for b in Y], X[0][2] + 50
    return (min(min(xs) - 3000, min(b[0] for b in Y) - more), min(min(ys) - 3000, min(b[1] for b in X) - more),
            max(max(xs) + 3000, max(b[0] for b in Y) + more), max(max(ys) + 3000, max(b[1] for b in X) + more)), X, Y


def _in(s, box) -> bool:
    return min(s[0], s[2]) > box[0] and max(s[0], s[2]) < box[2] and min(s[1], s[3]) > box[1] and max(s[1], s[3]) < box[3]


def _drop_axes(segs, area):
    """leave out the grid lines: straight runs on a grid axis that reach its bubble"""
    if not area:
        return segs
    gone = set()
    for k, B in ((0, area[1]), (1, area[2])):
        for b in B:
            on = sorted((min(s[1 - k], s[3 - k]), max(s[1 - k], s[3 - k]), i) for i, s in enumerate(segs) if abs(s[k] - b[k]) < 12 and abs(s[k + 2] - b[k]) < 12)
            run: List = []
            for a, c, i in on + [(1e12, 1e12, -1)]:
                if run and a - max(r[1] for r in run) > 1200:
                    lo, hi = min(r[0] for r in run), max(r[1] for r in run)
                    if hi - lo > 2000 and (lo - 2.5 * b[2] < b[1 - k] < hi + 2.5 * b[2]):
                        gone |= {r[2] for r in run}
                    run = []
                run.append((a, c, i))
    return [s for i, s in enumerate(segs) if i not in gone]


def _drop_dims(segs, texts):
    """leave out dimension lines (a written size midway along a line of that length) and the witness lines that end on them"""
    gone = set()
    for k in (0, 1):                                                   # k = 0: horizontal dimension lines
        rows, across = defaultdict(list), defaultdict(list)
        for i, s in enumerate(segs):
            if abs(s[k] - s[k + 2]) < SNAP <= abs(s[1 - k] - s[3 - k]):
                across[round(s[k] / 50)].append((i, s[k], min(s[1 - k], s[3 - k]), max(s[1 - k], s[3 - k])))
            elif abs(s[1 - k] - s[3 - k]) < SNAP and abs(s[k] - s[k + 2]) > 40:
                rows[round(s[1 - k] / 50)].append((i, s[1 - k], min(s[k], s[k + 2]), max(s[k], s[k + 2])))
        for x, y, t, rot in texts:
            v = t.replace(",", "").replace(" ", "")
            if bool(rot) != bool(k) or not re.fullmatch(r"\d{2,5}", v):
                continue
            V, c, o = float(v), (x, y)[k], (x, y)[1 - k]
            if not 50 <= V <= 60000:
                continue
            for b in range(round((o - 500) / 50), round((o + 500) / 50) + 1):
                for i, at, lo, hi in rows.get(b, ()):
                    # the size's own line, or a longer chain of dimensions whose witness lines stand either side of it
                    if hi < c + V / 2 - 30 or lo > c - V / 2 + 30:
                        continue
                    ends = []
                    for e in (c - V / 2, c + V / 2):
                        ends.append([j for q in range(round((e - 60) / 50), round((e + 60) / 50) + 1) for j, w, l2, h2 in across.get(q, ())
                                     if abs(w - e) < 40 and (abs(l2 - at) < 260 or abs(h2 - at) < 260)])
                    own = abs(hi - lo - V) < 260 and abs((lo + hi) / 2 - c) < 60
                    if (own or len(rows[b]) and hi - lo > V) and all(ends):
                        gone.add(i)
                        gone.update(ends[0] + ends[1])
    return [s for i, s in enumerate(segs) if i not in gone]


def layer_guess(dr: Dict) -> List[Dict]:
    """every layer (colour in a PDF) with its line count and whether it looks like beam and slab-edge lines"""
    bub = _bubbles(dr)
    area = _plan_area(bub)
    by = defaultdict(list)
    for s in dr["lines"]:
        by[s[4]].append(s)
    if area and dr["kind"] == "pdf":                                   # judged on the plan itself, without its grid lines
        keep = defaultdict(list)
        for s in _drop_dims(_drop_axes([s for s in dr["lines"] if _in(s, area[0])], area), dr["texts"]):
            keep[s[4]].append(s)
        by = defaultdict(list, {n: keep.get(n, []) for n in by})
    grid = {n: sum(1 for s in L for x, y, r, _ in bub if min(abs(math.hypot(s[0] - x, s[1] - y) - r), abs(math.hypot(s[2] - x, s[3] - y) - r)) < max(0.25 * r, 30))
            for n, L in by.items()}
    ok = {n: not NOT_STRUCTURE.search(n) and grid[n] < max(2, 0.05 * len(L)) for n, L in by.items()}
    axis = {n: _merge(L, JOIN) for n, L in by.items()}
    out = []
    for name, L in by.items():
        total = paired = 0.0
        for k in (0, 1):                                               # a beam's second face may be on another layer (slab edge)
            other = [l for n in by if n == name or ok[n] for l in axis[n][k]]
            for c, a, b in axis[name][k]:
                if b - a < 400:
                    continue
                total += b - a
                best = max([min(b, b2) - max(a, a2) for c2, a2, b2 in other if 90 <= abs(c2 - c) <= MAX_BEAM] or [0])
                paired += min(max(best, 0), b - a)
        score = paired / total if total else 0
        use = ok[name] and total > 2000 and (score > 0.45 or (score > 0.2 and bool(STRUCTURE.search(name))))
        out.append(dict(name=name, lines=len(L), length_m=round(total / 1000, 1), score=round(score, 2), use=use))
    if not any(l["use"] for l in out) and out:
        rest = [l for l in out if not NOT_STRUCTURE.search(l["name"])] or out
        max(rest, key=lambda l: (l["score"], l["length_m"]))["use"] = True
    return sorted(out, key=lambda l: (-l["use"], -l["length_m"]))


def _merge(segs, join):
    """axis-parallel lines: [(position, from, to)] vertical and horizontal, collinear pieces joined over gaps"""
    res = []
    for vert in (True, False):
        rows = sorted(((s[0] + s[2]) / 2, min(s[1], s[3]), max(s[1], s[3])) if vert else ((s[1] + s[3]) / 2, min(s[0], s[2]), max(s[0], s[2]))
                      for s in segs if (abs(s[0] - s[2]) if vert else abs(s[1] - s[3])) < SNAP and (abs(s[1] - s[3]) if vert else abs(s[0] - s[2])) >= SNAP)
        groups: List[List] = []
        for r in rows:
            if groups and r[0] - groups[-1][0][0] <= SNAP:
                groups[-1].append(r)
            else:
                groups.append([r])
        out = []
        for g in groups:
            c = sum(r[0] * (r[2] - r[1]) for r in g) / sum(r[2] - r[1] for r in g)
            g.sort(key=lambda r: r[1])
            a, b = g[0][1], g[0][2]
            for r in g[1:]:
                if r[1] <= b + join:
                    b = max(b, r[2])
                else:
                    out.append((c, a, b)); a, b = r[1], r[2]
            out.append((c, a, b))
        res.append(out)
    return res


def _close_corners(lines, other, reach=170.0):
    """a line that stops just short of a crossing line (a dash gap at the corner) is run on to meet it"""
    out = []
    for c, a, b in lines:
        near = [o for o, p, q in other if p - reach <= c <= q + reach]
        lo = [o for o in near if 0 < a - o <= reach]
        hi = [o for o in near if 0 < o - b <= reach]
        out.append((c, max(lo) if lo else a, min(hi) if hi else b))
    return out


def find_panels(dr: Dict, layers: Optional[List[str]] = None) -> Dict:
    guess = layer_guess(dr)
    use = set(layers) if layers is not None else {l["name"] for l in guess if l["use"]}
    for l in guess:
        l["use"] = l["name"] in use
    segs = [s for s in dr["lines"] if s[4] in use]
    area = _plan_area(_bubbles(dr))
    if area:
        segs = _drop_axes([s for s in segs if _in(s, area[0])], area)
    segs = _drop_dims(segs, dr["texts"])
    warnings: List[str] = []

    obl = [s for s in dr["lines"] if min(abs(s[0] - s[2]), abs(s[1] - s[3])) >= SNAP]
    long_obl = [s for s in obl if math.hypot(s[0] - s[2], s[1] - s[3]) > 900]
    crosses = []
    for i, s in enumerate(long_obl[:400]):
        for t in long_obl[i + 1:400]:
            ms, mt = ((s[0] + s[2]) / 2, (s[1] + s[3]) / 2), ((t[0] + t[2]) / 2, (t[1] + t[3]) / 2)
            if math.dist(ms, mt) < 150 and abs(math.hypot(s[0] - s[2], s[1] - s[3]) - math.hypot(t[0] - t[2], t[1] - t[3])) < 200:
                crosses.append((*ms, math.hypot(s[0] - s[2], s[1] - s[3])))
    V, H = _merge(segs, JOIN)
    V = [v for v in V if v[2] - v[1] > 60]
    H = [h for h in H if h[2] - h[1] > 60]
    V, H = _close_corners(V, H), _close_corners(H, V)                  # both from the original lines
    for s in segs:                                                     # curved / sloping slab edges: as steps
        if min(abs(s[0] - s[2]), abs(s[1] - s[3])) >= SNAP and math.hypot(s[0] - s[2], s[1] - s[3]) <= 1500:
            V.append((s[0], min(s[1], s[3]), max(s[1], s[3])))
            H.append((s[3], min(s[0], s[2]), max(s[0], s[2])))
    panels: List[Dict] = []
    if V and H:
        panels = _regions(V, H, warnings)
    texts = dr["texts"]
    for p in panels:
        a, b, c, d = p["clear"]
        inside = [t for x, y, t, _ in texts if a < x < c and b < y < d]
        blob = " ".join(inside)
        # an opening: crossed corner to corner, or called one without being called a slab. A small crossed box is a duct in the slab.
        size = math.hypot(c - a, d - b)
        big = any(a < x < c and b < y < d and q > 0.6 * size for x, y, q in crosses)
        small = [q for x, y, q in crosses if a < x < c and b < y < d and q <= 0.6 * size]
        slab = bool(re.search(r"\bthk\b|\bthick|\bslab\b|\bpanel\b|\b(?:FS|SP|S|P)[-.]?\d{1,3}\b", blob, re.I))
        p["void"] = big or (not small and not slab and bool(re.search(r"\bvoid\b|\bopen(ing)?\b|\bstair(s|case|well)?\b|\blift\b|\bduct\b", blob, re.I)))
        p["holes"] = 0 if p["void"] else len(small)
        m = re.search(r"\b(?:PANEL|SLAB)\s*[-.]?\s*\w{1,4}\b|\b(?:FS|SP|S|P)[-.]?\d{1,3}[A-Z]?\b", blob, re.I)
        p["name"] = re.sub(r"\s+", " ", m.group(0)).upper() if m and not p["void"] else ""
    tags = Counter(p["name"] for p in panels)
    for p in panels:                                                   # the same mark on several panels is a slab type, not a name
        if tags[p["name"]] > 1:
            p["name"] = ""
    _name(panels)
    for p in panels:
        if p.pop("holes"):
            warnings.append(f"{p['name']} has a small opening in it. Bars are placed right across; trim them and add bars round the opening yourself.")
    grids = {"x": {}, "y": {}}
    for x, y, r, t in _bubbles(dr):
        vert = horiz = 0
        for s in dr["lines"]:
            for (px, py), (qx, qy) in (((s[0], s[1]), (s[2], s[3])), ((s[2], s[3]), (s[0], s[1]))):
                if abs(math.hypot(px - x, py - y) - r) < max(0.3 * r, 30):
                    if abs(px - qx) < SNAP and abs(px - x) < r * 0.35:
                        vert += abs(py - qy)
                    elif abs(py - qy) < SNAP and abs(py - y) < r * 0.35:
                        horiz += abs(px - qx)
        if vert or horiz:
            grids["x" if vert >= horiz else "y"].setdefault(t, x if vert >= horiz else y)
    th = re.search(r"(?:h|t|thk|thickness|depth)?\s*[=:]?\s*(\d{3})\s*(?:mm)?\s*(?:thk|thick)", " ".join(t for *_, t, _ in texts), re.I)
    cols = {(round(a), round(b), round(c), round(d)) for a, b, c, d in dr["solids"] if 140 <= c - a <= 1000 and 140 <= d - b <= 1000 and max(c - a, d - b) / min(c - a, d - b) < 4}
    cols = {q for q in cols if not any(q[0] < x < q[2] and q[1] < y < q[3] for x, y, _ in crosses)}      # a crossed box is an opening
    if not panels:
        warnings.append("No enclosed panels were found on the chosen layers. Tick the layers that hold the beam and slab-edge lines, or draw the panels yourself.")
    return dict(panels=panels, layers=guess, warnings=warnings, thickness_mm=float(th.group(1)) if th else None,
                grids={k: [dict(label=t, at=round(v)) for t, v in sorted(g.items(), key=lambda i: i[1])] for k, g in grids.items()},
                columns=sorted(cols)[:500])


def _name(panels):
    seen, last = set(), {True: 0, False: 0}
    rows = sorted(panels, key=lambda p: (-round(p["y1"] / 800), p["x0"]))
    for p in rows:
        if p["name"] in seen:
            p["name"] = ""
        if p["name"]:
            seen.add(p["name"])
    for p in rows:
        if not p["name"]:
            void = p["void"]
            last[void] += 1
            while (f"VOID {last[void]}" if void else f"PANEL {last[void]}") in seen:
                last[void] += 1
            p["name"] = f"VOID {last[void]}" if void else f"PANEL {last[void]}"
            seen.add(p["name"])
    for i, p in enumerate(rows, 1):
        p["id"] = f"p{i}"
    panels[:] = rows


def _uniq(vals):
    out = []
    for v in sorted(vals):
        if not out or v - out[-1] > SNAP:
            out.append(v)
    return out


def _regions(V, H, warnings) -> List[Dict]:
    xs = _uniq([v[0] for v in V] + [e for h in H for e in h[1:]])
    ys = _uniq([h[0] for h in H] + [e for v in V for e in v[1:]])
    nx, ny = len(xs) + 1, len(ys) + 1
    if nx * ny > 4_000_000:
        raise GAError("There are too many lines on the chosen layers. Choose only the layers with the beam and slab-edge lines.")
    ix = lambda v: min(range(max(0, bisect.bisect_left(xs, v) - 1), min(len(xs), bisect.bisect_left(xs, v) + 1)), key=lambda i: abs(xs[i] - v))
    iy = lambda v: min(range(max(0, bisect.bisect_left(ys, v) - 1), min(len(ys), bisect.bisect_left(ys, v) + 1)), key=lambda i: abs(ys[i] - v))
    wv = [bytearray(ny) for _ in range(len(xs))]                       # wall on line xs[i] beside row j
    wh = [bytearray(nx) for _ in range(len(ys))]
    for c, a, b in V:
        for j in range(iy(a) + 1, iy(b) + 1):
            wv[ix(c)][j] = 1
    for c, a, b in H:
        for i in range(ix(a) + 1, ix(b) + 1):
            wh[iy(c)][i] = 1
    lab = [[0] * ny for _ in range(nx)]
    cells: Dict[int, List[Tuple[int, int]]] = {}
    k = 0
    for i0 in range(nx):
        for j0 in range(ny):
            if lab[i0][j0]:
                continue
            k += 1
            lab[i0][j0] = k
            st, got = [(i0, j0)], []
            while st:
                i, j = st.pop()
                got.append((i, j))
                if i + 1 < nx and not lab[i + 1][j] and not wv[i][j]:
                    lab[i + 1][j] = k; st.append((i + 1, j))
                if i and not lab[i - 1][j] and not wv[i - 1][j]:
                    lab[i - 1][j] = k; st.append((i - 1, j))
                if j + 1 < ny and not lab[i][j + 1] and not wh[j][i]:
                    lab[i][j + 1] = k; st.append((i, j + 1))
                if j and not lab[i][j - 1] and not wh[j - 1][i]:
                    lab[i][j - 1] = k; st.append((i, j - 1))
            cells[k] = got
    outside = lab[0][0]
    w = lambda i: xs[i] - xs[i - 1] if 0 < i < nx - 1 else 1e9
    hh = lambda j: ys[j] - ys[j - 1] if 0 < j < ny - 1 else 1e9
    kind, box = {outside: "out"}, {}
    for r, got in cells.items():
        if r == outside:
            continue
        if any(i in (0, nx - 1) or j in (0, ny - 1) for i, j in got):
            kind[r] = "out"
            continue
        rows, colsr = defaultdict(list), defaultdict(list)
        for i, j in got:
            rows[j].append(i); colsr[i].append(j)
        run_h, run_v = {}, {}
        for j, I in rows.items():
            I.sort(); a = 0
            for q in range(1, len(I) + 1):
                if q == len(I) or I[q] != I[q - 1] + 1:
                    L = xs[I[q - 1]] - xs[I[a] - 1]
                    for z in I[a:q]:
                        run_h[z, j] = L
                    a = q
        for i, J in colsr.items():
            J.sort(); a = 0
            for q in range(1, len(J) + 1):
                if q == len(J) or J[q] != J[q - 1] + 1:
                    L = ys[J[q - 1]] - ys[J[a] - 1]
                    for z in J[a:q]:
                        run_v[i, z] = L
                    a = q
        I, J = [c[0] for c in got], [c[1] for c in got]
        bx = (xs[min(I) - 1], ys[min(J) - 1], xs[max(I)], ys[max(J)])
        area = sum(w(i) * hh(j) for i, j in got)
        thick = sum(w(i) * hh(j) for i, j in got if min(run_h[i, j], run_v[i, j]) > MAX_BEAM)      # beam strips are wide only where they cross
        box[r] = (bx, area / ((bx[2] - bx[0]) * (bx[3] - bx[1])))
        kind[r] = "beam" if thick < 0.4 * area else "panel"

    def cell(x, y):
        return lab[bisect.bisect_right(xs, x)][bisect.bisect_right(ys, y)]

    out = []
    for r, (bx, rect) in box.items():
        if kind[r] != "panel" or min(bx[2] - bx[0], bx[3] - bx[1]) < MIN_PANEL:
            continue
        p = {"clear": [round(v) for v in bx], "bw": {}}
        for side in ("left", "right", "bottom", "top"):
            horiz = side in ("left", "right")
            at = {"left": bx[0], "right": bx[2], "bottom": bx[1], "top": bx[3]}[side]
            sg = 1 if side in ("right", "top") else -1
            lo, hi = (bx[1], bx[3]) if horiz else (bx[0], bx[2])
            widths = []
            for t in range(1, 12):
                v = lo + (hi - lo) * t / 12
                tot, u = 0.0, at
                while tot <= MAX_BEAM:                                 # beams may be split by a grid line down the middle
                    q = (u + sg * 1.5, v) if horiz else (v, u + sg * 1.5)
                    if kind.get(cell(*q)) != "beam":
                        break
                    L = xs if horiz else ys
                    n = bisect.bisect_right(L, u + sg * 1.5)
                    u2 = L[n] if sg > 0 else L[n - 1]
                    tot += abs(u2 - u)
                    u = u2
                widths.append(round(tot) if 80 <= tot <= MAX_BEAM else 0)
            good = sorted(x for x in widths if x)
            b = good[len(good) // 2] if len(good) >= 6 else 0
            p["bw"][side] = b
            p[{"left": "x0", "right": "x1", "bottom": "y0", "top": "y1"}[side]] = at + sg * b / 2
        p["rect"] = round(rect, 2)
        out.append(p)
    out.sort(key=lambda p: -(p["x1"] - p["x0"]) * (p["y1"] - p["y0"]))
    def held(p, q):                                                    # how much of p lies inside the box round q
        a, b = p["clear"], q["clear"]
        return max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1])) / ((a[2] - a[0]) * (a[3] - a[1]))
    # the ground round the building (inside a site boundary or a frame) is not a panel
    out = [q for q in out if not (q["rect"] < 0.75 and sum(held(p, q) > 0.9 for p in out if p is not q) >= 4)]
    for i in range(len(out) - 1, 0, -1):                               # a corner cut out of a larger panel by a stray line
        if any(held(out[i], q) > 0.8 and q["rect"] > 0.6 for q in out[:i]):
            out.pop(i)
    _align(out)
    for p in out:
        for k2 in ("x0", "x1", "y0", "y1"):
            p[k2] = round(p[k2])
    return out


def _align(panels):
    """centre lines within 30 mm become one line; a free edge flush with a neighbour's beam follows that beam"""
    for lo, hi, a, b in (("x0", "x1", "left", "right"), ("y0", "y1", "bottom", "top")):
        ends = sorted((p[k], i, k) for i, p in enumerate(panels) for k, s in ((lo, a), (hi, b)) if p["bw"][s])
        g: List = []
        for e in ends + [(1e12, 0, "")]:
            if g and e[0] - g[-1][0] > 30:
                m = sum(x[0] for x in g) / len(g)
                for _, i, k in g:
                    panels[i][k] = m
                g = []
            g.append(e)
        for p in panels:
            for k, s, sg in ((lo, a, -1), (hi, b, 1)):
                if p["bw"][s]:
                    continue
                for q in panels:
                    bw = q["bw"][s]
                    touch = min(abs(p[u] - q[v]) for u, v in ((("y0", "y1"), ("y1", "y0")) if lo == "x0" else (("x0", "x1"), ("x1", "x0")))) < 30
                    if q is not p and bw and touch and abs(q[k] + sg * bw / 2 - p[k]) < 25:
                        p[k], p["bw"][s] = q[k], bw
                        break
