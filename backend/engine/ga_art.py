"""
The uploaded drawing as it looks in the CAD program (colours, pen widths, line
types, hatching, text in its own place and size), for showing under the panels.

{"paths": [{"d", "c", "w"}, {"d", "c", "fill": True}],  SVG path data in mm, y downwards
 "texts": [[x, y, text, degrees, cap height, width, colour]]}   left end of the baseline
"""
from __future__ import annotations

import math
from collections import defaultdict
from typing import Dict

MAX_CHARS = 2_500_000


class _Sheet:
    def __init__(self, x0: float, y0: float, k: float):
        self.x0, self.y0, self.k = x0, y0, k
        self.lines, self.fills, self.texts, self.size = defaultdict(list), defaultdict(list), [], 0

    def xy(self, p) -> str:
        return f"{round((p[0] - self.x0) * self.k)} {round(-(p[1] - self.y0) * self.k)}"

    def line(self, pts, colour, width, close=False):
        self._add(self.lines[(colour[:7], round(width, 2))], pts, close)

    def fill(self, pts, colour):
        self._add(self.fills[colour[:7]], pts, True)

    def _add(self, to, pts, close):
        if len(pts) > 1 and self.size < MAX_CHARS:
            s = "M" + "L".join(self.xy(p) for p in pts) + ("Z" if close else "")
            self.size += len(s)
            to.append(s)

    def text(self, x, y, s, deg, cap, width, colour):
        if s.strip() and len(self.texts) < 6000:
            self.texts.append([round((x - self.x0) * self.k), round(-(y - self.y0) * self.k), s, round(deg, 1), round(cap * self.k, 1), round(width * self.k), colour[:7]])

    def out(self) -> Dict:
        return {"paths": [{"d": "".join(v), "c": c, "fill": True} for c, v in self.fills.items()]
                + [{"d": "".join(v), "c": c, "w": w} for (c, w), v in self.lines.items()], "texts": self.texts}


def dxf_art(doc, x0: float, y0: float, k: float) -> Dict:
    from ezdxf.addons.drawing import RenderContext
    from ezdxf.addons.drawing.backend import Backend
    from ezdxf.addons.drawing.config import BackgroundPolicy, Configuration, LinePolicy
    from ezdxf.addons.drawing.frontend import UniversalFrontend
    from ezdxf.addons.drawing.pipeline import RenderPipeline2d
    from ezdxf.addons.drawing.pipeline import prepare_string_for_rendering

    sheet = _Sheet(x0, y0, k)
    tol = 2 / k

    class Collect(Backend):
        def set_background(self, color): pass
        def clear(self): pass
        def draw_point(self, pos, properties): pass
        def draw_image(self, image_data, properties): pass

        def draw_line(self, start, end, properties):
            sheet.line([start, end], properties.color, properties.lineweight)

        def draw_solid_lines(self, lines, properties):
            for a, b in lines:
                sheet.line([a, b], properties.color, properties.lineweight)

        def draw_path(self, path, properties):
            sheet.line(list(path.flattening(tol)), properties.color, properties.lineweight)

        def draw_filled_paths(self, paths, properties):
            for path in paths:
                sheet.fill(list(path.flattening(tol)), properties.color)

        def draw_filled_polygon(self, points, properties):
            sheet.fill(list(points.vertices()), properties.color)

    class Pipeline(RenderPipeline2d):
        def draw_text(self, text, transform, properties, cap_height, dxftype="TEXT"):
            a, b = transform.transform((0, 0, 0)), transform.transform((1, 0, 0))
            up = transform.transform((0, 1, 0))
            text = prepare_string_for_rendering(text, dxftype)
            try:
                w = self.text_engine.get_text_line_width(text, properties.font or self.default_font_face, cap_height)
            except (RuntimeError, ValueError, AttributeError):         # no such font here: the page uses its own width
                w = 0.0
            sheet.text(a.x, a.y, text, math.degrees(math.atan2(b.y - a.y, b.x - a.x)), cap_height * a.distance(up), w * a.distance(b), self.get_backend_properties(properties).color)

    msp = doc.modelspace()
    for policy in (LinePolicy.ACCURATE, LinePolicy.SOLID):             # a sheet with very many dashes is drawn with full lines
        sheet.__init__(x0, y0, k)
        config = Configuration(background_policy=BackgroundPolicy.WHITE, line_policy=policy, hatching_timeout=3.0)
        UniversalFrontend(RenderContext(doc), Pipeline(Collect()), config=config).draw_layout(msp, finalize=True)
        if sheet.size < MAX_CHARS * 0.5:
            break
    return sheet.out()


def pdf_art(page, x0: float, y0: float, k: float, rgb) -> Dict:
    """page: a pdfplumber page; x0, y0: the origin used for the panels (PDF points, y upwards)"""
    sheet, H = _Sheet(x0, y0, k), float(page.height)
    width = lambda o: float(o.get("linewidth") or 0) * 25.4 / 72

    def dashed(o):
        d = o.get("dash")
        d = d[0] if isinstance(d, (tuple, list)) and d and isinstance(d[0], (tuple, list)) else d
        d = [float(v) for v in d or () if isinstance(v, (int, float))]
        return d if sum(d) > 0.5 and len(d) % 2 == 0 else None

    def stroke(pts, o):
        d, c = dashed(o), rgb(o.get("stroking_color"))
        if not d:
            return sheet.line(pts, c, width(o))
        i, left = 0, d[0]
        for a, b in zip(pts, pts[1:]):
            L, at = math.dist(a, b), 0.0
            while at < L - 1e-6:
                n = min(left, L - at)
                if i % 2 == 0 and n > 0:
                    f = lambda t: (a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L)
                    sheet.line([f(at), f(at + n)], c, width(o))
                at, left = at + n, left - n
                if left <= 1e-6:
                    i = (i + 1) % len(d)
                    left = max(d[i], 0.01)

    for o in page.rects + page.curves:
        pts = [(x, H - y) for x, y in o["pts"]] if o.get("pts") else [(o["x0"], H - o["top"]), (o["x1"], H - o["top"]), (o["x1"], H - o["bottom"]), (o["x0"], H - o["bottom"])]
        if o["object_type"] == "rect":
            pts = pts[:4] + pts[:1]
        if o.get("fill"):
            c = rgb(o.get("non_stroking_color"))
            if c != "#ffffff":
                sheet.fill(pts, c)
        if o.get("stroke") or not o.get("fill"):
            stroke(pts, o)
    for o in page.lines:
        stroke([(x, H - y) for x, y in (o["pts"][0], o["pts"][-1])], o)
    for upright in (True, False):
        words = page.filter(lambda o, u=upright: o["object_type"] != "char" or bool(o.get("upright", True)) == u)
        for w in words.extract_words(keep_blank_chars=True, x_tolerance=2, extra_attrs=["size", "non_stroking_color"], **({} if upright else {"char_dir": "btt", "line_dir": "ltr"})):
            c, size = rgb(w.get("non_stroking_color")), float(w["size"])
            if upright:
                sheet.text(w["x0"], H - w["bottom"] + 0.22 * size, w["text"], 0, 0.716 * size, w["x1"] - w["x0"], c)
            else:
                size = w["x1"] - w["x0"]
                sheet.text(w["x1"] - 0.22 * size, H - w["bottom"], w["text"], 90, 0.716 * size, w["bottom"] - w["top"], c)
    return sheet.out()
