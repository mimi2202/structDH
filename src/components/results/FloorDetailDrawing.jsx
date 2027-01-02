// Reinforcement plan of a whole floor: beams and columns in outline, one typical
// bar of each group with the range it is laid over, and one callout per bar mark
// led out to the margin. face: "bottom" (bottom bars with their returned ends,
// cantilever bars) or "top" (bars over supports, cantilevers, distribution).
import React from "react";
import { C, FONT } from "./cadStyle";
import { floorView } from "./floorView";
import { Bubble, Column, Dot, Line, Note, RangeEnd, SectionFlag, Sheet, T } from "./cad";

const DASH = "9 4", GAP = 14;

// the value of `cands` furthest from everything in `used`, but at least `need` away when possible
const spread = (cands, used) => {
  let best = cands[0], far = -1;
  cands.forEach((c) => { const d = used.length ? Math.min(...used.map((u) => Math.abs(u - c))) : 1e9; const v = Math.min(d, 60); if (v > far + 0.01) { far = v; best = c; } });
  return [best, far];
};
const grid = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);
const mid = (n) => Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2));

// beam faces: the clear slab of each panel, and the outer edge where nothing lies beyond
function Outline({ panels, X, Y }) {
  const on = (v, q, axis) => v > (axis === "x" ? q.y0 - q.bw.bottom / 2 : q.x0 - q.bw.left / 2) && v < (axis === "x" ? q.y1 + q.bw.top / 2 : q.x1 + q.bw.right / 2);
  const seg = [];
  panels.forEach((p) => {
    const a = p.x0 + p.bw.left / 2, b = p.x1 - p.bw.right / 2, c = p.y0 + p.bw.bottom / 2, d = p.y1 - p.bw.top / 2;
    [["left", a, c, a, d], ["right", b, c, b, d], ["bottom", a, c, b, c], ["top", a, d, b, d]].forEach(([s, ...l]) => seg.push([l, p.bw[s] ? "3 2" : undefined]));
    [["left", "x", p.x0 - p.bw.left / 2], ["right", "x", p.x1 + p.bw.right / 2], ["bottom", "y", p.y0 - p.bw.bottom / 2], ["top", "y", p.y1 + p.bw.top / 2]].forEach(([s, ax, at]) => {
      if (!p.bw[s]) return;
      const line = { left: p.x0, right: p.x1, bottom: p.y0, top: p.y1 }[s], opp = { left: "x1", right: "x0", bottom: "y1", top: "y0" }[s];
      const lo = ax === "x" ? p.y0 - p.bw.bottom / 2 : p.x0 - p.bw.left / 2, hi = ax === "x" ? p.y1 + p.bw.top / 2 : p.x1 + p.bw.right / 2;
      const cut = [lo, hi, ...panels.flatMap((q) => (Math.abs(q[opp] - line) < 30 && q !== p ? (ax === "x" ? [q.y0 - q.bw.bottom / 2, q.y1 + q.bw.top / 2] : [q.x0 - q.bw.left / 2, q.x1 + q.bw.right / 2]) : []))].filter((v) => v >= lo && v <= hi).sort((u, v) => u - v);
      for (let i = 1; i < cut.length; i += 1) {
        const m = (cut[i] + cut[i - 1]) / 2;
        if (cut[i] - cut[i - 1] < 2 || panels.some((q) => q !== p && Math.abs(q[opp] - line) < 30 && on(m, q, ax))) continue;
        seg.push([ax === "x" ? [at, cut[i - 1], at, cut[i]] : [cut[i - 1], at, cut[i], at], undefined]);
      }
    });
  });
  return seg.map(([[a, b, c, d], dash], i) => <Line key={i} x1={X(a)} y1={Y(b)} x2={X(c)} y2={Y(d)} c={C.green} w={1} dash={dash} />);
}

const SHOW = { bottom: ["bottom", "cantilever"], top: ["top", "cantilever", "dist"] };

export default function FloorDetailDrawing({ panels, columns = [], grids = { x: [], y: [] }, schedule, face, cuts }) {
  const v = floorView({ panels }), { k } = v;
  const L = 205, R = 205, TOP = 205, BOT = 205;
  const X = (x) => L + (x - v.x0) * k, Y = (y) => TOP + (v.y1 - y) * k;
  const w = L + R + (v.x1 - v.x0) * k, h = TOP + BOT + (v.y1 - v.y0) * k;
  const out = [], push = (n) => out.push(<React.Fragment key={out.length}>{n}</React.Fragment>);
  const px0 = X(v.x0), px1 = X(v.x1), py0 = Y(v.y1), py1 = Y(v.y0);

  const gx = grids.x.filter((g) => g.at >= v.x0 - 50 && g.at <= v.x1 + 50), gy = grids.y.filter((g) => g.at >= v.y0 - 50 && g.at <= v.y1 + 50);
  gx.forEach((g) => { push(<Line x1={X(g.at)} y1={44} x2={X(g.at)} y2={h - 44} c={C.grey} w={0.7} dash="12 4 3 4" />); [28, h - 28].forEach((y) => push(<Bubble x={X(g.at)} y={y} r={13}>{g.label}</Bubble>)); });
  gy.forEach((g) => { push(<Line x1={44} y1={Y(g.at)} x2={w - 44} y2={Y(g.at)} c={C.grey} w={0.7} dash="12 4 3 4" />); [28, w - 28].forEach((x) => push(<Bubble x={x} y={Y(g.at)} r={13}>{g.label}</Bubble>)); });
  push(<Outline panels={panels} X={X} Y={Y} />);
  panels.filter((p) => p.void).forEach((p) => { const a = [X(p.x0 + p.bw.left / 2), Y(p.y0 + p.bw.bottom / 2), X(p.x1 - p.bw.right / 2), Y(p.y1 - p.bw.top / 2)]; push(<Line x1={a[0]} y1={a[1]} x2={a[2]} y2={a[3]} c={C.grey} w={0.6} />); push(<Line x1={a[0]} y1={a[3]} x2={a[2]} y2={a[1]} c={C.grey} w={0.6} />); });
  columns.filter(([a, b, c, d]) => c > v.x0 && a < v.x1 && d > v.y0 && b < v.y1).forEach(([a, b, c, d]) => push(c - a === d - b ? <Column x={X((a + c) / 2)} y={Y((b + d) / 2)} s={(c - a) * k} /> : <rect x={X(a)} y={Y(d)} width={(c - a) * k} height={(d - b) * k} fill={C.black} stroke={C.red} />));
  panels.filter((p) => !p.void).forEach((p) => push(<T x={X((p.x0 + p.x1) / 2)} y={Y((p.y0 + p.y1) / 2) + 3} s={8} c="#94a3b8" a="middle">{p.name}</T>));

  // ---- bars. u = along the bar, s = across it, both in px
  const used = { left: gy.map((g) => Y(g.at)), right: gy.map((g) => Y(g.at)), top: gx.map((g) => X(g.at)), bottom: gx.map((g) => X(g.at)) };
  const lanes = { x: [], y: [] }, tags = [];
  schedule.filter((m) => SHOW[face].includes(m.kind)).forEach((m) => {
    const label = m.callout, xBar = m.groups[0].dir === "x";
    const gs = m.groups.map((g) => {
      const f = xBar ? X : Y, t = xBar ? Y : X, main = g.segs[0];
      const u = [f(main.a), f(main.b)].sort((a, b) => a - b), p = g.pos.map(t);
      return { g, u, p, s0: Math.min(...p), s1: Math.max(...p), xBar: g.dir === "x" };
    });
    const same = gs.filter((q) => q.xBar === xBar), rest = gs.filter((q) => q.xBar !== xBar);
    const lead = same.reduce((a, b) => (b.g.n > a.g.n ? b : a));
    const centre = (lead.s0 + lead.s1) / 2, [A, B] = xBar ? ["top", "bottom"] : ["left", "right"];
    const sides = centre < (xBar ? h : w) / 2 ? [A, B] : [B, A];
    // the range line sits where its callout clears the others in that margin, and where the mark's other groups can share it
    const len = lead.u[1] - lead.u[0], cands = grid(lead.u[0] + len * 0.08, lead.u[1] - len * 0.08, Math.max(5, Math.round(len / 7)));
    const share = (c) => same.filter((q) => c > q.u[0] + 4 && c < q.u[1] - 4).length;
    let pick = null;
    sides.forEach((side, i) => {
      const most = Math.max(...cands.map(share));
      [cands.filter((c) => share(c) === most), cands].forEach((cs, j) => {
        const [c, far] = spread(cs, used[side]), score = Math.min(far, GAP) * 10 - i * 25 - j * 8 + Math.min(far, 30) * 0.2;
        if (!pick || score > pick.score) pick = { side, c, score };
      });
    });
    used[pick.side].push(pick.c);

    const drawGroup = (q, c, tag) => {
      const P = (u, s) => (q.xBar ? [u, s] : [s, u]), ln = (u1, s1, u2, s2, p) => { const [a, b] = P(u1, s1), [x, y] = P(u2, s2); push(<Line x1={a} y1={b} x2={x} y2={y} {...p} />); };
      // typical bar: the one furthest from bars already drawn over the same length
      const near = lanes[q.xBar ? "x" : "y"].filter((l) => l.u0 < q.u[1] && l.u1 > q.u[0]).map((l) => l.s);
      const order = mid(q.p.length).map((i) => q.p[i]), [s] = spread(order, near);
      lanes[q.xBar ? "x" : "y"].push({ s, u0: q.u[0], u1: q.u[1] });
      const f = q.xBar ? X : Y, off = 5;
      q.g.segs.forEach((sg, i) => {
        const shown = face === "bottom" || sg.top;
        if (!shown) return;
        const d = i ? off : 0;
        ln(f(sg.a), s + d, f(sg.b), s + d, { c: C.red, w: 1.3, dash: sg.top ? DASH : undefined });
      });
      const turned = q.g.segs.find((sg) => sg.hook);
      if (face === "bottom" && q.g.segs.length > 1) q.g.segs.filter((sg) => sg.hook).forEach((sg) => { const u = f(sg[sg.hook]); ln(u, s, u, s + off, { c: C.red, w: 1.3 }); });
      else if (turned && face === "top") { const u = f(turned[turned.hook]); ln(u, s - 3, u, s + 3, { c: C.red, w: 1.3 }); }
      if (q.g.n > 1) {
        ln(c, q.s0, c, q.s1, { c: C.blue, w: 1 });
        const [a, b] = P(c, q.s0), [x, y] = P(c, q.s1);
        push(<RangeEnd x={a} y={b} dir={q.xBar ? "up" : "left"} s={4} />); push(<RangeEnd x={x} y={y} dir={q.xBar ? "down" : "right"} s={4} />);
      }
      const [dx, dy] = P(c, s); push(<Dot x={dx} y={dy} r={2.6} />);
      if (tag) { const m0 = (q.s0 + q.s1) / 2, at = Math.abs(m0 - s) < 14 ? m0 + 16 * (s > m0 ? -1 : 1) : m0; tags.push(q.xBar ? { x: c - 3, y: at, r: -90, t: tag } : { x: at, y: c - 3, t: tag }); }
    };
    const own = [];
    same.forEach((q) => {
      const ok = pick.c > q.u[0] + 2 && pick.c < q.u[1] - 2, l = q.u[1] - q.u[0];
      const c = ok ? pick.c : spread(grid(q.u[0] + l * 0.15, q.u[1] - l * 0.15, 9), own)[0];
      own.push(c);
      drawGroup(q, c, gs.length > 1 ? (ok ? `(${q.g.n})` : `${m.mark} (${q.g.n})`) : null);
    });
    rest.forEach((q) => { const l = q.u[1] - q.u[0]; drawGroup(q, spread(grid(q.u[0] + l * 0.15, q.u[1] - l * 0.15, 9), own)[0], `${m.mark} (${q.g.n})`); });

    // leader from the furthest shared group out to the margin, text on it
    const on = same.filter((q) => pick.c > q.u[0] + 2 && pick.c < q.u[1] - 2), lo = Math.min(...on.map((q) => q.s0)), hi = Math.max(...on.map((q) => q.s1)), tw = label.length * 10 * 0.64;
    if (!xBar) {
      const [a, b] = pick.side === "left" ? [px0 - 24 - tw - 6, hi] : [lo, px1 + 24 + tw + 6];
      push(<Line x1={a} y1={pick.c} x2={b} y2={pick.c} c={C.blue} w={0.9} />);
      tags.push({ x: pick.side === "left" ? a + 2 : b - 2, y: pick.c - 2.5, t: label, a: pick.side === "left" ? "start" : "end", big: true });
    } else {
      const [a, b] = pick.side === "top" ? [py0 - 24 - tw - 6, hi] : [lo, py1 + 24 + tw + 6];
      push(<Line x1={pick.c} y1={a} x2={pick.c} y2={b} c={C.blue} w={0.9} />);
      tags.push({ x: pick.c - 2.5, y: pick.side === "top" ? a + 2 : b - 2, r: -90, t: label, a: pick.side === "top" ? "end" : "start", big: true });
    }
  });
  tags.forEach((t) => push(<T x={t.x} y={t.y} s={t.big ? 10 : 7.5} a={t.a || "middle"} rot={t.r} halo>{t.t}</T>));
  if (cuts?.y != null) [px0 - 14, px1 + 14].forEach((x) => push(<SectionFlag x={x} y={Y(cuts.y)} letter="A" len={24} />));
  if (cuts?.x != null) [py0 - 14, py1 + 14].forEach((y) => push(<SectionFlag x={X(cuts.x)} y={y} letter="B" dir="right" len={24} />));
  const title = face === "bottom" ? "BOTTOM REINFORCEMENT" : "TOP REINFORCEMENT";
  push(<text x={w / 2} y={h - 2} fontSize="1" fill="none" fontFamily={FONT}>{title}</text>);
  return <Sheet w={w} h={h} max={1500} min={900} label={`${title.toLowerCase()} plan`}>{out}</Sheet>;
}

export function FloorNote() {
  return <Note>Callout: number, size, bar mark, spacing (mm), layer. B = outer bottom, NB = inner bottom, T = outer top, NT = inner top. Bottom bars solid, top bars dashed; one bar of each group is drawn with the range it is laid over, and (n) is the number of bars in that range. Bars with the same size, spacing and shape share one mark. Dimensions in mm.</Note>;
}
