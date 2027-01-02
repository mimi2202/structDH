"""Draws the two sample general arrangements offered on /detailing (public/samples/*.dxf).
Run: python scripts/make_detailing_samples.py"""
import ezdxf
from ezdxf.enums import TextEntityAlignment

X = {"1": 0, "2": 4000, "3": 7500, "4": 12000}
Y = {"A": 0, "B": 4500, "C": 9500}          # A at the bottom of the sheet
H = 115                                      # half a 230 beam
LAYERS = {"S-BEAM": "DASHED", "S-SLAB-EDGE": "CONTINUOUS", "S-VOID": "CONTINUOUS", "S-GRID": "CENTER", "S-DIM": "CONTINUOUS", "S-COL": "CONTINUOUS", "TEXT": "CONTINUOUS"}


def draw(path, title, panels, void, balcony):
    doc = ezdxf.new("R2013", setup=True)
    doc.header["$INSUNITS"] = 4
    m = doc.modelspace()
    for name, lt in LAYERS.items():
        doc.layers.add(name, linetype=lt)
    line = lambda a, b, c, d, l: m.add_line((a, b), (c, d), dxfattribs={"layer": l})
    box = lambda a, b, c, d, l: m.add_lwpolyline([(a, b), (c, b), (c, d), (a, d)], close=True, dxfattribs={"layer": l})
    text = lambda x, y, t, size=200, rot=0: m.add_text(t, height=size, rotation=rot, dxfattribs={"layer": "TEXT"}).set_placement((x, y), align=TextEntityAlignment.MIDDLE_CENTER)
    for name, x0, y0, x1, y1 in panels + [void]:
        a, b, c, d = x0 + H, y0 + H, x1 - H, y1 - H
        box(a, b, c, d, "S-BEAM" if name != "VOID" else "S-SLAB-EDGE")
        text((a + c) / 2, (b + d) / 2 + (500 if name == "VOID" else 0), name)
        if name == "VOID":
            line(a, b, c, d, "S-VOID")
            line(a, d, c, b, "S-VOID")
    edge = [(-H, -H), (X["4"] + H, -H), (X["4"] + H, Y["C"] + H), (-H, Y["C"] + H)]
    if balcony:
        name, x0, x1, out = balcony
        edge[1:1] = [(x0 - H, -H), (x0 - H, -out), (x1 + H, -out), (x1 + H, -H)]
        line(x0 - H, -H, x1 + H, -H, "S-BEAM")
        text((x0 + x1) / 2, -out / 2, name)
    m.add_lwpolyline(edge, close=True, dxfattribs={"layer": "S-SLAB-EDGE"})
    for x in X.values():
        for y in Y.values():
            box(x - H, y - H, x + H, y + H, "S-COL")
    for k, x in X.items():
        line(x, -3200, x, Y["C"] + 2400, "S-GRID")
        for y in (-3500, Y["C"] + 2700):
            m.add_circle((x, y), 300, dxfattribs={"layer": "S-GRID"})
            text(x, y, k, 250)
    for k, y in Y.items():
        line(-2400, y, X["4"] + 2400, y, "S-GRID")
        for x in (-2700, X["4"] + 2700):
            m.add_circle((x, y), 300, dxfattribs={"layer": "S-GRID"})
            text(x, y, k, 250)
    xs, ys, at = sorted(X.values()), sorted(Y.values()), Y["C"] + 1500
    for a, b in zip(xs, xs[1:]):
        line(a, at, b, at, "S-DIM")
        text((a + b) / 2, at + 150, str(b - a), 180)
    for a, b in zip(ys, ys[1:]):
        line(-1500, a, -1500, b, "S-DIM")
        text(-1650, (a + b) / 2, str(b - a), 180, 90)
    for v in xs:
        line(v - 80, at - 80, v + 80, at + 80, "S-DIM")
    for v in ys:
        line(-1580, v - 80, -1420, v + 80, "S-DIM")
    if balcony:
        line(x1 + 700, 0, x1 + 700, -balcony[3], "S-DIM")
        text(x1 + 550, -balcony[3] / 2, str(balcony[3]), 180, 90)
    text(X["4"] / 2, -4600, title, 300)
    doc.saveas(path)


x1, x2, x3, x4 = X.values()
yA, yB, yC = Y.values()
VOID = ("VOID", x2, yB, x3, yC)
draw("public/samples/sample-ground-floor.dxf", "GROUND FLOOR GENERAL ARRANGEMENT   SLAB 150 THK",
     [("S1", x1, yB, x2, yC), ("S2", x3, yB, x4, yC), ("S3", x1, yA, x2, yB), ("S4", x2, yA, x3, yB), ("S5", x3, yA, x4, yB)], VOID, None)
draw("public/samples/sample-first-floor.dxf", "FIRST FLOOR GENERAL ARRANGEMENT   SLAB 150 THK",
     [("S1", x1, yB, x2, yC), ("S2", x3, yB, x4, yC), ("S3", x1, yA, x2, yB), ("S4", x2, yA, x4, yB)], VOID, ("S5", x2, x3, 1200))
