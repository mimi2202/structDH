// The Detailing section of every results page: summary strip, links to each
// part, the drawing, detailing checks, anchorage and laps, bends, typical
// details, spacers / chairs / tying, site notes, the bar schedule (CSV too) and
// the report's trace. Everything is on the page in order, so the PDF holds it all.
//   drawing  the element's reinforcement drawing
//   children panels only this element has (footing starters, beam anchorage, ...)
// det: engine/*_detailing.py; det.provisions: engine/detailing_rules.py (absent
// in designs saved before it existed: those parts are then left out).
import React, { useContext } from "react";
import { FiDownload } from "react-icons/fi";
import BarShape from "./BarShape";
import TypicalDetails from "./TypicalDetails";
import { InFullDocument } from "./fullDocumentContext";
import { downloadCsv } from "../../utils/exportCsv";
import ReportSections from "../ReportSections";

const CARD = "rounded-lg border border-[#e2e8f0] dark:border-[#334155] bg-white dark:bg-[#1f2937]";
const MAIN = "text-[#0F172A] dark:text-white";
const SUB = "text-[#64748b] dark:text-[#94a3b8]";
const HEAD = "text-[13px] font-bold uppercase tracking-wide text-[#0A2F44] dark:text-[#66a4c2]";

function Card({ title, children, part, keep = false }) {
  return (
    <section className={`${CARD} scroll-mt-4 ${keep ? "pdf-keep" : ""}`} data-part={part}>
      <header style={{ breakAfter: "avoid" }} className="border-b border-[#e2e8f0] dark:border-[#334155] px-4 py-2.5"><h3 className={`doc-h ${HEAD}`}>{title}</h3></header>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Table({ head, rows, tight = false }) {
  const px = tight ? "px-1.5 print:px-1" : "px-3";   // tight: the schedule has to fit an A4 page
  return (
    <div className="overflow-x-auto rounded-lg border border-[#e2e8f0] dark:border-[#334155]">
      <table className={`w-full text-left text-[12px] ${tight ? "print:text-[9px]" : ""}`}>
        <thead>
          <tr className={`bg-[#f8fafc] dark:bg-[#0b0f19] text-[10px] ${tight ? "print:text-[8px]" : ""} uppercase tracking-wide text-[#94a3b8]`}>
            {head.map((h, i) => <th key={i} className={`${px} py-2 font-semibold`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-[#f1f5f9] dark:border-[#263244]">
              {row.map((c, j) => <td key={j} className={`${px} py-2 font-mono ${j === 0 ? `font-medium ${MAIN}` : SUB}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Badge = ({ ok }) => (
  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${ok ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" : "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"}`}>{ok ? "OK" : "NOT OK"}</span>
);

const TONE = {
  OK: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
  REVIEW: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  "NOT OK": "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
};
const Status = ({ s }) => <span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ${TONE[s]}`}>{s}</span>;

function Fact({ label, value, tone = MAIN }) {
  return (
    <div className="px-4 py-3">
      <div className={`text-[10px] font-semibold uppercase tracking-wide ${SUB}`}>{label}</div>
      <div className={`mt-0.5 text-[15px] font-bold ${tone}`}>{value}</div>
    </div>
  );
}

function Checks({ checks }) {
  const groups = [...new Set(checks.map((c) => c.group))];
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g} className="pdf-keep">
          <div className={`mb-1.5 text-[12px] font-semibold ${MAIN}`}>{g}</div>
          <Table head={["Check", "Reference", "Required", "Provided", "Result"]}
            rows={checks.filter((c) => c.group === g).map((c) => [<span key="i" className="font-sans">{c.item}</span>, c.ref, c.required, c.provided, <Status key="s" s={c.status} />])} />
        </div>
      ))}
      <p className={`text-xs ${SUB}`}>NOT OK: an EC2 limit is not met. REVIEW: good practice not followed, or a point for the designer to decide. These checks do not change the PASS / FAIL of the design.</p>
    </div>
  );
}

const csvBlocks = (det) => {
  const pv = det.provisions;
  return [
    { title: "Bar schedule", rows: [
      ["Mark", "Location", "Callout", "Size", "No. per member", "Members", "Shape code", "A", "B", "C", "D", "Length (m)", "Total length (m)", "Mass (kg)"],
      ...det.schedule.map((b) => [b.mark, b.description, b.callout, b.type_size, b.n_bars, b.n_members, b.shape_code, ...["A", "B", "C", "D"].map((k) => b.dims_mm[k] ?? ""), b.length_m, b.total_length_m, b.mass_kg]),
    ] },
    { title: "Totals", rows: [["Size", "Mass (kg)", "12 m pieces"], ...det.summary.by_diameter.map((e) => [e.type_size, e.mass_kg, e.pieces_12m]), ["All", det.summary.total_mass_kg, ""]] },
    ...(pv ? [
      { title: "Bends", rows: [["Mark", "Shape code", "Mandrel (mm)", "Centreline length (m)"], ...pv.bending.map((b) => [b.mark, b.shape_code, b.mandrel_mm, b.cut_length_m])] },
      { title: "Detailing checks", rows: [["Group", "Check", "Reference", "Required", "Provided", "Result"], ...pv.checks.map((c) => [c.group, c.item, c.ref, c.required, c.provided, c.status])] },
      { title: "Spacers, chairs and tying", rows: [["Item", "Rule", "Spacing", "Number (about)"], ...pv.fixing.map((x) => [x.item, x.rule, x.spacing, x.qty ?? ""])] },
    ] : []),
  ];
};

export default function DetailingSchedule({ det, report, drawing, children }) {
  const inDoc = useContext(InFullDocument);
  if (!det) return <Card title="Detailing"><p className={`text-sm ${SUB}`}>Run the design again to get the detailing and bar schedule.</p></Card>;
  if (det.not_available) return <Card title="Detailing"><p className={`text-sm ${SUB}`}>{det.not_available}</p></Card>;
  const dias = det.summary.by_diameter.map((e) => e.type_size);
  const anch = children ? [] : (det.anchorage || []).filter((a) => a.straight_ok !== undefined);
  const pv = det.provisions;
  const n = pv?.counts;
  const parts = [drawing && ["drawing", "Drawing"], pv && ["checks", "Checks"], (pv || anch.length > 0 || children) && ["anchorage", "Anchorage & laps"], pv?.bending.length > 0 && ["bends", "Bends"],
    pv && ["typical", "Typical details"], pv && ["fixing", "Spacers & tying"], pv && ["notes", "Site notes"], ["schedule", "Bar schedule"]].filter(Boolean);
  const goTo = (e, k) => e.currentTarget.closest("[data-detailing]").querySelector(`[data-part="${k}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="space-y-5" data-detailing>
      <section className={`${CARD} pdf-keep`}>
        <div className="grid grid-cols-2 divide-[#e2e8f0] sm:grid-cols-4 sm:divide-x dark:divide-[#334155]">
          <Fact label="Detailing checks" value={!n ? "Not recorded" : n.not_ok ? `${n.not_ok} not met` : n.review ? `${n.ok} met, ${n.review} to review` : `All ${n.ok} met`}
            tone={!n ? SUB : n.not_ok ? "text-red-700 dark:text-red-300" : n.review ? "text-amber-700 dark:text-amber-300" : "text-green-700 dark:text-green-300"} />
          <Fact label="Reinforcement" value={`${det.summary.total_mass_kg} kg`} />
          <Fact label="Steel per m³ of concrete" value={pv?.steel_kg_m3 ? `${pv.steel_kg_m3} kg/m³` : "-"} />
          <Fact label="Bar marks" value={det.schedule.length} />
        </div>
        {!inDoc && (
          <div className="cb-no-print flex flex-wrap items-center gap-2 border-t border-[#e2e8f0] px-4 py-2.5 dark:border-[#334155]">
            {parts.map(([k, label]) => (
              <button key={k} type="button" onClick={(e) => goTo(e, k)}
                className="rounded-md border border-[#e2e8f0] px-2.5 py-1 text-[12px] font-medium text-[#0A2F44] hover:bg-[#f1f5f9] dark:border-[#334155] dark:text-[#66a4c2] dark:hover:bg-[#111827]">{label}</button>
            ))}
            <button type="button" onClick={() => downloadCsv(`${det.element}-bar-schedule`, csvBlocks(det))}
              className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-[#0A2F44] px-3 py-1 text-[12px] font-semibold text-white hover:bg-[#0d3d58]"><FiDownload /> Schedule (CSV)</button>
          </div>
        )}
      </section>

      {det.warnings?.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          {det.warnings.map((w, i) => <p key={i}>{w}</p>)}
        </div>
      )}

      {drawing && <Card part="drawing" title="Reinforcement Drawing">{drawing}</Card>}

      {pv && <Card part="checks" title="Detailing Checks"><Checks checks={pv.checks} /></Card>}

      {children && <div data-part="anchorage" className="scroll-mt-4 space-y-5">{children}</div>}

      {anch.length > 0 && (
        <Card part="anchorage" title="Anchorage at Simple Supports (EC2 9.2.1.4)">
          <Table
            head={["Bars", "F_E", "σ_sd", "l_b,rqd", "l_b,min", "Straight l_bd", "In support", "Leg", "Status"]}
            rows={anch.map((a) => [
              a.label, `${a.F_E_kN.toFixed(2)} kN`, `${a.sigma_s_MPa.toFixed(1)} MPa`, `${a.lb_rqd_mm.toFixed(0)} mm`, `${a.lb_min_mm.toFixed(0)} mm`,
              `${a.lbd_straight_mm.toFixed(0)} mm`, `${a.available_mm.toFixed(0)} mm`, a.straight_ok ? "straight" : `${a.leg_mm} mm`, <Badge key="b" ok={a.status === "OK"} />,
            ])}
          />
          <p className={`mt-2 text-xs ${SUB}`}>F_E = V_Ed/2 with cot θ = 1; bars are bent up when a straight bar does not fit in the support (at least 5φ straight after the bend).</p>
        </Card>
      )}

      {pv && (
        <Card part={children || anch.length ? undefined : "anchorage"} title="Anchorage and Lap Lengths (EC2 8.4, 8.7)">
          <Table head={["Bar", "l_bd, good bond", "l_bd, poor bond", "Lap l0, good bond", "Lap l0, poor bond"]}
            rows={pv.laps.map((l) => [`Y${l.phi_mm}`, `${l.good.lbd_mm} mm (${l.good.lbd_phi}φ)`, `${l.poor.lbd_mm} mm (${l.poor.lbd_phi}φ)`, `${l.good.l0_mm} mm (${l.good.l0_phi}φ)`, `${l.poor.l0_mm} mm (${l.poor.l0_phi}φ)`])} />
          <p className={`mt-2 text-xs ${SUB}`}>Straight bars at full design stress, all bars lapped at one section (α6 = 1.5). Poor bond: top bars in members deeper than 250 mm (EC2 Fig. 8.2). Use these for any extra lap made on site.</p>
        </Card>
      )}

      {pv?.bending.length > 0 && (
        <Card part="bends" title="Bends and Cutting Lengths (EC2 8.3)">
          <Table head={["Mark", "Bar", "Code", "Mandrel", "Shortest end", "Minimum", "Length on centreline"]}
            rows={pv.bending.map((b) => [b.mark, `Y${b.phi_mm}`, b.shape_code, `${b.mandrel_mm} mm`, b.end_mm == null ? "-" : `${b.end_kind} ${b.end_mm} mm`, b.end_mm == null ? "-" : `${b.end_min_mm} mm`, `${b.cut_length_m.toFixed(3)} m`])} />
          <p className={`mt-2 text-xs ${SUB}`}>Mandrel 4φ up to 16 mm, 7φ above (Table 8.1N). The centreline length allows for the bends and is what the bar measures before bending; the schedule below orders the sum of the outside dimensions, which is slightly longer.</p>
        </Card>
      )}

      {pv && <Card part="typical" title="Typical Details"><TypicalDetails items={pv.typical} /><p className={`mt-3 text-xs ${SUB}`}>Not to scale. Values are this design's.</p></Card>}

      {pv && (
        <Card part="fixing" title="Spacers, Chairs and Tying">
          <Table head={["Item", "Rule", "Spacing", "Number (about)"]}
            rows={pv.fixing.map((x) => [<span key="i" className="font-sans">{x.item}</span>, <span key="r" className="font-sans">{x.rule}</span>, x.spacing, x.qty ?? "-"])} />
          <p className={`mt-2 text-xs ${SUB}`}>Good practice, not an EC2 requirement. Numbers are for one member.</p>
        </Card>
      )}

      {pv && (
        <Card part="notes" title="Site Notes">
          <ol className={`list-decimal space-y-1.5 pl-5 text-[13px] ${MAIN}`}>{pv.notes.map((x, i) => <li key={i}>{x}</li>)}</ol>
        </Card>
      )}

      <Card keep title="Bar Callouts (Drawing)">
        <div className="divide-y divide-[#f1f5f9] dark:divide-[#263244]">
          {det.schedule.map((r) => (
            <div key={r.mark} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className={`text-[12px] ${SUB}`}>{r.description}</span>
              <span className={`font-mono text-[12px] font-semibold ${MAIN}`}>{r.callout}</span>
            </div>
          ))}
        </div>
        <p className={`mt-2 text-xs ${SUB}`}>number - size - bar mark - spacing (mm).</p>
      </Card>

      <Card part="schedule" title="Reinforcement Bending / Quantity Schedule">
        <Table
          tight
          head={["Mark", "Location", "Size", "No.", "Members", "Shape (mm)", "Code", "Length (m)", "Total (m)", ...dias.map((d) => `${d} (kg)`)]}
          rows={[
            ...det.schedule.map((b) => [
              b.mark, <span key="loc" className="inline-block w-36 whitespace-normal print:w-24 print:text-[9px] font-sans text-xs leading-snug">{b.description}</span>, b.type_size, b.n_bars, b.n_members,
              <span key="shape" className="print:[&_svg]:h-auto print:[&_svg]:w-[150px]"><BarShape code={b.shape_code} dims={b.dims_mm} sketch={b.sketch} /></span>, b.shape_code, b.length_m.toFixed(3), b.total_length_m.toFixed(2),
              ...dias.map((d) => (d === b.type_size ? b.mass_kg.toFixed(2) : "")),
            ]),
            ["", "", "", "", "", "", "", "", "TOTAL (kg)", ...det.summary.by_diameter.map((e) => e.mass_kg.toFixed(2))],
            ["", "", "", "", "", "", "", "", "TOTAL (tonnes)", ...det.summary.by_diameter.map((e) => e.tonnes.toFixed(4))],
            ["", "", "", "", "", "", "", "", "Pieces (12 m)", ...det.summary.by_diameter.map((e) => `${e.pieces_12m} pcs`)],
          ]}
        />
        <p className={`mt-2 text-xs ${SUB}`}>Cut length = sum of the shape dimensions (bends not deducted). Total {det.summary.total_mass_kg} kg.</p>
      </Card>
      <ReportSections report={report} match={/Detailing/i} heading="Detailing and bar schedule — calculation" />
    </div>
  );
}
