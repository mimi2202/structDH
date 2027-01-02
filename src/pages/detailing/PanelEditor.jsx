// Bars for the selected panels, and (one panel selected) its name, size, beams
// and edges, for correcting what was read from the drawing.
import React, { useState } from 'react'
import { FiTrash2 } from 'react-icons/fi'
import Dropdown from '../../components/Dropdown'
import { Btn, Field, Notice, TextInput } from '../org/orgUi'
import { BARS, SIDES, lx, ly } from './floorModel'

const same = (ps, k) => (ps.every((p) => p[k] === ps[0][k]) ? ps[0][k] : null)
const SIDE = { left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom' }

// a number that is only taken when you leave the box or press Enter
function NumBox({ value, onCommit, min, max, ...rest }) {
  const [v, setV] = useState(null)
  const done = () => { const n = Number(v); if (v !== null && v !== '' && n >= min && n <= max && n !== value) onCommit(n); setV(null) }
  return <TextInput mono type="number" value={v ?? value} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done() }} {...rest} />
}

export default function PanelEditor({ chosen, onSet, onSize, onRescale, onDelete }) {
  const slabs = chosen.filter((p) => !p.void), one = chosen.length === 1 ? chosen[0] : null
  const [truth, setTruth] = useState('')
  if (!chosen.length) return <p className="text-sm text-[#64748b] dark:text-[#94a3b8]">Click a panel on the plan to select it. Click more to add them, or press Select all.</p>
  const bar = slabs.length ? same(slabs, 'bar') : null, short = slabs.length ? same(slabs, 'short') : '', long = slabs.length ? same(slabs, 'long') : ''
  return (
    <div className="space-y-4">
      <div className="text-sm font-semibold text-[#0F172A] dark:text-white">{chosen.length <= 4 ? chosen.map((p) => p.name).join(', ') : `${chosen.length} panels selected`}
        {one && !one.void && <span className="ml-2 font-mono text-xs font-normal text-[#64748b] dark:text-[#94a3b8]">lx {lx(one)} · ly {ly(one)} mm</span>}</div>

      {slabs.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
          <Field label="Bar size"><Dropdown value={bar ?? ''} placeholder={slabs.some((p) => p.bar) ? 'Mixed' : 'Choose'} options={BARS.map((b) => ({ value: b, label: `Y${b}` }))} onChange={(v) => onSet({ bar: Number(v) })} /></Field>
          <Field label="Short span spacing"><TextInput mono type="number" min="50" max="400" step="25" placeholder={short === null ? 'Mixed' : 'mm'} value={short ?? ''} onChange={(e) => onSet({ short: e.target.value })} /></Field>
          <Field label="Long span spacing"><TextInput mono type="number" min="50" max="400" step="25" placeholder={long === null ? 'Mixed' : 'mm'} value={long ?? ''} onChange={(e) => onSet({ long: e.target.value })} /></Field>
        </div>
      )}
      {slabs.some((p) => lx(p) === ly(p)) && <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">{one ? 'This panel is' : 'Some of these panels are'} square: the short span spacing is used for the bars going across, the long span spacing for the bars going down.</p>}
      {slabs.some((p) => p.bar) && <Btn size="sm" variant="ghost" onClick={() => onSet({ bar: null, short: '', long: '' })}>Clear the bars</Btn>}

      {one && (
        <div className="space-y-3 border-t border-[#e2e8f0] pt-4 dark:border-[#334155]">
          {!one.void && one.rect != null && one.rect < 0.9 && <Notice tone="warn">This panel is not a plain rectangle on the drawing. It is detailed as the rectangle shown.</Notice>}
          <Field label="Panel name"><TextInput value={one.name} maxLength={40} onChange={(e) => onSet({ name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Across (mm)"><NumBox value={Math.round(one.x1 - one.x0)} min={300} max={30000} onCommit={(n) => onSize('x', n)} /></Field>
            <Field label="Down (mm)"><NumBox value={Math.round(one.y1 - one.y0)} min={300} max={30000} onCommit={(n) => onSize('y', n)} /></Field>
          </div>
          <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">Centre to centre of the beams. Changing one moves that beam line, so the panel next to it changes too.</p>
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569] dark:text-[#94a3b8]">Beam widths (mm, 0 = free edge)</div>
            <div className="grid grid-cols-4 gap-2">
              {SIDES.map((s) => <Field key={s} label={SIDE[s]}><NumBox className="!px-2" value={one.bw[s]} min={0} max={1500} onCommit={(n) => onSet({ bw: { ...one.bw, [s]: n } })} /></Field>)}
            </div>
          </div>
          {!one.void && (
            <Field label="Cantilever" hint="Automatic: a panel with a free edge opposite its support.">
              <Dropdown value={one.cantilever} options={[{ value: 'auto', label: 'Automatic' }, { value: 'none', label: 'Not a cantilever' }, ...SIDES.map((s) => ({ value: s, label: `Free end at the ${s}` }))]} onChange={(v) => onSet({ cantilever: v })} />
            </Field>
          )}
          <label className="flex items-center gap-2 text-sm text-[#334155] dark:text-[#cbd5e1]"><input type="checkbox" checked={one.void} onChange={(e) => onSet({ void: e.target.checked })} /> This is an opening (no slab)</label>
          <Field label="Whole drawing at the wrong scale?" hint={`Type the true "across" size of ${one.name}; everything is rescaled to match.`}>
            <div className="flex gap-2"><TextInput mono type="number" aria-label="True size across" placeholder="mm" value={truth} onChange={(e) => setTruth(e.target.value)} />
              <Btn disabled={!(Number(truth) >= 300 && Number(truth) <= 30000)} onClick={() => { onRescale(Number(truth) / (one.x1 - one.x0)); setTruth('') }}>Rescale</Btn></div>
          </Field>
        </div>
      )}
      <Btn size="sm" variant="dangerOutline" onClick={onDelete}><FiTrash2 /> Delete {chosen.length > 1 ? `${chosen.length} panels` : 'panel'}</Btn>
    </div>
  )
}
