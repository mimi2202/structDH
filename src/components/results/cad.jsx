// src/components/results/cad.jsx
// Drawing pieces shared by the reinforcement drawings (slab, beam, column,
// footing, staircase), in the style of a CAD detail sheet on white paper:
// blue range lines with open arrows, red bars, green outlines, magenta marks
// and dimensions, grid bubbles. The sheet stays white in dark mode and in print.
import React from "react";
import { C, FONT } from "./cadStyle";

export function Sheet({ w, h, label, children, max, min = 620 }) {
  return (
    <div className="pdf-keep overflow-x-auto rounded border border-[#cbd5e1] bg-white print:overflow-visible print:border-0">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} fontFamily={FONT} className="mx-auto block w-full print:!min-w-0 print:max-h-[215mm]"
        style={{ maxWidth: max || w * 1.25, minWidth: Math.min(w, min) }}>
        <rect width={w} height={h} fill="#ffffff" />
        {children}
      </svg>
    </div>
  );
}

export const Line = ({ x1, y1, x2, y2, c = C.black, w = 1, dash }) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={c} strokeWidth={w} strokeDasharray={dash} />;
export const Poly = ({ pts, c = C.red, w = 1.4, dash, fill = "none" }) => (
  <polyline points={pts.map((p) => p.join(",")).join(" ")} fill={fill} stroke={c} strokeWidth={w} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" />
);
// text with an optional rotation about its own anchor
export function T({ x, y, children, s = 12, c = C.black, a = "start", rot, b, halo }) {
  return (
    <text x={x} y={y} fontSize={s} fill={c} textAnchor={a} fontWeight={b ? 700 : 400} transform={rot ? `rotate(${rot} ${x} ${y})` : undefined}
      {...(halo ? { stroke: "#ffffff", strokeWidth: 4, paintOrder: "stroke" } : {})}>{children}</text>
  );
}

export function Bubble({ x, y, r = 16, children, c = C.bubble, tc = C.black }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#ffffff" stroke={c} strokeWidth="1.1" />
      <text x={x} y={y + r * 0.34} fontSize={r} textAnchor="middle" fill={tc} fontFamily="'Times New Roman', Times, serif">{children}</text>
    </g>
  );
}
export const Dot = ({ x, y, r = 3.4, c = C.black }) => <circle cx={x} cy={y} r={r} fill={c} />;
export const Column = ({ x, y, s }) => <rect x={x - s / 2} y={y - s / 2} width={s} height={s} fill={C.black} stroke={C.red} strokeWidth="1" />;

/* open arrow with the stop line of a bar range: |<   dir = the way it points */
export function RangeEnd({ x, y, dir, c = C.blue, s = 5 }) {
  const v = dir === "up" || dir === "down", q = dir === "left" || dir === "up" ? 1 : -1;
  return v
    ? <path d={`M${x - s},${y} H${x + s} M${x - s + 1},${y + q * s * 1.5} L${x},${y} L${x + s - 1},${y + q * s * 1.5}`} fill="none" stroke={c} strokeWidth="1" />
    : <path d={`M${x},${y - s} V${y + s} M${x + q * s * 1.5},${y - s + 1} L${x},${y} L${x + q * s * 1.5},${y + s - 1}`} fill="none" stroke={c} strokeWidth="1" />;
}
/* long thin arrow head; hollow (outline) or filled */
export function Head({ x, y, dir, c = C.magenta, s = 8, fill = "#ffffff" }) {
  const w = s * 0.34;
  const p = { left: [[s, -w], [s, w]], right: [[-s, -w], [-s, w]], up: [[-w, s], [w, s]], down: [[-w, -s], [w, -s]] }[dir];
  return <polygon points={`${x},${y} ${p.map(([a, b]) => `${x + a},${y + b}`).join(" ")}`} fill={fill} stroke={c} strokeWidth="0.9" />;
}

/* dimension line with 45-degree slashes */
export function HDim({ x1, x2, y, label, c = C.blue, tc, s = 11, slash = 4, sw = 1.4, sc, from, above = true }) {
  return (
    <g>
      {from != null && <><Line x1={x1} y1={from} x2={x1} y2={y} c={c} w={0.6} /><Line x1={x2} y1={from} x2={x2} y2={y} c={c} w={0.6} /></>}
      <Line x1={x1 - 5} y1={y} x2={x2 + 5} y2={y} c={c} w={0.9} />
      {[x1, x2].map((x, i) => <Line key={i} x1={x - slash} y1={y + slash} x2={x + slash} y2={y - slash} c={sc || c} w={sw} />)}
      <T x={(x1 + x2) / 2} y={above ? y - 4 : y + s + 2} s={s} c={tc || c} a="middle">{label}</T>
    </g>
  );
}
export function VDim({ x, y1, y2, label, c = C.blue, tc, s = 11, slash = 4, sw = 1.4, sc, from }) {
  return (
    <g>
      {from != null && <><Line x1={from} y1={y1} x2={x} y2={y1} c={c} w={0.6} /><Line x1={from} y1={y2} x2={x} y2={y2} c={c} w={0.6} /></>}
      <Line x1={x} y1={y1 - 5} x2={x} y2={y2 + 5} c={c} w={0.9} />
      {[y1, y2].map((y, i) => <Line key={i} x1={x - slash} y1={y + slash} x2={x + slash} y2={y - slash} c={sc || c} w={sw} />)}
      <T x={x - 4} y={(y1 + y2) / 2} s={s} c={tc || c} a="middle" rot={-90}>{label}</T>
    </g>
  );
}

/* callout text on its own underline with an arrow to the bar.
   (x, y) = left end of the underline; the arrow leaves at x and ends on ty */
export function Callout({ x, y, ty, label, c = C.blue, tc = C.black, s = 12, flip }) {
  const w = label.length * s * 0.63;
  return (
    <g>
      <Poly pts={[[x + (flip ? -w : w), y], [x, y], [x, ty]]} c={c} w={0.9} />
      <Head x={x} y={ty} dir={ty > y ? "down" : "up"} c={c} fill={c} s={7} />
      <T x={x + (flip ? -2 : 2)} y={y - 3} s={s} c={tc} a={flip ? "end" : "start"}>{label}</T>
    </g>
  );
}

/* section mark: line, hollow triangle and letter. dir = the way you look */
export function SectionFlag({ x, y, letter, dir = "down", len = 46, c = C.magenta, tc = C.black }) {
  return dir === "down"
    ? <g><Line x1={x - len / 2} y1={y} x2={x + len / 2} y2={y} c={c} /><polygon points={`${x - 11},${y + 4} ${x + 11},${y + 4} ${x},${y + 17}`} fill="#fff" stroke={c} /><T x={x} y={y + 31} s={13} c={tc} a="middle">{letter}</T></g>
    : <g><Line x1={x} y1={y - len / 2} x2={x} y2={y + len / 2} c={c} /><polygon points={`${x + 4},${y - 10} ${x + 4},${y + 10} ${x + 16},${y}`} fill="#fff" stroke={c} /><T x={x + 20} y={y + 5} s={13} c={tc}>{letter}</T></g>;
}

/* break line across the end of a cut member, centred on (x, y) */
export const BreakV = ({ x, y1, y2, c = C.blue }) => { const m = (y1 + y2) / 2; return <Poly pts={[[x, y1 - 5], [x, m - 5], [x - 5, m - 2], [x + 5, m + 2], [x, m + 5], [x, y2 + 5]]} c={c} w={0.9} />; };
export const BreakH = ({ x1, x2, y, c = C.blue }) => { const m = (x1 + x2) / 2; return <Poly pts={[[x1 - 6, y], [m - 5, y], [m - 2, y - 5], [m + 2, y + 5], [m + 5, y], [x2 + 6, y]]} c={c} w={0.9} />; };

export const Note = ({ children }) => <p className="mt-2 text-xs text-[#64748b] dark:text-[#94a3b8]">{children}</p>;
