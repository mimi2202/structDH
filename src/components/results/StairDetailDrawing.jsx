// src/components/results/StairDetailDrawing.jsx
// Staircase reinforcement drawing (engine/staircase_detailing.py): plan of the
// flight and landing with one bar of every set and its callout, and a section
// with treads, risers, bars and marks. A = floor slab, B = knee, C = landing support.
import React from "react";
import { Sheet, Line, Poly, T, Bubble, Dot, Head, HDim, VDim, Note } from "./cad";
import { C, mm } from "./cadStyle";

function geometry(r) {
  const det = r.detailing, g = r.geometry, t = det.support_width_mm, h = g.thickness_mm, c = g.cover_mm;
  const L1 = g.flight_span_m * 1000, L2 = g.landing_m * 1000, Hf = g.rise_m * 1000;
  const th = Math.atan2(Hf, L1), co = Math.cos(th), si = Math.sin(th);
  const d = Object.fromEntries(det.schedule.map((b) => [b.mark, b.dims_mm])), call = Object.fromEntries(det.schedule.map((b) => [b.mark, b.callout]));
  const xAt = (off, y) => L1 * (1 - (y + off / co) / Hf);      // where the line `off` below the flight top reaches level y
  const down = (p, L) => [p[0] + L * co, p[1] - L * si], up = (p, L) => [p[0] - L * co, p[1] + L * si];
  const xC = L1 + L2, xE = xC + t / 2 - c, yA = Hf - h + c, yL = -h + c;
  const p1 = [xAt(h - c, yA), yA], q1 = [xAt(h - c, yL), yL], p2 = [xAt(h - c, -c), -c], p3 = [xAt(c, -c), -c], p4 = [xAt(c, Hf - c), Hf - c];
  return {
    det, g, t, h, c, L1, L2, Hf, th, xC, d, call, co, si,
    bars: {
      "01": [[p1[0] - d["01"].A, yA], p1, q1, [xE, yL], [xE, yL + d["01"].D]],
      "02": [up(p2, d["02"].A), p2, [xE, -c], [xE, -c - d["02"].C]],
      "03": [up(p3, d["03"].A), p3, [p3[0] + d["03"].B, -c]],
      "04": [[p4[0] - d["04"].A, Hf - c], p4, down(p4, d["04"].B)],
    },
    soffit: [xAt(h, -h), xAt(h, Hf - h)],
  };
}

function Section({ m }) {
  const { g, h, c, L1, L2, Hf, xC, t, bars, d, co, si } = m;
  const left = Math.max(d["01"].A, d["04"].A) + 120, k = 560 / (left + xC + t / 2), x0 = 92 + left * k, y0 = 118 + Hf * k;
  const X = (v) => x0 + v * k, Y = (v) => y0 - v * k, P = ([x, y]) => [X(x), Y(y)];
  const out = []; let i = 0;
  const push = (el) => out.push(React.cloneElement(el, { key: i++ }));
  const M = { c: C.magenta, w: 1 };
  // concrete
  push(<Poly pts={[[-left, Hf - h], [m.soffit[1], Hf - h], [m.soffit[0], -h], [xC - t / 2, -h]].map(P)} {...M} />);
  const steps = [[-left, Hf]];
  const xs0 = L1 - g.n_treads * g.going_mm;
  steps.push([xs0, Hf]);
  for (let j = 0; j < g.n_treads; j++) { const x = xs0 + j * g.going_mm, y = Hf - (j + 1) * g.riser_mm; steps.push([x, y], [x + g.going_mm, y]); }
  const yEnd = steps[steps.length - 1][1];
  if (Math.abs(yEnd) > 1) steps.push([L1, 0]);
  steps.push([xC - t / 2, 0]);
  push(<Poly pts={steps.map(P)} {...M} />);
  // support wall at C, hatched
  const wy0 = Y(0) - 46, wy1 = Y(-h) + 46, wx = X(xC - t / 2), ww = Math.max(t * k, 14);
  push(<rect x={wx} y={wy0} width={ww} height={wy1 - wy0} fill="none" stroke={C.lime} strokeWidth="1.6" />);
  for (let y = wy0; y < wy1 - 4; y += 11) { const e = Math.min(11, wy1 - y); push(<Line x1={wx} y1={y} x2={wx + ww} y2={y + e} c="#555" w={0.7} />); push(<Line x1={wx + ww} y1={y} x2={wx} y2={y + e} c="#555" w={0.7} />); }
  // bars, distribution bars end on
  Object.values(bars).forEach((b) => push(<Poly pts={b.map(P)} w={2.2} />));
  const r2 = (p, n = 1.7) => push(<circle cx={p[0]} cy={p[1]} r={n} fill={C.red} />);
  const walk = (a, b, s, off) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, q = []; for (let v = s * 0.4; v < L; v += s) q.push([X(a[0] + ux * v) + off[0], Y(a[1] + uy * v) + off[1]]); q.forEach((p) => r2(p)); return q; };
  const sD = m.det.schedule.find((b) => b.mark === "05")?.spacing_mm || 250, sL = m.det.schedule.find((b) => b.mark === "06")?.spacing_mm || 250;
  const nx = 3.4 * si, ny = 3.4 * co;                          // towards the inside of the waist
  const f05 = walk(bars["01"][1], bars["01"][2], sD, [nx, -ny]);
  const u3 = walk(bars["03"][1], bars["03"][0], sD, [-nx, ny]), u4 = walk(bars["04"][1], bars["04"][2], sD, [-nx, ny]);
  const l1 = walk([m.soffit[0] + 150, -h + c], [xC - t / 2, -h + c], sL, [0, -3.4]), l2 = walk([L1 + 100, -c], [xC - t / 2, -c], sL, [0, 3.4]);
  // marks: distribution bars ticked on a line, main bars with an arrow
  const ticked = (pts, mark, v) => {
    const q = pts.slice(0, 3); if (!q.length) return;
    const e = q.map((p) => [p[0] + v[0], p[1] + v[1]]);
    q.forEach((p, j) => { push(<Line x1={p[0]} y1={p[1]} x2={e[j][0]} y2={e[j][1]} w={0.7} />); push(<Line x1={e[j][0] - 3} y1={e[j][1] + 3} x2={e[j][0] + 3} y2={e[j][1] - 3} w={1.6} />); });
    const a = e[0], b = e[e.length - 1];
    push(<Line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} w={0.7} />); push(<T x={b[0] + 6} y={b[1] + 4} s={11} c={C.blue}>{mark}</T>);
  };
  const arrow = (p, v, mark) => {
    const e = [p[0] + v[0], p[1] + v[1]], w = v[0] < 0 ? -20 : 20;
    push(<Poly pts={[[e[0] + w, e[1]], e, p]} c={C.black} w={0.9} />); push(<circle cx={p[0]} cy={p[1]} r="2.2" fill={C.black} />); push(<T x={e[0] + w / 2} y={e[1] - 4} s={12} c={C.blue} a="middle">{mark}</T>);
  };
  const on = (a, b, f) => P([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  const b = bars;
  ticked(f05.slice(Math.floor(f05.length * 0.3)), "05", [-20 * si - 6, 26]);
  ticked(u3.slice(0, 3).reverse(), "05", [22, -44]); ticked(u4.slice(0, 3), "05", [22, -46]);
  ticked(l1.slice(0, 2), "06", [0, 30]); ticked(l2.slice(0, 2), "06", [0, -34]);
  arrow(on(b["01"][1], b["01"][2], 0.68), [-20, 40], "01"); arrow(on(b["02"][1], b["02"][2], 0.8), [14, -52], "02");
  arrow(on(b["03"][0], b["03"][1], 0.35), [40, -52], "03"); arrow(on(b["04"][0], b["04"][1], 0.7), [-22, -34], "04"); arrow(on(b["01"][2], b["01"][3], 0.72), [-16, 46], "01");
  // dimensions
  const yd = 44;
  [xs0, L1, xC].forEach((x, j) => push(<Line x1={X(x)} y1={yd - 4} x2={X(x)} y2={Y(j === 0 ? Hf : 0) - 4} c={C.blue} w={0.7} />));
  push(<HDim x1={X(xs0)} x2={X(L1)} y={yd} label={`${g.n_treads} EQUAL TREADS @ ${mm(g.going_mm)}mm = ${mm(g.n_treads * g.going_mm)}`} c={C.red} tc={C.blue} s={10.5} slash={3} />);
  push(<HDim x1={X(L1)} x2={X(xC)} y={yd} label={mm(L2)} c={C.red} tc={C.blue} s={10.5} slash={3} />);
  const n = Math.round(Hf / g.riser_mm), xr = X(xC) + 46;
  push(<Line x1={X(xs0)} y1={Y(Hf)} x2={xr} y2={Y(Hf)} c={C.red} w={0.6} />);
  push(<VDim x={xr} y1={Y(Hf)} y2={Y(0)} label="" c={C.red} slash={3} />); push(<T x={xr + 16} y={(Y(Hf) + Y(0)) / 2} s={10.5} c={C.blue} a="middle" rot={-90}>{`${n} EQUAL RISERS @ ${mm(g.riser_mm)}mm = ${mm(Hf)}`}</T>);
  push(<VDim x={X(-left) - 10} y1={Y(Hf)} y2={Y(Hf - h)} label={mm(h)} s={10} slash={3} sw={1} />);
  [["A", 0, Y(Hf) - 52], ["B", L1, Y(-h) + 78], ["C", xC, wy1 + 20]].forEach(([l, x, y]) => push(<Bubble x={X(x)} y={y} r={11}>{l}</Bubble>));
  push(<T x={X(L1 * 0.25)} y={Y(-h) + 92} s={15} c={C.blue} a="middle">SECTION 1 - 1</T>);
  return <Sheet w={xr + 34} h={Y(-h) + 106} label="Staircase section with reinforcement" min={640}>{out}</Sheet>;
}

function Plan({ m }) {
  const { g, L1, L2, t, c, d, bars, call, xC } = m, B = m.det.width_mm || 885;
  const left = Math.max(d["01"].A, d["04"].A), total = left + xC + t / 2, k = 400 / total, ky = k, kx = 210 / B;      // width stretched so the bars can be told apart
  const ox = 176, oy = 40, X = (v) => ox + v * kx, Y = (v) => oy + (left + v) * ky, W = B * kx;
  const M = { c: C.magenta, w: 1 }, out = []; let i = 0;
  const push = (el) => out.push(React.cloneElement(el, { key: i++ }));
  [[-t, 0], [xC - t / 2, xC + t / 2]].forEach(([p, q]) => { push(<Line x1={ox - 34} y1={Y(p)} x2={ox + W + 34} y2={Y(p)} {...M} />); push(<Line x1={ox - 34} y1={Y(q)} x2={ox + W + 34} y2={Y(q)} {...M} />); });
  push(<Line x1={ox} y1={Y(0)} x2={ox} y2={Y(xC - t / 2)} {...M} />); push(<Line x1={ox + W} y1={Y(0)} x2={ox + W} y2={Y(xC - t / 2)} {...M} />);
  const xs0 = L1 - g.n_treads * g.going_mm;
  for (let j = 0; j <= g.n_treads; j++) push(<Line x1={ox} y1={Y(xs0 + j * g.going_mm)} x2={ox + W} y2={Y(xs0 + j * g.going_mm)} c={C.black} w={0.8} />);
  [["A", -t / 2], ["C", xC]].forEach(([l, v]) => { push(<Line x1={ox - 60} y1={Y(v)} x2={ox + W + 40} y2={Y(v)} c={C.blue} w={0.8} dash="14 4 3 4" />); push(<Bubble x={ox - 74} y={Y(v)} r={13}>{l}</Bubble>); });
  const ext = (b) => [Math.min(...b.map((p) => p[0])), Math.max(...b.map((p) => p[0]))];
  const main = (mark, f, top, at, right) => {
    const [p, q] = ext(bars[mark]), x = ox + W * f, y = Y(p + (q - p) * at);
    push(<Line x1={x} y1={Y(p)} x2={x} y2={Y(q)} c={C.red} w={2.2} dash={top ? "9 5" : undefined} />);
    push(<Line x1={right ? X(c) : 12} y1={y} x2={right ? ox + W + 164 : X(B - c)} y2={y} c={C.blue} />);
    push(<Head x={X(c)} y={y} dir="left" c={C.black} fill={C.black} s={8} />); push(<Head x={X(B - c)} y={y} dir="right" c={C.black} fill={C.black} s={8} />);
    push(<Dot x={x} y={y} r={3.8} />); push(<T x={right ? ox + W + 40 : 14} y={y - 4} s={12}>{call[mark]}</T>);
  };
  main("04", 0.16, true, 0.88, false); main("01", 0.36, false, 0.42, false); main("02", 0.64, true, 0.55, false); main("03", 0.84, true, 0.28, true);
  const dist = (mark, p, q, f, yb) => {
    const x = ox + W * f;
    push(<Line x1={x} y1={Y(p)} x2={x} y2={Y(q)} c={C.black} />); push(<Head x={x} y={Y(p)} dir="up" c={C.black} fill={C.black} s={8} />); push(<Head x={x} y={Y(q)} dir="down" c={C.black} fill={C.black} s={8} />);
    push(<Line x1={X(c)} y1={Y(yb)} x2={X(B - c)} y2={Y(yb)} c={C.red} w={2.2} />); push(<Dot x={x} y={Y(yb)} r={3.8} />);
    const yl = Y(yb) + 16;
    push(<Line x1={x} y1={yl} x2={ox + W + 164} y2={yl} c={C.blue} />); push(<Head x={x} y={yl} dir="left" c={C.black} fill={C.black} s={8} />); push(<T x={ox + W + 40} y={yl - 4} s={12}>{call[mark]}</T>);
  };
  dist("05", 60, L1 - 60, 0.5, L1 * 0.36); dist("06", L1 + 60, xC - t / 2 - 60, 0.5, L1 + L2 * 0.35);
  [[oy - 8, "down"], [Y(xC + t / 2) + 22, "up"]].forEach(([y], j) => { push(<circle cx={ox + W * 0.74} cy={y} r="10" fill="#fff" stroke={C.blue} />); push(<T x={ox + W * 0.74} y={y + 4} s={10} c={C.blue} a="middle">1</T>); push(<Line x1={ox + W * 0.74} y1={j ? y - 10 : y + 10} x2={ox + W * 0.74} y2={j ? y - 20 : y + 20} c={C.blue} />); });
  push(<HDim x1={ox} x2={ox + W} y={Y(xC + t / 2) + 54} label={mm(B)} c={C.red} tc={C.black} s={13} />);
  return <Sheet w={ox + W + 172} h={Y(xC + t / 2) + 70} label="Staircase plan with reinforcement" min={520} max={640}>{out}</Sheet>;
}

export default function StairDetailDrawing({ r }) {
  const m = geometry(r);
  return (
    <div className="space-y-4">
      <Plan m={m} />
      <Section m={m} />
      <Note>Callout: number, size, bar mark, spacing (mm), layer (B bottom, T top, N = inner layer). Dimensions in mm; top bars dashed in the plan, width of the plan enlarged.</Note>
    </div>
  );
}
