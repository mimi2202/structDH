// Files in the Co-designer chat: choosing, pasting or dropping pictures, PDFs
// and Word documents (useChatFiles.js uploads them), the chips
// in the composer, the thumbnails in the thread and the page viewer.
// Limits match the API's apps/co_designer/attachments.py.
import React, { useEffect, useRef, useState } from 'react'
import { FiChevronLeft, FiChevronRight, FiFileText, FiFolder, FiImage, FiLoader, FiPlus, FiX } from 'react-icons/fi'
import { coDesignerApi } from '../../services/accountsApi'
import { Modal } from '../org/orgUi'
import { FILE_ACCEPT, MAX_FILE_MB } from './codesigner'

const pagesText = (f) => f.kind === 'image' ? 'Picture'
  : f.kind === 'docx' ? (f.pages ? `Word, ${f.pages}${f.total_pages > f.pages ? ` of ${f.total_pages}` : ''} picture${f.pages === 1 ? '' : 's'}` : 'Word, text only')
    : f.total_pages > f.pages ? `PDF, first ${f.pages} of ${f.total_pages} pages` : `PDF, ${f.pages} page${f.pages === 1 ? '' : 's'}`

// The "+" at the start of the message bar: a file, or one of the saved designs.
export function AttachMenu({ onFiles, onSavedDesign }) {
  const [open, setOpen] = useState(false)
  const input = useRef(null)
  const root = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!root.current?.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true) }
  }, [open])
  const choose = (key) => { setOpen(false); if (key === 'file') input.current?.click(); else onSavedDesign() }
  const items = [
    { icon: FiImage, label: 'Upload a file', note: `Drawing, photo, PDF or Word, up to ${MAX_FILE_MB} MB`, key: 'file' },
    { icon: FiFolder, label: 'Saved design', note: 'Continue from one of your designs', key: 'saved' },
  ]
  return (
    <div ref={root} className="relative flex-shrink-0">
      <input ref={input} type="file" multiple accept={FILE_ACCEPT} className="hidden" aria-label="Choose files" data-codesigner-file
        onChange={(e) => { onFiles(e.target.files); e.target.value = '' }} />
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="Attach" title="Attach a file or a saved design" data-tour="cd-attach"
        className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${open ? 'border-[#0A2F44] bg-[#f0f7fb] text-[#0A2F44] dark:border-[#66a4c2] dark:bg-[#132b3a] dark:text-[#66a4c2]' : 'border-[#e2e8f0] text-[#64748b] hover:border-[#0A2F44]/40 hover:text-[#0F172A] dark:border-[#334155] dark:text-[#94a3b8] dark:hover:border-[#66a4c2]/40 dark:hover:text-white'}`}>
        <FiPlus size={16} className={`transition-transform ${open ? 'rotate-45' : ''}`} />
      </button>
      {open && (
        <div role="menu" className="absolute bottom-full left-0 z-20 mb-2 w-72 rounded-xl border border-[#e2e8f0] bg-white p-1 shadow-xl dark:border-[#334155] dark:bg-[#1f2937]">
          {items.map((it) => { const Icon = it.icon; return (
            <button key={it.label} type="button" role="menuitem" onClick={() => choose(it.key)}
              className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-[#f1f5f9] dark:hover:bg-[#334155]">
              <Icon className="flex-shrink-0 text-[#0A2F44] dark:text-[#66a4c2]" />
              <span className="min-w-0">
                <span className="block text-sm text-[#0F172A] dark:text-white">{it.label}</span>
                <span className="block text-[11px] text-[#64748b] dark:text-[#94a3b8]">{it.note}</span>
              </span>
            </button>
          ) })}
        </div>
      )}
    </div>
  )
}

export function FileChips({ files, onRemove }) {
  if (!files.length) return null
  return (
    <ul className="flex flex-wrap gap-2 px-3 pt-3" aria-label="Files to send">
      {files.map((f) => (
        <li key={f.key} data-codesigner-chip={f.status} className="flex max-w-full items-center gap-2 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] p-1.5 pr-2 text-xs text-[#334155] dark:border-[#334155] dark:bg-[#0f172a] dark:text-[#cbd5e1]">
          {f.status === 'uploading'
            ? <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded bg-[#e2e8f0] dark:bg-[#334155]"><FiLoader className="animate-spin" /></span>
            : <Thumb file={f} size="h-10 w-10" />}
          <span className="min-w-0">
            <span className="block max-w-[12rem] truncate font-medium">{f.name}</span>
            <span className="block text-[10px] text-[#64748b] dark:text-[#94a3b8]">{f.status === 'uploading' ? 'Reading the file…' : pagesText(f)}</span>
          </span>
          <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.key)} className="text-[#94a3b8] hover:text-red-600"><FiX /></button>
        </li>
      ))}
    </ul>
  )
}

// A page of a file as an object URL (the picture needs the sign-in, so a plain <img src> cannot fetch it).
function usePage(id, number) {
  const [got, setGot] = useState({})
  const want = `${id}:${number}`
  useEffect(() => {
    if (!id || !number) return undefined
    let url = null
    let gone = false
    coDesignerApi.attachmentPage(id, number)
      .then((blob) => { if (!gone) { url = URL.createObjectURL(blob); setGot({ want, url }) } })
      .catch(() => { if (!gone) setGot({ want, failed: true }) })
    return () => { gone = true; if (url) URL.revokeObjectURL(url) }
  }, [id, number, want])
  return got.want === want ? got : {}
}

function Thumb({ file, size }) {
  const { url } = usePage(file.id, file.pages ? 1 : 0)
  return url
    ? <img src={url} alt="" className={`${size} flex-shrink-0 rounded bg-white object-cover object-left-top`} />
    : <span className={`${size} flex flex-shrink-0 items-center justify-center rounded bg-[#e2e8f0] text-[#64748b] dark:bg-[#334155] dark:text-[#cbd5e1]`}><FiFileText size={18} /></span>
}

// Files sent with a message, in the user's bubble.
export function MessageFiles({ files }) {
  const [open, setOpen] = useState(null)
  if (!files?.length) return null
  return (
    <div className="mt-2 flex flex-wrap gap-2 border-t border-white/20 pt-2">
      {files.map((f) => (
        <button key={f.id} type="button" disabled={!f.pages} onClick={() => setOpen(f)} title={f.pages ? `Open ${f.name}` : f.name} data-codesigner-sent-file
          className="flex max-w-full items-center gap-2 rounded-lg bg-white/10 p-1.5 pr-2.5 text-left text-xs text-white transition enabled:hover:bg-white/20 disabled:cursor-default">
          <Thumb file={f} size="h-12 w-12" />
          <span className="min-w-0">
            <span className="block max-w-[11rem] truncate font-medium">{f.name}</span>
            <span className="block text-[10px] text-white/70">{pagesText(f)}</span>
          </span>
        </button>
      ))}
      {open && <Viewer file={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Viewer({ file, onClose }) {
  const [n, setN] = useState(1)
  const { url, failed } = usePage(file.id, n)
  const nav = 'rounded-md border border-[#cbd5e1] p-1.5 disabled:opacity-40 dark:border-[#334155]'
  return (
    <Modal title="Attached file" onClose={onClose} width="max-w-5xl">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate font-medium">{file.name}</span>
        {file.pages > 1 && (
          <span className="flex flex-shrink-0 items-center gap-2 text-xs">
            <button type="button" aria-label="Previous page" className={nav} disabled={n <= 1} onClick={() => setN(n - 1)}><FiChevronLeft /></button>
            {n} / {file.pages}
            <button type="button" aria-label="Next page" className={nav} disabled={n >= file.pages} onClick={() => setN(n + 1)}><FiChevronRight /></button>
          </span>
        )}
      </div>
      <div className="flex h-[70vh] items-center justify-center overflow-auto rounded bg-[#f1f5f9] dark:bg-[#111827]">
        {url ? <a href={url} target="_blank" rel="noreferrer" title="Open at full size" className="flex h-full w-full items-center justify-center"><img src={url} alt={`${file.name}, page ${n}`} className="max-h-full max-w-full object-contain" /></a>
          : <span className="text-xs text-[#64748b]">{failed ? 'This page could not be loaded.' : 'Loading…'}</span>}
      </div>
    </Modal>
  )
}
