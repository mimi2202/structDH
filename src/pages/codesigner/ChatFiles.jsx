// Files in the Co-designer chat: choosing, pasting or dropping pictures, PDFs
// and Word documents (useChatFiles.js uploads them), the chips
// in the composer, the thumbnails in the thread and the page viewer.
// Limits match the API's apps/co_designer/attachments.py.
import React, { useEffect, useRef, useState } from 'react'
import { FiChevronLeft, FiChevronRight, FiFileText, FiImage, FiLoader, FiX } from 'react-icons/fi'
import { coDesignerApi } from '../../services/accountsApi'
import { Modal } from '../org/orgUi'
import { FILE_ACCEPT, MAX_FILES, MAX_FILE_MB } from './codesigner'

const pagesText = (f) => f.kind === 'image' ? 'Picture'
  : f.kind === 'docx' ? (f.pages ? `Word, ${f.pages}${f.total_pages > f.pages ? ` of ${f.total_pages}` : ''} picture${f.pages === 1 ? '' : 's'}` : 'Word, text only')
    : f.total_pages > f.pages ? `PDF, first ${f.pages} of ${f.total_pages} pages` : `PDF, ${f.pages} page${f.pages === 1 ? '' : 's'}`

export function FileButton({ onFiles, compact, disabled }) {
  const input = useRef(null)
  return (
    <>
      <input ref={input} type="file" multiple accept={FILE_ACCEPT} className="hidden" aria-label="Choose files" data-codesigner-file
        onChange={(e) => { onFiles(e.target.files); e.target.value = '' }} />
      <button type="button" onClick={() => input.current?.click()} disabled={disabled} data-tour="cd-file"
        title={`Attach a drawing, photo, PDF or Word file (up to ${MAX_FILES} files, ${MAX_FILE_MB} MB each)`} aria-label="Attach a file"
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#64748b] transition hover:bg-[#f1f5f9] hover:text-[#0F172A] disabled:opacity-50 dark:text-[#94a3b8] dark:hover:bg-[#334155] dark:hover:text-white">
        <FiImage /> {!compact && 'File'}
      </button>
    </>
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
