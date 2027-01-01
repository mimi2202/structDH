// src/components/results/TypicalDetails.jsx
// Typical details drawn with this design's own values (bar sizes, mandrels,
// laps, cover): det.provisions.typical from backend/engine/detailing_rules.py.
// Same conventions as the other drawings: bars red, dimensions grey, mm.
import React from "react";

const RED = "#c0392b", DIM = "#64748b", SPACER = "#0e7490";
const t = { fontSize: 11, fill: "currentColor" };
const small = { fontSize: 10, fill: DIM };
const out = { fill: "none", stroke: "currentColor", strokeWidth: 1.2 };
const bar = { fill: "none", stroke: RED, strokeWidth: 3.5, strokeLinecap: "round", strokeLinejoin: "round" };
const r0 = (v) => Math.round(v);

function H({ x1, x2, y, label, below = true }) {
  return (
    <g stroke={DIM} strokeWidth="0.8">
      <line x1={x1} y1={y} x2={x2} y2={y} /><line x1={x1} y1={y - 4} x2={x1} y2={y + 4} /><line x1={x2} y1={y - 4} x2={x2} y2={y + 4} />
      <text x={(x1 + x2) / 2} y={below ? y + 13 : y - 6} textAnchor="middle" stroke="none" {...small}>{label}</text>
    </g>
  );
}
function V({ x, y1, y2, label, right = false }) {
  const ym = (y1 + y2) / 2;
  return (
    <g stroke={DIM} strokeWidth="0.8">
      <line x1={x} y1={y1} x2={x} y2={y2} /><line x1={x - 4} y1={y1} x2={x + 4} y2={y1} /><line x1={x - 4} y1={y2} x2={x + 4} y2={y2} />
      <text x={right ? x + 7 : x - 7} y={ym + 3} textAnchor={right ? "start" : "end"} stroke="none" {...small}>{label}</text>
    </g>
  );
}
const Svg = ({ children, label }) => (
  <svg viewBox="0 0 360 240" className="w-full text-[#334155] dark:text-[#cbd5e1]" role="img" aria-label={label}>{children}</svg>
);

function LinkHook({ d }) {
  return (
    <Svg label="Link hook">
      <polyline points="70,215 70,75" {...bar} />
      <path d="M70 75 A25 25 0 0 1 95 50" {...bar} />
      <polyline points="95,50 290,50" {...bar} />
      <path d="M70 75 A25 25 0 0 1 112 57 L160 105" {...bar} />
      <circle cx="97" cy="77" r="16" fill="none" stroke={RED} strokeWidth="2" />
      <line x1="120" y1="53" x2="168" y2="101" stroke={DIM} strokeWidth="0.8" />
      <text x="156" y="76" {...small}>{r0(d.hook)} straight</text>
      <text x="100" y="140" {...t}>Y{d.phi} link, 135° hook</text>
      <text x="100" y="157" {...small}>mandrel {r0(d.mandrel)} mm</text>
      <text x="100" y="172" {...small}>hook ≥ max(5φ, 50) after the bend</text>
      <text x="100" y="187" {...small}>the hook goes round a corner bar</text>
    </Svg>
  );
}
function BarBend({ d }) {
  return (
    <Svg label="Standard bend">
      <path d="M40 190 L190 190 A50 50 0 0 0 240 140 L240 50" {...bar} strokeWidth="7" />
      <circle cx="190" cy="140" r="46" fill="none" stroke={DIM} strokeDasharray="4 3" />
      <text x="190" y="137" textAnchor="middle" {...small}>mandrel</text>
      <text x="190" y="150" textAnchor="middle" {...small}>{r0(d.mandrel)} mm</text>
      <V x={262} y1={50} y2={140} label={`≥ ${r0(d.straight)} (5φ)`} right />
      <V x={345} y1={50} y2={194} label="" />
      <text x="338" y="215" textAnchor="end" {...small}>outside leg ≥ {r0(d.min_leg)}</text>
      <text x="40" y="30" {...t}>Y{d.phi} main bar</text>
    </Svg>
  );
}
function Lap({ d }) {
  return (
    <Svg label="Staggered laps">
      <polyline points="20,70 200,70" {...bar} /><polyline points="90,78 340,78" {...bar} />
      <H x1={90} x2={200} y={50} label={`l0 = ${d.l0}`} below={false} />
      <polyline points="20,150 310,150" {...bar} /><polyline points="235,158 340,158" {...bar} />
      <H x1={235} x2={310} y={178} label="l0" />
      <H x1={200} x2={235} y={114} label={`≥ ${d.stagger} (0.3 l0)`} />
      <text x="20" y="22" {...t}>Y{d.phi}, full strength, good bond</text>
      <text x="20" y="222" {...small}>top bars in members deeper than 250 mm: l0 = {d.l0_poor}</text>
    </Svg>
  );
}
function SectionSpacers({ d }) {
  const s = Math.min(190 / d.h, 190 / d.b), x0 = 50, y0 = 18, w = d.b * s, h = d.h * s, c = Math.max(d.cover * s, 9);
  const dots = (o, y) => o && Array.from({ length: o.n }, (_, i) => (
    <circle key={`${y}${i}`} cx={x0 + c + 7 + (o.n === 1 ? (w - 2 * c - 14) / 2 : (i * (w - 2 * c - 14)) / (o.n - 1))} cy={y} r="4.5" fill={RED} />
  ));
  const at = (n, a, len) => Array.from({ length: n }, (_, i) => a + (len * (i + 1)) / (n + 1));
  const sp = (x, y, k) => <circle key={k} cx={x} cy={y} r={c / 2} fill={SPACER} fillOpacity="0.25" stroke={SPACER} strokeWidth="1.5" />;
  return (
    <Svg label={d.title}>
      <rect x={x0} y={y0} width={w} height={h} {...out} />
      <rect x={x0 + c} y={y0 + c} width={w - 2 * c} height={h - 2 * c} rx="5" fill="none" stroke={RED} strokeWidth="2" />
      {dots(d.top, y0 + c + 7)}{dots(d.bottom, y0 + h - c - 7)}
      {at(d.n_bottom, x0, w).map((x, i) => sp(x, y0 + h - c / 2, `b${i}`))}
      {d.column && at(d.n_bottom, x0, w).map((x, i) => sp(x, y0 + c / 2, `t${i}`))}
      {at(d.n_side, y0, h).flatMap((y, i) => [sp(x0 + c / 2, y, `l${i}`), sp(x0 + w - c / 2, y, `r${i}`)])}
      <H x1={x0} x2={x0 + w} y={y0 + h + 10} label={`${r0(d.b)}`} />
      <V x={x0 - 12} y1={y0} y2={y0 + h} label={`${r0(d.h)}`} />
      <text x={Math.min(x0 + w + 14, 250)} y="60" {...small}>● spacers fixed</text>
      <text x={Math.min(x0 + w + 14, 250)} y="74" {...small}>to the links</text>
      <text x={Math.min(x0 + w + 14, 250)} y="94" {...small}>cover {r0(d.cover)} mm</text>
    </Svg>
  );
}
function SlabSupport({ d }) {
  const top = 70, bot = 160;
  return (
    <Svg label={d.title}>
      <polyline points="345,70 30,70 30,160 345,160" {...out} />
      <polyline points="44,148 345,148" {...bar} /><polyline points="44,138 44,82 260,82" {...bar} />
      {[70, 130, 190, 250, 310].map((x) => <circle key={x} cx={x} cy="141" r="3.5" fill={RED} />)}
      {[80, 140, 200].map((x) => <circle key={x} cx={x} cy="89" r="3.5" fill={RED} />)}
      {[95, 195, 295].map((x) => <rect key={x} x={x - 6} y="150" width="12" height="10" fill={SPACER} fillOpacity="0.25" stroke={SPACER} />)}
      {[105, 205].map((x) => <polyline key={x} points={`${x - 12},150 ${x},93 ${x + 12},150`} fill="none" stroke={SPACER} strokeWidth="2" />)}
      <H x1={105} x2={205} y={54} label={`chairs ≤ ${r0(d.chair)}`} below={false} />
      <H x1={95} x2={195} y={174} label={`spacers ≤ ${r0(d.spacer)}`} />
      <V x={18} y1={top} y2={bot} label="" />
      <text x="30" y="22" {...t}>h = {r0(d.h)}, cover {r0(d.cover)}</text>
      <text x="345" y="100" textAnchor="end" {...small}>top Y{d.phi_top}{d.leg ? `, leg ${r0(d.leg)}` : ""}</text>
      <text x="345" y="132" textAnchor="end" {...small}>bottom Y{d.phi_bottom}</text>
      <text x="30" y="220" {...small}>chairs stand on spacers, never on the formwork</text>
    </Svg>
  );
}
function ColumnSplice({ d }) {
  return (
    <Svg label={d.title}>
      <polyline points="90,10 90,175 20,175" {...out} /><polyline points="190,10 190,175 260,175" {...out} />
      <polyline points="20,205 90,205 90,235" {...out} /><polyline points="260,205 190,205 190,235" {...out} />
      <polyline points="102,235 102,205 108,180 108,70" {...bar} /><polyline points="178,235 178,205 172,180 172,70" {...bar} />
      <polyline points="101,172 101,10" {...bar} /><polyline points="179,172 179,10" {...bar} />
      {[165, 147, 129, 111, 93, 75].map((y) => <line key={y} x1="97" x2="183" y1={y} y2={y} stroke={RED} strokeWidth="1.5" />)}
      {[45, 18].map((y) => <line key={y} x1="97" x2="183" y1={y} y2={y} stroke={RED} strokeWidth="1.5" />)}
      {[184, 196, 222].map((y) => <line key={y} x1="97" x2="183" y1={y} y2={y} stroke={RED} strokeWidth="1.5" />)}
      <V x={205} y1={70} y2={175} label={`lap ${r0(d.lap)}`} right />
      <text x="212" y="140" {...small}>Y{d.link_phi} links @ {r0(d.s_red)}</text>
      <text x="212" y="45" {...small}>links @ {r0(d.s)} above</text>
      <text x="266" y="170" {...small}>first link 50</text>
      <text x="266" y="194" {...small}>links through</text><text x="266" y="206" {...small}>the joint</text>
      <text x="8" y="196" {...small}>crank 1 in 12</text>
    </Svg>
  );
}
function Starter({ d }) {
  return (
    <Svg label={d.title}>
      <rect x="25" y="90" width="310" height="110" {...out} />
      <rect x="15" y="200" width="330" height="12" fill={DIM} fillOpacity="0.25" stroke={DIM} strokeWidth="0.8" />
      <polyline points="130,90 130,10" {...out} /><polyline points="230,90 230,10" {...out} />
      <polyline points="38,165 38,188 322,188 322,165" {...bar} />
      {[60, 100, 140, 180, 220, 260, 300].map((x) => <circle key={x} cx={x} cy="181" r="3.5" fill={RED} />)}
      <polyline points="72,174 142,174 142,14" {...bar} /><polyline points="288,174 218,174 218,14" {...bar} />
      {(d.links ? [112, 150] : []).concat(75, 50, 25).map((y) => <line key={y} x1="137" x2="223" y1={y} y2={y} stroke={RED} strokeWidth="1.5" />)}
      <H x1={72} x2={142} y={158} label={`foot ${r0(d.foot)}`} below={false} />
      <V x={245} y1={90} y2={174} label={`${r0(d.depth)}`} right />
      <V x={245} y1={14} y2={90} label={`lap ≥ ${r0(d.lap)}`} right />
      <text x="25" y="80" {...small}>rough joint</text><text x="25" y="228" {...small}>blinding 100 mm; cover {r0(d.cover)}; h = {r0(d.h)}</text>
      <text x="25" y="24" {...t}>Y{d.phi} starters</text>
      <text x="25" y="40" {...small}>{d.links ? `${d.links} links in the footing` : ""}</text>
    </Svg>
  );
}

const KINDS = { link_hook: LinkHook, bar_bend: BarBend, lap: Lap, section_spacers: SectionSpacers, slab_support: SlabSupport, column_splice: ColumnSplice, starter: Starter };

export default function TypicalDetails({ items }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {items.filter((d) => KINDS[d.kind]).map((d) => {
        const Draw = KINDS[d.kind];
        return (
          <figure key={d.kind} className="pdf-keep rounded-lg border border-[#e2e8f0] p-3 dark:border-[#334155]">
            <figcaption className="mb-1 text-[12px] font-semibold text-[#0F172A] dark:text-white">{d.title}</figcaption>
            <Draw d={d} />
          </figure>
        );
      })}
    </div>
  );
}
