// Bar shape sketch for bending schedules (BS 8666 shape codes): thin lines on
// white with the outside dimensions beside each leg.
//   00 straight (A)   11 L-bar   21 U-bar   51 closed link (A x B, hooks C)
// Other bars, and bars returned in the top of a slab, come with a sketch:
// [[dimension key, angle in degrees], ...].
import React from "react";

const INK = "#111827";
const lab = { fontSize: 11, fill: INK, fontFamily: "Verdana, 'DejaVu Sans', sans-serif" };

function Path({ segs }) {
  const big = Math.max(...segs.map((s) => s.len));
  let x = 0, y = 0;
  const pts = [[0, 0]], labs = [];
  segs.forEach((s) => {
    const a = (s.ang * Math.PI) / 180, L = 18 + 112 * (s.len / big) ** 0.6, nx = x + L * Math.cos(a), ny = y - L * Math.sin(a);
    labs.push({ x: (x + nx) / 2, y: (y + ny) / 2, t: Math.round(s.len), v: Math.abs(Math.sin(a)) > 0.9, slope: Math.abs(Math.sin(a)) > 0.1 && Math.abs(Math.sin(a)) <= 0.9 });
    x = nx; y = ny; pts.push([x, y]);
  });
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const x0 = Math.min(...xs) - 34, y0 = Math.min(...ys) - 17, w = Math.max(...xs) - x0 + 34, h = Math.max(...ys) - y0 + 17;
  return (
    <svg viewBox={`${x0} ${y0} ${w} ${h}`} width={w} height={h}>
      <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
      {labs.map((l, i) => (l.slope
        ? <text key={i} x={l.x + 6} y={l.y - 5} {...lab}>{l.t}</text>
        : l.v
        ? <text key={i} x={l.x + (l.x > mx ? 5 : -5)} y={l.y + 4} textAnchor={l.x > mx ? "start" : "end"} {...lab}>{l.t}</text>
        : <text key={i} x={l.x} y={l.y + (l.y > my || pts.length < 4 ? 13 : -4)} textAnchor="middle" {...lab}>{l.t}</text>))}
    </svg>
  );
}

const STEPS = { "00": [["A", 0]], 11: [["A", 270], ["B", 360]], 21: [["A", 270], ["B", 360], ["C", 90]] };

export default function BarShape({ code, dims, sketch }) {
  if (code === "51") {
    return (
      <svg width="150" height="88" viewBox="0 0 150 88">
        <rect x="46" y="18" width="58" height="58" rx="7" fill="none" stroke={INK} strokeWidth="1.3" />
        <path d="M98,20 L82,36 M103,25 L87,41" stroke={INK} strokeWidth="1.3" />
        <text x="75" y="13" textAnchor="middle" {...lab}>{dims.A}</text>
        <text x="40" y="51" textAnchor="middle" transform="rotate(-90 40 47)" {...lab}>{dims.B}</text>
        <text x="74" y="36" textAnchor="middle" transform="rotate(-45 78 32)" {...lab} fontSize="9">{dims.C}</text>
      </svg>
    );
  }
  const steps = (sketch || STEPS[code] || STEPS[11]).filter(([k]) => dims[k] != null);
  return <Path segs={steps.map(([k, ang]) => ({ len: dims[k], ang }))} />;
}
