// Where a floor sits on the drawing sheet, and where its sections are cut.
const W = 780;

export function floorView({ panels }) {
  const real = panels.filter((p) => p.x1 > p.x0), e = (p, s, sg) => (sg * p.bw[s]) / 2;
  const x0 = Math.min(...real.map((p) => p.x0 - e(p, "left", 1))), x1 = Math.max(...real.map((p) => p.x1 + e(p, "right", 1)));
  const y0 = Math.min(...real.map((p) => p.y0 - e(p, "bottom", 1))), y1 = Math.max(...real.map((p) => p.y1 + e(p, "top", 1)));
  const k = Math.min(W / (x1 - x0), 760 / (y1 - y0));
  return { x0, x1, y0, y1, k };
}

// the horizontal and vertical lines that cut the most detailed panels
export function bestCuts(panels) {
  const pick = (a0, a1, b0, b1) => {
    const mids = panels.filter((p) => p.bar && !p.void).map((p) => p[a0] + (p[a1] - p[a0]) * 0.58);
    const score = (v) => panels.reduce((t, p) => t + (p[a0] < v && p[a1] > v ? (p.void ? 0.2 : p.bar ? 1 : 0.3) * (p[b1] - p[b0]) : 0), 0);
    return mids.length ? mids.reduce((a, b) => (score(b) > score(a) + 1 ? b : a)) : null;
  };
  return { y: pick("y0", "y1", "x0", "x1"), x: pick("x0", "x1", "y0", "y1") };
}
