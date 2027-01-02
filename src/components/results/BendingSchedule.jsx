// src/components/results/BendingSchedule.jsx
// Reinforcement bending / quantity schedule as a printed sheet: title block
// (names from the design's own report), one line per bar mark with its shape,
// and the steel by bar size. White paper in dark mode and in the PDF.
import React from "react";
import BarShape from "./BarShape";
import { reportPeople, reportRows } from "../../utils/reportCover";
import { getSettings } from "../../utils/appSettings";

const ELEMENT = { slab: "Slab", continuous_slab: "Continuous slab", cantilever_slab: "Cantilever slab", beam: "Beam", continuous_beam: "Continuous beam", column: "Column", pad: "Pad footing", combined: "Combined footing", staircase: "Staircase", floor_slab: "Floor slabs" };
const SIZES = ["Y8", "Y10", "Y12", "Y16", "Y20"];
const MASS = { Y8: 0.395, Y10: 0.616, Y12: 0.888, Y16: 1.579, Y20: 2.466 };
const line = "border border-[#4b5563]";

const Box = ({ k, v, className = "" }) => (
  <div className={`${line} -ml-px -mt-px px-2 py-1 ${className}`}><b>{k}:</b> <span className="text-[#1e3a8a]">{v}</span></div>
);

export default function BendingSchedule({ det, report }) {
  const people = reportPeople(report) || {}, rows = reportRows(report);
  const company = getSettings().company?.trim() || "Sphere Design Hub";      // the user's own name from Settings
  const named = (v) => (!v || /not entered/i.test(v) ? "" : v.replace(/^Name:\s*/i, "").split(";")[0]);
  const at = (...refs) => named(rows.find((r) => refs.includes(r.ref.toLowerCase()))?.calc);
  const by = Object.fromEntries(det.summary.by_diameter.map((e) => [e.type_size, e]));
  const sizes = [...SIZES, ...Object.keys(by).filter((k) => !SIZES.includes(k))].sort((a, b) => a.slice(1) - b.slice(1));
  const th = `${line} px-1 py-1 font-semibold align-top`, td = `${line} px-1 py-1 align-top`;
  const totals = [["TOTAL (kg)", (e) => e.mass_kg.toFixed(2)], ["TOTAL (tonnes)", (e) => e.tonnes.toFixed(4)], ["No of pieces required (per 12m length)", (e) => `${e.pieces_12m} pcs`]];
  return (
    <div className="overflow-x-auto bg-white print:overflow-visible">
      <div className="min-w-[820px] bg-white p-px text-[11.5px] text-black print:min-w-0 print:text-[8.5px]" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
        <div className={`${line} px-3 py-3 text-center`}>
          <div className="text-[17px] font-bold uppercase print:text-[13px]">{company}</div>
          <div className="mt-1 text-[13px] font-bold print:text-[10px]">REINFORCEMENT BENDING/QUANTITY SCHEDULE</div>
        </div>
        <div className="grid grid-cols-6 pl-px pt-px">
          <Box k="PROJECT" v={at("project", "project name")} className="col-span-4" />
          <Box k="LOCATION" v={at("location", "project location")} className="col-span-2" />
          <Box k="JOB NO" v={people.calcId || at("calculation id")} className="col-span-2" />
          <Box k="PHASE/ELEMENT" v={ELEMENT[det.element] || det.element} className="col-span-2" />
          <Box k="DATE" v={at("generated")} className="col-span-2" />
          <Box k="PREPARED BY" v={at("designer")} className="col-span-2" />
          <Box k="CHECKED" v={at("checked by")} className="col-span-2" />
          <Box k="APPROVED" v="" className="col-span-2" />
          <Box k="DESIGN CODE" v="EC2" className="col-span-2" />
          <Box k="REBAR SPEC" v="BS EN 10080" className="col-span-2" />
          <Box k="LAST BAR MARK" v={`${det.schedule[det.schedule.length - 1]?.mark}   (omitted: none)`} className="col-span-2" />
        </div>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr><th colSpan={8} className={line} /><th colSpan={sizes.length} className={`${th} border-l-2 text-center`}>STEEL QUANTITY (kg) FOR VARIOUS SIZES OF STEEL BARS</th></tr>
            <tr>
              {["S/ No", "Bar Mark", "No of bars", "No of mem bers"].map((h) => <th key={h} className={`${th} w-10`}>{h}</th>)}
              <th className={`${th} text-center`}>Shape</th><th className={`${th} w-10`}>Shape code</th><th className={`${th} w-14`}>Length (m)</th><th className={`${th} w-14`}>Total Length (m)</th>
              {sizes.map((d, i) => <th key={d} className={`${th} w-14 text-center ${i ? "" : "border-l-2"}`}>ϕ{d.slice(1)}<br />{(by[d]?.unit_mass_kg_m ?? MASS[d])?.toFixed(3)}</th>)}
            </tr>
          </thead>
          <tbody>
            {det.schedule.map((b, i) => (
              <tr key={b.mark} style={{ breakInside: "avoid" }}>
                <td className={td}>{i + 1}</td><td className={td}>{b.mark}</td><td className={td}>{b.n_bars}</td><td className={td}>{b.n_members}</td>
                <td className={`${td} text-center`}>
                  <span className="inline-block [&_svg]:max-w-full print:[&_svg]:h-auto print:[&_svg]:max-w-[130px]"><BarShape code={b.shape_code} dims={b.dims_mm} sketch={b.sketch} /></span>
                  <div className="text-[10px] leading-tight text-[#4b5563] print:text-[7px]">{b.description}</div>
                </td>
                <td className={td}>{b.shape_code}</td><td className={td}>{b.length_m.toFixed(3)}</td><td className={td}>{b.total_length_m.toFixed(2)}</td>
                {sizes.map((d, j) => <td key={d} className={`${td} text-right ${j ? "" : "border-l-2"}`}>{d === b.type_size ? b.mass_kg.toFixed(2) : ""}</td>)}
              </tr>
            ))}
            {totals.map(([k, f]) => (
              <tr key={k} className="font-bold" style={{ breakInside: "avoid" }}>
                <td colSpan={8} className={`${td} text-right`}>{k}</td>
                {sizes.map((d, j) => <td key={d} className={`${td} text-right ${j ? "" : "border-l-2"}`}>{by[d] ? f(by[d]) : ""}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
