// The Co-designer's character: a small instrument-like head that hovers,
// blinks and, while a reply is being prepared, scans with its eyes while a
// gyroscope ring spins faster. Pure SVG + CSS (CoDesignerBot.css); motion is
// switched off under prefers-reduced-motion.
//   state: 'idle' | 'thinking'
//   still: no hover / orbit (small avatars in a long thread)
import React, { useId } from 'react'
import './CoDesignerBot.css'

// The ring: ellipse rx 50, ry 15 about (60, 60), tilted -14 deg. Starts at the
// right end of the major axis and runs clockwise, so the first half is the
// front (lower) arc.
const RING = 'M 108.51 47.9 A 50 15 -14 1 1 11.49 72.1 A 50 15 -14 1 1 108.51 47.9'

export default function CoDesignerBot({ size = 40, state = 'idle', still = false, className = '', title }) {
  const raw = useId().replace(/:/g, '')
  const id = (n) => `${raw}-${n}`
  const label = title || (state === 'thinking' ? 'Co-designer is working' : 'Co-designer')
  return (
    <span className={`cdb cdb-${state} ${still ? 'cdb-still' : ''} ${className}`} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={id('shell')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2c6d8f" />
            <stop offset="0.55" stopColor="#0A2F44" />
            <stop offset="1" stopColor="#061c29" />
          </linearGradient>
          <linearGradient id={id('visor')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#04121b" />
            <stop offset="1" stopColor="#0b2433" />
          </linearGradient>
          <radialGradient id={id('glow')} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#8fd0ea" stopOpacity="0.55" />
            <stop offset="1" stopColor="#8fd0ea" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={id('shine')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.35" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>

        <ellipse className="cdb-shadow" cx="60" cy="110" rx="24" ry="4" />

        <g className="cdb-float">
          <circle className="cdb-aura" cx="60" cy="58" r="50" fill={`url(#${id('glow')})`} />

          {/* gyroscope ring behind the head */}
          <g className="cdb-orbit-back">
            <ellipse cx="60" cy="60" rx="50" ry="15" className="cdb-ring" transform="rotate(-14 60 60)" />
          </g>

          {/* antenna */}
          <line x1="60" y1="26" x2="60" y2="16" className="cdb-stem" />
          <circle cx="60" cy="13" r="4.2" className="cdb-tip" />

          {/* side modules */}
          <rect x="22" y="50" width="8" height="18" rx="3" className="cdb-ear" />
          <rect x="90" y="50" width="8" height="18" rx="3" className="cdb-ear" />

          {/* head */}
          <rect x="28" y="26" width="64" height="62" rx="22" fill={`url(#${id('shell')})`} />
          <rect x="31" y="28" width="58" height="22" rx="16" fill={`url(#${id('shine')})`} />
          <rect x="28" y="26" width="64" height="62" rx="22" className="cdb-edge" />

          {/* visor */}
          <rect x="36" y="44" width="48" height="26" rx="13" fill={`url(#${id('visor')})`} />
          <g className="cdb-eyes">
            <g className="cdb-blink">
              <rect x="46" y="51" width="9" height="12" rx="4.5" className="cdb-eye" />
              <rect x="65" y="51" width="9" height="12" rx="4.5" className="cdb-eye" />
            </g>
          </g>
          <rect x="52" y="77" width="16" height="2.6" rx="1.3" className="cdb-mouth" />

          {/* ring in front of the head, with a travelling node */}
          <g className="cdb-orbit-front">
            <path d="M 11.6 72.1 A 50 15 -14 0 0 108.4 47.9" className="cdb-ring cdb-ring-front" />
          </g>
          {/* travels the ring: front half in view, back half hidden behind the head */}
          <circle cx="0" cy="0" r="3.2" className="cdb-node" style={{ offsetPath: `path('${RING}')` }} />
        </g>
      </svg>
    </span>
  )
}
