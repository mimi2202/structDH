// Section through a detailed floor along a horizontal (A-A) or vertical (B-B) cut:
// slab and beams, the bars lying in the cut, the bars it crosses end-on, spans
// and how far the top bars reach past each support. Depth is exaggerated.
import React from "react";
import { C } from "./cadStyle";
import { Bubble, HDim, Head, Line, Sheet, T } from "./cad";

export default function FloorSection({ panels, grids, schedule, dir, at, letter }) {
  const x = dir === "x", lo = x ? "x0" : "y0", hi = x ? "x1" : "y1", a0 = x ? "y0" : "x0", a1 = x ? "y1" : "x1", sl = x ? "left" : "bottom", sh = x ? "right" : "top";
  const cut = panels.filter((p) => p[a0] <= at && p[a1] >= at).sort((p, q) => p[lo] - q[lo]);
  if (!cut.length) return null;
  const m0 = Math.min(...cut.map((p) => p[lo] - p.bw[sl] / 2)), m1 = Math.max(...cut.map((p) => p[hi] + p.bw[sh] / 2));
  const k = 1000 / (m1 - m0), flip = !x;                       // B-B reads from the top of the plan down
  const X = (v) => 50 + (flip ? m1 - v : v - m0) * k, h = 250, yt = 104, D = 24, yb = yt + D, BD = 30;
  const out = [], push = (n) => out.push(<React.Fragment key={out.length}>{n}</React.Fragment>);
  const line = (p, q, y1, y2, c = C.green, o = {}) => push(<Line x1={X(p)} y1={y1} x2={X(q)} y2={y2} c={c} {...o} />);

  // slab top and soffit, beams below
  const beams = new Map();
  cut.forEach((p) => { [[p[lo], p.bw[sl]], [p[hi], p.bw[sh]]].forEach(([v, b]) => { if (b) beams.set(Math.round(v / 20), [v, b]); }); });
  cut.filter((p) => !p.void).forEach((p) => {
    line(p[lo] - p.bw[sl] / 2, p[hi] + p.bw[sh] / 2, yt, yt); line(p[lo] + p.bw[sl] / 2, p[hi] - p.bw[sh] / 2, yb, yb);
    [[lo, sl], [hi, sh]].forEach(([e, s]) => { if (!p.bw[s]) line(p[e], p[e], yt, yb); });
  });
  beams.forEach(([v, b]) => {
    const near = cut.filter((p) => !p.void && (Math.abs(p[lo] - v) < 30 || Math.abs(p[hi] - v) < 30));
    line(v - b / 2, v - b / 2, near.some((p) => Math.abs(p[hi] - v) < 30) ? yb : yt, yb + BD); line(v + b / 2, v + b / 2, near.some((p) => Math.abs(p[lo] - v) < 30) ? yb : yt, yb + BD);
    line(v - b / 2, v + b / 2, yb + BD, yb + BD); line(v - b / 2, v + b / 2, yt, yt);
  });

  // bars in the cut, and those it crosses
  const topL = yt + 5, botL = yb - 5, lab = [], labels = { t: [], b: [] };
  const place = (row, px) => { const r = labels[row]; let p = px; while (r.some((q) => Math.abs(q - p) < 20)) p += 7; r.push(p); return p; };
  let n = 0;
  schedule.forEach((m) => m.groups.forEach((g) => {
    if (g.dir === dir) {
      const step = g.pos.length > 1 ? Math.abs(g.pos[1] - g.pos[0]) : 250;
      if (m.kind === "dist" || at < Math.min(...g.pos) - step * 0.75 || at > Math.max(...g.pos) + step * 0.75) return;
      n += 1;
      const jog = m.shape_code === "00" && !g.segs[0].top ? (n % 2 ? -1.6 : 0) : 0;
      g.segs.forEach((s) => line(s.a, s.b, s.top ? topL : botL + jog, s.top ? topL : botL + jog, C.red, { w: 1.5 }));
      g.segs.filter((s) => s.hook).forEach((s) => line(s[s.hook], s[s.hook], topL, botL, C.red, { w: 1.5 }));
      const s = g.segs[0], px = X((s.a + s.b) / 2 + (s.top ? 0 : (s.b - s.a) * 0.06));
      if (s.top) { const p = place("t", px); push(<><Line x1={p} y1={yt - 26} x2={p} y2={topL - 2} c={C.magenta} w={0.9} /><Head x={p} y={topL - 1} dir="down" fill={C.magenta} s={6} /></>); lab.push([p, yt - 29, m.mark, C.magenta]); }
      else { const p = place("b", px); push(<><Line x1={p} y1={yb + 26} x2={p} y2={botL + 2} c={C.magenta} w={0.9} /><Head x={p} y={botL + 1} dir="up" fill={C.magenta} s={6} /></>); lab.push([p, yb + 36, m.mark, C.magenta]); }
    } else {
      g.segs.forEach((s) => {
        if (at < s.a || at > s.b) return;
        g.pos.forEach((v) => push(<circle cx={X(v)} cy={s.top ? topL + 3.4 : botL - 3.4} r="1.3" fill={C.red} />));
        const px = X((g.pos[0] + g.pos[g.pos.length - 1]) / 2);
        if (g.pos.length > 1 && !(m.shape_code !== "00" && s.top)) { const p = place(s.top ? "t" : "b", px + (s.top ? 0 : -24)); lab.push([p, s.top ? yt - 8 : yb + 14, m.mark, C.black]); }
      });
    }
  }));
  lab.forEach(([px, y, t, c]) => push(<T x={px} y={y} s={9} c={c} a="middle" halo>{t}</T>));

  // reach of the top bars past each support, spans and grid bubbles
  const reach = [];
  schedule.filter((m) => m.kind !== "dist").forEach((m) => m.groups.filter((g) => g.dir === dir && at >= Math.min(...g.pos) - 190 && at <= Math.max(...g.pos) + 190).forEach((g) => g.segs.filter((s) => s.top).forEach((s) => beams.forEach(([v, b]) => {
    if (s.a < v - b / 2 - 40 && s.b > v - b / 2) reach.push([s.a, v - b / 2]);
    if (s.b > v + b / 2 + 40 && s.a < v + b / 2) reach.push([v + b / 2, s.b]);
  }))));
  reach.filter(([p, q], i) => q - p < 0.75 * (m1 - m0) && reach.findIndex(([u, w]) => Math.abs(u - p) < 12 && Math.abs(w - q) < 12) === i)
    .forEach(([p, q], i) => { const [u, w] = [X(p), X(q)].sort((s, t) => s - t); push(<HDim x1={u} x2={w} y={yt - 44 - (i % 2) * 13} label={`${Math.round(q - p)}`} s={8} slash={3} sw={1} />); });
  const ends = [...new Set(cut.flatMap((p) => [Math.round(p[lo]), Math.round(p[hi])]))].sort((p, q) => p - q), keep = ends.filter((v, i) => !i || v - ends[i - 1] > 30);
  keep.slice(1).forEach((v, i) => { const [u, w] = [X(keep[i]), X(v)].sort((s, t) => s - t); push(<HDim x1={u} x2={w} y={h - 34} label={`${Math.round(v - keep[i])}`} s={10} slash={4} sw={1.6} sc={C.red} tc={C.black} c={C.grey} />); });
  (grids[x ? "x" : "y"] || []).filter((g) => keep.some((v) => Math.abs(v - g.at) < 40)).forEach((g) => { push(<Line x1={X(g.at)} y1={28} x2={X(g.at)} y2={h - 26} c={C.grey} w={0.6} dash="12 4 3 4" />); push(<Bubble x={X(g.at)} y={16} r={12}>{g.label}</Bubble>); });
  push(<T x={550} y={h - 6} s={12} a="middle">{`SECTION ${letter} - ${letter}`}</T>);
  return <Sheet w={1100} h={h} max={1300} min={860} label={`Section ${letter}-${letter}`}>{out}</Sheet>;
}
