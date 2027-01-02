// The Co-designer's conversations as tabs under the page header (and at the
// top of the side panel). As many tabs as fit are shown, always with the open
// one; when some do not fit, the list icon opens all of them.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FiEdit2, FiList, FiPlus, FiTrash2 } from 'react-icons/fi'

const TAB_MIN = 150    // px a tab needs to stay readable
const ICONS = 88       // room for the list and new-conversation icons

const ICON_BTN = 'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-[#64748b] transition hover:bg-[#f1f5f9] hover:text-[#0F172A] dark:text-[#94a3b8] dark:hover:bg-[#334155] dark:hover:text-white'
const SMALL_BTN = 'flex-shrink-0 rounded p-1 text-[#94a3b8] hover:text-[#0F172A] dark:hover:text-white'

export default function ConversationTabs({ list, activeId, onOpen, onRename, onDelete, noun = 'conversation', plural = `${noun}s`, tour = 'cd-conversations' }) {
  const bar = useRef(null)
  const menu = useRef(null)
  const [room, setRoom] = useState(1)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    const el = bar.current
    const fit = () => setRoom(Math.max(1, Math.floor((el.clientWidth - ICONS) / TAB_MIN)))
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!menu.current?.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true) }
  }, [open])

  const all = list || []
  // a new conversation has a tab of its own until its first message names it
  const slots = Math.max(1, activeId ? room : room - 1)
  let shown = all.slice(0, slots)
  const active = all.find((c) => c.id === activeId)
  if (active && !shown.includes(active)) shown = [...shown.slice(0, slots - 1), active]
  if (!activeId && room === 1) shown = []
  const hidden = all.length - shown.length

  const tab = (on) => `first:lg:pl-5 group relative flex h-full min-w-0 max-w-[15rem] flex-1 items-center gap-1 border-r border-[#e2e8f0] px-3 text-sm transition dark:border-[#334155] ${on
    ? 'bg-[#f8fafc] font-medium text-[#0F172A] dark:bg-[#111827] dark:text-white' : 'text-[#64748b] hover:bg-[#f8fafc] hover:text-[#0F172A] dark:text-[#94a3b8] dark:hover:bg-[#263244] dark:hover:text-white'}`
  const mark = <span className="absolute inset-x-0 top-0 h-0.5 bg-[#0A2F44] dark:bg-[#66a4c2]" />

  return (
    <div ref={bar} data-tour={tour} className="flex h-11 flex-shrink-0 items-center border-b border-[#e2e8f0] bg-white dark:border-[#334155] dark:bg-[#1f2937]">
      <nav aria-label={`Your ${plural}`} className="flex h-full min-w-0 flex-1">
        {!activeId && (
          <div className={tab(true)} data-conversation-tab="new">{mark}<span aria-current="page" className="truncate">New {noun}</span></div>
        )}
        {shown.map((c) => {
          const on = c.id === activeId
          return (
            <div key={c.id} className={tab(on)} data-conversation-tab={c.id}>
              {on && mark}
              <button type="button" onClick={() => onOpen(c.id)} title={c.title} aria-current={on ? 'page' : undefined} className="h-full min-w-0 flex-1 truncate text-left">{c.title}</button>
              {on && <button type="button" aria-label={`Rename ${c.title}`} title="Rename" onClick={() => onRename(c)} className={SMALL_BTN}><FiEdit2 size={13} /></button>}
              {on && <button type="button" aria-label={`Delete ${c.title}`} title="Delete" onClick={() => onDelete(c)} className={`${SMALL_BTN} hover:!text-red-600`}><FiTrash2 size={13} /></button>}
            </div>
          )
        })}
      </nav>
      <div className="flex flex-shrink-0 items-center gap-1 px-2">
        {hidden > 0 && (
          <div ref={menu} className="relative">
            <button type="button" className={ICON_BTN} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={`All ${plural} (${all.length})`} title={`All ${plural} (${all.length})`}><FiList size={16} /></button>
            {open && (
              <ul role="menu" className="absolute right-0 top-full z-30 mt-1 max-h-[60vh] w-72 max-w-[80vw] overflow-y-auto rounded-xl border border-[#e2e8f0] bg-white p-1 shadow-xl dark:border-[#334155] dark:bg-[#1f2937]">
                {all.map((c) => (
                  <li key={c.id} role="none" className={`flex items-center gap-1 rounded-lg px-2.5 hover:bg-[#f1f5f9] dark:hover:bg-[#334155] ${c.id === activeId ? 'bg-[#f0f7fb] font-medium dark:bg-[#132b3a]' : ''}`}>
                    <button type="button" role="menuitem" onClick={() => { setOpen(false); onOpen(c.id) }} title={c.title} className="min-w-0 flex-1 truncate py-2 text-left text-sm text-[#0F172A] dark:text-white">{c.title}</button>
                    <button type="button" aria-label={`Rename ${c.title}`} title="Rename" onClick={() => { setOpen(false); onRename(c) }} className={SMALL_BTN}><FiEdit2 size={13} /></button>
                    <button type="button" aria-label={`Delete ${c.title}`} title="Delete" onClick={() => { setOpen(false); onDelete(c) }} className={`${SMALL_BTN} hover:!text-red-600`}><FiTrash2 size={13} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <button type="button" className={ICON_BTN} onClick={() => onOpen(null)} aria-label={`New ${noun}`} title={`New ${noun}`}><FiPlus size={17} /></button>
      </div>
    </div>
  )
}
