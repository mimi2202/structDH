// src/components/results/ColumnDetailDrawing.jsx
// Column reinforcement drawing (engine/member_detailing.column_detailing): an
// elevation of the stack with storey heights, laps, bar callouts (4-Y16-01) and
// link ranges, and a cross section for every different storey.
import React from "react";
import { Sheet, Line, Poly, T, Head, HDim, VDim, BreakV, Note } from "./cad";
import { C, mm } from "./cadStyle";

const nice = (s) => String(s).replace(/_/g, " ").toUpperCase();
const Flag = ({ x, y, l }) => <g><Line x1={x - 12} y1={y - 9} x2={x + 10} y2={y - 9} c={C.red} /><polygon points={`${x - 6},${y - 7} ${x + 6},${y - 7} ${x},${y + 4}`} fill={C.red} /><T x={x} y={y + 18} s={12} c={C.green} a="middle">{l}</T></g>;

function Elevation({ g, letters }) {
  const st = g.stack, n = st.length, H = g.storey_height_mm, sh = n > 5 ? 190 : 224, k = sh / H;
  const x0 = 190, w = 42, x1 = x0 + w, top = 26, base = top + n * sh, fl = 24;
  const Y = (v) => base - v * k, out = []; let i = 0;
  const push = (el) => out.push(React.cloneElement(el, { key: i++ }));
  const slab = (y, name) => {
    push(<Poly pts={[[x0 - 34, y], [x1 + 34, y]]} c={C.blue} w={0.9} />); push(<Poly pts={[[x0 - 34, y + fl], [x1 + 34, y + fl]]} c={C.blue} w={0.9} />);
    push(<BreakV x={x0 - 34} y1={y} y2={y + fl} />); push(<BreakV x={x1 + 34} y1={y} y2={y + fl} />);
    push(<T x={x1 + 40} y={y + fl / 2 + 4} s={10.5} c={C.green}>{name}</T>);
  };
  [x0, x1].forEach((x) => push(<Line x1={x} y1={top} x2={x} y2={base + 56} c={C.blue} w={0.9} />));
  st.forEach((l, j) => slab(Y((j + 1) * H), nice(l.level)));
  slab(base, "BASE");
  const xb = x0 + 7;
  // starter bars from below, lapped with the first storey (shown for the lap; scheduled with the footing)
  push(<Poly pts={[[xb - 16, base + 50], [xb, base + 50], [xb, base + 6], [xb + 4, base - 6], [xb + 4, Y(st[0].z_bot)]]} w={1.7} />);
  push(<T x={x1 + 12} y={base + 50} s={10.5} c={C.green}>STARTER BARS (see footing)</T>);
  st.forEach((l, j) => {
    const b = j * H, t = b + H, yb = Y(b) - 2, lap = l.lap_mm;
    push(l.bob_mm || !lap
      ? <Poly pts={[[xb, yb], [xb, Y(t) + 6], ...(l.bob_mm ? [[xb + 15, Y(t) + 6]] : [])]} w={2} />
      : <Poly pts={[[xb, yb], [xb, Y(t) + fl + 12], [xb + 4, Y(t) + fl - 6], [xb + 4, Y(t + lap)]]} w={2} />);
    // lap with the bars from below
    const lp = j === 0 ? l.z_bot : st[j - 1].lap_mm;
    if (lp) { push(<VDim x={x0 - 14} y1={Y(b + lp)} y2={yb} label={`${mm(lp)} lap`} c={C.magenta} tc={C.black} s={10} slash={3} sw={1.2} from={xb} />); }
    // bars: callout with the double arrow to the far bar
    const yc = Y(b + H * 0.72), xr = x1 - 6;
    push(<Line x1={xr} y1={yc - 18} x2={xr} y2={yc + 18} c={C.red} w={2} />);
    push(<Line x1={x0 - 104} y1={yc} x2={xr} y2={yc} c={C.magenta} />); push(<Head x={xb + 1} y={yc} dir="left" fill={C.magenta} s={7} />); push(<Head x={xr - 1} y={yc} dir="right" fill={C.magenta} s={7} />);
    push(<T x={x0 - 100} y={yc - 4} s={12} c={C.green}>{l.main_callout}</T>);
    const yf = Y(b + H * 0.53);
    push(<Flag x={x0 - 14} y={yf} l={letters[j]} />); push(<Flag x={x1 + 15} y={yf} l={letters[j]} />);
    // links: first and last drawn, range and callout beside them, closer zones
    const la = Y(b + 50), lb = Y(t) + fl + 8, xd = x1 + 62;
    [la, lb].forEach((y) => { push(<Line x1={xb + 4} y1={y} x2={xr} y2={y} c={C.red} w={2} />); push(<Line x1={x1 + 6} y1={y} x2={xd + 10} y2={y} c={C.magenta} w={0.7} />); });
    push(<VDim x={xd} y1={lb} y2={la} label="" c={C.magenta} slash={4} sw={1.2} />);
    push(<T x={xd + 16} y={(la + lb) / 2} s={12} a="middle" rot={-90}>{l.link_callout}</T>);
    if (l.s_red !== l.s) {
      const z1 = Y(b + l.z_bot), z2 = Y(t - l.z_top);
      [[la, z1, l.s_red], [z1, z2, l.s], [z2, lb, l.s_red]].forEach(([p, q, s]) => {
        if (p - q < 12) return;
        push(<Line x1={xd + 22} y1={p} x2={xd + 34} y2={p} c={C.magenta} w={0.7} />); push(<Line x1={xd + 22} y1={q} x2={xd + 34} y2={q} c={C.magenta} w={0.7} />);
        push(<T x={xd + 28} y={(p + q) / 2 + 3.5} s={9.5} c={C.green}>{`@ ${mm(s)}`}</T>);
      });
    }
    push(<VDim x={46} y1={Y(t)} y2={Y(b)} label={mm(H)} c={C.magenta} tc={C.black} s={13} slash={5} />);
  });
  return <Sheet w={x1 + 210} h={base + 66} label="Column elevation" min={420} max={560}>{out}</Sheet>;
}

function Section({ l, letter }) {
  const k = Math.min(110 / l.b, 150 / l.h), W = l.b * k, H = l.h * k, x0 = 60, y0 = 58, c = l.cover * k, lw = Math.max(2, l.link_phi * k);
  const r = Math.max(3.4, (l.phi / 2) * k), e = c + lw / 2 + r * 0.8;
  const line = (n, len) => Array.from({ length: n }, (_, i) => e + (i * (len - 2 * e)) / (n - 1));
  const xs = line(l.n_b_face, W), ys = line(l.n_h_face, H).slice(1, -1);
  const pts = [...xs.flatMap((x) => [[x, e], [x, H - e]]), ...ys.flatMap((y) => [[e, y], [W - e, y]])];
  const lead = (y, yb) => <g>{xs.map((x, i) => <Line key={i} x1={x0 + x} y1={yb} x2={x0 + x} y2={y} c={C.green} w={0.9} />)}<Line x1={x0 + xs[0]} y1={y} x2={x0 + W + 30} y2={y} c={C.green} w={0.9} /><T x={x0 + W + 8} y={y - 3} s={12} c={C.green}>{l.main_mark}</T></g>;
  const cx = x0 + W / 2, cy = y0 + H / 2;
  return (
    <svg viewBox={`0 0 ${x0 + W + 50} ${y0 + H + 62}`} style={{ width: (x0 + W + 50) * 1.1 }} className="max-w-full" role="img" aria-label={`Section ${letter}-${letter}`}>
      <rect x={x0} y={y0} width={W} height={H} fill="none" stroke={C.blue} />
      {lead(y0 - 14, y0 + e)}{lead(y0 + H + 16, y0 + H - e)}
      <rect x={x0 + c} y={y0 + c} width={W - 2 * c} height={H - 2 * c} rx="5" fill="none" stroke={C.red} strokeWidth={lw} />
      <Line x1={x0 + W - c - 4} y1={y0 + c + 2} x2={x0 + W - c - 16} y2={y0 + c + 14} c={C.red} w={lw} /><Line x1={x0 + W - c - 2} y1={y0 + c + 8} x2={x0 + W - c - 12} y2={y0 + c + 18} c={C.red} w={lw} />
      {l.cross_ties ? ys.map((y, i) => <Line key={i} x1={x0 + e} y1={y0 + y} x2={x0 + W - e} y2={y0 + y} c={C.red} w={lw * 0.8} />) : null}
      {pts.map(([x, y], i) => <circle key={i} cx={x0 + x} cy={y0 + y} r={r} fill={C.red} />)}
      <Line x1={x0 + c} y1={cy + W * 0.16} x2={x0 + W - c} y2={cy - W * 0.16} c={C.magenta} w={0.9} /><circle cx={x0 + c + 2} cy={cy + W * 0.16} r="2" fill={C.magenta} /><circle cx={x0 + W - c - 2} cy={cy - W * 0.16} r="2" fill={C.magenta} />
      <circle cx={cx} cy={cy} r="9" fill="#fff" stroke={C.red} /><T x={cx} y={cy + 3.3} s={9} c={C.green} a="middle">{l.link_mark}</T>
      <HDim x1={x0} x2={x0 + W} y={y0 - 32} label={mm(l.b)} c={C.magenta} tc={C.black} s={14} slash={5} />
      <VDim x={x0 - 18} y1={y0} y2={y0 + H} label={mm(l.h)} c={C.magenta} tc={C.black} s={14} slash={5} />
      <T x={cx} y={y0 + H + 42} s={13} c={C.green} a="middle">{`SECTION ${letter} - ${letter}`}</T>
      <T x={cx} y={y0 + H + 56} s={9.5} c={C.green} a="middle">{`${l.n_bars} Y${l.phi}, links Y${l.link_phi}${l.cross_ties ? " + cross-ties" : ""}`}</T>
    </svg>
  );
}

export default function ColumnDetailDrawing({ g }) {
  const letters = g.stack.map((_, j) => String.fromCharCode(65 + g.stack.length - 1 - j));      // A at the top
  return (
    <div>
      <div className="flex flex-wrap items-center justify-center gap-6 rounded bg-white print:block">
        <div className="w-full max-w-[520px] print:mx-auto"><Elevation g={g} letters={letters} /></div>
        <div className="flex max-w-[460px] flex-wrap justify-center gap-4 p-2 print:mt-4 print:max-w-none" style={{ fontFamily: "Verdana, 'DejaVu Sans', sans-serif" }}>
          {g.stack.map((l, j) => <div key={j} className="pdf-keep"><Section l={l} letter={letters[j]} /></div>).reverse()}
        </div>
      </div>
      <Note>Callout: number - size - bar mark; links: number - size - mark - spacing (mm), the closer spacing over the laps and under the floors. Dimensions in mm; storey heights to scale, column width enlarged.</Note>
    </div>
  );
}
