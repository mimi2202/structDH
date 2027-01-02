// The detailed floor: bottom and top plans, sections, bending schedule, checks.
import React, { useRef } from 'react'
import { FiDownload } from 'react-icons/fi'
import { Btn, Notice, Panel, Th } from '../org/orgUi'
import FloorDetailDrawing, { FloorNote } from '../../components/results/FloorDetailDrawing'
import { bestCuts } from '../../components/results/floorView'
import FloorSection from '../../components/results/FloorSection'
import BendingSchedule from '../../components/results/BendingSchedule'
import { buildCoverHtml } from '../../utils/reportCover'
import { exportElementToPdf } from '../../utils/exportPdf'
import ZoomFrame from './ZoomFrame'
import { grouped, reportOf } from './floorReport'

export function FloorSheets({ run, label, job }) {
  const { det, panels, grids, columns } = run
  const cuts = bestCuts(panels), report = reportOf(run, job), failed = det.checks.filter((c) => !c.ok)
  const plan = { panels, grids, columns, schedule: det.schedule, cuts }
  return (
    <div className="space-y-5">
      {failed.length > 0 && <Notice tone="error"><b>{failed.length} {failed.length === 1 ? 'check needs' : 'checks need'} attention.</b><ul className="mt-1 list-disc pl-5">{failed.slice(0, 8).map((c, i) => <li key={i}>{c.item}: {c.provided} (needs {c.required})</li>)}</ul>{failed.length > 8 && <p>The rest are in the checks table.</p>}</Notice>}
      {det.warnings.length > 0 && <Notice tone="warn"><ul className="list-disc pl-5">{det.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
      <Panel title="Bottom reinforcement" className="pdf-keep"><ZoomFrame><FloorDetailDrawing {...plan} face="bottom" /></ZoomFrame></Panel>
      <Panel title="Top reinforcement" className="pdf-keep"><ZoomFrame><FloorDetailDrawing {...plan} face="top" /></ZoomFrame><FloorNote /></Panel>
      <Panel title="Sections" className="pdf-keep" bodyClass="space-y-4 p-4">
        {cuts.y != null && <FloorSection panels={panels} grids={grids} schedule={det.schedule} dir="x" at={cuts.y} letter="A" />}
        {cuts.x != null && <FloorSection panels={panels} grids={grids} schedule={det.schedule} dir="y" at={cuts.x} letter="B" />}
      </Panel>
      <Panel title="Bending schedule"><BendingSchedule det={{ ...det, element: `${label} slab` }} report={report} /></Panel>
      <Panel title="Checks" bodyClass="overflow-x-auto">
        <table className="w-full text-sm text-[#334155] dark:text-[#cbd5e1]">
          <thead><tr><Th>Check</Th><Th>Clause</Th><Th>Required</Th><Th>Provided</Th><Th>Result</Th></tr></thead>
          <tbody>{grouped(det.checks).map((c, i) => (
            <tr key={i} className="border-t border-[#e2e8f0] dark:border-[#334155]"><td className="px-4 py-2">{c.item}</td><td className="px-4 py-2">{c.ref}</td><td className="px-4 py-2">{c.required}</td><td className="px-4 py-2">{c.provided}</td>
              <td className={`px-4 py-2 font-semibold ${c.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{c.ok ? 'OK' : 'NOT OK'}</td></tr>
          ))}</tbody>
        </table>
      </Panel>
      <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">This places the bars you chose. It does not work out moments or check that the steel is strong enough: design the panels first.</p>
    </div>
  )
}

export default function FloorResult({ run, stale, label, job }) {
  const ref = useRef(null), { det, panels, floor } = run
  const report = reportOf(run, job), failed = det.checks.filter((c) => !c.ok)
  const steel = det.summary.by_diameter.reduce((t, e) => t + e.mass_kg, 0)
  const pdf = () => exportElementToPdf(ref.current, `${job.name} ${label} detailing`, buildCoverHtml({
    element: 'Floor Slab', title: 'Floor Slab Detailing', member: label, project: job.name, report, section: 'Reinforcement drawings and bending schedule',
    facts: [['Slab', `${floor.thickness} mm thick, ${floor.cover} mm cover, ${floor.concrete}, ${floor.steel}`], ['Panels detailed', `${panels.filter((p) => p.bar && !p.void).length}`], ['Bar marks', `${det.schedule.length}`], ['Steel', `${steel.toFixed(0)} kg`], ['Detailing rules', failed.length ? `${failed.length} not met, see the checks` : 'All met (spacing, minimum steel, laps)'], ['Strength', 'Not checked here']],
  }))
  return (
    <div className="space-y-5" data-floor-result>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-[#0F172A] dark:text-white">{label}: {det.schedule.length} bar marks, {steel.toFixed(0)} kg</h2>
        <Btn variant="primary" data-pdf-download data-shortcut="pdf" onClick={pdf} disabled={stale}><FiDownload /> Download PDF</Btn>
      </div>
      {stale && <Notice tone="warn">The panels or settings changed after this was produced. Run the detailing again to update it.</Notice>}
      <div ref={ref}><FloorSheets run={run} label={label} job={job} /></div>
    </div>
  )
}
