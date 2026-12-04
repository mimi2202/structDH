// First-run guided tour of the dashboard (AccountLayout). Shown once per
// account on the dashboard (`tour_done_at` on the account profile, so not again
// in another browser); Skip ends it at any step. Replay: navigate to
// /dashboard with router state { tour: true } (account menu, Help page).
// Each step spotlights an element tagged data-tour="..."; when it is not on
// screen (phone: the sidebar is a drawer) the step is a centred card instead.
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { FiArrowLeft, FiArrowRight, FiX } from 'react-icons/fi'
import { useAuth } from '../../contexts/AuthContext'

const STEPS = [
  { title: 'Welcome to Sphere Design Hub', text: 'A quick look around: where to design, where your projects and reports live, and how to work with your team. It takes about a minute, and you can skip it at any time.' },
  { target: '/quick-design', title: 'Quick Design', text: 'Design one element straight away: slab, beam, column, pad or combined footing, staircase. Each gives a full Eurocode 2 calculation report, drawings and a bar schedule.' },
  { target: '/workspace/personal/projects/new', title: 'New Project', text: 'For a building, start a project. Its design hub keeps every element you design for it together, and you can share it with your team.' },
  { target: '/workspace/all/projects', title: 'Projects', text: 'All your projects, personal and in your organisations. Open one to design in it, see its designs, or talk about them in its Discussion.' },
  { target: '/organisations', title: 'Organization', text: 'Set up your company or team, invite colleagues and give each a role: Owner, Admin, Editor or Member.' },
  { target: '/reports', title: 'Reports', text: 'Every saved design in one register. Mark calculations as checked and issued, and print a calculation package as PDF.' },
  { target: '/co-designer', title: 'Co-designer', text: 'Describe a member in plain words and the Co-designer runs the design for you, or answers your Eurocode questions.' },
  { target: '/community', title: 'Community', text: 'Ask other engineers, share a design for comment, and connect with people near you.' },
  { target: '/saved-designs', title: 'Saved Designs', text: 'Every design you have saved, wherever it lives. Open one to see its full report again.' },
  { target: 'bell', title: 'Notifications', text: 'Invitations to organisations, connection requests and new messages in your project discussions show up here.' },
  { target: 'account', title: 'Your account', text: 'Your profile, security (password and two-step verification) and settings, such as the name printed on your reports.' },
  { target: '/help', title: 'Help', text: 'How each element is checked, what is simplified, and how to use every input. You can take this tour again from here.' },
]

const PAD = 6
const CARD_W = 340

export default function AppTour() {
  const { user, updateProfile } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [step, setStep] = useState(-1)        // -1 = not running
  const [rect, setRect] = useState(null)

  // start: first visit to the dashboard, or asked for (router state)
  useEffect(() => {
    // wait for the account (server facts + saved profile) so "already done" is known
    if (!user?.account || location.pathname !== '/dashboard') return
    if (location.state?.tour) {
      setStep(0)
      navigate(location.pathname, { replace: true, state: null })   // a reload does not restart it
    } else if (!user.tour_done_at && step < 0) {
      const t = setTimeout(() => setStep(0), 600)   // let the dashboard settle first
      return () => clearTimeout(t)
    }
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start conditions only
  }, [user?.id, !!user?.account, user?.tour_done_at, location.pathname, location.state])

  const finish = useCallback(() => {
    setStep(-1)
    if (!user?.tour_done_at) updateProfile({ tour_done_at: new Date().toISOString() })
  }, [user?.tour_done_at, updateProfile])

  const s = step >= 0 ? STEPS[step] : null

  // the spotlight follows its element (scroll, resize, sidebar collapse)
  useLayoutEffect(() => {
    if (!s) return undefined
    const measure = () => {
      const el = s.target && document.querySelector(`[data-tour="${s.target}"]`)
      const r = el?.getBoundingClientRect()
      setRect(r && r.width > 0 && r.height > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null)
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    const t = setInterval(measure, 400)
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); clearInterval(t) }
  }, [s])

  useEffect(() => {
    if (!s) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') finish()
      else if (e.key === 'ArrowRight') setStep((i) => (i < STEPS.length - 1 ? i + 1 : i))
      else if (e.key === 'ArrowLeft') setStep((i) => Math.max(0, i - 1))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [s, finish])

  if (!s) return null
  const last = step === STEPS.length - 1
  const vw = window.innerWidth, vh = window.innerHeight
  const cardW = Math.min(CARD_W, vw - 32)

  // card beside the element: right of the sidebar, below the header icons; else centred
  let cardStyle
  if (rect) {
    const right = rect.left + rect.width + 16
    if (right + cardW <= vw - 16) cardStyle = { left: right, top: Math.min(Math.max(16, rect.top - 8), vh - 260) }
    else cardStyle = { left: Math.max(16, Math.min(rect.left + rect.width - cardW, vw - cardW - 16)), top: Math.min(rect.top + rect.height + 12, vh - 260) }
  } else {
    cardStyle = { left: (vw - cardW) / 2, top: Math.max(16, vh / 2 - 150) }
  }

  return createPortal(
    <div className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-label="App tour" data-tour-step={step}>
      {rect ? (
        <div className="pointer-events-none fixed rounded-xl ring-2 ring-[#66a4c2] transition-all duration-200"
          style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2, boxShadow: '0 0 0 9999px rgba(2, 9, 13, 0.6)' }} />
      ) : (
        <div className="fixed inset-0 bg-[#02090d]/60" />
      )}
      <div className="fixed rounded-xl border border-[#e2e8f0] bg-white p-5 shadow-2xl dark:border-[#334155] dark:bg-[#1f2937]" style={{ ...cardStyle, width: cardW }}>
        <div className="mb-1 flex items-start justify-between gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0A2F44] dark:text-[#66a4c2]">{step === 0 ? 'Getting started' : `Step ${step} of ${STEPS.length - 1}`}</p>
          <button type="button" onClick={finish} aria-label="Close tour" className="-mr-1 -mt-1 rounded p-1 text-[#94a3b8] hover:bg-[#f1f5f9] dark:hover:bg-[#334155]"><FiX /></button>
        </div>
        <h2 className="text-base font-bold text-[#0F172A] dark:text-white">{s.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[#475569] dark:text-[#cbd5e1]">{s.text}</p>
        {s.target && !rect && <p className="mt-2 text-xs text-[#64748b] dark:text-[#94a3b8]">Open the menu (☰, top left) to find it.</p>}
        <div className="mt-4 flex items-center gap-1" aria-hidden="true">
          {STEPS.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-4 bg-[#0A2F44] dark:bg-[#66a4c2]' : 'w-1.5 bg-[#cbd5e1] dark:bg-[#475569]'}`} />)}
        </div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" onClick={finish} className="text-sm text-[#64748b] hover:text-[#0A2F44] hover:underline dark:text-[#94a3b8] dark:hover:text-white" data-tour-skip>
            {last ? 'Close' : 'Skip tour'}
          </button>
          <div className="flex gap-2">
            {step > 0 && (
              <button type="button" onClick={() => setStep(step - 1)} className="inline-flex items-center gap-1 rounded-lg border border-[#cbd5e1] px-3 py-1.5 text-sm text-[#0F172A] hover:bg-[#f1f5f9] dark:border-[#475569] dark:text-white dark:hover:bg-[#334155]">
                <FiArrowLeft /> Back
              </button>
            )}
            {last ? (
              <button type="button" onClick={() => { finish(); navigate('/quick-design') }} className="rounded-lg bg-[#0A2F44] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0d3a54] dark:bg-[#66a4c2] dark:text-[#0b1620]" data-tour-finish>
                Start a design
              </button>
            ) : (
              <button type="button" onClick={() => setStep(step + 1)} autoFocus className="inline-flex items-center gap-1 rounded-lg bg-[#0A2F44] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0d3a54] dark:bg-[#66a4c2] dark:text-[#0b1620]" data-tour-next>
                {step === 0 ? 'Show me around' : 'Next'} <FiArrowRight />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
