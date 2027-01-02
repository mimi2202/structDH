// One floor of the building: its plan with clickable panels, the bars given to
// them, and the detailing produced from it.
import React, { useRef, useState } from 'react'
import { FiPlay, FiPlusSquare } from 'react-icons/fi'
import Dropdown from '../../components/Dropdown'
import ResetButton from '../../components/ui/ResetButton'
import { Btn, Field, Notice, Panel, TextInput } from '../org/orgUi'
import { detailingAPI } from '../../services/api'
import { COMMON_CONCRETE, COMMON_STEEL } from '../../utils/appSettings'
import GaPlan from './GaPlan'
import PanelEditor from './PanelEditor'
import FloorResult from './FloorResult'
import { BARS, SIDES, floorKey, isDetailed, isFoundation, missing, payload, resize, scaleAll } from './floorModel'
import { readFloor } from './readFloor'

const SUB = 'text-[#64748b] dark:text-[#94a3b8]'
const next = (v, old) => (typeof v === 'function' ? v(old) : v)

// onChange(fn): fn gets this floor as it is now and returns it changed (also
// after the user has moved to another tab while a file was being read)
export default function FloorWorkspace({ data, job, onChange }) {
  const { floor, ga, panels, run, file, label } = data
  const setFloor = (v) => onChange((f) => ({ ...f, floor: next(v, f.floor) }))
  const setGa = (v) => onChange((f) => ({ ...f, ga: next(v, f.ga) }))
  const setPanels = (v) => onChange((f) => ({ ...f, panels: next(v, f.panels) }))
  const [selected, setSelected] = useState([])
  const [drawMode, setDrawMode] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const input = useRef(null), result = useRef(null)

  const read = async (f, layers = null, page = null) => {
    if (!f) return
    setBusy('read'); setError('')
    try {
      const got = await readFloor(f, layers, page)
      onChange((d) => ({ ...d, ...got, floor: { ...d.floor, ...got.floor } })); setSelected([])
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const key = floorKey(data)
  const gap = missing(floor, panels)
  const detail = async () => {
    setBusy('run'); setError('')
    try {
      const det = await detailingAPI.detailFloor(payload(floor, panels))
      const now = new Date()
      onChange((d) => ({ ...d, run: { det, panels, floor, grids: ga.grids, columns: ga.columns, key, id: `DET-${now.toISOString().slice(0, 19).replace(/\D/g, '')}`, when: now.toLocaleString(undefined, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) } }))
      setTimeout(() => result.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const chosen = panels.filter((p) => selected.includes(p.id))
  const set = (v) => setPanels((ps) => ps.map((p) => (selected.includes(p.id) ? { ...p, ...v } : p)))
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const add = (r) => {
    let n = panels.length + 1
    while (panels.some((p) => p.name.toUpperCase() === `PANEL ${n}`)) n += 1
    const id = `new-${Date.now()}`, b = Number(floor.beamWidth) || 230
    setPanels([...panels, { id, name: `PANEL ${n}`, ...r, bw: Object.fromEntries(SIDES.map((s) => [s, b])), void: false, cantilever: 'auto', bar: null, short: '', long: '' }])
    setSelected([id]); setDrawMode(false)
  }
  const rescale = (f) => {
    setPanels((ps) => scaleAll(ps, f))
    setGa((g) => ({
      ...g,
      drawing: g.drawing && {
        ...g.drawing, circles: g.drawing.circles.map(([x, y, r, ...c]) => [x * f, y * f, r * f, ...c]),
        ...(g.drawing.art ? { art: { ...g.drawing.art, k: (g.drawing.art.k || 1) * f } }
          : { lines: g.drawing.lines.map((l) => [l[0] * f, l[1] * f, l[2] * f, l[3] * f, ...l.slice(4)]), texts: g.drawing.texts.map(([x, y, ...c]) => [x * f, y * f, ...c]) }),
      },
      grids: { x: g.grids.x.map((q) => ({ ...q, at: q.at * f })), y: g.grids.y.map((q) => ({ ...q, at: q.at * f })) }, columns: g.columns.map((c) => c.map((v) => v * f)),
    }))
  }
  const reset = () => { onChange((d) => ({ ...d, ga: null, file: null, panels: [], run: null })); setError('') }
  const fl = (k) => (e) => setFloor({ ...floor, [k]: e?.target ? e.target.value : e })
  const slabs = panels.filter((p) => !p.void)

  return (
    <div className="space-y-5">
      <input ref={input} type="file" accept=".dxf,.pdf,.dwg" className="hidden" data-ga-replace onChange={(e) => { read(e.target.files[0]); e.target.value = '' }} />
      {error && <Notice tone="error">{error}</Notice>}
      {isFoundation(label) && <Notice tone="warn"><b>For a slab that hangs between ground beams.</b> A raft carries the soil pressure upwards, so its main steel belongs on the opposite faces: do not use this for a raft. Pad and combined footings are designed and detailed under Quick Design.</Notice>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title={`${label} · ${ga.file}`} actions={(
          <>
            <Btn size="sm" onClick={() => setSelected(selected.length === slabs.length ? [] : slabs.map((p) => p.id))}>{slabs.length && selected.length === slabs.length ? 'Clear selection' : 'Select all'}</Btn>
            <Btn size="sm" variant={drawMode ? 'primary' : 'secondary'} aria-pressed={drawMode} onClick={() => setDrawMode(!drawMode)}><FiPlusSquare /> Add panel</Btn>
            <Btn size="sm" disabled={!!busy} onClick={() => input.current.click()}>{busy === 'read' ? 'Reading…' : 'Replace file'}</Btn>
            <ResetButton variant="top" onReset={reset} what="this floor" title={`Clear ${label}?`} message="Its drawing, bars and results are removed. The other floors stay." confirmLabel="Clear">Clear floor</ResetButton>
          </>
        )}>
          {drawMode && <Notice className="mb-3">Drag a rectangle from beam centre to beam centre. It snaps to the nearest panel lines.</Notice>}
          {ga.pages?.length > 1 && (
            <div className="mb-3 flex flex-wrap items-center gap-3" data-ga-page>
              <span className={`text-xs ${SUB}`}>{file ? `This PDF has ${ga.pages.length} pages. Plan shown:` : `Page ${ga.page + 1} of ${ga.pages.length}. Upload the file again to read another page.`}</span>
              {file && <div className="min-w-[16rem] max-w-md flex-1"><Dropdown value={ga.page} disabled={!!busy} options={ga.pages.map((p) => ({ value: p.n, label: `${p.n + 1}. ${p.title || 'Untitled page'}` }))} onChange={(n) => Number(n) !== ga.page && read(file, null, Number(n))} /></div>}
            </div>
          )}
          {ga.warnings?.length > 0 && <Notice tone="warn" className="mb-3">{ga.warnings.join(' ')}</Notice>}
          {ga.drawing?.scale_from && <p className={`mb-3 text-xs ${SUB}`}>Scale read from: {ga.drawing.scale_from}. Check one or two panel sizes against the drawing before you go on.</p>}
          <GaPlan drawing={ga.drawing} panels={panels} selected={selected} onToggle={toggle} drawing_mode={drawMode} onDraw={add} />
          <div className={`mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs ${SUB}`}>
            {[['#66a4c2', 'Slab panel'], ['#059669', 'Bars given'], ['#2563eb', 'Selected'], ['#94a3b8', 'Opening']].map(([c, t]) => <span key={t} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border" style={{ background: `${c}55`, borderColor: c }} />{t}</span>)}
          </div>
        </Panel>
        {/* beside the plan this column scrolls by itself, so choosing a panel never changes the height of the page */}
        <div className="relative xl:min-h-[420px]"><div className="space-y-5 xl:absolute xl:inset-0 xl:overflow-y-auto" data-panel-column>
          <Panel title="Selected panels"><PanelEditor key={selected.join()} chosen={chosen} onSet={set} onSize={(axis, n) => setPanels((ps) => resize(ps, chosen[0].id, axis, n))} onRescale={rescale} onDelete={() => { setPanels(panels.filter((p) => !selected.includes(p.id))); setSelected([]) }} /></Panel>
          <Panel title="Whole floor">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Slab thickness"><TextInput mono type="number" value={floor.thickness} onChange={fl('thickness')} /></Field>
              <Field label="Cover"><TextInput mono type="number" value={floor.cover} onChange={fl('cover')} /></Field>
              <Field label="Concrete"><Dropdown value={floor.concrete} options={COMMON_CONCRETE} onChange={fl('concrete')} /></Field>
              <Field label="Steel"><Dropdown value={floor.steel} options={COMMON_STEEL} onChange={fl('steel')} /></Field>
              <Field label="Distribution bar"><Dropdown value={floor.distBar} options={BARS.map((b) => ({ value: b, label: `Y${b}` }))} onChange={(v) => setFloor({ ...floor, distBar: Number(v) })} /></Field>
              <Field label="Spacing"><TextInput mono type="number" value={floor.distSpacing} onChange={fl('distSpacing')} /></Field>
              <div className="col-span-2 flex items-end gap-2">
                <div className="flex-1"><Field label="Beam width"><TextInput mono type="number" value={floor.beamWidth} onChange={fl('beamWidth')} /></Field></div>
                <Btn disabled={!(Number(floor.beamWidth) >= 75)} onClick={() => setPanels((ps) => ps.map((p) => ({ ...p, bw: Object.fromEntries(SIDES.map((s) => [s, p.bw[s] ? Number(floor.beamWidth) : 0])) })))}>Use on all</Btn>
              </div>
            </div>
          </Panel>
          {ga.layers?.length > 1 && (
            <details className="rounded-md border border-[#e2e8f0] bg-white p-4 text-sm dark:border-[#334155] dark:bg-[#1f2937]">
              <summary className="cursor-pointer font-medium text-[#0F172A] dark:text-white">Panels read wrongly? Choose the layers</summary>
              <p className={`my-2 text-xs ${SUB}`}>Tick only the layers (or colours, for a PDF) that show beams and slab edges. Reading again replaces the panels above.{!file && ' Upload the file again to use this.'}</p>
              <div className="max-h-52 space-y-1 overflow-y-auto">
                {ga.layers.map((l) => <label key={l.name} className="flex items-center gap-2 text-[#334155] dark:text-[#cbd5e1]"><input type="checkbox" checked={l.use} onChange={(e) => setGa({ ...ga, layers: ga.layers.map((q) => (q.name === l.name ? { ...q, use: e.target.checked } : q)) })} />
                  {/^#[0-9a-f]{6}$/i.test(l.name) && <span className="h-3 w-3 rounded-sm border border-[#94a3b8]" style={{ background: l.name }} />}<span className="truncate">{l.name}</span><span className={`ml-auto text-xs ${SUB}`}>{l.lines} lines</span></label>)}
              </div>
              <Btn size="sm" className="mt-3" disabled={!file || !!busy || !ga.layers.some((l) => l.use)} onClick={() => read(file, ga.layers.filter((l) => l.use).map((l) => l.name), ga.page)}>Read again</Btn>
            </details>
          )}
        </div></div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 rounded-md border border-[#e2e8f0] bg-white px-4 py-3 dark:border-[#334155] dark:bg-[#1f2937]">
        <span className={`mr-auto text-sm ${SUB}`}>{gap || `${panels.filter(isDetailed).length} of ${slabs.length} panels have bars.`}</span>
        <Btn variant="primary" data-shortcut="run" disabled={!!busy || !!gap} onClick={detail}><FiPlay /> {busy === 'run' ? 'Detailing…' : 'Run detailing'}</Btn>
      </div>
      <div ref={result} className="scroll-mt-4">{run && <FloorResult run={run} stale={run.key !== key} label={label} job={job} />}</div>
    </div>
  )
}
