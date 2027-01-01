// src/components/results/SlabDetailDrawing.jsx
// Slab reinforcement drawing (engine/member_detailing.py): a plan with one bar
// of every set, the range it is laid over and its callout
// (15Y12-02-250B = number, size, mark, spacing, layer), and sections through
// both spans with bar marks, top-bar lengths and distribution bars.
//   panel (one- / two-way): long span across the page; continuous edges at the
//   right / bottom. Continuous slab: all spans in one strip.
import React from "react";
import { Sheet, Line, Poly, T, Bubble, Dot, Column, RangeEnd, Head, HDim, VDim, SectionFlag, Note } from "./cad";
import { C, slabLabel, steps, mm } from "./cadStyle";

const L = 226, TOP = 222;                       // room for callouts left of / above the plan
const DASH = "15 6", GRID = "16 4 3 4";

/* ---- model: everything in mm, horizontal axis h, vertical axis v (down) ---- */
function fromPanel(g) {
  const hd = g.one_way ? "x" : "y", vd = g.one_way ? "y" : "x";
  const span = { x: g.lx_mm, y: g.ly_mm }, ends = { x: g.x_cont_ends, y: g.y_cont_ends };
  const last = g.style === 2 ? 1 : 0;            // older designs kept a single continuous edge at the start
  const cont = (d, k) => ends[d] === 2 || (ends[d] === 1 && k === last);
  const a = g.support_width_mm, c = g.cover_mm;
  const sets = (g.groups || []).map((q) => {
    const S = span[q.dir], base = { mark: q.mark, label: slabLabel(q.label), h: q.dir === hd, n: q.n };
    if (q.layer === "dist_top") return { ...base, kind: "dist", zones: q.zones.map((z) => ({ n: z.n, edge: z.edge, from: z.edge === "start" ? a / 2 : span[q.dir === hd ? vd : hd] - a / 2 - z.len, to: z.edge === "start" ? a / 2 + z.len : span[q.dir === hd ? vd : hd] - a / 2 })) };
    if (q.layer === "bottom") {
      const e = q.ext || [0, 0], r = q.returns || [0, 0], free = q.dist || (g.one_way && q.dir === "y");
      return { ...base, kind: "bottom", dist: free, from: free ? c : a / 2 - e[0], to: free ? S - c : S - a / 2 + e[1], ret: r };
    }
    const s = q.edge === "start";
    return { ...base, kind: "top", edge: q.edge, fixed: q.fixed, reach: q.reach,
      from: s ? (q.fixed ? -a / 2 - q.reach : -a / 2 + c) : S - a / 2 - q.reach, to: s ? a / 2 + q.reach : (q.fixed ? S + a / 2 + q.reach : S + a / 2 - c) };
  });
  const side = (d) => [0, 1].map((k) => (cont(d, k) ? "cont" : "simple"));
  return { a, c, h: g.h_mm, d: g.d_mm ?? g.h_mm - c - 6, sets, H: span[hd], V: span[vd], hSup: [0, span[hd]], hEnds: side(hd), vEnds: g.one_way ? ["free", "free"] : side(vd),
    oneWay: g.one_way, hs: g.dist?.spacing, hSpans: [span[hd]] };
}

function fromStrip(g) {
  const a = g.support_width_mm, x0 = g.supports_x[0], sup = g.cantilever ? g.hatch_x.map((x) => x - x0) : g.supports_x.map((x) => x - x0);
  const sets = g.bars.map((b) => ({ mark: b.mark, label: slabLabel(b.label), h: true, n: b.n, kind: b.layer, from: b.x1 - x0, to: b.x2 - x0, ret: [b.retL || 0, b.retR || 0],
    legs: [b.legL || 0, b.legR || 0], span: b.span, support: b.support }));
  const D = g.dist || {};
  if (D.bottom) sets.push({ mark: D.bottom.mark, label: D.bottom.label, h: false, kind: "distB", zones: D.bottom.zones.map((z) => ({ n: z.n, from: z.x1 - x0, to: z.x2 - x0 })) });
  if (D.top) sets.push({ mark: D.top.mark, label: D.top.label, h: false, kind: "dist", zones: D.top.zones.map((z) => ({ n: z.n, from: z.x1 - x0, to: z.x2 - x0, support: z.support })) });
  const end = g.supports_x[g.supports_x.length - 1] - x0;
  return { a, c: g.cover_mm, h: g.h_mm, d: g.d_mm ?? g.h_mm - g.cover_mm - 6, sets, H: end, V: g.width_mm || 1000, hSup: sup, hEnds: g.cantilever ? ["back", "tip"] : ["simple", "simple"],
    vEnds: ["free", "free"], oneWay: true, strip: true, cantilever: g.cantilever, hs: D.spacing, hSpans: g.spans_mm, dims: g.supports_x.map((x) => x - x0) };
}

/* ------------------------------------------------------------------ plan */
function Plan({ m }) {
  const maxW = m.strip ? Math.max(460, Math.min(900, 250 * m.hSpans.length)) : 470;
  const sx = m.strip ? maxW / m.H : Math.min(maxW / m.H, 360 / m.V);
  const W = Math.max(m.H * sx, m.strip ? 0 : 300), kx = W / m.H;
  const H = Math.min(Math.max(m.V * kx, 250), 380), ky = H / m.V;
  const scaled = Math.abs(ky / kx - 1) < 0.02;
  const ext = 62;
  const X = (v) => L + 8 + v * kx, Y = (v) => TOP + v * ky;
  const ax = m.a / 2 * kx, ay = m.a / 2 * (m.oneWay ? kx : ky);
  const col = Math.max(11, Math.min(m.a * kx, 18));
  const dx = (m.a / 2 + m.d) * kx, dy = m.oneWay ? m.c * ky : (m.a / 2 + m.d) * ky;     // first bar of a range
  const labX = 10, labY = TOP - 78;                        // start of the left callouts / foot of the upper ones
  const [e0, e1] = m.hEnds, [v0, v1] = m.vEnds;
  const xl = e0 === "cont" ? X(0) - ext : e0 === "back" ? X(0) - 30 : X(0) - ax, xr = e1 === "cont" ? X(m.H) + ext : e1 === "tip" ? X(m.H) : X(m.H) + ax;
  const yt = v0 === "cont" ? Y(0) - 44 : v0 === "free" ? Y(0) : Y(0) - ay, yb = v1 === "cont" ? Y(m.V) + ext : v1 === "free" ? Y(m.V) : Y(m.V) + ay;
  const g = { c: C.green, w: 1.1 };
  const out = [];
  let k = 0;
  const push = (el) => out.push(React.cloneElement(el, { key: k++ }));

  // edges of the slab and the beams under it
  const hBeam = (y, kind, outer) => {
    if (kind === "free") return push(<Line x1={xl} y1={y} x2={xr} y2={y} {...g} />);
    push(<Line x1={xl} y1={y + outer * ay} x2={xr} y2={y + outer * ay} {...g} dash={kind === "cont" ? "7 4" : undefined} />);
    push(<Line x1={xl} y1={y - outer * ay} x2={xr} y2={y - outer * ay} {...g} dash="7 4" />);
  };
  hBeam(Y(0), v0, -1); hBeam(Y(m.V), v1, 1);
  m.hSup.forEach((x, i) => {
    const first = i === 0 && !m.cantilever, last = i === m.hSup.length - 1 && !m.cantilever;
    const inner = m.strip && !first && !last;
    const kind = first ? e0 : last ? e1 : "cont", outer = first ? -1 : 1;
    push(<Line x1={X(x) + outer * ax} y1={yt} x2={X(x) + outer * ax} y2={yb} {...g} dash={kind === "cont" || inner ? "7 4" : undefined} />);
    push(<Line x1={X(x) - outer * ax} y1={yt} x2={X(x) - outer * ax} y2={yb} {...g} dash="7 4" />);
  });
  if (m.cantilever) { push(<Line x1={X(m.H)} y1={Y(0)} x2={X(m.H)} y2={Y(m.V)} {...g} />); push(<Line x1={xl} y1={Y(0)} x2={xl} y2={Y(m.V)} c={C.red} dash="12 4 3 4" />); }

  // grid
  const names = m.hSup.map((_, i) => `${i + 1}`);
  m.hSup.forEach((x, i) => { push(<Line x1={X(x)} y1={TOP - 46} x2={X(x)} y2={yb + 4} c={C.grey} w={0.8} dash={GRID} />); push(<Bubble x={X(x)} y={TOP - 62}>{names[i]}</Bubble>); });
  if (!m.oneWay) [0, m.V].forEach((y, i) => { push(<Line x1={L - 44} y1={Y(y)} x2={xr + 4} y2={Y(y)} c={C.grey} w={0.8} dash={GRID} />); push(<Bubble x={L - 60} y={Y(y)}>{"AB"[i]}</Bubble>); });
  if (!m.oneWay) m.hSup.forEach((x) => [0, m.V].forEach((y) => push(<Column x={X(x)} y={Y(y)} s={col} />)));

  // spans (red), section marks
  const dimsX = m.dims || m.hSup;
  dimsX.slice(1).forEach((x, i) => push(<HDim x1={X(dimsX[i])} x2={X(x)} y={TOP - 24} label={mm(x - dimsX[i])} c={C.red} slash={3} sw={1} s={10.5} />));
  push(<VDim x={m.cantilever ? xl - 16 : L - 20} y1={Y(0)} y2={Y(m.V)} label={`${mm(m.V)}${m.oneWay ? " width" : ""}`} c={C.red} slash={3} sw={1} s={10.5} />);
  push(<SectionFlag x={L - 62} y={Y(m.V * 0.6)} letter="A" />); push(<SectionFlag x={Math.max(xr, X(m.H)) + 34} y={Y(m.V * 0.6)} letter="A" />);
  if (!m.oneWay) { push(<SectionFlag x={X(m.H * 0.73)} y={yt - 24 - (v0 === "cont" ? 0 : 12)} letter="B" dir="right" len={30} />); push(<SectionFlag x={X(m.H * 0.73)} y={yb + 24} letter="B" dir="right" len={30} />); }

  // a range line down the page (bars run across) / across the page (bars run down)
  const done = new Set();
  const upper = (x, q, y, zones) => {
    const first = !done.has(q.mark); done.add(q.mark);
    push(<Line x1={x} y1={first ? labY - 126 : labY - 24} x2={x} y2={zones[zones.length - 1][1]} c={C.blue} />);
    zones.forEach(([p, r, n]) => { push(<RangeEnd x={x} y={p} dir="up" />); push(<RangeEnd x={x} y={r} dir="down" />); if (n) push(<T x={x - 5} y={(p + r) / 2 + (zones.length > 1 ? 0 : (r - p) * 0.36)} s={10} a="middle" rot={-90} halo>({n})</T>); });
    push(<T x={x - 4} y={labY} s={12.5} rot={-90}>{first ? q.label : q.mark}</T>);
    push(<Dot x={x} y={y} />);
  };
  const lefts = (y, q, x, zones) => {
    const first = !done.has(q.mark); done.add(q.mark);
    push(<Line x1={labX} y1={y} x2={zones[zones.length - 1][1]} y2={y} c={C.blue} />);
    zones.forEach(([p, r, n]) => { push(<RangeEnd x={p} y={y} dir="left" />); push(<RangeEnd x={r} y={y} dir="right" />); if (n) push(<T x={zones.length > 1 ? (p + r) / 2 : p + (r - p) * 0.14} y={y - 4} s={10} a="middle" halo>({n})</T>); });
    push(<T x={labX} y={y - 5} s={12.5}>{first ? q.label : q.mark}</T>);
    push(<Dot x={x} y={y} />);
  };
  const shared = (q) => m.sets.filter((s) => s.mark === q.mark && s.kind === q.kind).length > 1;
  const gap = 11;                                         // a returned bar is drawn beside its bottom length

  m.sets.forEach((q) => {
    const r = q.ret || [0, 0];
    if (q.h && q.kind === "bottom") {                     // bars across the page
      const sp = m.strip ? (q.span != null ? [m.dims[q.span], m.dims[q.span + 1]] : [q.from, q.to]) : [0, m.H];
      const y = Y(m.V * 0.6), x = X(sp[0] + (sp[1] - sp[0]) * (m.cantilever ? 0.25 : m.strip ? 0.42 : 0.3)), p = X(q.from), z = X(q.to);
      push(<Line x1={p} y1={y} x2={z} y2={y} c={C.red} w={1.4} />);
      if (r[0]) { push(<path d={`M${p},${y} V${y - gap + 3} q0,-3 3,-3 H${p + 9}`} fill="none" stroke={C.red} strokeWidth="1.4" />); push(<Line x1={p + 12} y1={y - gap} x2={p + r[0] * kx} y2={y - gap} c={C.red} w={1.4} dash={DASH} />); }
      if (r[1]) { push(<path d={`M${z},${y} V${y - gap + 3} q0,-3 -3,-3 H${z - 9}`} fill="none" stroke={C.red} strokeWidth="1.4" />); push(<Line x1={z - 12} y1={y - gap} x2={z - r[1] * kx} y2={y - gap} c={C.red} w={1.4} dash={DASH} />); }
      upper(x, q, y, [[Y(0) + dy, Y(m.V) - dy]]);
    } else if (!q.h && q.kind === "bottom") {             // bars down the page
      const x = X(m.H * (q.dist ? 0.58 : 0.66)), y = Y(m.V * 0.29), p = Y(q.from), z = Y(q.to);
      push(<Line x1={x} y1={p} x2={x} y2={z} c={C.red} w={1.4} />);
      if (r[0]) { push(<path d={`M${x},${p} H${x + gap - 3} q3,0 3,3 V${p + 9}`} fill="none" stroke={C.red} strokeWidth="1.4" />); push(<Line x1={x + gap} y1={p + 12} x2={x + gap} y2={p + r[0] * ky} c={C.red} w={1.4} dash={DASH} />); }
      if (r[1]) { push(<path d={`M${x},${z} H${x + gap - 3} q3,0 3,-3 V${z - 9}`} fill="none" stroke={C.red} strokeWidth="1.4" />); push(<Line x1={x + gap} y1={z - 12} x2={x + gap} y2={z - r[1] * ky} c={C.red} w={1.4} dash={DASH} />); }
      lefts(y, q, x, [[X(0) + dx, X(m.H) - dx]]);
    } else if (q.h && q.kind === "top") {
      const at0 = q.edge ? q.edge === "start" : q.support === 0;
      const y = Y(m.V * (at0 ? 0.78 : 0.34));
      const x = m.strip ? (m.cantilever ? X(m.hSup[0] + (m.H - m.hSup[0]) * 0.72) : X(m.dims[q.support]) + (q.support === m.dims.length - 1 ? -1 : 1) * (ax + 20)) : X(m.H * (at0 ? 0.11 : 0.84));
      push(<Line x1={X(q.from)} y1={y} x2={X(q.to)} y2={y} c={C.red} w={1.4} dash={DASH} />);
      upper(x, q, y, [[Y(0) + dy, Y(m.V) - dy, shared(q) && q.n]]);
    } else if (!q.h && q.kind === "top") {
      const at0 = q.edge === "start", x = X(m.H * (at0 ? 0.42 : 0.92)), y = Y(m.V * (at0 ? 0.12 : 0.84));
      push(<Line x1={x} y1={Y(q.from)} x2={x} y2={Y(q.to)} c={C.red} w={1.4} dash={DASH} />);
      lefts(y, q, x, [[X(0) + dx, X(m.H) - dx, shared(q) && q.n]]);
    } else if (!q.h) {                                    // distribution bars running down the page
      const top = q.kind === "dist", y = Y(m.V * (top ? 0.46 : 0.9)), z0 = q.zones[0];
      const x = X(z0.from + (z0.to - z0.from) * (m.strip ? (top ? 0.75 : 0.2) : 0.62));
      push(<Line x1={x} y1={Y(m.V * (top ? 0.22 : 0.05))} x2={x} y2={Y(m.V * (top ? 0.72 : 0.97))} c={C.red} w={1.4} dash={top ? DASH : undefined} />);
      lefts(y, q, x, q.zones.map((z) => [X(z.from), X(z.to), z.n]));
    } else {                                              // distribution bars running across
      const z0 = q.zones[0], y = Y(z0.from + (z0.to - z0.from) * 0.62), x = X(m.H * 0.5);
      push(<Line x1={X(m.H * 0.22)} y1={y} x2={X(m.H * 0.8)} y2={y} c={C.red} w={1.4} dash={DASH} />);
      upper(x, q, y, q.zones.map((z) => [Y(z.from), Y(z.to), z.n]));
    }
  });

  const far = (h, at) => Math.max(0, ...m.sets.filter((q) => q.h === h && q.to != null).map((q) => at(q.to) + 14));
  const w = Math.max(Math.max(xr, X(m.H)) + 74, far(true, X)), hgt = Math.max(yb + (m.oneWay ? 24 : 54), far(false, Y));
  return <><Sheet w={w} h={hgt} label="Slab plan with reinforcement" min={m.strip ? 860 : 620}>{out}</Sheet>{!scaled && <Note>Width of the plan not to scale.</Note>}</>;
}

/* --------------------------------------------------------------- section */
function Section({ m, along = "h", letter }) {
  const h = along === "h";
  const S = h ? m.H : m.V, sup = h ? m.hSup : [0, m.V], ends = h ? m.hEnds : m.vEnds, dims = (h && m.dims) || [0, S];
  const main = m.sets.filter((q) => q.h === h && (q.kind === "bottom" || q.kind === "top"));
  const crossB = m.sets.find((q) => q.h !== h && (q.kind === "distB" || q.kind === "bottom")), crossT = m.sets.find((q) => q.h !== h && q.kind === "dist");
  const W = m.strip ? Math.max(560, Math.min(980, 290 * m.hSpans.length)) : 560, k = W / S;
  const x0 = 74, y0 = 100, t = 24, bd = 34, b = Math.max(20, m.a * k);
  const X = (v) => x0 + v * k, yT = y0 + 5, yB = y0 + t - 5;
  const e0 = ends[0] === "cont", e1 = ends[1] === "cont";
  const xl = e0 ? X(0) - 62 : ends[0] === "back" ? X(0) - 14 : X(0) - b / 2, xr = e1 ? X(S) + 76 : ends[1] === "tip" ? X(S) : X(S) + b / 2;
  const clampX = (v) => Math.min(Math.max(X(v), xl + (e0 ? 0 : 4)), xr - (e1 ? 0 : 4));
  const out = [];
  let n = 0;
  const push = (el) => out.push(React.cloneElement(el, { key: n++ }));
  // concrete
  push(<Line x1={xl} y1={y0} x2={xr} y2={y0} c={C.grey} />);
  let px = xl;
  sup.forEach((x) => {
    const f0 = X(x) - b / 2, f1 = X(x) + b / 2;
    if (f0 > px + 0.5) push(<Line x1={px} y1={y0 + t} x2={f0} y2={y0 + t} c={C.blue} />);
    push(<Poly pts={[[f0, f0 <= xl + 0.5 ? y0 : y0 + t], [f0, y0 + t + bd], [f1, y0 + t + bd], [f1, f1 >= xr - 0.5 ? y0 : y0 + t]]} c={C.blue} w={1} />);
    push(<Line x1={X(x)} y1={y0 - 66} x2={X(x)} y2={y0 + t + bd + 40} c={C.grey} w={0.7} />);
    px = f1;
  });
  if (px < xr - 0.5) push(<Line x1={px} y1={y0 + t} x2={xr} y2={y0 + t} c={C.blue} />);
  if (ends[1] === "tip") push(<Line x1={xr} y1={y0} x2={xr} y2={y0 + t} c={C.blue} />);
  const brk = (x) => push(<Poly c={C.black} pts={[[x, y0 - 14], [x, y0 + 7], [x + 6, y0 + 11], [x - 5, y0 + 15], [x, y0 + 19], [x, y0 + t + 14]]} w={1} />);
  if (e1) brk(xr); if (e0 || ends[0] === "back") brk(xl);
  // bars along the section
  main.forEach((q) => {
    const a = clampX(q.from), z = clampX(q.to);
    if (q.kind === "bottom") {
      const r = q.ret || [0, 0], lg = q.legs || [0, 0];
      push(<Poly pts={[...(r[0] ? [[a + r[0] * k, yT], [a, yT]] : lg[0] ? [[a, yT + 3]] : []), [a, yB], [z, yB], ...(r[1] ? [[z, yT], [z - r[1] * k, yT]] : lg[1] ? [[z, yT + 3]] : [])]} w={1.3} />);
    } else {
      const simpleL = q.edge ? q.edge === "start" && !q.fixed : q.legs?.[0], simpleR = q.edge ? q.edge === "end" && !q.fixed : q.legs?.[1];
      push(<Poly pts={[...(simpleL ? [[a, yB - 2]] : []), [a, yT], [z, yT], ...(simpleR ? [[z, yB - 2]] : [])]} w={1.3} />);
    }
  });
  // bars across it, end on
  const s1 = (q) => parseFloat((q.label.match(/-\d+-(\d+)/) || [])[1]) || m.hs || 250;
  const spansB = crossB ? (crossB.zones || [{ from: 0 + m.a / 2, to: S - m.a / 2 }]) : [];
  const first = m.d;
  spansB.forEach((z) => steps(z.from + first, z.to - first * 0.9, s1(crossB), 45).forEach((v) => push(<circle cx={X(v)} cy={yB - 2.6} r="1.5" fill={C.red} />)));
  (crossT?.zones || []).forEach((z) => {
    const right = z.edge ? z.edge === "end" : !sup.some((x) => Math.abs(x + m.a / 2 - z.from) < 60);      // laid from the support face into the span
    Array.from({ length: Math.min(z.n || 0, 40) }, (_, i) => Math.min(first + i * s1(crossT), z.to - z.from)).forEach((o) => push(<circle cx={X(right ? z.to - o : z.from + o)} cy={yT + 2.8} r="1.5" fill={C.red} />));
  });
  // top: lengths of the top bars past the faces, marks of the distribution bars
  (crossT?.zones || []).forEach((z) => {
    const a = X(z.from), b2 = X(z.to);
    push(<Line x1={a} y1={y0 - 46} x2={a} y2={yT} c={C.magenta} w={0.7} />); push(<Line x1={b2} y1={y0 - 46} x2={b2} y2={yT} c={C.magenta} w={0.7} />);
    push(<Line x1={a} y1={y0 - 38} x2={b2} y2={y0 - 38} c={C.magenta} />); push(<Head x={a} y={y0 - 38} dir="left" />); push(<Head x={b2} y={y0 - 38} dir="right" />);
    push(<T x={(a + b2) / 2} y={y0 - 43} s={13} c={C.magenta} a="middle">{crossT.mark}</T>);
    push(<HDim x1={a} x2={b2} y={y0 - 9} label={mm(z.to - z.from)} tc={C.black} s={12} slash={3} sw={1} />);
  });
  // marks of the bars along the section
  main.forEach((q) => {
    if (q.kind === "bottom") {
      const mid = q.span != null ? (dims[q.span] + dims[q.span + 1]) / 2 : (Math.max(q.from, 0) + Math.min(q.to, S)) / 2;
      const x = X(mid) + 8;
      push(<Poly pts={[[x + 30, y0 + t + 24], [x, y0 + t + 24], [x, yB + 1]]} c={C.magenta} w={1} />); push(<Head x={x} y={yB + 1} dir="up" />);
      push(<T x={x + 12} y={y0 + t + 20} s={13} c={C.magenta}>{q.mark}</T>);
    } else {
      const atL = q.edge ? q.edge === "start" : q.support === 0;
      const sx = q.edge ? (atL ? 0 : S) : m.cantilever ? sup[0] + (S - sup[0]) * 0.5 : dims[q.support];
      const x = X(sx) + (atL ? 8 : -7);
      push(<Poly pts={[[x + (atL ? 28 : -28), y0 - 70], [x, y0 - 70], [x, yT - 1]]} c={C.magenta} w={1} />); push(<Head x={x} y={yT - 1} dir="down" />);
      push(<T x={x + (atL ? 12 : -28)} y={y0 - 74} s={13} c={C.magenta}>{q.mark}</T>);
    }
  });
  // below: range of the bars across, spans with red slashes
  const yr = y0 + t + 46;
  if (crossB) spansB.forEach((z) => {
    const a = X(z.from + first), b2 = X(z.to - first);
    if (b2 < a) return;
    push(<Line x1={a} y1={yB} x2={a} y2={yr + 4} c={C.magenta} w={0.7} />); push(<Line x1={b2} y1={yB} x2={b2} y2={yr + 4} c={C.magenta} w={0.7} />);
    push(<Line x1={a} y1={yr} x2={b2} y2={yr} c={C.magenta} />); push(<Head x={a} y={yr} dir="left" />); push(<Head x={b2} y={yr} dir="right" />);
    push(<T x={a + (b2 - a) * 0.4} y={yr - 4} s={13} c={C.magenta} a="middle">{crossB.mark}</T>);
  });
  const yd = yr + 34;
  push(<Line x1={xl - 4} y1={yd} x2={Math.max(xr, X(S)) + 14} y2={yd} c={C.black} w={0.8} />);
  dims.forEach((x) => push(<Line x1={X(x) - 9} y1={yd + 9} x2={X(x) + 9} y2={yd - 9} c={C.red} w={2.2} />));
  dims.slice(1).forEach((x, i) => push(<T x={(X(x) + X(dims[i])) / 2} y={yd - 6} s={13} a="middle">{mm(x - dims[i])}</T>));
  push(<VDim x={xl - (e0 || ends[0] === "back" ? 22 : 16)} y1={y0} y2={y0 + t} label={mm(m.h)} s={10} slash={3} sw={1} />);
  push(<T x={(x0 + X(S)) / 2} y={yd + 34} s={13.5} a="middle">{`SECTION ${letter} - ${letter}`}</T>);
  return <Sheet w={Math.max(xr, X(S)) + 30} h={yd + 46} label={`Section ${letter}-${letter}`} min={m.strip ? 860 : 560}>{out}</Sheet>;
}

export default function SlabDetailDrawing({ g }) {
  const m = g.kind === "panel" ? fromPanel(g) : fromStrip(g);
  return (
    <div className="space-y-4">
      <Plan m={m} />
      <Section m={m} letter="A" />
      {!m.oneWay && <Section m={m} along="v" letter="B" />}
      <Note>
        Callout: number, size, bar mark, spacing (mm), layer. B = outer bottom, NB = inner bottom, T = outer top, NT = inner top. Bottom bars solid, top bars dashed; one bar of each set is drawn
        with the range it is laid over, and (n) is the number of bars in that range. Dimensions in mm; slab depth exaggerated in the sections.
      </Note>
    </div>
  );
}
