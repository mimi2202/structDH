// src/components/results/FootingDetailDrawing.jsx
// Reinforcement drawing for a pad or combined footing (det.drawing, det.layers,
// det.starters, det.links): plan with one bar of each layer, its range and
// callout, and a section along L with the mats, starter bars, links, blinding
// and levels. Bottom bars solid, top bars dashed. Lengths in mm.
import React from "react";
import { Sheet, Line, Poly, T, Dot, Head, HDim, VDim, Note } from "./cad";
import { C, mm } from "./cadStyle";

const isTop = (k) => k.startsWith("top");
const side = (l, combined) => (combined ? (isTop(l.key) ? "T" : "B") : "");
const hook = (pts, dash) => <Poly pts={pts} w={2.4} dash={dash ? "9 5" : undefined} />;

function Plan({ det }) {
  const g = det.drawing, combined = det.element === "combined", ped = g.pedestal, c = g.cover_mm;
  const sx = (combined ? 430 : 230) / g.L_mm, sy = Math.max(sx, 150 / g.B_mm);      // a narrow strip is stretched across B
  const W = g.L_mm * sx, H = g.B_mm * sy, ox = 66, oy = 148;
  const X = (v) => ox + v * sx, Y = (v) => oy + v * sy;
  const alongL = det.layers.filter((l) => l.key.endsWith("_L")), alongB = det.layers.filter((l) => l.key.endsWith("_B"));
  const arrows = (v, p, q, at) => (v
    ? <><Head x={at} y={p} dir="up" c={C.red} s={10} /><Head x={at} y={q} dir="down" c={C.red} s={10} /></>
    : <><Head x={p} y={at} dir="left" c={C.red} s={10} /><Head x={q} y={at} dir="right" c={C.red} s={10} /></>);
  const hk = 13;
  return (
    <Sheet w={ox + W + 172} h={oy + H + 48} label="Footing plan with reinforcement" min={combined ? 560 : 380} max={combined ? 760 : 520}>
      <rect x={ox} y={oy} width={W} height={H} fill="none" stroke={C.blue} />
      {g.columns.map((q, i) => (
        <g key={i} fill="none" stroke={C.blue}>
          {ped && <rect x={X(q.x_mm - ped.x_mm / 2)} y={Y(q.y_mm - ped.y_mm / 2)} width={ped.x_mm * sx} height={ped.y_mm * sy} strokeDasharray="4 3" />}
          {q.shape === "circular" ? <ellipse cx={X(q.x_mm)} cy={Y(q.y_mm)} rx={q.cx_mm * sx / 2} ry={q.cy_mm * sy / 2} /> : <rect x={X(q.x_mm - q.cx_mm / 2)} y={Y(q.y_mm - q.cy_mm / 2)} width={q.cx_mm * sx} height={q.cy_mm * sy} />}
        </g>
      ))}
      {alongL.map((l, i) => {
        const t = isTop(l.key), y = oy + H * (0.72 - 0.46 * i), x = ox + W * (combined ? 0.4 + 0.17 * i : 0.72), d = t ? hk : -hk;
        return (
          <g key={l.key}>
            {hook([...(l.leg_mm ? [[X(c), y + d]] : []), [X(c), y], [X(g.L_mm - c), y], ...(l.leg_mm ? [[X(g.L_mm - c), y + d]] : [])], t)}
            <Line x1={x} y1={10} x2={x} y2={Y(g.B_mm - c)} c={C.blue} />{arrows(true, Y(c), Y(g.B_mm - c), x)}
            <Dot x={x} y={y} r={4.6} /><T x={x - 5} y={oy - 8} s={13} rot={-90}>{l.callout}{side(l, combined)}</T>
          </g>
        );
      })}
      {alongB.map((l, i) => {
        const t = isTop(l.key), x = ox + W * (combined ? 0.3 - 0.1 * i : 0.3) + (combined && i ? W * 0.55 : 0), y = oy + H * (combined ? 0.14 + 0.72 * i : 0.22), d = t ? -hk : hk;
        return (
          <g key={l.key}>
            {hook([...(l.leg_mm ? [[x + d, Y(c)]] : []), [x, Y(c)], [x, Y(g.B_mm - c)], ...(l.leg_mm ? [[x + d, Y(g.B_mm - c)]] : [])], t)}
            <Line x1={X(c)} y1={y} x2={ox + W + 140} y2={y} c={C.blue} />{arrows(false, X(c), X(g.L_mm - c), y)}
            <Dot x={x} y={y} r={4.6} /><T x={ox + W + 8} y={y - 5} s={13}>{l.callout}{side(l, combined)}</T>
          </g>
        );
      })}
      <HDim x1={ox} x2={ox + W} y={oy + H + 28} label={mm(g.L_mm)} c={C.magenta} tc={C.black} s={14} slash={5} from={oy + H + 8} />
      <VDim x={ox - 24} y1={oy} y2={oy + H} label={mm(g.B_mm)} c={C.magenta} tc={C.black} s={14} slash={5} from={ox - 6} />
    </Sheet>
  );
}

const level = (v) => `${v < 0 ? "-" : "+"}${Math.abs(v / 1000).toFixed(2)}`;
const Level = ({ x, y, v }) => <g><polygon points={`${x - 8},${y - 11} ${x + 8},${y - 11} ${x},${y}`} fill={C.black} /><T x={x} y={y - 15} s={11} c={C.green} a="middle">{level(v)}</T></g>;
function Soil({ x, y, w }) {
  const n = Math.max(1, Math.round(w / 14)), s = w / n;
  return <g stroke="#444" strokeWidth="0.7">{Array.from({ length: n }, (_, i) => [0, 1].map((j) => [0, 1, 2].map((q) => ((i + j) % 2
    ? <line key={`${i}${j}${q}`} x1={x + i * s} y1={y + j * 10 + 2 + q * 3} x2={x + (i + 1) * s} y2={y + j * 10 + 2 + q * 3} />
    : <line key={`${i}${j}${q}`} x1={x + i * s + 2 + q * (s / 3)} y1={y + j * 10} x2={x + i * s + 2 + q * (s / 3)} y2={y + j * 10 + 10} />))))}</g>;
}
const Stipple = ({ x, y, w, h }) => <g><rect x={x} y={y} width={w} height={h} fill="#fff" stroke={C.blue} strokeWidth="0.7" />{Array.from({ length: Math.round(w / 5) }, (_, i) => <circle key={i} cx={x + 2.5 + i * 5} cy={y + 2 + ((i * 7) % 5) * (h - 4) / 4} r="0.7" fill="#333" />)}</g>;

function Section({ det }) {
  const g = det.drawing, st = det.starters, lk = det.links, combined = det.element === "combined", ped = g.pedestal, c = g.cover_mm;
  const L = (k) => det.layers.find((l) => l.key === k), bL = L("bottom_L"), bB = L("bottom_B"), tL = L("top_L"), tB = L("top_B");
  const proj = st ? st.projection_mm : Math.max(g.soil_above_mm, ped ? ped.h_mm : 0, 300);
  const s = (combined ? 440 : 230) / g.L_mm, sv = Math.min(s * 1.25, 230 / proj, combined ? 1 : 0.5) || s, W = g.L_mm * s, H = Math.max(g.h_mm * sv, 46);
  const kh = H / g.h_mm, pr = (v) => Math.min(v * sv, 230), ox = 92, top = 34 + pr(proj), yb = top + H;
  const X = (v) => ox + v * s, yG = top - pr(g.soil_above_mm);
  const cw = (q) => Math.max((ped ? ped.x_mm : q.cx_mm) * s, 24), yM = yb - Math.max(c * kh, 6), yTm = top + Math.max(c * kh, 6);
  const dots = (l, y) => Array.from({ length: Math.min(l.n_bars, 60) }, (_, k) => <circle key={k} cx={X(Math.min(c + k * l.spacing_mm, g.L_mm - c))} cy={y} r="2" fill={C.red} />);
  const lg = (l) => Math.min(l.leg_mm * kh, H - 14);
  const ranged = (l, y0, y1, dir, from = 0) => {                      // three bars ticked on a line, with the mark
    const k0 = Math.round(l.n_bars * from), xs = [1, 2, 3].filter((k) => k0 + k < l.n_bars).map((k) => X(c + (k0 + k) * l.spacing_mm));
    if (!xs.length) return null;
    return <g>{xs.map((x, i) => <g key={i}><Line x1={x} y1={y0} x2={x} y2={y1} w={0.8} /><Line x1={x - 3} y1={y1 + 3} x2={x + 3} y2={y1 - 3} w={1.5} /></g>)}<Line x1={xs[0] - 4} y1={y1} x2={xs[xs.length - 1] + 24} y2={y1} w={0.8} /><T x={xs[xs.length - 1] + 5} y={y1 - dir * 4} s={12}>{l.mark}</T></g>;
  };
  const last = g.columns[g.columns.length - 1], xs = X(last.x_mm), wS = cw(last);
  return (
    <Sheet w={ox + W + 168} h={yb + 74} label="Footing section with reinforcement" min={combined ? 600 : 420} max={combined ? 800 : 560}>
      {g.soil_above_mm > 0 && <><Line x1={ox - 40} y1={yG} x2={ox + W + 20} y2={yG} c={C.lime} /><Soil x={ox - 40} y={yG} w={56} /><Level x={ox - 12} y={yG - 1} v={0} /></>}
      <Stipple x={ox - 8} y={yb} w={W + 16} h={8} /><Line x1={ox - 78} y1={yb} x2={ox + W + 20} y2={yb} c={C.blue} w={0.9} />
      <Level x={ox - 58} y={yb - 1} v={-(g.soil_above_mm + g.h_mm)} /><T x={ox - 14} y={yb + 22} s={9} c={C.green} a="end">50mm blinding</T>
      <rect x={ox} y={top} width={W} height={H} fill="#fff" stroke={C.blue} />
      {g.columns.map((q, i) => {
        const x = X(q.x_mm), w = cw(q), w0 = Math.max(q.cx_mm * s, 20), yt = top - pr(proj) + 12, yp = ped ? top - pr(ped.h_mm) : top;
        const b0 = x - w0 / 2 + 5, b1 = x + w0 / 2 - 5, foot = Math.min((st?.foot_mm ?? 300) * s, 34);
        const ys = lk ? Array.from({ length: lk.per_column }, (_, k) => top - 7 - pr(k * lk.spacing_mm)).filter((y) => y > yt + 8) : [];
        return (
          <g key={i}>
            {[-1, 1].map((v) => <Poly key={v} c={C.blue} w={1} pts={ped ? [[x + v * w / 2, top], [x + v * w / 2, yp], [x + v * w0 / 2, yp], [x + v * w0 / 2, yt]] : [[x + v * w0 / 2, top], [x + v * w0 / 2, yt]]} />)}
            <Line x1={x - w0 / 2 + 1} y1={top} x2={x + w0 / 2 - 1} y2={top} c="#ffffff" w={1.6} />
            {st && [[b0, -1], [b1, 1]].map(([b, v]) => <Poly key={v} w={1.9} pts={[[b + v * foot, yM - 5], [b, yM - 5], [b, yt - 14]]} />)}
            {ys.map((y, k) => <Line key={k} x1={(ped ? x - w / 2 : b0) + (ped ? 4 : 0)} y1={y} x2={(ped ? x + w / 2 - 4 : b1)} y2={y} c={C.red} w={1.6} />)}
            {lk && Array.from({ length: lk.in_footing || 0 }, (_, k) => <Line key={`f${k}`} x1={b0} y1={top + H * (0.25 + 0.3 * k)} x2={b1} y2={top + H * (0.25 + 0.3 * k)} c={C.red} w={1.6} />)}
            {lk && i === 0 && ys.length > 1 && <><VDim x={x - w / 2 - 14} y1={ys[ys.length - 1]} y2={ys[0]} label="" c={C.magenta} slash={4} /><T x={x - w / 2 - 20} y={(ys[0] + ys[ys.length - 1]) / 2} s={11} c={C.green} a="middle" rot={-90}>{lk.callout.split(" + ")[0]}</T></>}
          </g>
        );
      })}
      {hook([...(bL.leg_mm ? [[X(c), yM - lg(bL)]] : []), [X(c), yM], [X(g.L_mm - c), yM], ...(bL.leg_mm ? [[X(g.L_mm - c), yM - lg(bL)]] : [])])}
      {bB && dots(bB, yM - 3.6)}
      {tL && hook([...(tL.leg_mm ? [[X(c) + 4, yTm + lg(tL)]] : []), [X(c) + 4, yTm], [X(g.L_mm - c) - 4, yTm], ...(tL.leg_mm ? [[X(g.L_mm - c) - 4, yTm + lg(tL)]] : [])])}
      {tB && dots(tB, yTm + 3.6)}
      {bB && ranged(bB, yM - 3, yb + 26, 1)}{tB && ranged(tB, yTm + 3, top - 16, 1, 0.32)}
      {[[bL, yM, yb + 26, 0.7], [tL, yTm, top - 16, 0.6]].map(([l, y, y2, f]) => l && <g key={l.key}><Poly pts={[[ox + W * f + 32, y2], [ox + W * f, y2], [ox + W * f, y]]} c={C.black} w={0.9} /><Head x={ox + W * f} y={y} dir={y2 > y ? "up" : "down"} c={C.black} s={7} /><T x={ox + W * f + 6} y={y2 - 4} s={12}>{l.mark}</T></g>)}
      {st && <g><Line x1={xs - wS / 2 + 8} y1={top - pr(proj) * 0.62} x2={xs + wS / 2 + 108} y2={top - pr(proj) * 0.62} c={C.magenta} /><Head x={xs - Math.max(last.cx_mm * s, 20) / 2 + 6} y={top - pr(proj) * 0.62} dir="left" fill={C.magenta} s={8} />
        <T x={xs + wS / 2 + 12} y={top - pr(proj) * 0.62 - 4} s={12} c={C.green}>{`${st.per_column}-Y${st.phi_mm}-${st.mark}`}</T><T x={xs + wS / 2 + 8} y={top - pr(proj) * 0.62 + 14} s={11} c={C.green}>STARTER BARS</T><T x={xs + wS / 2 + 8} y={top - pr(proj) * 0.62 + 27} s={9.5} c={C.green}>{`lap ${mm(st.lap_mm)}`}</T></g>}
      <VDim x={ox + W + 30} y1={top} y2={yb} label={mm(g.h_mm)} c={C.magenta} tc={C.black} s={13} slash={5} from={ox + W + 6} />
      {ped && <VDim x={X(g.columns[0].x_mm) - cw(g.columns[0]) / 2 - 40} y1={top - pr(ped.h_mm)} y2={top} label={mm(ped.h_mm)} c={C.magenta} tc={C.black} s={11} />}
      <HDim x1={ox} x2={ox + W} y={yb + 56} label={mm(g.L_mm)} c={C.magenta} tc={C.black} s={13} slash={5} from={yb + 32} />
    </Sheet>
  );
}

export default function FootingDetailDrawing({ det }) {
  if (!det?.drawing || !det?.layers?.length) return null;
  const combined = det.element === "combined", bB = det.layers.find((l) => l.key === "bottom_B");
  return (
    <div>
      <div className={combined ? "space-y-4" : "grid grid-cols-1 items-center gap-4 lg:grid-cols-2"}>
        <Plan det={det} />
        <Section det={det} />
      </div>
      <Note>
        Callout: number - size - bar mark - spacing (mm){combined ? "; B bottom (solid), T top (dashed)" : ""}. One bar of each layer is drawn in the plan with the range it is spread over. Dimensions in mm, cover {mm(det.drawing.cover_mm)} mm,
        levels in m from the ground{bB ? "" : "; bars across not shown"}. Section height not to scale; blinding 50 mm.
      </Note>
    </div>
  );
}
