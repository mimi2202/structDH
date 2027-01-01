// src/components/results/BeamDetailDrawing.jsx
// Beam reinforcement drawing: a long section with grid bubbles, column stubs,
// bars and their callouts (2Y16-05), link ranges (14Y8-10-250 links) and the
// lengths of the support bars past the column faces, then a cross section at
// every section mark. One span (engine/beam_detailing.py) and continuous beams
// (engine/member_detailing.py) are brought to the same model first.
import React from "react";
import { Sheet, Line, Poly, T, Bubble, Dot, HDim, VDim, Callout, Head, BreakH, Note } from "./cad";
import { C, beamLabel, mm } from "./cadStyle";

const parse = (label) => { const m = /^(\d+)-?[YT](\d+(?:\.\d+)?)/.exec(label || "") || [0, 2, 12]; return { n: +m[1], phi: +m[2] }; };

function model(det) {
  const g = det.drawing;
  if (g.supports_x) {
    return { ...g, bars: g.bars.map((b) => ({ ...b, label: beamLabel(b.label), ...parse(b.label) })), links: g.links.map((z) => ({ ...z, label: beamLabel(z.label) })) };
  }
  const row = (m) => det.schedule.find((r) => r.mark === m);
  const a = g.support_width_mm, c = g.cover_mm, L = g.overall_mm, up = g.main.position === "top";
  const first = a + g.links.start_mm;
  return {
    overall_mm: L, h_mm: g.h_mm, b_mm: g.b_mm, cover_mm: c, support_width_mm: a, cantilever: g.cantilever, link_phi: g.links.phi,
    supports_x: g.cantilever ? [a / 2] : [a / 2, L - a / 2], spans_mm: [g.span_mm],
    bars: [
      { layer: up ? "top" : "bottom", x1: c, x2: L - c, legL: up ? 0 : g.main.leg_mm, legR: up ? 0 : g.main.leg_mm, label: beamLabel(row("01").callout), span: 0, n: g.main.n, phi: g.main.phi },
      { layer: up ? "bottom" : "top", x1: c, x2: L - c, legL: 0, legR: 0, label: beamLabel(row("02").callout), span: 0, n: g.top.n, phi: g.top.phi },
    ],
    links: [{ x1: first, x2: first + (g.links.n - 1) * g.links.spacing_mm, label: beamLabel(row("03").callout), span: 0 }],
  };
}

const Flag = ({ x, y, n, c = C.blue }) => (
  <g><Line x1={x} y1={y - 12} x2={x} y2={y + 12} c={c} /><polygon points={`${x + 3},${y - 8} ${x + 3},${y + 8} ${x + 11},${y}`} fill="#fff" stroke={c} strokeWidth="0.9" /><T x={x + 12} y={y - 7} s={11} c={C.green}>{n}</T></g>
);

function LongSection({ m, marks }) {
  const nS = m.spans_mm.length, minSpan = Math.min(...m.spans_mm);
  const W = Math.min(Math.max(600, m.overall_mm * (290 / minSpan)), Math.max(700, 420 * nS));
  const k = W / m.overall_mm, x0 = 40, y0 = 148, D = 56, stub = 74;
  const X = (v) => x0 + v * k, half = Math.max((m.support_width_mm / 2) * k, 6);
  const yT = y0 + 7, yB = y0 + D - 7;
  const sx = m.supports_x, last = m.overall_mm;
  const out = []; let i = 0;
  const push = (el) => out.push(React.cloneElement(el, { key: i++ }));
  // concrete: beam between the columns, column stubs with break lines
  const faces = sx.map((s) => [X(s) - half, X(s) + half]);
  push(<Line x1={faces[0][0]} y1={y0} x2={m.cantilever ? X(last) : faces[faces.length - 1][1]} y2={y0} c={C.black} />);
  push(<Line x1={faces[0][0]} y1={y0 + D} x2={m.cantilever ? X(last) : faces[faces.length - 1][1]} y2={y0 + D} c={C.black} />);
  if (m.cantilever) push(<Line x1={X(last)} y1={y0} x2={X(last)} y2={y0 + D} c={C.black} />);
  faces.forEach(([p, q], j) => {
    [p, q].forEach((x) => { push(<Line x1={x} y1={y0 - stub} x2={x} y2={y0 + D + stub - 14} c={C.black} />); });
    push(<BreakH x1={p} x2={q} y={y0 - stub} />); push(<BreakH x1={p} x2={q} y={y0 + D + stub - 14} />);
    push(<Line x1={X(sx[j])} y1={50} x2={X(sx[j])} y2={y0 + D + stub - 16} c={C.cyan} />);
    push(<Bubble x={X(sx[j])} y={34} r={15} c={C.green} tc={C.green}>{j + 1}</Bubble>);
    push(<HDim x1={p} x2={q} y={y0 + D + stub + 8} label={mm(m.support_width_mm)} s={10} slash={3} sw={1} />);
  });
  const ends = m.cantilever ? [sx[0], last] : sx;
  ends.slice(1).forEach((x, j) => push(<HDim x1={X(ends[j])} x2={X(x)} y={62} label={mm(x - ends[j])} s={11} slash={3} sw={1} />));

  // links
  m.links.forEach((z) => {
    const p = X(z.x1), q = X(z.x2), y = y0 + D / 2 + 7;
    [p, q].forEach((x) => push(<Line x1={x} y1={yT + 2} x2={x} y2={yB - 2} c={C.grey} w={0.8} />));
    push(<Line x1={p} y1={y} x2={q} y2={y} c={C.blue} />); push(<Head x={p} y={y} dir="left" c={C.blue} fill={C.blue} s={7} />); push(<Head x={q} y={y} dir="right" c={C.blue} fill={C.blue} s={7} />);
    push(<T x={(p + q) / 2} y={y - 5} s={11.5} c={C.red} a="middle">{z.label} links</T>);
  });

  // bars: hangers sit just under the support bars where they lap
  m.bars.forEach((b) => {
    const top = b.layer === "top", hanger = top && b.dashed;
    const y = top ? yT + (hanger ? 3.5 : 0) : yB - (b.span % 2 ? 3.5 : 0), leg = (v) => Math.min(v * (D / m.h_mm), D - 14) * (top ? 1 : -1);
    const p = X(b.x1), q = X(b.x2);
    push(<Poly pts={[...(b.legL ? [[p, y + leg(b.legL)]] : []), [p, y], [q, y], ...(b.legR ? [[q, y + leg(b.legR)]] : [])]} w={2.6} />);
    if (top && b.support != null) {                       // length past the column face, each side
      const [fl, fr] = faces[b.support];
      [[p, fl], [fr, q]].forEach(([u, v]) => { if (v - u > 16) push(<HDim x1={u} x2={v} y={y0 - 12} label={mm((v - u) / k)} s={9.5} slash={2.5} sw={1} />); });
      const end = b.support === sx.length - 1;
      push(<Callout x={end ? fl - 12 : fr + 12} y={y0 - 36} ty={y} label={b.label} flip={end} />);
    } else {
      const mid = b.span != null && !m.cantilever ? sx[b.span] + (sx[b.span + 1] - sx[b.span]) * 0.5 : last * 0.45;
      push(<Callout x={X(mid)} y={top ? y0 - 36 : y0 + D + 34} ty={y} label={b.label} />);
    }
  });
  marks.forEach((s, j) => { const x = X(s.x) - (s.face ? 34 : 0); push(<Flag x={x} y={y0 - 34} n={j + 1} />); push(<Flag x={x} y={y0 + D + 26} n={j + 1} />); });
  return <Sheet w={x0 + W + 40} h={y0 + D + stub + 24} label="Beam long section" min={Math.min(1100, 300 * nS)}>{out}</Sheet>;
}

function CrossSection({ m, top, bottom, n }) {
  const k = Math.min(150 / m.h_mm, 130 / m.b_mm), W = m.b_mm * k, H = m.h_mm * k, x0 = 64, y0 = 46;
  const c = m.cover_mm * k, lw = Math.max(1.3, m.link_phi * k);
  const at = (b) => Array.from({ length: b.n }, (_, i) => { const r = Math.max(2.4, (b.phi / 2) * k), p = x0 + c + lw + r, q = x0 + W - c - lw - r; return [b.n === 1 ? (p + q) / 2 : p + (i * (q - p)) / (b.n - 1), r]; });
  const lead = (b, up) => {
    const pts = at(b), y = up ? 22 : y0 + H + 14, yb = (r) => (up ? y0 + c + lw + r : y0 + H - c - lw - r);
    return (
      <g>
        {pts.map(([x, r], i) => <g key={i}><Line x1={x} y1={yb(r)} x2={x} y2={y} c={C.lime} w={0.9} /><Dot x={x} y={yb(r)} r={r} c={C.red} /></g>)}
        <Line x1={pts[0][0]} y1={y} x2={Math.max(x0 + W + 62, pts[pts.length - 1][0] + 62)} y2={y} c={C.lime} w={0.9} />
        <T x={x0 + W + 4} y={y - 4} s={11} c={C.blue}>{b.label}</T>
      </g>
    );
  };
  const lx = x0 + c, ly = y0 + c, lW = W - 2 * c, lH = H - 2 * c, cx = x0 + W / 2, cy = y0 + H / 2;
  const mark = (m.links[0]?.label.match(/-(\d+)-/) || [])[1];
  return (
    <svg viewBox={`0 0 ${x0 + W + 84} ${y0 + H + 62}`} style={{ width: (x0 + W + 84) * 1.05 }} className="max-w-full" role="img" aria-label={`Section ${n}-${n}`}>
      <rect x={x0} y={y0} width={W} height={H} fill="none" stroke={C.black} strokeWidth="1" />
      <rect x={lx} y={ly} width={lW} height={lH} rx="5" fill="none" stroke={C.red} strokeWidth={lw} />
      <Line x1={lx + lW - 5} y1={ly + 2} x2={lx + lW - 15} y2={ly + 12} c={C.red} w={lw} /><Line x1={lx + lW - 2} y1={ly + 6} x2={lx + lW - 12} y2={ly + 16} c={C.red} w={lw} />
      {lead(top, true)}{lead(bottom, false)}
      <Line x1={lx} y1={cy + lW * 0.25} x2={lx + lW} y2={cy - lW * 0.25} c={C.lime} w={0.9} />
      <circle cx={lx + 1.5} cy={cy + lW * 0.25} r="2" fill={C.blue} /><circle cx={lx + lW - 1.5} cy={cy - lW * 0.25} r="2" fill={C.blue} />
      <circle cx={cx} cy={cy} r="8.5" fill="#fff" stroke={C.lime} /><T x={cx} y={cy + 3.2} s={8.5} c={C.blue} a="middle">{mark}</T>
      <VDim x={x0 - 18} y1={y0} y2={y0 + H} label={mm(m.h_mm)} c="#7a1020" tc={C.red} s={14} slash={3} sw={1} />
      <HDim x1={x0} x2={x0 + W} y={y0 + H + 36} label={mm(m.b_mm)} c="#7a1020" tc={C.red} s={14} slash={3} sw={1} />
      <T x={cx} y={y0 + H + 55} s={12} c={C.blue} a="middle">{`Section ${n}-${n}`}</T>
    </svg>
  );
}

export default function BeamDetailDrawing({ det }) {
  const m = model(det), sx = m.supports_x;
  const find = (layer, x) => {
    const c = m.bars.filter((b) => b.layer === layer && b.x1 <= x && b.x2 >= x);
    return c.find((b) => b.support != null) || c[0];
  };
  // a section in every span and at every internal support
  const at = m.cantilever ? [{ x: m.overall_mm * 0.3 }]
    : sx.flatMap((s, i) => [...(i > 0 && i < sx.length - 1 ? [{ x: s - m.support_width_mm / 2, face: true }] : []), ...(i < sx.length - 1 ? [{ x: s + (sx[i + 1] - s) * (sx.length > 2 ? 0.41 : 0.34) }] : [])]);
  const marks = at.map((s) => ({ ...s, top: find("top", s.x), bottom: find("bottom", s.x) })).filter((s) => s.top && s.bottom);
  return (
    <div className="space-y-4">
      <LongSection m={m} marks={marks} />
      <div className="flex flex-wrap justify-center gap-x-6 gap-y-3 rounded border border-[#cbd5e1] bg-white p-3 print:border-0" style={{ fontFamily: "Verdana, 'DejaVu Sans', sans-serif" }}>
        {marks.map((s, i) => <div key={i} className="pdf-keep"><CrossSection m={m} {...s} n={i + 1} /></div>)}
      </div>
      <Note>Callout: number, size, bar mark; links: number, size, mark, spacing (mm). Dimensions in mm. Depth exaggerated in the long section; cross sections to scale, cover to links {m.cover_mm} mm.</Note>
    </div>
  );
}
