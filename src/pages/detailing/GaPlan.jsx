// The uploaded drawing as it looks in the CAD program, with its slab panels on
// top: click a panel to select it, click again to take it out. In "draw" mode,
// drag a rectangle to add a panel that was missed (it snaps to the panel lines).
import React, { memo, useMemo, useRef, useState } from 'react'
import { ZoomTools } from './ZoomFrame'
import usePanZoom from './usePanZoom'
import { isDetailed, lx, ly } from './floorModel'

const CAP = 0.716                     // capital height of the font / font size
const lo = (a) => a.reduce((m, v) => Math.min(m, v), Infinity), hi = (a) => a.reduce((m, v) => Math.max(m, v), -Infinity)

// CAD colours are made for a black screen: pale ones are darkened to read on white
function ink(c) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), y = (0.3 * r + 0.59 * g + 0.11 * b) / 255
  return y > 0.5 ? `rgb(${[r, g, b].map((v) => Math.round((v * 0.42) / y)).join(',')})` : c
}

// drawn once: moving and zooming only change the view
const Sheet = memo(function Sheet({ drawing, small }) {
  const a = drawing?.art
  if (!a) {
    return (
      <g stroke="#64748b" fill="none">
        <path d={(drawing?.lines || []).map(([x, y, u, v]) => `M${Math.round(x)} ${Math.round(-y)}L${Math.round(u)} ${Math.round(-v)}`).join('')} vectorEffect="non-scaling-stroke" />
        {(drawing?.circles || []).map(([x, y, r], i) => <circle key={i} cx={x} cy={-y} r={r} vectorEffect="non-scaling-stroke" />)}
        <g fill="#64748b" stroke="none" fontSize={small} textAnchor="middle" dominantBaseline="central">{(drawing?.texts || []).map(([x, y, t, rot], i) => <text key={i} x={x} y={-y} transform={rot ? `rotate(-90 ${x} ${-y})` : undefined}>{t}</text>)}</g>
      </g>
    )
  }
  return (
    <g data-sheet transform={a.k ? `scale(${a.k})` : undefined} style={{ pointerEvents: 'none' }}>
      {a.paths.map((p, i) => (p.fill
        ? <path key={i} d={p.d} fill={p.c} fillRule="evenodd" />
        : <path key={i} d={p.d} fill="none" stroke={ink(p.c)} strokeWidth={Math.max(0.6, Math.min(1.8, p.w * 2.5))} vectorEffect="non-scaling-stroke" strokeLinecap="round" />))}
      <g style={{ fontFamily: 'Arial, Helvetica, sans-serif', whiteSpace: 'pre' }}>
        {a.texts.map(([x, y, t, deg, cap, w, c], i) => <text key={i} x={x} y={y} fill={ink(c)} fontSize={cap / CAP} textLength={w > 0 && t.length > 1 ? w : undefined} lengthAdjust="spacingAndGlyphs" transform={deg ? `rotate(${-deg} ${x} ${y})` : undefined}>{t}</text>)}
      </g>
    </g>
  )
})

// boxes [x0, y0, x1, y1] (y downwards) round the drawing's own writing
function textBoxes(art) {
  const k = art?.k || 1
  return (art?.texts || []).map(([x, y, t, deg, cap, w]) => {
    const a = (deg * Math.PI) / 180, W = w || cap * 0.9 * t.length, c = [[0, 0.3], [W, 0.3], [W, -1.1], [0, -1.1]].map(([u, v]) => [x + u * Math.cos(a) + v * (v ? cap : 0) * Math.sin(a), y - u * Math.sin(a) + v * cap * Math.cos(a)])
    return { t: t.trim().toUpperCase(), b: [lo(c.map((q) => q[0])) * k, lo(c.map((q) => q[1])) * k, hi(c.map((q) => q[0])) * k, hi(c.map((q) => q[1])) * k] }
  })
}

// our own label goes where the drawing has no writing, as near the middle as it can
function place(p, boxes, max) {
  const w = p.x1 - p.x0, h = p.y1 - p.y0, X = p.x0, Y = -p.y1, over = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
  const mine = boxes.filter((q) => over(q.b, [X, Y, X + w, Y + h])), named = mine.some((q) => q.t === p.name.toUpperCase())
  const rows = [...(named ? [] : [p.name]), p.void ? 'opening' : `${Math.round(w)} × ${Math.round(h)}`, ...(isDetailed(p) ? [`Y${p.bar} @ ${p.short || '?'} / ${p.long || '?'}`] : [])]
  const chars = Math.max(...rows.map((r) => r.length)), edge = Math.min(w, h) * 0.06
  const turned = h > w * 1.4 && w < chars * max * 0.55 + 2 * edge
  let best = null
  for (const f of [1, 0.85, 0.7, 0.55, 0.42]) {
    const s = Math.min(max, (turned ? h : w) / (chars * 0.62), (turned ? w : h) / (rows.length * 1.3)) * f, a = chars * 0.58 * s, b = rows.length * 1.2 * s, W = turned ? b : a, H = turned ? a : b
    for (let i = 0; i <= 8; i += 1) {
      for (let j = 0; j <= 12; j += 1) {
        const x = X + edge + W / 2 + ((w - 2 * edge - W) * i) / 8, y = Y + edge + H / 2 + ((h - 2 * edge - H) * j) / 12
        if (mine.some((q) => over(q.b, [x - W / 2, y - H / 2, x + W / 2, y + H / 2]))) continue
        const far = Math.hypot((x - X - w / 2) / w, (y - Y - h / 2) / h)
        if (!best || far < best.far) best = { x, y, s, far }
      }
    }
    if (best) break
  }
  const s = best?.s || Math.min(max, w / (chars * 0.62), h / (rows.length * 1.3)) * 0.42
  return { rows, named, turned, s, x: best?.x ?? X + w / 2, y: best?.y ?? Y + h - edge - s * rows.length * 0.6 }
}

export default function GaPlan({ drawing, panels, selected, onToggle, drawing_mode: drawMode, onDraw }) {
  const svg = useRef(null), [moved, setMoved] = useState(null), [drag, setDrag] = useState(null)
  const box = useMemo(() => {
    const xs = panels.flatMap((p) => [p.x0, p.x1]), ys = panels.flatMap((p) => [p.y0, p.y1])
    if (!xs.length) (drawing?.circles?.length ? drawing.circles : [[0, 0], [20000, 15000]]).forEach((c) => { xs.push(c[0]); ys.push(c[1]) })
    const b = [lo(xs), lo(ys), hi(xs), hi(ys)], m = 0.17 * Math.max(b[2] - b[0], b[3] - b[1], 1000)
    // grid bubbles just outside the panels stay in view
    const near = (drawing?.circles || []).filter(([x, y]) => x > b[0] - 2.5 * m && x < b[2] + 2.5 * m && y > b[1] - 2.5 * m && y < b[3] + 2.5 * m)
    const c = near.length && near.length < 80 ? near : [], e = c.length ? m / 3 : m, g = 0.02 * (b[2] - b[0])
    const x0 = Math.min(b[0] - e, ...c.map((q) => q[0] - q[2] - g)), y0 = Math.min(b[1] - e, ...c.map((q) => q[1] - q[2] - g)), x1 = Math.max(b[2] + e, ...c.map((q) => q[0] + q[2] + g)), y1 = Math.max(b[3] + e, ...c.map((q) => q[1] + q[2] + g))
    return { x: x0, y: -y1, w: x1 - x0, h: y1 - y0 }
  }, [drawing, panels])
  const view = moved || box, u = box.w / 1000, shrink = Math.max(0.2, Math.min(1, (1.3 * view.w) / box.w))      // our labels give way to the drawing's own text as you zoom in
  const boxes = useMemo(() => textBoxes(drawing?.art), [drawing])
  const labels = useMemo(() => panels.map((p) => place(p, boxes, 15 * u)), [panels, boxes, u])

  const at = (x, y) => {
    const p = svg.current.createSVGPoint(); p.x = x; p.y = y
    const q = p.matrixTransform(svg.current.getScreenCTM().inverse())
    return [q.x, q.y]
  }
  const zoom = (f, x, y) => {
    const r = svg.current.getBoundingClientRect(), [qx, qy] = at(x ?? r.left + r.width / 2, y ?? r.top + r.height / 2)
    setMoved((m) => {
      const v = m || box, g = Math.max(v.w / (box.w * 6), Math.min(v.w / (box.w / 60), f))
      return { x: qx - (qx - v.x) / g, y: qy - (qy - v.y) / g, w: v.w / g, h: v.h / g }
    })
  }
  usePanZoom(svg, {
    zoom,
    pan: (dx, dy) => { const s = svg.current.getScreenCTM().a; setMoved((m) => { const v = m || box; return { ...v, x: v.x - dx / s, y: v.y - dy / s } }) },
    fit: () => setMoved(null),
  }, { drag: !drawMode })

  const snap = (v, keys) => {
    const near = panels.flatMap((p) => keys.map((k) => p[k])).filter((t) => Math.abs(t - v) < 0.014 * view.w).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))
    return near.length ? near[0] : Math.round(v / 5) * 5
  }
  const rectOf = (d) => {
    const x = [snap(d.a[0], ['x0', 'x1']), snap(d.b[0], ['x0', 'x1'])].sort((a, b) => a - b), y = [snap(d.a[1], ['y0', 'y1']), snap(d.b[1], ['y0', 'y1'])].sort((a, b) => a - b)
    return { x0: x[0], x1: x[1], y0: y[0], y1: y[1] }
  }
  const up = (e) => { const [x, y] = at(e.clientX, e.clientY); return [x, -y] }
  const end = () => {
    if (!drag) return
    const r = rectOf(drag); setDrag(null)
    if (r.x1 - r.x0 >= 300 && r.y1 - r.y0 >= 300) onDraw(r)
  }
  const ghost = drag && rectOf(drag)

  return (
    <div>
      <ZoomTools onOut={() => zoom(1 / 1.3)} onIn={() => zoom(1.3)} onFit={() => setMoved(null)} hint="Scroll to zoom. Hold the wheel down, or drag, to move." />
      <div className="h-[65vh] min-h-[320px] overflow-hidden rounded border border-[#e2e8f0] bg-white dark:border-[#334155]">
        <svg ref={svg} data-ga-plan viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} style={{ touchAction: drawMode ? 'none' : 'pan-y' }}
          className={`block h-full w-full select-none ${drawMode ? 'cursor-crosshair' : 'cursor-grab'}`} role="group" aria-label="General arrangement"
          onPointerDown={(e) => { if (drawMode && e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); const p = up(e); setDrag({ a: p, b: p }) } }}
          onPointerMove={(e) => { if (drag) setDrag({ ...drag, b: up(e) }) }} onPointerUp={end} onPointerCancel={() => setDrag(null)}>
          <Sheet drawing={drawing} small={11 * u} />
          {panels.map((p, i) => {
            const on = selected.includes(p.id), w = p.x1 - p.x0, h = p.y1 - p.y0, done = isDetailed(p), l = labels[i]
            const fill = on ? '#2563eb' : p.void ? '#94a3b8' : done ? '#059669' : '#66a4c2'
            return (
              <g key={p.id} data-panel={p.name} role="button" tabIndex={0} aria-pressed={on} aria-label={`${p.name}, ${lx(p)} by ${ly(p)} mm${p.void ? ', void' : done ? `, Y${p.bar}` : ''}`}
                className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[#f59e0b]" style={drawMode ? { pointerEvents: 'none' } : undefined}
                onClick={() => onToggle(p.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(p.id) } }}>
                <rect x={p.x0} y={-p.y1} width={w} height={h} fill={fill} fillOpacity={on ? 0.28 : 0.14} stroke={fill} strokeWidth={on ? 2.5 : 1} vectorEffect="non-scaling-stroke" />
                <g transform={`translate(${l.x} ${l.y}) scale(${shrink})${l.turned ? ' rotate(-90)' : ''}`} textAnchor="middle" fill={on ? '#1e40af' : '#0A2F44'} stroke="#ffffff" strokeWidth={l.s * 0.22} paintOrder="stroke" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
                  {l.rows.map((t, n) => <text key={n} x={0} y={(n - (l.rows.length - 1) / 2) * 1.2 * l.s + 0.35 * l.s} fontSize={l.s * (n || l.named ? 0.9 : 1)} fontWeight={n === 0 && !l.named ? 700 : 500}>{t}</text>)}
                </g>
              </g>
            )
          })}
          {ghost && <rect x={ghost.x0} y={-ghost.y1} width={ghost.x1 - ghost.x0} height={ghost.y1 - ghost.y0} fill="#f59e0b" fillOpacity="0.25" stroke="#d97706" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
        </svg>
      </div>
    </div>
  )
}
