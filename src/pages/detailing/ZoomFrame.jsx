// A result drawing that can be zoomed and moved on screen (the PDF always prints
// it whole, at full width).
import React, { useRef, useState } from 'react'
import { FiMaximize, FiZoomIn, FiZoomOut } from 'react-icons/fi'
import usePanZoom from './usePanZoom'

const TOOL = 'rounded border border-[#cbd5e1] bg-white p-1.5 text-[#334155] hover:bg-[#f1f5f9] dark:border-[#475569] dark:bg-[#1f2937] dark:text-[#cbd5e1] dark:hover:bg-[#334155]'

export function ZoomTools({ onOut, onIn, onFit, hint }) {
  return (
    <div className="cb-no-print mb-2 flex items-center justify-end gap-1 print:hidden">
      {hint && <span className="mr-auto hidden text-xs text-[#64748b] sm:block dark:text-[#94a3b8]">{hint}</span>}
      <button type="button" className={TOOL} aria-label="Zoom out" title="Zoom out" onClick={onOut}><FiZoomOut /></button>
      <button type="button" className={TOOL} aria-label="Zoom in" title="Zoom in" onClick={onIn}><FiZoomIn /></button>
      <button type="button" className={TOOL} aria-label="Fit" title="Fit" onClick={onFit}><FiMaximize /></button>
    </div>
  )
}

const HOME = { x: 0, y: 0, z: 1 }
export default function ZoomFrame({ children }) {
  const frame = useRef(null), [v, setV] = useState(HOME)
  const zoom = (f, cx, cy) => {
    const r = frame.current.getBoundingClientRect(), x = (cx ?? r.left + r.width / 2) - r.left, y = (cy ?? r.top + r.height / 2) - r.top
    setV((o) => { const z = Math.max(0.3, Math.min(12, o.z * f)), g = z / o.z; return { x: x - (x - o.x) * g, y: y - (y - o.y) * g, z } })
  }
  usePanZoom(frame, { zoom, pan: (dx, dy) => setV((o) => ({ ...o, x: o.x + dx, y: o.y + dy })), fit: () => setV(HOME) }, { wheel: 'click' })
  return (
    <div>
      <ZoomTools onOut={() => zoom(1 / 1.3)} onIn={() => zoom(1.3)} onFit={() => setV(HOME)} hint="Click the drawing, then scroll to zoom. Hold the wheel down, or drag, to move." />
      <div ref={frame} data-zoom-frame className="cursor-grab select-none overflow-hidden print:overflow-visible" style={{ touchAction: 'pan-y' }}>
        <div className="origin-top-left [transform:var(--t)] print:![transform:none]" style={{ '--t': `translate(${v.x}px, ${v.y}px) scale(${v.z})` }}>{children}</div>
      </div>
    </div>
  )
}
