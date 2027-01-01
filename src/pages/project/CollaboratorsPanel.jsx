// Project Team tab: external collaborators (people from outside the
// organisation, on this project only, as Editor or Viewer). The organisation's
// Owner and Admins invite, change roles, remove and cancel; a collaborator can
// leave. Data: ./collaborators.js
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FiUserPlus, FiTrash2, FiX, FiLogOut, FiGlobe } from 'react-icons/fi'
import Dropdown from '../../components/Dropdown'
import { projectApi } from '../../services/accountsApi'
import { syncProjects } from '../../utils/projectStore'
import { Panel, Btn, Field, TextInput, Notice, Modal, Th, RoleBadge } from '../org/orgUi'
import { fmtDate } from '../org/orgFormat'
import { COLLAB_ROLES } from './collaborators'

const Hint = ({ children }) => <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">{children}</p>

export default function CollaboratorsPanel({ project, user, collab, index = '02' }) {
  const navigate = useNavigate()
  const { data, error, loading, reload } = collab
  const [who, setWho] = useState('')
  const [role, setRole] = useState('editor')
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const [fieldErr, setFieldErr] = useState('')
  const [confirm, setConfirm] = useState(null)   // { kind: 'remove' | 'leave' | 'cancel', row }
  const pid = project.server_id

  if (!pid) {
    return (
      <Panel index={index} title="External collaborators">
        <Hint>This project is kept in this browser only. Sign in so it is saved on the server, then you can invite people from outside {project.organisation_name}.</Hint>
      </Panel>
    )
  }

  const manage = !!data?.can_manage
  const rows = (data?.collaborators || []).filter((c) => !c.in_organisation)   // organisation members: ProjectPeoplePanel
  const invites = data?.invites || []

  const run = async (key, call, ok) => {
    setBusy(key); setMsg(null)
    try {
      await call()
      await reload()
      if (ok) setMsg({ tone: 'ok', text: ok })
      return true
    } catch (e) {
      setMsg({ tone: 'error', text: e.message || 'That did not work.' })
      return false
    } finally { setBusy(null) }
  }

  const invite = async (e) => {
    e.preventDefault()
    const v = who.trim()
    if (!v) { setFieldErr('Enter their email address or username.'); return }
    setFieldErr('')
    setBusy('invite'); setMsg(null)
    try {
      const r = await projectApi.inviteCollaborator(pid, v, role)
      setWho('')
      await reload()
      setMsg({ tone: 'ok', text: `Invitation sent to ${r?.username || v} as ${role === 'editor' ? 'Editor' : 'Viewer'}. They get an email and a notification, and can accept for 7 days.` })
    } catch (err) {
      setFieldErr(err.message || 'The invitation could not be sent.')
    } finally { setBusy(null) }
  }

  const doConfirm = async () => {
    const { kind, row } = confirm
    setConfirm(null)
    if (kind === 'cancel') return run(`c${row.id}`, () => projectApi.cancelCollaboratorInvite(pid, row.id), `Invitation to ${row.email} cancelled.`)
    if (kind === 'remove') return run(`r${row.user_id}`, () => projectApi.removeCollaborator(pid, row.user_id), `${row.name} no longer has access to this project.`)
    // leave
    setBusy('leave')
    try {
      await projectApi.removeCollaborator(pid, row.user_id)
      await syncProjects(user, { fresh: true })
      navigate('/workspace/all/projects', { replace: true })
    } catch (e) { setMsg({ tone: 'error', text: e.message }); setBusy(null) }
  }

  return (
    <Panel index={index} title={`External collaborators · ${rows.length}`} bodyClass=""
      actions={<span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[#94a3b8]"><FiGlobe /> This project only</span>}>
      <div className="space-y-4 px-4 py-4" data-collaborators>
        <Hint>
          People from outside {project.organisation_name} whose expertise this project needs. They see this project, its designs and its discussion,
          nothing else of the organisation. They can be Editors or Viewers only.
          {!manage && !project.external && ' Only the organisation’s Owner and Admins can invite or remove them.'}
        </Hint>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}

        {manage && (
          <form onSubmit={invite} className="grid grid-cols-1 gap-3 rounded-lg border border-[#e2e8f0] p-3 dark:border-[#334155] md:grid-cols-[1fr_200px_auto] md:items-end" data-invite-collaborator>
            <Field label="Email or username" error={fieldErr}>
              <TextInput value={who} onChange={(e) => { setWho(e.target.value); setFieldErr('') }} placeholder="e.g. jane@consult.co.uk or jane_eng" autoComplete="off" />
            </Field>
            <Field label="Role">
              <Dropdown value={role} onChange={setRole} options={COLLAB_ROLES.map((r) => ({ value: r.value, label: r.label }))} />
            </Field>
            <Btn type="submit" variant="primary" disabled={busy === 'invite'}><FiUserPlus /> {busy === 'invite' ? 'Sending…' : 'Invite'}</Btn>
            <div className="md:col-span-3"><Hint>{COLLAB_ROLES.find((r) => r.value === role)?.text} They need a Sphere Design Hub account.</Hint></div>
          </form>
        )}
      </div>

      {loading && !data ? (
        <p className="border-t border-[#e2e8f0] px-4 py-6 text-center text-sm text-[#64748b] dark:border-[#334155]">Loading…</p>
      ) : rows.length === 0 && invites.length === 0 ? (
        <p className="border-t border-[#e2e8f0] px-4 py-6 text-center text-sm text-[#64748b] dark:border-[#334155] dark:text-[#94a3b8]">No external collaborators on this project.</p>
      ) : (
        <div className="overflow-x-auto border-t border-[#e2e8f0] dark:border-[#334155]">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] dark:border-[#334155] dark:bg-[#172030]">
              <tr><Th>Collaborator</Th><Th>Role</Th><Th>Since</Th><Th className="text-right">Actions</Th></tr>
            </thead>
            <tbody className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
              {rows.map((c) => (
                <tr key={`m${c.user_id}`} data-collaborator={c.username}>
                  <td className="px-4 py-2.5">
                    <div className="text-sm font-medium text-[#0F172A] dark:text-white">{c.name}{c.is_you && <span className="ml-2 font-mono text-[10px] uppercase text-[#0A2F44] dark:text-[#66a4c2]">You</span>}</div>
                    <div className="font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">@{c.username}{c.email ? ` · ${c.email}` : ''}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    {manage ? (
                      <div className="w-36">
                        <Dropdown value={c.role} onChange={(v) => v !== c.role && run(`role${c.user_id}`, () => projectApi.setCollaboratorRole(pid, c.user_id, v), `${c.name} is now ${v === 'editor' ? 'an Editor' : 'a Viewer'}.`)}
                          options={COLLAB_ROLES.map((r) => ({ value: r.value, label: r.label }))} />
                      </div>
                    ) : <RoleBadge role={c.role} />}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">{c.joined_at ? fmtDate(c.joined_at) : '-'}</td>
                  <td className="px-4 py-2.5 text-right">
                    {manage && <Btn size="sm" variant="dangerOutline" disabled={busy === `r${c.user_id}`} onClick={() => setConfirm({ kind: 'remove', row: c })}><FiTrash2 /> Remove</Btn>}
                    {c.is_you && <Btn size="sm" variant="dangerOutline" disabled={busy === 'leave'} onClick={() => setConfirm({ kind: 'leave', row: c })}><FiLogOut /> Leave project</Btn>}
                  </td>
                </tr>
              ))}
              {invites.map((i) => (
                <tr key={`i${i.id}`} data-collaborator-invite={i.email}>
                  <td className="px-4 py-2.5">
                    <div className="text-sm text-[#0F172A] dark:text-white">{i.email}</div>
                    <div className="font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">Invited{i.invited_by ? ` by ${i.invited_by}` : ''} · waiting for an answer{i.expires_at ? ` until ${fmtDate(i.expires_at)}` : ''}</div>
                  </td>
                  <td className="px-4 py-2.5"><RoleBadge role={i.role} /></td>
                  <td className="px-4 py-2.5 font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">{i.created_at ? fmtDate(i.created_at) : '-'}</td>
                  <td className="px-4 py-2.5 text-right">
                    <Btn size="sm" disabled={busy === `c${i.id}`} onClick={() => setConfirm({ kind: 'cancel', row: i })}><FiX /> Cancel invitation</Btn>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirm && (
        <Modal title={confirm.kind === 'leave' ? 'Leave project' : confirm.kind === 'remove' ? 'Remove collaborator' : 'Cancel invitation'} onClose={() => setConfirm(null)}
          footer={<><Btn onClick={() => setConfirm(null)}>Keep</Btn>
            <Btn variant="danger" onClick={doConfirm}>{confirm.kind === 'leave' ? 'Leave' : confirm.kind === 'remove' ? 'Remove' : 'Cancel invitation'}</Btn></>}>
          <p>
            {confirm.kind === 'leave' && <>You will no longer see “{project.name}”, its designs or its discussion. Designs you saved stay in the project.</>}
            {confirm.kind === 'remove' && <>{confirm.row.name} will no longer see “{project.name}”, its designs or its discussion. Designs they saved stay in the project.</>}
            {confirm.kind === 'cancel' && <>The invitation to {confirm.row.email} will stop working.</>}
          </p>
        </Modal>
      )}
    </Panel>
  )
}
