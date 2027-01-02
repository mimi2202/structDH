// Every detailed floor of a building in one PDF (drawn off screen, then printed).
import React, { useEffect, useRef } from 'react'
import { FloorSheets } from './FloorResult'
import { buildCoverHtml } from '../../utils/reportCover'
import { exportElementToPdf } from '../../utils/exportPdf'
import { reportOf } from './floorReport'
import { steelOf } from './floorModel'

export default function BuildingPdf({ job, floors, onDone }) {
  const ref = useRef(null), done = useRef(onDone), once = useRef(false)
  useEffect(() => {
    if (once.current) return
    once.current = true
    const report = reportOf(floors[0].run, job)
    exportElementToPdf(ref.current, `${job.name} detailing`, buildCoverHtml({
      element: 'Floor slabs', title: 'Floor Slab Detailing', member: job.name, report, section: 'Reinforcement drawings and bending schedules',
      facts: [...floors.map((f) => [f.label, `${f.run.det.schedule.length} bar marks, ${steelOf(f).toFixed(0)} kg`]), ['Total steel', `${floors.reduce((t, f) => t + steelOf(f), 0).toFixed(0)} kg`], ['Strength', 'Not checked here']],
    })).finally(() => done.current())
  }, [job, floors])
  return (
    <div ref={ref} aria-hidden className="pointer-events-none fixed -left-[12000px] top-0 w-[1280px]">
      {floors.map((f) => <div key={f.id} className="pdf-part"><h2 className="mb-3 text-xl font-bold text-[#0F172A]">{f.label}</h2><FloorSheets run={f.run} label={f.label} job={job} /></div>)}
    </div>
  )
}
