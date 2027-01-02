// /detailing: reinforcement detailing of whole floors from their general
// arrangements. Each tab under the header is a building; inside it every floor,
// from the foundation to the roof, has its own labelled tab. Buildings are kept
// in this browser as you work (jobStore) and in Saved Designs when you save.
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { FiCheck, FiChevronDown, FiCopy, FiDownload, FiEdit2, FiFolder, FiPlus, FiSave, FiTrash2 } from 'react-icons/fi'
import { NotSaved, SavedDesignRows, TopBtn } from '../../components/results/DesignTopBar'
import AccountLayout from '../../components/layout/AccountLayout'
import Dropdown from '../../components/Dropdown'
import ConversationTabs from '../codesigner/ConversationTabs'
import { Btn, Field, Modal, Notice, Panel, TextInput, Th } from '../org/orgUi'
import { useAuth } from '../../contexts/AuthContext'
import { useWorkspace } from '../../contexts/WorkspaceContext'
import { deleteDesign, listElementDesigns, openDesign, saveDesign } from '../../utils/savedDesigns'
import { ALL_WS } from '../../utils/projects'
import { projectEditable } from '../../utils/orgRbac'
import FloorWorkspace from './FloorWorkspace'
import StartScreen from './StartScreen'
import BuildingPdf from './BuildingPdf'
import { dropJob, listJobs, putJob } from './jobStore'
import { LABELS, copyFloor, inOrder, isCurrent, jobKey, newFloorOf, newJob, nextLabel, packJob, steelOf } from './floorModel'
import { labelFromName, readFloor } from './readFloor'

const SUB = 'text-[#64748b] dark:text-[#94a3b8]'
const LAST = 'detailing_last'        // sessionStorage: the building and floor last open

export default function DetailingPage() {
  const { user } = useAuth()
  const { workspaces, listUserProjects } = useWorkspace()
  const { state } = useLocation(), navigate = useNavigate()
  const me = user?.id || 'guest'
  const [jobs, setJobs] = useState(null)
  const [jobId, setJobId] = useState(null)
  const [floorId, setFloorId] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [modal, setModal] = useState(null)         // { kind, ... }
  const [toast, setToast] = useState('')
  const [printing, setPrinting] = useState(false)
  const loadedFor = useRef(null)                   // whose buildings are in `jobs`
  const stored = useRef(new Map())                 // job id -> the object last written

  // ---- load, and take in a building opened from Saved Designs
  const opened = state?.detailingJob, openedId = state?.savedDesignId
  useEffect(() => {
    if (!opened && loadedFor.current === me) return undefined      // the address was only tidied after opening one
    let live = true
    listJobs(me).catch(() => { setNote('This browser does not allow storage, so save the building to keep it.'); return [] }).then((list) => {
      if (!live) return
      loadedFor.current = me
      let all = list, go = null
      if (opened) {
        go = list.find((j) => j.saved?.id === openedId)
        if (!go) { go = { ...opened, id: `job-${openedId}`, user: me, created: Date.now(), saved: { id: openedId, key: jobKey(opened) } }; all = [go, ...list] }
        navigate('/detailing', { replace: true })
      } else {
        let last = {}
        try { last = JSON.parse(sessionStorage.getItem(LAST)) || {} } catch { /* none */ }
        if (last.job !== null) go = list.find((j) => j.id === last.job) || list[0]
        if (go && go.floors.some((f) => f.id === last.floor)) setFloorId(last.floor)
      }
      list.forEach((j) => stored.current.set(j.id, j))
      setJobs(all); setJobId(go?.id || null)
    })
    return () => { live = false }
  }, [me, opened, openedId, navigate])

  // ---- keep every change in this browser
  useEffect(() => {
    if (!jobs) return undefined
    const write = () => jobs.forEach((j) => {
      if (stored.current.get(j.id) === j) return
      stored.current.set(j.id, j)
      putJob(j).catch(() => setNote('This building could not be kept in this browser (storage full). Save it to your account.'))
    })
    const t = setTimeout(write, 300)
    return () => { clearTimeout(t); write() }
  }, [jobs])
  useEffect(() => { if (jobs) sessionStorage.setItem(LAST, JSON.stringify({ job: jobId, floor: floorId })) }, [jobs, jobId, floorId])

  const job = jobs?.find((j) => j.id === jobId) || null
  const floor = job && (job.floors.find((f) => f.id === floorId) || job.floors[0])
  const edit = useCallback((id, fn) => setJobs((js) => js.map((j) => (j.id === id ? fn(j) : j))), [])
  const editFloor = (jid, fid) => (fn) => edit(jid, (j) => ({ ...j, floors: j.floors.map((f) => (f.id === fid ? fn(f) : f)) }))

  // ---- uploads: one file fills the open floor; several become a floor each
  const upload = async (files, { name, level } = {}) => {
    setError('')
    const made = [], failed = [], taken = job ? job.floors.filter((f) => f.ga).map((f) => f.label) : []
    for (const [i, f] of files.entries()) {
      setBusy(files.length > 1 ? `Reading ${i + 1} of ${files.length}…` : 'Reading the drawing…')
      try {
        const got = await readFloor(f)
        let label = (files.length === 1 && level) || labelFromName(f.name) || (i === 0 && (level || 'Ground floor'))
        if (!label || taken.includes(label)) label = nextLabel(taken.map((t) => ({ label: t })))
        taken.push(label)
        const base = newFloorOf(label)
        made.push({ ...base, ...got, floor: { ...base.floor, ...got.floor } })
      } catch (e) { failed.push(files.length > 1 ? `${f.name}: ${e.message}` : e.message) }
    }
    setBusy('')
    if (failed.length) (made.length ? setNote : setError)(failed.join(' '))
    if (!made.length) return
    if (job) {
      editFloor(job.id, floor.id)((f) => ({ ...f, ...made[0], id: f.id, label: f.label }))
      return
    }
    const j = { ...newJob(me), name: name || files[0].name.replace(/\.\w+$/, ''), floors: inOrder(made) }
    setJobs((js) => [j, ...js]); setJobId(j.id); setFloorId(j.floors[0].id)
  }

  const openJob = (id) => { setJobId(id); setFloorId(null); setError(''); setNote('') }
  const addFloor = ({ label, from }) => {
    const src = job.floors.find((f) => f.id === from), f = src ? copyFloor(src, label) : newFloorOf(label, { ...floor.floor })
    edit(job.id, (j) => ({ ...j, floors: inOrder([...j.floors, f]) })); setFloorId(f.id); setModal(null)
  }
  const removeJob = async (id) => {
    const rest = jobs.filter((j) => j.id !== id)
    stored.current.delete(id); setJobs(rest); setModal(null)
    if (id === jobId) openJob(rest[0]?.id || null)
    await dropJob(id).catch(() => {})
  }

  const save = async ({ name, project }) => {
    setModal((m) => ({ ...m, busy: true, error: '' }))
    try {
      const named = { ...job, name }, { job: packed, dropped } = packJob(named)
      const done = job.floors.filter((f) => f.run), kg = done.reduce((t, f) => t + steelOf(f), 0)
      const p = project ? projects.find((q) => q.id === project) : null
      const saved = await saveDesign('detailing', {
        name, project: p?.name || '', project_id: p?.id || null, status: null, route: '/detailing',
        subtitle: `${job.floors.length} floor${job.floors.length === 1 ? '' : 's'}${kg ? `, ${kg.toFixed(0)} kg of steel` : ''}`,
        state: { designResult: { kind: 'detailing', steel_kg: Math.round(kg) }, detailingJob: packed },
      })
      const old = job.saved?.id
      edit(job.id, (j) => ({ ...j, name, saved: { id: saved.id, key: jobKey({ ...j, name }), project: p?.id || null } }))
      if (old && old !== saved.id) await deleteDesign('detailing', old).catch(() => {})     // replaced by this one
      setToast(`Saved: ${p ? `${p.name} — ` : ''}${name}`); setTimeout(() => setToast(''), 3000)
      if (dropped) setNote(`The background lines of the largest drawing were left out to fit; the panels and results are all there.`)
      setModal(null)
    } catch (e) { setModal((m) => ({ ...m, busy: false, error: e.message })) }
  }

  const roleIn = Object.fromEntries((workspaces || []).map((w) => [w.id, w.userRole]))
  const projects = modal?.kind === 'save' ? listUserProjects(ALL_WS).filter((p) => projectEditable(p, roleIn[p.workspace_id], user?.id)) : []
  const isSaved = job?.saved && job.saved.key === jobKey(job)
  const ready = job?.floors.filter(isCurrent) || []

  return (
    <AccountLayout title="Detailing" subtitle="Reinforcement drawings and bending schedules for every floor of a building">
      <ConversationTabs noun="building" tour="detailing-buildings" list={(jobs || []).map((j) => ({ id: j.id, title: j.name }))} activeId={jobId} onOpen={openJob}
        onRename={(c) => setModal({ kind: 'rename', id: c.id, value: c.title })} onDelete={(c) => setModal({ kind: 'drop', id: c.id, name: c.title })} />
      <div className="space-y-5 p-4 sm:p-6 lg:p-8">
        {note && <Notice><span>{note}</span> <button type="button" className="ml-2 underline" onClick={() => setNote('')}>Dismiss</button></Notice>}
        {jobs && !job && <div className="flex justify-end"><TopBtn phone icon={FiFolder} label="Open saved building" shortcut="open" hint="Ctrl+O" onClick={() => setModal({ kind: 'open' })} /></div>}
        {jobs && !job && <StartScreen key="new" busy={busy} error={error} onFiles={upload} />}
        {job && (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <nav aria-label="Floors" className="flex min-w-0 flex-1 flex-wrap gap-2">
                {job.floors.map((f) => {
                  const on = f.id === floor.id
                  return (
                    <div key={f.id} data-floor-tab={f.label} className={`flex items-center rounded-lg border text-sm ${on ? 'border-[#0A2F44] bg-[#0A2F44] text-white dark:border-[#66a4c2] dark:bg-[#66a4c2] dark:text-[#0b1620]' : 'border-[#cbd5e1] bg-white text-[#334155] hover:border-[#0A2F44] dark:border-[#475569] dark:bg-[#1f2937] dark:text-[#cbd5e1] dark:hover:border-[#66a4c2]'}`}>
                      <button type="button" aria-current={on ? 'page' : undefined} className="flex items-center gap-1.5 px-3 py-1.5 font-medium" onClick={() => { setFloorId(f.id); setError('') }}>{f.label}{isCurrent(f) && <FiCheck aria-label="detailed" size={14} />}</button>
                      {on && <button type="button" aria-label={`Rename or delete ${f.label}`} className="py-1.5 pl-0.5 pr-2.5 opacity-75 hover:opacity-100" onClick={() => setModal({ kind: 'floor', value: f.label })}><FiChevronDown size={15} /></button>}
                    </div>
                  )
                })}
                <Btn size="sm" onClick={() => setModal({ kind: 'add', label: nextLabel(job.floors), from: '' })}><FiPlus /> Add floor</Btn>
              </nav>
              <div className="flex items-center gap-1">
                {!isSaved && <NotSaved />}
                <TopBtn phone icon={FiFolder} label="Open" shortcut="open" hint="Ctrl+O" onClick={() => setModal({ kind: 'open' })} />
                <TopBtn phone icon={FiSave} label="Save" shortcut="save" hint="Ctrl+S" onClick={() => setModal({ kind: 'save', name: job.name, project: job.saved?.project || '' })} />
              </div>
            </div>
            {floor.ga || floor.panels.length
              ? <FloorWorkspace key={floor.id} data={floor} job={job} onChange={editFloor(job.id, floor.id)} />
              : (
                <StartScreen key={floor.id} first={false} label={floor.label} busy={busy} error={error} onFiles={upload}>
                  {job.floors.some((f) => f.ga) && <div className="mt-5 flex flex-wrap gap-2">{job.floors.filter((f) => f.ga).map((f) => <button key={f.id} type="button" className="inline-flex items-center gap-1.5 rounded border border-white/30 px-3 py-1.5 text-xs text-white hover:bg-white/10" onClick={() => editFloor(job.id, floor.id)((q) => ({ ...copyFloor(f, q.label), id: q.id }))}><FiCopy /> Same as {f.label}</button>)}</div>}
                </StartScreen>
              )}
            {job.floors.length > 1 && (
              <Panel title={`${job.name}: all floors`} bodyClass="overflow-x-auto" actions={<Btn size="sm" disabled={!ready.length || printing} onClick={() => setPrinting(true)}><FiDownload /> {printing ? 'Preparing…' : `PDF of ${ready.length} floor${ready.length === 1 ? '' : 's'}`}</Btn>}>
                <table className="w-full text-sm text-[#334155] dark:text-[#cbd5e1]" data-building-summary>
                  <thead><tr><Th>Floor</Th><Th>Drawing</Th><Th>Panels with bars</Th><Th>Bar marks</Th><Th>Steel (kg)</Th><Th>State</Th></tr></thead>
                  <tbody>
                    {job.floors.map((f) => (
                      <tr key={f.id} className="border-t border-[#e2e8f0] dark:border-[#334155]">
                        <td className="whitespace-nowrap px-4 py-2 font-medium"><button type="button" className="hover:underline" onClick={() => setFloorId(f.id)}>{f.label}</button></td><td className="px-4 py-2">{f.ga?.file || '-'}</td>
                        <td className="px-4 py-2">{f.panels.filter((p) => p.bar && !p.void).length} of {f.panels.filter((p) => !p.void).length}</td><td className="px-4 py-2">{isCurrent(f) ? f.run.det.schedule.length : '-'}</td><td className="px-4 py-2">{isCurrent(f) ? steelOf(f).toFixed(0) : '-'}</td>
                        <td className="px-4 py-2">{isCurrent(f) ? 'Detailed' : f.run ? 'Changed, run again' : f.ga ? 'Not run yet' : 'No drawing'}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-[#e2e8f0] font-semibold dark:border-[#334155]"><td className="px-4 py-2" colSpan={4}>Total of the detailed floors</td><td className="px-4 py-2">{ready.reduce((t, f) => t + steelOf(f), 0).toFixed(0)}</td><td /></tr>
                  </tbody>
                </table>
                <p className={`px-4 py-3 text-xs ${SUB}`}>Bar marks start again at 01 on each floor, so always quote the floor with the mark.</p>
              </Panel>
            )}
          </>
        )}
      </div>

      {toast && <div role="status" className="fixed bottom-4 left-1/2 z-[70] -translate-x-1/2 rounded-lg bg-[#0A2F44] px-4 py-2 text-[13px] text-white shadow-lg">{toast}</div>}
      {printing && <BuildingPdf job={job} floors={ready} onDone={() => setPrinting(false)} />}
      {modal && <Dialog modal={modal} set={setModal} job={job} projects={projects} onSave={save} onAdd={addFloor} onOpenSaved={async (d) => { const e = await openDesign(navigate, d); if (e) setModal({ kind: 'open', error: e }); else setModal(null) }} onDrop={removeJob}
        onRename={(id, v) => { edit(id, (j) => ({ ...j, name: v })); setModal(null) }}
        onFloor={(v) => { editFloor(job.id, floor.id)((f) => ({ ...f, label: v })); edit(job.id, (j) => ({ ...j, floors: inOrder(j.floors) })); setFloorId(floor.id); setModal(null) }}
        onDropFloor={() => { const rest = job.floors.filter((f) => f.id !== floor.id); edit(job.id, (j) => ({ ...j, floors: rest })); setFloorId(rest[0].id); setModal(null) }} />}
    </AccountLayout>
  )
}

function Dialog({ modal: m, set, job, projects, onSave, onAdd, onOpenSaved, onDrop, onRename, onFloor, onDropFloor }) {
  const close = () => set(null), put = (v) => set({ ...m, ...v })
  const cancel = <Btn onClick={close}>Cancel</Btn>
  const taken = (v) => m.kind !== 'rename' && job.floors.some((f) => f.label.trim().toLowerCase() === v.trim().toLowerCase() && !(m.kind === 'floor' && f.label === m.was))
  const quick = (k) => <div className="flex flex-wrap gap-1.5">{LABELS.filter((l) => !job.floors.some((f) => f.label === l)).map((l) => <button key={l} type="button" onClick={() => put({ [k]: l })} className="rounded border border-[#cbd5e1] px-2 py-1 text-xs hover:bg-[#f1f5f9] dark:border-[#475569] dark:hover:bg-[#334155]">{l}</button>)}</div>
  if (m.kind === 'open') {
    const list = listElementDesigns('detailing')
    return <Modal title="Saved buildings" onClose={close} footer={<><Link to="/saved-designs" className="mr-auto text-sm font-medium text-[#0A2F44] hover:underline dark:text-[#66a4c2]">All saved designs</Link>{cancel}</>}>
      {m.error && <Notice tone="error">{m.error}</Notice>}
      {list.length ? <div className="max-h-[55vh] overflow-y-auto"><SavedDesignRows designs={list} onOpen={onOpenSaved} onDelete={async (d) => { try { await deleteDesign('detailing', d.id); put({ error: '' }) } catch (e) { put({ error: e.message }) } }} /></div> : <p>No building has been saved yet. Save keeps one here and on the Saved Designs page.</p>}
    </Modal>
  }
  if (m.kind === 'drop') return <Modal title="Close this building?" onClose={close} footer={<>{cancel}<Btn variant="danger" onClick={() => onDrop(m.id)}>Close building</Btn></>}><p><b>{m.name}</b> and all its floors are removed from these tabs. A copy you saved stays in Saved Designs; anything not saved is lost.</p></Modal>
  if (m.kind === 'rename') return <Modal title="Rename building" onClose={close} footer={<>{cancel}<Btn variant="primary" disabled={!m.value.trim()} onClick={() => onRename(m.id, m.value.trim())}>Rename</Btn></>}><Field label="Building name"><TextInput autoFocus maxLength={80} value={m.value} onChange={(e) => put({ value: e.target.value })} /></Field></Modal>
  if (m.kind === 'floor') {
    const was = m.was ?? m.value
    const dup = m.value.trim().toLowerCase() !== was.trim().toLowerCase() && taken(m.value)
    return <Modal title={was} onClose={close} footer={<>{job.floors.length > 1 && <Btn variant="dangerOutline" className="mr-auto" onClick={onDropFloor}><FiTrash2 /> Delete floor</Btn>}{cancel}<Btn variant="primary" disabled={!m.value.trim() || dup} onClick={() => onFloor(m.value.trim())}><FiEdit2 /> Rename</Btn></>}>
      <Field label="Floor label" error={dup ? 'Another floor has this label.' : ''}><TextInput autoFocus maxLength={40} value={m.value} onChange={(e) => set({ ...m, was, value: e.target.value })} /></Field>{quick('value')}</Modal>
  }
  if (m.kind === 'add') {
    const dup = taken(m.label)
    return <Modal title="Add a floor" onClose={close} footer={<>{cancel}<Btn variant="primary" disabled={!m.label.trim() || dup} onClick={() => onAdd({ label: m.label.trim(), from: m.from })}><FiPlus /> Add floor</Btn></>}>
      <Field label="Floor label" error={dup ? 'Another floor has this label.' : ''}><TextInput autoFocus maxLength={40} value={m.label} onChange={(e) => put({ label: e.target.value })} /></Field>{quick('label')}
      <Field label="Start from" hint="A copy takes the layout and the bars. Change what differs, then run it."><Dropdown value={m.from} options={[{ value: '', label: 'A new drawing' }, ...job.floors.filter((f) => f.ga || f.panels.length).map((f) => ({ value: f.id, label: `Copy of ${f.label}` }))]} onChange={(v) => put({ from: v })} /></Field></Modal>
  }
  return <Modal title="Save building" onClose={close} footer={<>{cancel}<Btn variant="primary" disabled={!m.name.trim() || m.busy} onClick={() => onSave({ name: m.name.trim(), project: m.project })}>{m.busy ? 'Saving…' : 'Save'}</Btn></>}>
    {m.error && <Notice tone="error">{m.error}</Notice>}
    <Field label="Building name"><TextInput autoFocus maxLength={80} value={m.name} onChange={(e) => put({ name: e.target.value })} /></Field>
    <Field label="Save in"><Dropdown value={m.project} options={[{ value: '', label: 'My saved designs (no project)' }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} onChange={(v) => put({ project: v })} /></Field>
    <p>{job.floors.length === 1 ? 'The floor is' : `All ${job.floors.length} floors are`} saved together with the results. {job.saved ? 'This replaces the copy you saved before.' : 'Open it again from Saved Designs.'}</p>
  </Modal>
}
