// /external-design (and a project's /external-design): external engineering
// files kept in Sphere Design-Hub and edited through the SDH Sync desktop
// companion. Same endpoints and rules as the struct-design-hub-web frontend
// (API apps/results): list = /quick-results/ + each project's /work/ tab
// (rows with source "external"), create = /external/create/, open =
// /external/open/<id>/, stop, download, rename / delete = /results/<id>/.
// What each person may do comes from the row's `permissions` (open and
// download: anyone who sees it; sync, rename, stop, delete: its creator).
// File-based: nothing is installed inside the external application.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { FiDownload, FiUpload, FiPlay, FiSquare, FiTrash2, FiPlus, FiMonitor, FiFolder, FiEdit3, FiRefreshCw, FiCheckCircle, FiEdit2 } from 'react-icons/fi'
import { SDH_SYNC_DOWNLOAD_URL } from '../../config/sdhSync'
import AccountLayout from '../../components/layout/AccountLayout'
import Dropdown from '../../components/Dropdown'
import { useWorkspace } from '../../contexts/WorkspaceContext'
import { externalApi } from '../../services/accountsApi'
import { ALL_WS } from '../../utils/projects'
import { Panel, Btn, Notice, Modal, Field, TextInput, Th, Empty } from '../org/orgUi'
import { fmtTs } from '../org/orgFormat'

const DOWNLOAD_URL = SDH_SYNC_DOWNLOAD_URL
const POLL_MS = 15000
const serverProject = (appId) => (typeof appId === 'string' && appId.startsWith('sp-') ? Number(appId.slice(3)) : null)

// the applications the API's /external/create/ accepts (web frontend's list; it
// sends "etab" for ETABS, which the API refuses: the API key is "etabs")
const SOFTWARE = [
  { key: 'autocad', name: 'AutoCAD' },
  { key: 'etabs', name: 'ETABS' },
  { key: 'revit', name: 'Revit' },
  { key: 'sap2000', name: 'SAP2000' },
  { key: 'tekla', name: 'Tekla' },
]
const MAX_PACKAGE_MB = 20

const STEPS = [
  { icon: FiMonitor, title: 'Open in SDH Sync', text: 'The desktop companion retrieves the package from the SDH bucket.' },
  { icon: FiFolder, title: 'Local folder', text: 'It places the files in a folder SDH Sync manages on your computer.' },
  { icon: FiEdit3, title: 'Edit and save', text: 'Work in the external application as usual, then save.' },
  { icon: FiRefreshCw, title: 'Synced back', text: 'SDH Sync detects the save and pushes the update to the project.' },
]

async function sha256(file) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// SDH Sync makes a folder with the design's name
const BAD_NAME = /[\\/:*?"<>|]|\.$/
const appName = (key) => SOFTWARE.find((s) => s.key === key)?.name || key || 'External'
const can = (d, what) => !!d.permissions?.[what]
const running = (d) => (d.agent_status || '').toLowerCase() === 'running'

// quick work + every project's work tab, external rows only
async function loadExternal(projects) {
  const [quick, ...works] = await Promise.all([
    externalApi.quick(),
    ...projects.map((p) => externalApi.projectWork(p.server_id).catch(() => null)),   // no access to a project: skip it
  ])
  const rows = (quick?.results || []).filter((r) => r.source === 'external')
    .map((r) => ({ ...r, project_id: null, project_name: '', owner_username: '' }))
  const canCreate = {}
  works.forEach((w, i) => {
    if (!w) return
    const p = projects[i]
    canCreate[p.server_id] = !!w.can_create
    for (const u of w.users || []) {
      for (const f of u.files || []) {
        if (f.source === 'external') rows.push({ ...f, project_id: p.server_id, project_name: p.name, owner_username: u.user })
      }
    }
  })
  rows.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
  return { designs: rows, canCreate }
}

const ago = (iso) => {
  if (!iso) return ''
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : fmtTs(iso)
}

export default function ExternalDesignPage() {
  const { projectId } = useParams()   // opened from a project: that project is the default
  const { listUserProjects, workspaces } = useWorkspace()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState(null)
  const [scope, setScope] = useState(projectId && serverProject(projectId) ? String(serverProject(projectId)) : 'all')
  const [busy, setBusy] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [renaming, setRenaming] = useState(null)

  // server projects this account can see; which ones it may add work to comes from each work tab's can_create
  const projects = useMemo(() => listUserProjects(ALL_WS).filter((p) => p.server_id && p.status !== 'archived'), [listUserProjects])
  const projectsKey = projects.map((p) => `${p.server_id}:${p.name}`).join('|')
  const orgName = useMemo(() => Object.fromEntries((workspaces || []).map((w) => [w.id, w.name])), [workspaces])
  const projectsRef = useRef(projects)
  useEffect(() => { projectsRef.current = projects }, [projects])

  const load = useCallback(async () => {
    try { setData(await loadExternal(projectsRef.current)); setError('') } catch (e) { setError(e.message) }
  }, [])
  useEffect(() => {
    Promise.resolve().then(load)
    const t = setInterval(() => { if (document.visibilityState !== 'hidden') load() }, POLL_MS)
    return () => clearInterval(t)
  }, [load, projectsKey])

  const act = async (key, fn, okText) => {
    setBusy(key); setMsg(null)
    try {
      const r = await fn()
      const text = typeof okText === 'function' ? okText(r) : okText
      if (text) setMsg({ tone: 'ok', text })
      await load()
    } catch (e) { setMsg({ tone: 'error', text: e.message }) }
    setBusy(null)
  }

  const download = (d) => act(`dl${d.id}`, async () => {
    let r
    try { r = await externalApi.download(d.id) } catch (e) {
      if (e.status === 404) throw new Error(`“${d.name}” has no package yet: it appears after its first sync from SDH Sync.`)
      throw e
    }
    // a ZIP: the browser saves it and stays on this page (no new tab to be blocked or left empty)
    const link = document.createElement('a')
    link.href = r.file_url; link.download = `${d.name}.zip`; link.rel = 'noopener'
    document.body.appendChild(link); link.click(); link.remove()
  })
  const open = (d) => act(`open${d.id}`, () => externalApi.open(d.id), (r) => (r?.message === 'Already running'
    ? `“${d.name}” is already open in SDH Sync.`
    : `Opening “${d.name}” in SDH Sync: it picks it up within a minute (or press Fetch in SDH Sync). SDH Sync must be running and signed in with this account.`))
  const stop = (d) => act(`stop${d.id}`, () => externalApi.stop(d.id), `“${d.name}” stopped in SDH Sync.`)

  const designs = (data?.designs || []).filter((d) => scope === 'all' || (scope === 'quick' ? !d.project_id : String(d.project_id) === scope))
  const editable = projects.filter((p) => data?.canCreate?.[p.server_id]).map((p) => ({ ...p, organisation_name: orgName[p.workspace_id] || '' }))
  const rowProps = { busy, open, stop, download, onRename: setRenaming, onDelete: setDeleting,
    onUploaded: (text) => { setMsg({ tone: 'ok', text }); load() }, onUploadError: (text) => setMsg({ tone: 'error', text }) }

  return (
    <AccountLayout title="External Design" subtitle="Engineering files from external applications, kept in sync with SDH Sync">
      <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
        {error && <Notice tone="error">{error}</Notice>}
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

        <SyncStatus />

        <div className="grid grid-cols-1 gap-4 sm:gap-6 2xl:grid-cols-[minmax(0,1fr)_24rem]">
          <Panel index="01" title={`External designs · ${designs.length}`} bodyClass="" className="min-w-0"
            actions={<div className="w-full min-w-[12rem] sm:w-56"><Dropdown value={scope} onChange={setScope}
              options={[{ value: 'all', label: 'All' }, { value: 'quick', label: 'Quick Design' }, ...projects.map((p) => ({ value: String(p.server_id), label: p.name }))]} /></div>}>
            {!data && !error && <Empty>Loading…</Empty>}
            {data && designs.length === 0 && <Empty>No external designs here yet. Create one under “New external design”.</Empty>}
            {designs.length > 0 && (
              <>
                {/* phones and tablets (the sidebar takes room from md): one card per design */}
                <ul className="divide-y divide-[#e2e8f0] lg:hidden dark:divide-[#334155]" data-external-cards>
                  {designs.map((d) => (
                    <li key={d.id} data-external={d.name} className="space-y-3 px-4 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <DesignName d={d} />
                        <AgentChip d={d} />
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                        <dt className="text-[#94a3b8]">Where</dt><dd className="truncate text-right text-[#334155] dark:text-[#cbd5e1]">{d.project_name || 'Quick Design'}</dd>
                        <dt className="text-[#94a3b8]">Updated</dt><dd className="text-right text-[#334155] dark:text-[#cbd5e1]">{ago(d.updated_at) || '—'}{d.version ? ` · v${d.version}` : ''}</dd>
                      </dl>
                      <RowActions d={d} {...rowProps} stretch />
                    </li>
                  ))}
                </ul>
                {/* wider screens: table */}
                <div className="hidden lg:block">
                  <table className="w-full table-fixed text-sm">
                    <colgroup><col /><col className="w-[20%]" /><col className="w-[13%]" /><col className="w-[36%] xl:w-[32%]" /></colgroup>
                    <thead><tr className="border-b border-[#e2e8f0] dark:border-[#334155]"><Th>Design</Th><Th>Where</Th><Th>SDH Sync</Th><Th className="text-right">Actions</Th></tr></thead>
                    <tbody className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
                      {designs.map((d) => (
                        <tr key={d.id} data-external={d.name} className="align-top hover:bg-[#f8fafc] dark:hover:bg-[#172030]">
                          <td className="px-4 py-3"><DesignName d={d} /><div className="mt-0.5 text-[11px] text-[#94a3b8]">Updated {ago(d.updated_at) || '—'}{d.version ? ` · v${d.version}` : ''}</div></td>
                          <td className="truncate px-4 py-3 text-[#334155] dark:text-[#cbd5e1]" title={d.project_name || 'Quick Design'}>{d.project_name || 'Quick Design'}</td>
                          <td className="px-4 py-3"><AgentChip d={d} /></td>
                          <td className="px-4 py-3"><RowActions d={d} {...rowProps} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <p className="border-t border-[#e2e8f0] px-4 py-2 text-xs text-[#64748b] dark:border-[#334155] dark:text-[#94a3b8]">
              Anyone who can see an external design can open it in SDH Sync and download it. Only the person who created it can push changes, rename, stop or delete it.
            </p>
          </Panel>

          <CreateExternal projects={editable} defaultProject={projectId && serverProject(projectId) ? String(serverProject(projectId)) : ''}
            onCreated={(d) => { setMsg({ tone: 'ok', text: `“${d.name}” created. Open it in SDH Sync to start working on it.` }); load() }} />
        </div>
      </div>

      {deleting && (
        <Modal title="Delete external design" onClose={() => setDeleting(null)}
          footer={<><Btn onClick={() => setDeleting(null)}>Cancel</Btn>
            <Btn variant="danger" onClick={() => { const d = deleting; setDeleting(null); act(`del${d.id}`, () => externalApi.remove(d.id), `“${d.name}” deleted.`) }}>Delete</Btn></>}>
          <p>Delete “{deleting.name}” and its synced package? Copies already on people’s computers are not removed.</p>
        </Modal>
      )}
      {renaming && <RenameModal design={renaming} onClose={() => setRenaming(null)}
        onSave={(name) => { const d = renaming; setRenaming(null); act(`ren${d.id}`, () => externalApi.rename(d.id, name), `Renamed to “${name}”.`) }} />}
    </AccountLayout>
  )
}

function DesignName({ d }) {
  return (
    <div className="min-w-0">
      <div className="truncate font-medium text-[#0F172A] dark:text-white" title={d.name}>{d.name}</div>
      <div className="truncate font-mono text-[11px] uppercase text-[#64748b] dark:text-[#94a3b8]">
        {appName(d.external_software)} · {d.is_owner ? 'yours' : d.owner_username ? `by ${d.owner_username}` : 'shared'}
        {d.transferred_from ? ` · from ${d.transferred_from}` : ''}
      </div>
    </div>
  )
}

// agent_status is per person: whether this account has it open in SDH Sync
function AgentChip({ d }) {
  return running(d)
    ? <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-300 px-2 py-0.5 text-xs text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-400" data-in-sync><FiCheckCircle /> Running</span>
    : <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#cbd5e1] px-2 py-0.5 text-xs text-[#64748b] dark:border-[#475569] dark:text-[#94a3b8]">Stopped</span>
}

function RowActions({ d, busy, open, stop, download, onRename, onDelete, onUploaded, onUploadError, stretch = false }) {
  // cards (phones): the main action takes the first row, the others share the second
  const grow = stretch ? 'flex-1' : ''
  const main = `whitespace-nowrap ${stretch ? 'basis-full' : ''}`
  return (
    <div className={`flex flex-wrap gap-1.5 ${stretch ? '' : 'justify-end'}`}>
      {running(d)
        ? (can(d, 'can_stop') && <Btn size="sm" className={main} disabled={busy === `stop${d.id}`} onClick={() => stop(d)}><FiSquare /> Stop</Btn>)
        : (can(d, 'can_open') && <Btn size="sm" variant="primary" className={main} disabled={busy === `open${d.id}`} data-open onClick={() => open(d)}><FiPlay /> Open in SDH Sync</Btn>)}
      {can(d, 'can_download') && <Btn size="sm" className={grow} data-download disabled={busy === `dl${d.id}`} onClick={() => download(d)}><FiDownload /> Download</Btn>}
      {can(d, 'can_sync') && <UploadButton design={d} className={grow} onDone={onUploaded} onError={onUploadError} />}
      {can(d, 'can_rename') && <Btn size="sm" aria-label={`Rename ${d.name}`} title="Rename" onClick={() => onRename(d)}><FiEdit2 /></Btn>}
      {can(d, 'can_delete') && <Btn size="sm" variant="dangerOutline" aria-label={`Delete ${d.name}`} title="Delete" onClick={() => onDelete(d)}><FiTrash2 /></Btn>}
    </div>
  )
}

function RenameModal({ design, onClose, onSave }) {
  const [name, setName] = useState(design.name || '')
  const [err, setErr] = useState('')
  const save = (e) => {
    e?.preventDefault()
    const v = name.trim()
    if (!v) { setErr('Design name required.'); return }
    if (BAD_NAME.test(v)) { setErr('SDH Sync makes a folder with this name: leave out \\ / : * ? " < > | and a final dot.'); return }
    if (v === design.name) { onClose(); return }
    onSave(v)
  }
  return (
    <Modal title="Rename external design" onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" onClick={save}>Save</Btn></>}>
      <form onSubmit={save}>
        <Field label="Name" error={err}><TextInput autoFocus value={name} maxLength={255} onChange={(e) => { setName(e.target.value); setErr('') }} /></Field>
      </form>
    </Modal>
  )
}

function SyncStatus() {
  return (
    <section className="overflow-hidden rounded-xl border border-[#e2e8f0] bg-white dark:border-[#334155] dark:bg-[#1f2937]" data-sync-status>
      <div className="flex flex-col gap-3 border-b border-[#e2e8f0] px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:px-5 dark:border-[#334155]">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f1f5f9] text-[#0A2F44] dark:bg-[#0f172a] dark:text-[#66a4c2]"><FiMonitor /></span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#0F172A] dark:text-white">SDH Sync</p>
            <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
              Install SDH Sync and sign in with this account; it checks for designs to open once a minute.
              {' '}Supported: {SOFTWARE.map((s) => s.name).join(', ')}.
            </p>
          </div>
        </div>
        {DOWNLOAD_URL
          ? <a href={DOWNLOAD_URL} download rel="noopener noreferrer" className="w-full sm:w-auto"><Btn variant="primary" className="w-full justify-center sm:w-auto"><FiDownload /> Download SDH Sync</Btn></a>
          : <Link to="/agent" className="w-full sm:w-auto"><Btn className="w-full justify-center sm:w-auto"><FiDownload /> Get SDH Sync</Btn></Link>}
      </div>
      <ol className="grid grid-cols-1 divide-y divide-[#e2e8f0] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 dark:divide-[#334155]">
        {STEPS.map((s, i) => { const Icon = s.icon; return (
          <li key={s.title} className="flex gap-3 px-5 py-4">
            <span className="font-mono text-xs text-[#0A2F44] dark:text-[#66a4c2]">0{i + 1}</span>
            <div><p className="flex items-center gap-1.5 text-sm font-medium text-[#0F172A] dark:text-white"><Icon /> {s.title}</p><p className="mt-0.5 text-xs text-[#64748b] dark:text-[#94a3b8]">{s.text}</p></div>
          </li>
        ) })}
      </ol>
      <p className="border-t border-[#e2e8f0] px-5 py-2 text-[11px] text-[#94a3b8] dark:border-[#334155]">File-based synchronisation: SDH Sync exchanges saved packages. It is not a plug-in and installs nothing inside the external application.</p>
    </section>
  )
}

function CreateExternal({ projects, defaultProject, onCreated }) {
  const [name, setName] = useState('')
  const [app, setApp] = useState(SOFTWARE[0].key)
  const [where, setWhere] = useState(defaultProject || 'quick')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  // a project the user cannot add work to (or not loaded yet) falls back to Quick Design
  const target = where === 'quick' || projects.some((p) => String(p.server_id) === where) ? where : 'quick'
  const submit = async (e) => {
    e?.preventDefault()
    if (!name.trim()) { setErr('Workspace name required, for example “General arrangement”.'); return }
    if (BAD_NAME.test(name.trim())) { setErr('SDH Sync makes a folder with this name: leave out \\ / : * ? " < > | and a final dot.'); return }
    setBusy(true); setErr('')
    try {
      const r = await externalApi.create(name.trim(), app, target === 'quick' ? null : Number(target))
      setName(''); onCreated({ id: r?.result_id, name: r?.name || name.trim() })
    } catch (e2) { setErr(e2.message) }
    setBusy(false)
  }
  return (
    <Panel index="02" title="New external design" bodyClass="p-4" className="min-w-0">
      <form onSubmit={submit} className="space-y-4" data-create-external>
        <Field label="Name" error={err}><TextInput value={name} onChange={(e) => { setName(e.target.value); setErr('') }} maxLength={255} placeholder="e.g. General arrangement, Level 1" /></Field>
        <Field label="Application">
          <Dropdown value={app} onChange={setApp} options={SOFTWARE.map((s) => ({ value: s.key, label: s.name }))} />
        </Field>
        <Field label="Where" hint={target === 'quick' ? 'Only you see it, under Quick Design.' : 'Everyone in the project sees it; only you push changes to it.'}>
          <Dropdown value={target} onChange={setWhere} options={[{ value: 'quick', label: 'Quick Design (just me)' }, ...projects.map((p) => ({ value: String(p.server_id), label: `${p.name}${p.organisation_name ? ` · ${p.organisation_name}` : ''}` }))]} />
        </Field>
        <Btn type="submit" variant="primary" className="w-full" disabled={busy}><FiPlus /> {busy ? 'Creating…' : 'Create'}</Btn>
        <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">Then use <strong>Open in SDH Sync</strong>: the files appear in SDH Sync’s folder on your computer, ready to open in {appName(app)}. Projects are listed where your project role lets you add work.</p>
      </form>
    </Panel>
  )
}

// The creator can also start from files they already have: a ZIP package, as SDH Sync sends it.
function UploadButton({ design, onDone, onError, className = '' }) {
  const maxMb = MAX_PACKAGE_MB
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/\.zip$/i.test(file.name)) { onError('Upload the files as one ZIP package.'); return }
    if (file.size > maxMb * 1024 * 1024) { onError(`The package is larger than ${maxMb} MB.`); return }
    setBusy(true)
    try {
      const r = await externalApi.upload(design.id, file, await sha256(file))
      onDone(r?.message === 'No changes' ? `“${design.name}” already has this package.` : `Package uploaded to “${design.name}”.`)
    } catch (err) { onError(err.message) }
    setBusy(false)
  }
  return (
    <>
      <Btn size="sm" className={className} disabled={busy} onClick={() => ref.current?.click()} title="Upload a ZIP package" data-upload><FiUpload /> {busy ? 'Uploading…' : 'Upload'}</Btn>
      <input ref={ref} type="file" accept=".zip,application/zip" hidden onChange={pick} />
    </>
  )
}
