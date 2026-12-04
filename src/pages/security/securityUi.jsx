// Shared pieces of the account security pages (/security, /change-password,
// /set-password, /two-factor, /setup-2fa, /recovery-codes, /account), laid
// out as the web frontend's settings pages.
import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowLeft, FiCopy, FiDownload, FiChevronRight } from 'react-icons/fi'
import qrcode from 'qrcode-generator'
import { Btn } from '../org/orgUi'

export function SecurityShell({ back = '/security', backLabel = 'Security', intro, children }) {
  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-8">
      {back && (
        <Link to={back} className="inline-flex items-center gap-1.5 text-sm text-[#0A2F44] hover:underline dark:text-[#66a4c2]">
          <FiArrowLeft /> {backLabel}
        </Link>
      )}
      {intro && <p className="text-sm text-[#475569] dark:text-[#94a3b8]">{intro}</p>}
      {children}
    </div>
  )
}

export function Card({ title, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-[#e2e8f0] bg-white p-5 shadow-sm dark:border-[#334155] dark:bg-[#1f2937] sm:p-6 ${className}`}>
      {title && <h2 className="mb-4 text-[13px] font-bold uppercase tracking-wide text-[#0A2F44] dark:text-[#66a4c2]">{title}</h2>}
      {children}
    </section>
  )
}

// a row that opens another page (the hub's cards)
export function LinkCard({ to, icon, title, text, badge }) {
  const Icon = icon
  return (
    <Link to={to} className="flex items-center gap-4 rounded-xl border border-[#e2e8f0] bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#0A2F44]/40 hover:shadow-md dark:border-[#334155] dark:bg-[#1f2937] dark:hover:border-[#66a4c2]/50" data-link={to}>
      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-[#e8f1f6] text-[#0A2F44] dark:bg-[#132b3a] dark:text-[#66a4c2]"><Icon /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-white">{title}{badge}</span>
        <span className="block text-sm text-[#64748b] dark:text-[#94a3b8]">{text}</span>
      </span>
      <FiChevronRight className="flex-shrink-0 text-[#94a3b8]" />
    </Link>
  )
}

export function StatusChip({ on, onLabel = 'Enabled', offLabel = 'Disabled' }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${on ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-[#f1f5f9] text-[#475569] dark:bg-[#0f172a] dark:text-[#94a3b8]'}`} data-status={on ? 'on' : 'off'}>
      {on ? onLabel : offLabel}
    </span>
  )
}

// The otpauth:// URI as a QR code, drawn as SVG cells (no innerHTML).
export function QrCode({ text, size = 184 }) {
  const cells = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const n = qr.getModuleCount()
    const dark = []
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) dark.push(`M${c} ${r}h1v1h-1z`)
    return { n, d: dark.join('') }
  }, [text])
  return (
    <svg role="img" aria-label="QR code for your authenticator app" width={size} height={size} viewBox={`-2 -2 ${cells.n + 4} ${cells.n + 4}`}
      className="rounded bg-white" shapeRendering="crispEdges" data-qr>
      <rect x="-2" y="-2" width={cells.n + 4} height={cells.n + 4} fill="#fff" />
      <path d={cells.d} fill="#000" />
    </svg>
  )
}

export function RecoveryCodeList({ codes, email }) {
  const [msg, setMsg] = useState('')
  const text = codes.join('\n')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg('Recovery codes copied.') }
    catch { setMsg('Unable to copy recovery codes.') }
  }
  const download = () => {
    const blob = new Blob([`Sphere Design Hub recovery codes for ${email}\nEach code works once.\n\n${text}\n`], { type: 'text/plain' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'sdh-recovery-codes.txt'
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <div className="space-y-3" data-recovery-codes>
      <ul className="grid grid-cols-2 gap-2 rounded border border-[#e2e8f0] bg-[#f8fafc] p-3 font-mono text-sm text-[#0F172A] dark:border-[#334155] dark:bg-[#0f172a] dark:text-white sm:grid-cols-5">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Btn size="sm" onClick={copy}><FiCopy /> Copy</Btn>
        <Btn size="sm" onClick={download}><FiDownload /> Download .txt</Btn>
        {msg && <span className="text-xs text-[#64748b] dark:text-[#94a3b8]" role="status">{msg}</span>}
      </div>
    </div>
  )
}
