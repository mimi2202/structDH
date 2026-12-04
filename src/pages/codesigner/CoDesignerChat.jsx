// The Co-designer chat (API apps/co_designer), used full-page at /co-designer
// and, compact, in the design hub's side panel (MainLayout).
// Ask: explanations and advice. Design: the Co-designer runs designs with the
// SDH engine (and can create organisations / projects on the server); each
// design it ran comes back with the reply and opens on the app's results page
// or saves to the user's designs. A saved design can be attached so the
// Co-designer continues from it.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { FiPlus, FiSend, FiTrash2, FiEdit2, FiPaperclip, FiX, FiExternalLink, FiSave, FiMessageCircle, FiTool, FiAlertTriangle } from 'react-icons/fi'
import Dropdown from '../../components/Dropdown'
import { useAuth } from '../../contexts/AuthContext'
import { coDesignerApi } from '../../services/accountsApi'
import { listAllDesigns, saveDesign, ELEMENTS } from '../../utils/savedDesigns'
import { listOrgsForUser } from '../../utils/orgStore'
import { Btn, Notice, Modal, TextInput, Empty } from '../org/orgUi'
import Markdown from './Markdown'
import CoDesignerBot from '../../components/codesigner/CoDesignerBot'
import { designKind, designStatus, designRouterState, designContext, EXAMPLES } from './codesigner'
import { TAKEOVER_PROMPT } from '../../components/codesigner/currentDesign'

// thread and composer share one width: wide enough to use a large screen, never a full-width line
const WIDE = 'max-w-5xl 2xl:max-w-6xl'
const MAX_PROMPT = 10000
const POLL_MS = 1500
const POLL_LIMIT_MS = 4 * 60 * 1000
const STATUS_CLS = { PASS: 'text-emerald-600 dark:text-emerald-400', FAIL: 'text-red-600 dark:text-red-400' }

// activeId: open conversation (null = new); onOpen(id) changes it.
export default function CoDesignerChat({ activeId, onOpen, compact = false, handover = null }) {
  const [list, setList] = useState(null)
  const [convo, setConvo] = useState(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(null) // { text } while a job runs
  const [renaming, setRenaming] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const bottom = useRef(null)
  const frame = useRef(null)

  // full page: the chat fills the window below the header, whatever the header's height (it wraps on phones)
  useLayoutEffect(() => {
    const el = frame.current
    if (compact || !el) return
    const fit = () => el.style.setProperty('--cd-top', `${Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY))}px`)
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [compact])

  const loadList = useCallback(() => coDesignerApi.conversations().then(setList).catch((e) => setError(e.message)), [])
  useEffect(() => { Promise.resolve().then(loadList) }, [loadList])

  const loadConvo = useCallback(async (id) => {
    if (!id) { setConvo(null); return }
    try { setConvo(await coDesignerApi.conversation(id)) }
    catch (e) { setError(e.status === 404 ? 'That conversation no longer exists.' : e.message); setConvo(null) }
  }, [])
  useEffect(() => { Promise.resolve().then(() => loadConvo(activeId)) }, [activeId, loadConvo])
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [convo, pending])

  const open = (id) => { setError(''); onOpen(id) }

  // Send, then wait for the job (the server may answer at once or run it in
  // the background), then reload the conversation.
  const send = async ({ text, mode, target }) => {
    setError('')
    setPending({ text, mode, t0: Date.now() })
    try {
      const start = await coDesignerApi.chat({
        message: text, prompt_type: mode, task_target: mode === 'task' ? target : null, conversation_id: activeId,
      })
      const t0 = Date.now()
      for (;;) {
        const job = await coDesignerApi.job(start.job_id)
        if (job.status === 'completed' || job.status === 'failed') break
        if (Date.now() - t0 > POLL_LIMIT_MS) throw new Error('The Co-designer is taking too long. Its reply will appear in this conversation when it finishes.')
        await new Promise((r) => setTimeout(r, POLL_MS))
      }
      if (start.conversation_id !== activeId) open(start.conversation_id)
      else await loadConvo(start.conversation_id)
      loadList()
      return true
    } catch (e) {
      if (e.status === 409) setError('This conversation is full. Start a new conversation to continue.')
      else setError(e.message)
      return false
    } finally {
      setPending(null)
    }
  }

  const usage = convo?.conversation_usage
  const messages = (convo?.messages || []).filter((m) => m.role === 'user' || m.role === 'assistant')

  return (
    <>
      <div className={compact ? 'flex h-full min-h-0 flex-col' : 'flex h-[calc(100dvh-var(--cd-top,81px))] min-h-[28rem] flex-col xl:grid xl:grid-cols-[16rem_minmax(0,1fr)] 2xl:grid-cols-[18rem_minmax(0,1fr)]'} ref={frame}>
        {/* conversations: a dropdown in the panel and on small screens, a list beside the thread on large ones */}
        <div className={`flex items-center gap-2 border-b border-[#e2e8f0] bg-white p-2 dark:border-[#334155] dark:bg-[#1f2937] ${compact ? '' : 'xl:hidden'}`}>
            <div className="min-w-0 flex-1">
              <Dropdown value={activeId ? String(activeId) : ''} onChange={(v) => open(v ? Number(v) : null)}
                options={[{ value: '', label: 'New conversation' }, ...(list || []).map((c) => ({ value: String(c.id), label: c.title }))]} />
            </div>
            <Btn size="sm" onClick={() => open(null)} title="New conversation" aria-label="New conversation"><FiPlus /></Btn>
            {activeId && !compact && <Btn size="sm" variant="ghost" title="Rename conversation" aria-label="Rename conversation" onClick={() => setRenaming(list?.find((c) => c.id === activeId) || { id: activeId, title: convo?.title || '' })}><FiEdit2 /></Btn>}
            {activeId && <Btn size="sm" variant="ghost" title="Delete conversation" aria-label="Delete conversation" onClick={() => setDeleting(list?.find((c) => c.id === activeId) || { id: activeId, title: 'this conversation' })}><FiTrash2 /></Btn>}
          </div>
        {!compact && (
        <aside className="hidden min-h-0 flex-col border-r border-[#e2e8f0] bg-white dark:border-[#334155] dark:bg-[#1f2937] xl:flex">
          <div className="p-3">
            <Btn variant="primary" className="w-full" onClick={() => open(null)}><FiPlus /> New conversation</Btn>
          </div>
          <p className="px-5 pb-1 pt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#94a3b8]">Conversations</p>
          <nav aria-label="Conversations" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
            {list === null && <Empty>Loading…</Empty>}
            {list?.length === 0 && <p className="px-3 py-3 text-xs text-[#94a3b8]">No conversations yet.</p>}
            {list?.map((c) => (
              <div key={c.id} className={`group relative flex items-center gap-1 rounded-lg px-3 py-2 text-sm transition ${c.id === activeId ? 'bg-[#f0f7fb] dark:bg-[#132b3a]' : 'hover:bg-[#f1f5f9] dark:hover:bg-[#334155]'}`}>
                {c.id === activeId && <span className="absolute inset-y-2 left-0 w-0.5 rounded bg-[#0A2F44] dark:bg-[#66a4c2]" />}
                <button type="button" onClick={() => open(c.id)} aria-current={c.id === activeId ? 'page' : undefined}
                  className={`min-w-0 flex-1 truncate text-left ${c.id === activeId ? 'font-medium text-[#0F172A] dark:text-white' : 'text-[#475569] dark:text-[#cbd5e1]'}`}>{c.title}</button>
                <button type="button" aria-label={`Rename ${c.title}`} onClick={() => setRenaming(c)} className="rounded p-1 text-[#94a3b8] opacity-60 hover:text-[#0F172A] group-hover:opacity-100 dark:hover:text-white"><FiEdit2 size={13} /></button>
                <button type="button" aria-label={`Delete ${c.title}`} onClick={() => setDeleting(c)} className="rounded p-1 text-[#94a3b8] opacity-60 hover:text-red-600 group-hover:opacity-100"><FiTrash2 size={13} /></button>
              </div>
            ))}
          </nav>
        </aside>
        )}

        {/* thread */}
        <section className="cd-thread-bg flex min-h-0 min-w-0 flex-1 flex-col bg-[#f8fafc] dark:bg-[#111827]">
          <div className={`min-h-0 flex-1 overflow-y-auto ${compact ? 'px-3 py-4' : 'px-3 py-5 sm:px-6 lg:px-10 lg:py-8'}`}>
            <div className={`mx-auto w-full space-y-6 ${compact ? '' : WIDE}`}>
              {!activeId && !pending && <Intro compact={compact} onPick={(text, mode) => send({ text, mode, target: { target_layer: 'user' } })} />}
              {activeId && !convo && !error && <Empty>Loading…</Empty>}
              {messages.map((m, i) => <Message key={m.id} m={m} live={!pending && i === messages.length - 1} compact={compact} />)}
              {pending && (
                <>
                  <UserBubble text={pending.text} />
                  <Thinking pending={pending} />
                </>
              )}
              {error && <Notice tone="error">{error}</Notice>}
              <div ref={bottom} />
            </div>
          </div>
          <Composer busy={!!pending} onSend={send} usage={usage} compact={compact} handover={handover} />
        </section>
      </div>

      {renaming && <RenameModal c={renaming} onClose={() => setRenaming(null)} onDone={() => { setRenaming(null); loadList(); loadConvo(activeId) }} />}
      {deleting && (
        <Modal title="Delete conversation" onClose={() => setDeleting(null)}
          footer={<><Btn onClick={() => setDeleting(null)}>Cancel</Btn><Btn variant="danger" onClick={async () => {
            try { await coDesignerApi.remove(deleting.id) } catch (e) { setError(e.message) }
            if (deleting.id === activeId) open(null)
            setDeleting(null); loadList()
          }}>Delete</Btn></>}>
          <p>Delete “{deleting.title}”? Designs you saved from it stay in your designs.</p>
        </Modal>
      )}
    </>
  )
}

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function Intro({ onPick, compact }) {
  const { user } = useAuth()
  const first = (user?.name || user?.first_name || '').trim().split(/\s+/)[0]
  return (
    <div className={`mx-auto max-w-4xl ${compact ? 'py-2' : 'py-4 sm:py-8'}`}>
      <div className="flex flex-col items-center text-center">
        <CoDesignerBot size={compact ? 84 : 104} className="sm:scale-110" />
        <h2 className={`mt-4 font-semibold tracking-tight text-[#0F172A] dark:text-white ${compact ? 'text-lg' : 'text-2xl'}`}>
          {greeting()}{first ? `, ${first}` : ''}.
        </h2>
        <p className="mt-1 text-sm text-[#64748b] dark:text-[#94a3b8]">What are we designing today?</p>
        <p className="mt-3 max-w-lg text-xs leading-relaxed text-[#94a3b8]">
          Numbers come from the Sphere Design Hub engine. The explanations come from the AI and can be wrong, so check them.
        </p>
      </div>
      <div className={`mt-6 grid grid-cols-1 gap-5 sm:mt-8 ${compact ? '' : 'md:grid-cols-2'}`}>
        {[['question', 'Ask', FiMessageCircle], ['task', 'Let it design', FiTool]].map(([mode, label, icon]) => { const Icon = icon; return (
          <div key={mode}>
            <p className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#64748b] dark:text-[#94a3b8]"><Icon /> {label}</p>
            <div className="space-y-2">
              {EXAMPLES[mode].map((t) => (
                <button key={t} type="button" onClick={() => onPick(t, mode)}
                  className="group flex w-full items-start gap-2 rounded-xl border border-[#e2e8f0] bg-white px-3.5 py-3 text-left text-sm text-[#334155] shadow-sm transition hover:-translate-y-0.5 hover:border-[#0A2F44]/60 hover:shadow-md dark:border-[#334155] dark:bg-[#1f2937] dark:text-[#cbd5e1] dark:hover:border-[#66a4c2]/60">
                  <span className="min-w-0 flex-1">{t}</span>
                  <FiSend className="mt-0.5 flex-shrink-0 text-[#94a3b8] opacity-0 transition group-hover:opacity-100" size={13} />
                </button>
              ))}
            </div>
          </div>
        ) })}
      </div>
    </div>
  )
}

function UserBubble({ text, attached = false }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[92%] sm:max-w-[80%] rounded-2xl rounded-br-md bg-[#0A2F44] px-4 py-2.5 text-sm text-white shadow-sm dark:bg-[#1e3a4a]">
        <p className="whitespace-pre-line">{text}</p>
        {attached && <p className="mt-2 border-t border-white/20 pt-2 text-xs text-white/70"><FiPaperclip className="mr-1 inline" />A design was attached</p>}
      </div>
    </div>
  )
}

// The assistant's turn: the bot beside it, the reply as a document (no bubble).
function AssistantRow({ bot, children, error }) {
  return (
    <div className="flex items-start gap-3">
      <div className="pt-0.5">{bot}</div>
      <div className="min-w-0 flex-1">
        <p className="mb-1 text-xs font-semibold text-[#0F172A] dark:text-white">Co-designer</p>
        <div className={error ? 'rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-red-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200' : 'text-[#334155] dark:text-[#cbd5e1]'}>
          {children}
        </div>
      </div>
    </div>
  )
}

const WAIT_LINES = {
  question: ['Reading your question', 'Thinking it through', 'Writing the answer'],
  task: ['Reading the brief', 'Working out the inputs', 'Waiting on the engine and the model', 'Writing the reply'],
}

function Thinking({ pending }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const secs = Math.max(0, Math.floor((now - pending.t0) / 1000))
  const lines = WAIT_LINES[pending.mode] || WAIT_LINES.question
  const line = lines[Math.min(lines.length - 1, Math.floor(secs / 6))]
  return (
    <AssistantRow bot={<CoDesignerBot size={44} state="thinking" />}>
      <p role="status" className="flex items-center gap-2 pt-1 text-sm">
        <span className="cdb-shimmer font-medium">{line}…</span>
        <span className="font-mono text-[11px] text-[#94a3b8]">{secs} s</span>
      </p>
    </AssistantRow>
  )
}

function Message({ m, live, compact }) {
  if (m.role === 'user') {
    const [first, ...rest] = m.content.split('\n\n---\n')
    return <UserBubble text={first} attached={rest.length > 0} />
  }
  const md = m.metadata || {}
  return (
    <AssistantRow bot={<CoDesignerBot size={34} still={!live} />} error={md.error}>
      {md.error && <p className="mb-1 flex items-center gap-1 text-xs font-semibold"><FiAlertTriangle /> The Co-designer could not finish</p>}
      <Markdown text={m.content || '(no text)'} />
      {(md.designs || []).length > 0 && (
        <div className="mt-3 space-y-2">{md.designs.map((d, i) => <DesignCard key={i} d={d} sourceKey={`${m.id}:${i}`} compact={compact} />)}</div>
      )}
    </AssistantRow>
  )
}

// sourceKey (reply id : position) identifies the design, so a design that is
// already in the user's saved designs shows "Saved" after a reload too.
const isSaved = (sourceKey) => listAllDesigns().some((x) => x.source?.codesigner === sourceKey)

function DesignCard({ d, sourceKey, compact }) {
  const navigate = useNavigate()
  const location = useLocation()
  // the results page shows "Back to the Co-designer" (DesignTopBar); from the side panel it reopens the panel there
  const codesignerReturn = { to: location.pathname + location.search, panel: !!compact }
  const [saved, setSaved] = useState(() => isSaved(sourceKey))
  const [err, setErr] = useState('')
  const kind = designKind(d)
  const status = designStatus(d.result)
  if (!kind) return <p className="text-xs text-[#94a3b8]">A {d.member_type} design ran, but the app has no page for it.</p>
  const name = d.name || `${kind.label} (Co-designer)`
  const save = async () => {
    try {
      // no project_id: inside a project's design hub it is saved to that project (saveDesign), else as a quick design
      if (!isSaved(sourceKey)) {
        await saveDesign(kind.element, { name, status, subtitle: 'From the Co-designer', route: kind.route, state: designRouterState(d), source: { codesigner: sourceKey } })
      }
      setSaved(true)
    } catch (e) { setErr(e.message) }
  }
  return (
    <div className="rounded-xl border border-[#e2e8f0] border-l-4 border-l-[#0A2F44] bg-white p-3 shadow-sm dark:border-[#334155] dark:border-l-[#66a4c2] dark:bg-[#1f2937]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#64748b]">
            {kind.label}{status && <span className={`ml-2 font-semibold ${STATUS_CLS[status]}`}>{status}</span>}
            <span className="ml-2">{d.saved ? 'saved on the server' : 'trial run'}</span>
          </p>
          <p className="truncate text-sm font-semibold text-[#0F172A] dark:text-white">{name}</p>
        </div>
        <div className="flex gap-2">
          <Btn size="sm" onClick={() => navigate(kind.route, { state: { ...designRouterState(d), codesignerReturn } })}><FiExternalLink /> Open report</Btn>
          <Btn size="sm" variant="primary" onClick={save} disabled={saved}><FiSave /> {saved ? 'Saved' : 'Save to my designs'}</Btn>
        </div>
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  )
}

function Composer({ busy, onSend, usage, compact, handover }) {
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [mode, setMode] = useState('question')
  const [targets, setTargets] = useState(null)
  const [target, setTarget] = useState('user')
  const [attach, setAttach] = useState('')
  const [picking, setPicking] = useState(false)
  const [takeover, setTakeover] = useState(false) // the page's design goes with the message
  const startTakeover = () => {
    setTakeover(true); setAttach(''); setMode('task'); setTarget('user')
    setText((t) => t.trim() ? t : TAKEOVER_PROMPT[handover.kind])
    setTimeout(() => box.current?.focus(), 0)
  }

  useEffect(() => {
    if (mode !== 'task' || targets) return
    coDesignerApi.targets().then(setTargets).catch(() => setTargets({ organizations: [], projects: [], results: [] }))
  }, [mode, targets])

  const myDesigns = useMemo(() => listAllDesigns().filter((d) => !d.owner_id || d.owner_id === user?.id), [user])
  const attached = myDesigns.find((d) => `${d.element}:${d.id}` === attach)

  // two steps: where to work (layer), then which organisation / project / design
  const layer = target.split(':')[0]
  const LISTS = {
    // the server's built-in personal organisation is "My workspace" (is_personal; older API: by name)
    organisation: { items: (targets?.organizations || []).filter((o) => !(o.is_personal ?? (o.name === 'Personal' && o.user_role === 'owner'))), pick: 'Choose an organisation' },
    project: { items: targets?.projects || [], pick: 'Choose a project' },
    result: { items: targets?.results || [], pick: 'Choose a design' },
  }
  const layerOpts = [
    { value: 'user', label: 'My workspace' },
    { value: 'organisation', label: 'Organisation' },
    { value: 'project', label: 'Project' },
    { value: 'result', label: 'Existing design' },
  ]
  const itemOpts = (LISTS[layer]?.items || []).map((x) => ({ value: `${layer}:${x.id}`, label: x.name }))
  const chooseLayer = (v) => {
    if (v === 'user') return setTarget('user')
    const items = LISTS[v].items
    setTarget(items.length === 1 ? `${v}:${items[0].id}` : v) // one choice: take it
  }
  const needsItem = layer !== 'user' && !target.includes(':')
  // organisations made in the app live in this browser only; the Co-designer works on the server's
  const localOrgs = useMemo(() => { try { return listOrgsForUser(user) } catch { return [] } }, [user])
  const serverOrgNames = new Set(LISTS.organisation.items.map((o) => o.name.toLowerCase()))
  const browserOnly = localOrgs.filter((o) => !serverOrgNames.has(String(o.name || '').toLowerCase()))
  const targetObj = () => {
    if (target === 'user') return { target_layer: 'user' }
    const [layer, id] = target.split(':')
    const n = Number(id)
    if (layer === 'project') {
      const p = targets.projects.find((x) => x.id === n)
      return { target_layer: 'project', project_id: n, organization_id: p?.organization?.id ?? null }
    }
    if (layer === 'result') {
      const r = targets.results.find((x) => x.id === n)
      return { target_layer: 'result', result_id: n, project_id: r?.project?.id ?? null, organization_id: r?.organization?.id ?? r?.project?.organization?.id ?? null }
    }
    return { target_layer: 'organisation', organization_id: n }
  }

  const full = takeover && handover?.context ? `${text.trim()}\n\n---\n${handover.context}`
    : attached ? `${text.trim()}\n\n---\n${designContext(attached, ELEMENTS[attached.element]?.label || attached.element)}` : text.trim()
  const tooLong = full.length > MAX_PROMPT

  const submit = async (e) => {
    e?.preventDefault()
    if (!text.trim() || busy || tooLong || (mode === 'task' && needsItem)) return
    // clear at once (the message shows in the thread); put it back if sending failed
    const before = { text, attach, takeover }
    setText(''); setAttach(''); setTakeover(false)
    const ok = await onSend({ text: full, mode, target: mode === 'task' ? targetObj() : null })
    if (!ok) { setText(before.text); setAttach(before.attach); setTakeover(before.takeover) }
  }

  // the box grows with the text up to ~10 lines, then scrolls
  const box = useRef(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`
  }, [text])

  const canSend = !busy && !!text.trim() && !tooLong && !(mode === 'task' && needsItem)
  return (
    <form onSubmit={submit} className={compact ? 'px-3 pb-3 pt-2' : 'px-3 pb-3 pt-2 sm:px-6 sm:pb-4 lg:px-10'}>
      <div className={`mx-auto w-full ${compact ? '' : WIDE}`}>
        {handover && !takeover && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-[#cbd5e1] bg-white px-3 py-2 text-xs dark:border-[#334155] dark:bg-[#1f2937]" data-takeover>
            <CoDesignerBot size={26} still />
            <span className="min-w-0 flex-1 text-[#334155] dark:text-[#cbd5e1]">
              {!handover.supported ? <>The Co-designer cannot design a <strong>{handover.label.toLowerCase()}</strong> yet (it knows beams, slabs and columns).</>
                : handover.empty ? <>Fill in the {handover.label.toLowerCase()} form, then the Co-designer can take it over.</>
                  : <>{handover.kind === 'result' ? 'Result' : 'Inputs'} on this page: <strong>{handover.label}</strong></>}
            </span>
            {handover.supported && !handover.empty && (
              <button type="button" onClick={startTakeover} data-takeover-start
                className="rounded-lg bg-[#0A2F44] px-3 py-1.5 font-medium text-white hover:bg-[#082436] dark:bg-[#66a4c2] dark:text-[#0b1620] dark:hover:bg-[#7fb5cf]">
                Let the Co-designer take over
              </button>
            )}
          </div>
        )}
        <div className="rounded-2xl border border-[#cbd5e1] bg-white shadow-[0_8px_30px_-12px_rgba(15,23,42,0.25)] transition focus-within:border-[#0A2F44] focus-within:ring-4 focus-within:ring-[#0A2F44]/10 dark:border-[#334155] dark:bg-[#1f2937] dark:shadow-[0_10px_40px_-12px_rgba(0,0,0,0.7)] dark:focus-within:border-[#66a4c2] dark:focus-within:ring-[#66a4c2]/10">
          {takeover && handover && (
            <div className="px-3 pt-3">
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#0A2F44]/40 bg-[#f0f7fb] px-2 py-1 text-xs text-[#0A2F44] dark:border-[#66a4c2]/40 dark:bg-[#132b3a] dark:text-[#66a4c2]" data-takeover-chip>
                <CoDesignerBot size={16} still /> <span className="truncate">Taking over: {handover.label} ({handover.kind === 'result' ? 'result' : 'inputs'} on this page)</span>
                <button type="button" aria-label="Stop taking over" onClick={() => setTakeover(false)} className="hover:text-red-600"><FiX /></button>
              </span>
            </div>
          )}
          {attached && (
            <div className="px-3 pt-3">
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-2 py-1 text-xs text-[#334155] dark:border-[#334155] dark:bg-[#0f172a] dark:text-[#cbd5e1]">
                <FiPaperclip className="flex-shrink-0" /> <span className="truncate">{attached.name}</span>
                <button type="button" aria-label="Remove attachment" onClick={() => setAttach('')} className="text-[#94a3b8] hover:text-red-600"><FiX /></button>
              </span>
            </div>
          )}
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() } }}
            rows={1}
            maxLength={MAX_PROMPT}
            aria-label="Message the Co-designer"
            placeholder={mode === 'task' ? 'Describe the element: span, section, loads, grades…' : 'Ask about a clause, a check or a result…'}
            className="block max-h-60 min-h-[3.25rem] w-full resize-none bg-transparent px-4 pb-1 pt-3.5 text-sm leading-relaxed text-[#0F172A] placeholder:text-[#94a3b8] focus:outline-none dark:text-white"
          />
          <div className="flex flex-wrap items-center gap-2 px-2.5 pb-2.5 pt-1">
            <div role="radiogroup" aria-label="Mode" className="inline-flex rounded-lg bg-[#f1f5f9] p-0.5 dark:bg-[#111827]">
              {[['question', 'Ask', FiMessageCircle], ['task', 'Design', FiTool]].map(([k, label, icon]) => { const Icon = icon; return (
                <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${mode === k ? 'bg-[#0A2F44] text-white shadow-sm dark:bg-[#66a4c2] dark:text-[#0b1620]' : 'text-[#64748b] hover:text-[#0F172A] dark:text-[#94a3b8] dark:hover:text-white'}`}>
                  <Icon /> {label}
                </button>
              ) })}
            </div>
            {mode === 'task' && (
              <>
                <div className="w-44 max-w-full" title="Where the Co-designer works"><Dropdown value={layer} onChange={chooseLayer} options={layerOpts} /></div>
                {layer !== 'user' && targets && itemOpts.length > 0 && (
                  <div className="w-56 max-w-full"><Dropdown value={needsItem ? '' : target} onChange={setTarget} options={itemOpts} placeholder={LISTS[layer].pick} /></div>
                )}
              </>
            )}
            <button type="button" onClick={() => setPicking(true)} title="Attach one of your saved designs" aria-label="Attach a design"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#64748b] transition hover:bg-[#f1f5f9] hover:text-[#0F172A] dark:text-[#94a3b8] dark:hover:bg-[#334155] dark:hover:text-white">
              <FiPaperclip /> {!compact && 'Attach'}
            </button>
            <div className="ml-auto flex items-center gap-2.5">
              {usage && <UsageRing usage={usage} />}
              <button type="submit" disabled={!canSend} aria-label="Send"
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${canSend ? 'bg-[#0A2F44] text-white shadow-md shadow-[#0A2F44]/25 hover:bg-[#082436] dark:bg-[#66a4c2] dark:text-[#0b1620] dark:hover:bg-[#7fb5cf]' : 'cursor-not-allowed bg-[#e2e8f0] text-[#94a3b8] dark:bg-[#334155] dark:text-[#475569]'}`}>
                <FiSend size={15} />
              </button>
            </div>
          </div>
        </div>
        {mode === 'task' && layer !== 'user' && targets && itemOpts.length === 0 && (
          <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
            {layer === 'organisation' ? (
              <>No organisations on the server yet.{browserOnly.length > 0 && <> Your organisations in the app ({browserOnly.map((o) => o.name).join(', ')}) are kept in this browser only, so the Co-designer cannot work in them yet.</>} Ask it to “create an organisation called …” and it will appear here.</>
            ) : layer === 'project' ? 'No projects on the server yet. Ask the Co-designer to create one, or work in My workspace.'
              : 'No designs saved on the server yet. Designs the Co-designer saves (“save it”) appear here.'}
          </p>
        )}
        {mode === 'task' && needsItem && itemOpts.length > 0 && <p className="mt-2 text-center text-xs text-amber-700 dark:text-amber-300">{LISTS[layer].pick} to send.</p>}
        <p className={`mt-2 text-center text-[11px] ${tooLong ? 'text-red-600' : 'text-[#94a3b8]'}`}>
          {tooLong ? `Too long with the attached design (${full.length.toLocaleString('en-GB')} / ${MAX_PROMPT.toLocaleString('en-GB')} characters).`
            : mode === 'task' ? 'Design mode can run designs and, when asked, create projects or organisations on the server. Check every result before use.'
              : 'Enter to send, Shift+Enter for a new line. AI answers can be wrong: check them against the code.'}
        </p>
      </div>
      {picking && (
        <Modal title="Attach a saved design" onClose={() => setPicking(false)}>
          {myDesigns.length === 0 ? <p>You have no saved designs yet.</p> : (
            <ul className="max-h-80 divide-y divide-[#e2e8f0] overflow-y-auto dark:divide-[#334155]">
              {myDesigns.map((d) => (
                <li key={`${d.element}:${d.id}`}>
                  <button type="button" onClick={() => { setAttach(`${d.element}:${d.id}`); setTakeover(false); setPicking(false) }}
                    className="flex w-full items-center justify-between gap-2 px-1 py-2 text-left hover:bg-[#f1f5f9] dark:hover:bg-[#334155]">
                    <span className="min-w-0 truncate">{d.name || 'Untitled'}</span>
                    <span className="flex-shrink-0 font-mono text-[10px] uppercase text-[#64748b]">{ELEMENTS[d.element]?.label} {d.status && <span className={STATUS_CLS[d.status]}>{d.status}</span>}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-[#64748b]">The design's main inputs and results are added to your message so the Co-designer can continue from it.</p>
        </Modal>
      )}
    </form>
  )
}

// How full the conversation is, as a small ring (amber near the limit).
function UsageRing({ usage }) {
  const pct = Math.max(0, Math.min(100, usage.percentage || 0))
  const r = 7
  const c = 2 * Math.PI * r
  const tip = `Conversation ${pct}% full (${usage.used.toLocaleString('en-GB')} of ${usage.limit.toLocaleString('en-GB')} characters)${usage.warning ? '. Start a new conversation soon.' : ''}`
  return (
    <span className="inline-flex items-center gap-1.5" title={tip} aria-label={tip}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="-rotate-90">
        <circle cx="9" cy="9" r={r} fill="none" strokeWidth="2" className="stroke-[#e2e8f0] dark:stroke-[#334155]" />
        <circle cx="9" cy="9" r={r} fill="none" strokeWidth="2" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)}
          className={usage.warning ? 'stroke-amber-500' : 'stroke-[#0A2F44] dark:stroke-[#66a4c2]'} />
      </svg>
      <span className={`font-mono text-[10px] ${usage.warning ? 'text-amber-600' : 'text-[#94a3b8]'}`}>{pct}%</span>
    </span>
  )
}

function RenameModal({ c, onClose, onDone }) {
  const [title, setTitle] = useState(c.title)
  const [err, setErr] = useState('')
  const save = async () => {
    try { await coDesignerApi.rename(c.id, title); onDone() } catch (e) { setErr(e.message) }
  }
  return (
    <Modal title="Rename conversation" onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" onClick={save} disabled={!title.trim()}>Save</Btn></>}>
      {err && <Notice tone="error">{err}</Notice>}
      <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} autoFocus aria-label="Conversation title" />
    </Modal>
  )
}
