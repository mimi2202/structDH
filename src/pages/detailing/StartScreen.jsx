// Shown until a building has a drawing: drop the plans here, with a picture of
// what comes out.
import React, { useRef, useState } from 'react'
import { FiUploadCloud } from 'react-icons/fi'
import Dropdown from '../../components/Dropdown'
import { LABELS } from './floorModel'

const GRID = {
  backgroundColor: '#0A2F44',
  backgroundImage: 'linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
  backgroundSize: '64px 64px, 64px 64px, 16px 16px, 16px 16px',
}
const SAMPLES = ['sample-ground-floor.dxf', 'sample-first-floor.dxf']
const BOX = 'w-full rounded border border-white/25 bg-white/10 px-3 py-2 text-sm text-white placeholder:text-white/45 focus:border-[#66a4c2] focus:outline-none'
const LABEL = 'mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-white/70'

// a small plan: one panel chosen, its bars laid and called out
function Picture() {
  const t = { fontFamily: 'ui-monospace, monospace', fontSize: 9, fill: '#ffffff' }
  const range = (x1, y1, x2, y2) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7cc4e6" strokeWidth="1" markerStart="url(#dt-a)" markerEnd="url(#dt-a)" />
  return (
    <svg viewBox="0 0 420 300" className="w-full max-w-[460px]" aria-hidden>
      <defs><marker id="dt-a" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L7 4L1 7" fill="none" stroke="#7cc4e6" /></marker></defs>
      {[70, 210, 300, 380].map((x, i) => <g key={x}><line x1={x} y1="26" x2={x} y2="282" stroke="#fff" strokeOpacity=".28" strokeDasharray="10 4 2 4" /><circle cx={x} cy="15" r="10" fill="none" stroke="#fff" strokeOpacity=".6" /><text x={x} y="18.5" textAnchor="middle" {...t}>{i + 1}</text></g>)}
      {[60, 180, 262].map((y, i) => <g key={y}><line x1="36" y1={y} x2="400" y2={y} stroke="#fff" strokeOpacity=".28" strokeDasharray="10 4 2 4" /><circle cx="24" cy={y} r="10" fill="none" stroke="#fff" strokeOpacity=".6" /><text x="24" y={y + 3.5} textAnchor="middle" {...t}>{'ABC'[i]}</text></g>)}
      <rect x="64" y="54" width="322" height="214" fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="1.4" />
      {[[76, 66, 128, 108], [216, 66, 78, 108], [306, 66, 74, 108], [76, 186, 128, 70], [306, 186, 74, 70]].map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={i ? 'none' : '#66a4c2'} fillOpacity=".3" stroke={i ? '#fff' : '#9fd3ec'} strokeOpacity={i ? 0.55 : 1} strokeDasharray={i ? '5 3' : undefined} />)}
      <path d="M216 186H294V256H216ZM216 186L294 256M294 186L216 256" fill="none" stroke="#fff" strokeOpacity=".45" />
      {[[70, 60], [210, 60], [300, 60], [380, 60], [70, 180], [210, 180], [300, 180], [380, 180], [70, 262], [210, 262], [300, 262], [380, 262]].map(([x, y]) => <rect key={`${x}${y}`} x={x - 5} y={y - 5} width="10" height="10" fill="#fff" />)}
      <path d="M72 130H208M72 130V136H98" fill="none" stroke="#ff8f8f" strokeWidth="1.8" />
      <path d="M150 62V178M150 62H156V86" fill="none" stroke="#ff8f8f" strokeWidth="1.8" />
      <path d="M172 112H246" stroke="#ff8f8f" strokeWidth="1.6" strokeDasharray="6 3" />
      {range(110, 70, 110, 170)}{range(80, 98, 200, 98)}
      <circle cx="110" cy="130" r="2.6" fill="#fff" /><circle cx="150" cy="98" r="2.6" fill="#fff" />
      <text x="106" y="166" transform="rotate(-90 106 166)" {...t}>15Y12-02</text><text x="82" y="94" {...t}>16Y12-01-200B</text>
    </svg>
  )
}

export default function StartScreen({ busy, error, onFiles, children, first = true, label }) {
  const input = useRef(null), [over, setOver] = useState(false), [name, setName] = useState(''), [level, setLevel] = useState(null)
  const give = (files) => { if (files?.length && !busy) onFiles([...files], { name: name.trim(), level: first ? level : label }) }
  const sample = async () => {
    const files = await Promise.all(SAMPLES.slice(0, first ? 2 : 1).map(async (f) => new File([await (await fetch(`/samples/${f}`)).blob()], f)))
    onFiles(files, { name: name.trim() || 'Sample house', level: first ? 'Ground floor' : label })
  }
  return (
    <section style={GRID} data-start-screen onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) }} onDrop={(e) => { e.preventDefault(); setOver(false); give(e.dataTransfer.files) }}
      className={`relative overflow-hidden rounded-xl p-6 text-white sm:p-10 ${over ? 'ring-4 ring-[#66a4c2]' : ''}`}>
      <input ref={input} type="file" multiple={first} accept=".dxf,.pdf,.dwg" className="hidden" data-ga-file onChange={(e) => { give(e.target.files); e.target.value = '' }} />
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <div>
          <h2 className="text-2xl font-semibold leading-tight sm:text-3xl">{first ? 'Turn floor plans into bar schedules' : `Add the plan for ${label}`}</h2>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-white/80">{first
            ? 'Upload the general arrangement of one floor, or of every floor at once. Click the panels, choose the bars, and get the reinforcement drawings and the bending schedule.'
            : 'Upload its general arrangement, or start from a floor with the same layout.'}</p>
          {first && (
            <div className="mt-6 grid max-w-lg gap-3 sm:grid-cols-2">
              <div><label className={LABEL} htmlFor="dt-name">Building name</label><input id="dt-name" className={BOX} value={name} maxLength={80} placeholder="e.g. Riverside House" onChange={(e) => setName(e.target.value)} /></div>
              <div><span className={LABEL}>This floor is the</span><Dropdown value={level || 'Ground floor'} options={LABELS} onChange={setLevel} /></div>
            </div>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" disabled={!!busy} onClick={() => input.current.click()} className="inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-sm font-semibold text-[#0A2F44] hover:bg-[#e6f1f7] disabled:opacity-60"><FiUploadCloud />{busy || (first ? 'Choose files' : 'Choose a file')}</button>
            <button type="button" disabled={!!busy} onClick={sample} className="rounded-md border border-white/40 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10 disabled:opacity-60">Try a sample plan</button>
          </div>
          <p className="mt-4 max-w-lg text-xs leading-relaxed text-white/65">Or drop files anywhere here. DXF, or PDF exported from a CAD program, up to 20 MB each. Save a DWG as DXF first. Scans and photos cannot be read yet.</p>
          {error && <p role="alert" className="mt-4 max-w-lg rounded border border-red-300/60 bg-red-950/50 px-3 py-2 text-sm text-red-100">{error}</p>}
          {children}
        </div>
        <div className="hidden justify-center lg:flex"><Picture /></div>
      </div>
    </section>
  )
}
