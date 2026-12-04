// Quick Design and the project design hub: two tabs of tools.
//   Internal tools  the Eurocode 2 elements (passed in as children)
//   External tools  external design applications (AutoCAD, Revit, ...), edited
//                   on the user's computer through SDH Sync. Starting one makes
//                   an external design (API /external/create/) in Quick Design
//                   (projectId null) or in the project, then it can be opened in
//                   SDH Sync. The list of external designs is on /external-design.
import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { FiLayers, FiMonitor, FiPlus, FiPlay, FiExternalLink, FiPenTool, FiBox, FiGrid, FiActivity, FiTool } from 'react-icons/fi'
import { externalApi } from '../../services/accountsApi'
import { Btn, Field, TextInput, Notice, Modal, CARD_CLASS } from '../../pages/org/orgUi'

// the applications the API's /external/create/ accepts
const EXTERNAL_TOOLS = [
  { key: 'autocad', name: 'AutoCAD', kind: 'Drawings', icon: FiPenTool, text: 'General arrangements, sections and details as DWG drawings.' },
  { key: 'revit', name: 'Revit', kind: 'BIM model', icon: FiBox, text: 'The building information model: structure, levels, sheets.' },
  { key: 'tekla', name: 'Tekla', kind: 'Detailing model', icon: FiGrid, text: 'Steel and concrete detailing models with bar and member schedules.' },
  { key: 'etabs', name: 'ETABS', kind: 'Building analysis', icon: FiActivity, text: 'Frame and lateral analysis of the building model.' },
  { key: 'sap2000', name: 'SAP2000', kind: 'General analysis', icon: FiTool, text: 'General structural analysis models.' },
]

const KEY = 'design_tools_tab'
const BAD_NAME = /[\\/:*?"<>|]|\.$/   // SDH Sync makes a folder with the design's name

export default function ToolTabs({ children, internalCount, projectId = null, listPath = '/external-design', canExternal = true, externalNote = '' }) {
  const [tab, setTabState] = useState(() => { try { return sessionStorage.getItem(KEY) === 'external' ? 'external' : 'internal' } catch { return 'internal' } })
  const setTab = (t) => { setTabState(t); try { sessionStorage.setItem(KEY, t) } catch { /* blocked */ } }
  const [starting, setStarting] = useState(null)   // tool being started
  const [made, setMade] = useState(null)           // { id, name, tool }
  const [msg, setMsg] = useState(null)

  const tabBtn = (id, label, Icon, count) => (
    <button type="button" role="tab" aria-selected={tab === id} data-tools-tab={id} onClick={() => setTab(id)}
      className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold uppercase tracking-wider transition-colors ${tab === id
        ? 'border-[#0A2F44] text-[#0A2F44] dark:border-[#66a4c2] dark:text-[#66a4c2]'
        : 'border-transparent text-[#64748b] hover:text-[#0F172A] dark:text-[#94a3b8] dark:hover:text-white'}`}>
      <Icon /> {label} <span className="font-mono text-[11px] font-normal">{count}</span>
    </button>
  )

  const openInSync = async () => {
    setMsg(null)
    try {
      const r = await externalApi.open(made.id)
      setMsg({ tone: 'ok', text: r?.message === 'Already running'
        ? `“${made.name}” is already open in SDH Sync.`
        : `Opening “${made.name}” in SDH Sync: it picks it up within a minute (or press Fetch in SDH Sync). SDH Sync must be running and signed in with this account.` })
    } catch (e) { setMsg({ tone: 'error', text: e.message }) }
  }

  return (
    <section data-tool-tabs>
      <div role="tablist" aria-label="Design tools" className="mb-4 flex flex-wrap gap-1 border-b border-[#e2e8f0] dark:border-[#334155]">
        {tabBtn('internal', 'Internal tools', FiLayers, internalCount)}
        {tabBtn('external', 'External tools', FiMonitor, EXTERNAL_TOOLS.length)}
      </div>

      {tab === 'internal' ? children : (
        <div className="space-y-4" data-external-tools>
          <p className="max-w-3xl text-sm text-[#64748b] dark:text-[#94a3b8]">
            Work in your own design software. Each external design is a folder of files kept in Sphere Design Hub{projectId ? ' with this project' : ''};
            the <strong>SDH Sync</strong> desktop app brings it to your computer, opens it in the application and sends your saved changes back.
          </p>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          {made && (
            <Notice tone="ok">
              <span>“{made.name}” ({made.tool}) is ready. </span>
              <span className="mt-2 flex flex-wrap gap-2">
                <Btn size="sm" variant="primary" onClick={openInSync}><FiPlay /> Open in SDH Sync</Btn>
                <Link to={listPath}><Btn size="sm"><FiExternalLink /> All external designs</Btn></Link>
              </span>
            </Notice>
          )}
          {!canExternal && externalNote && <Notice tone="info">{externalNote}</Notice>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {EXTERNAL_TOOLS.map((t) => (
              <div key={t.key} data-tool={t.key} className={`flex h-full flex-col p-4 ${CARD_CLASS}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded border border-[#cbd5e1] text-[#0A2F44] dark:border-[#475569] dark:text-[#66a4c2]"><t.icon /></span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#94a3b8]">{t.kind}</span>
                </div>
                <h3 className="mt-3 text-sm font-semibold text-[#0F172A] dark:text-white">{t.name}</h3>
                <p className="mt-1 text-xs text-[#64748b] dark:text-[#94a3b8]">{t.text}</p>
                <div className="mt-auto pt-4">
                  <Btn size="sm" variant="primary" className="w-full" disabled={!canExternal} onClick={() => { setMsg(null); setStarting(t) }}>
                    <FiPlus /> New {t.name} design
                  </Btn>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
            Open, download, upload and delete external designs on the <Link className="font-semibold underline" to={listPath}>External Design</Link> page.
          </p>
        </div>
      )}

      {starting && (
        <StartDialog tool={starting} projectId={projectId} onClose={() => setStarting(null)}
          onMade={(r) => { setStarting(null); setMade({ ...r, tool: starting.name }) }} />
      )}
    </section>
  )
}

function StartDialog({ tool, projectId, onClose, onMade }) {
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e?.preventDefault()
    const n = name.trim()
    if (!n) { setErr('Give it a name, for example “General arrangement”.'); return }
    if (BAD_NAME.test(n)) { setErr('SDH Sync makes a folder with this name: leave out \\ / : * ? " < > | and a final dot.'); return }
    setBusy(true); setErr('')
    try {
      const r = await externalApi.create(n, tool.key, projectId)
      onMade({ id: r?.result_id, name: r?.name || n })
    } catch (e2) { setErr(e2.message); setBusy(false) }
  }
  return (
    <Modal title={`New ${tool.name} design`} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" type="submit" form="start-external" disabled={busy}>{busy ? 'Creating…' : 'Create'}</Btn></>}>
      <form id="start-external" onSubmit={submit} className="space-y-3" data-start-external={tool.key}>
        <Field label="Name" error={err} hint={projectId ? 'Everyone in the project sees it; only you push changes to it.' : 'Only you see it, under Quick Design.'}>
          <TextInput value={name} onChange={(e) => { setName(e.target.value); setErr('') }} maxLength={255} placeholder="e.g. General arrangement, Level 1" autoFocus />
        </Field>
        <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">Then use <strong>Open in SDH Sync</strong>: the files appear in SDH Sync’s folder on your computer, ready to open in {tool.name}.</p>
      </form>
    </Modal>
  )
}
