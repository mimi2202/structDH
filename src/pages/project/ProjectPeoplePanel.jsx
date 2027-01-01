// Project Team tab, organisation projects on the server: who can see this
// project and why. The organisation's Owner and Admins see every project; its
// Editors and Members see only the projects they created or are assigned to
// here (as project Editor or Viewer). Owner / Admins assign, change the
// project role and remove. API: app_collab.py (team, assignable, collaborators
// with in_organisation). External collaborators: CollaboratorsPanel.
import React, { useState } from 'react'
import { FiUserPlus, FiTrash2, FiUsers } from 'react-icons/fi'
import Dropdown from '../../components/Dropdown'
import { Avatar } from '../../components/ui/UserMenu'
import { projectApi } from '../../services/accountsApi'
import { ROLE_ORDER } from '../../utils/orgRbac'
import { Panel, Btn, Field, Notice, Modal, Th, RoleBadge } from '../org/orgUi'
import { COLLAB_ROLES } from './collaborators'

const ACCESS = {
  all: 'Every project (organisation Owner / Admin)',
  creator: 'Created this project',
}
const roleOptions = COLLAB_ROLES.map((r) => ({ value: r.value, label: r.label }))

export default function ProjectPeoplePanel({ project, collab, index = '01' }) {
  const { data, error, loading, reload } = collab
  const [who, setWho] = useState('')
  const [role, setRole] = useState('editor')
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const [removing, setRemoving] = useState(null)
  const pid = project.server_id
  const manage = !!data?.can_manage
  const team = [...(data?.team || [])].sort((a, b) =>
    (a.access === 'all' ? 0 : a.access === 'creator' ? 1 : 2) - (b.access === 'all' ? 0 : b.access === 'creator' ? 1 : 2)
    || ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name))
  const assignable = data?.assignable || []

  const run = async (key, call, ok) => {
    setBusy(key); setMsg(null)
    try {
      await call()
      await reload()
      setMsg({ tone: 'ok', text: ok })
    } catch (e) {
      setMsg({ tone: 'error', text: e.message || 'That did not work.' })
    } finally { setBusy(null) }
  }

  const assign = (e) => {
    e.preventDefault()
    const m = assignable.find((a) => a.username === who)
    if (!m) { setMsg({ tone: 'error', text: 'Choose a member of the organisation.' }); return }
    run('assign', () => projectApi.inviteCollaborator(pid, m.username, role),
      `${m.name} can now see this project as ${role === 'editor' ? 'an Editor' : 'a Viewer'}.`).then(() => setWho(''))
  }

  return (
    <Panel index={index} title={`People on this project · ${team.length}`} bodyClass=""
      actions={<span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[#94a3b8]"><FiUsers /> {project.organisation_name}</span>}>
      <div className="space-y-4 px-4 py-4" data-project-people>
        <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
          The Owner and Admins of {project.organisation_name} see every project. Editors and Members see only the projects they created or are assigned to here.
          {manage ? ' Assign a member as Editor (runs and saves designs) or Viewer (opens designs and reports).' : ' Only the organisation’s Owner and Admins can assign people.'}
        </p>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        {manage && (
          assignable.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#e2e8f0] px-3 py-2.5 text-xs text-[#64748b] dark:border-[#334155] dark:text-[#94a3b8]">
              Every Editor and Member of {project.organisation_name} is already on this project.
            </p>
          ) : (
            <form onSubmit={assign} className="grid grid-cols-1 gap-3 rounded-lg border border-[#e2e8f0] p-3 dark:border-[#334155] md:grid-cols-[1fr_200px_auto] md:items-end" data-assign-member>
              <Field label="Organisation member">
                <Dropdown value={who} onChange={setWho} placeholder="Choose a member"
                  options={assignable.map((m) => ({ value: m.username, label: `${m.name} (@${m.username}) · ${m.role === 'editor' ? 'Editor' : 'Member'}` }))} />
              </Field>
              <Field label="Project role">
                <Dropdown value={role} onChange={setRole} options={roleOptions} />
              </Field>
              <Btn type="submit" variant="primary" disabled={busy === 'assign' || !who}><FiUserPlus /> {busy === 'assign' ? 'Adding…' : 'Add to project'}</Btn>
            </form>
          )
        )}
      </div>

      {loading && !data ? (
        <p className="border-t border-[#e2e8f0] px-4 py-6 text-center text-sm text-[#64748b] dark:border-[#334155]">Loading…</p>
      ) : (
        <div className="overflow-x-auto border-t border-[#e2e8f0] dark:border-[#334155]">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] dark:border-[#334155] dark:bg-[#172030]">
              <tr><Th>Member</Th><Th>Organisation role</Th><Th>Access to this project</Th><Th className="text-right">Actions</Th></tr>
            </thead>
            <tbody className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
              {team.map((m) => {
                const assigned = m.access === 'editor' || m.access === 'viewer'
                return (
                  <tr key={m.user_id} data-project-person={m.username}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <Avatar user={{ name: m.name }} size="md" />
                        <div>
                          <div className="text-sm font-medium text-[#0F172A] dark:text-white">{m.name}{m.is_you && <span className="ml-2 font-mono text-[10px] uppercase text-[#0A2F44] dark:text-[#66a4c2]">You</span>}</div>
                          <div className="font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">@{m.username}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5"><RoleBadge role={m.role} /></td>
                    <td className="px-4 py-2.5 text-sm text-[#334155] dark:text-[#cbd5e1]">
                      {assigned && manage ? (
                        <div className="w-36">
                          <Dropdown value={m.access} options={roleOptions}
                            onChange={(v) => v !== m.access && run(`role${m.user_id}`, () => projectApi.setCollaboratorRole(pid, m.user_id, v), `${m.name} is now ${v === 'editor' ? 'an Editor' : 'a Viewer'} of this project.`)} />
                        </div>
                      ) : assigned ? <span>Assigned as <RoleBadge role={m.access} /></span> : ACCESS[m.access] || '-'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {assigned && manage && (
                        <Btn size="sm" variant="dangerOutline" disabled={busy === `r${m.user_id}`} onClick={() => setRemoving(m)}><FiTrash2 /> Remove</Btn>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {removing && (
        <Modal title="Remove from project" onClose={() => setRemoving(null)}
          footer={<><Btn onClick={() => setRemoving(null)}>Keep</Btn>
            <Btn variant="danger" onClick={() => { const m = removing; setRemoving(null); run(`r${m.user_id}`, () => projectApi.removeCollaborator(pid, m.user_id), `${m.name} no longer sees this project.`) }}>Remove</Btn></>}>
          <p>{removing.name} will no longer see “{project.name}”, its designs or its discussion. They stay a member of {project.organisation_name}; designs they saved stay in the project.</p>
        </Modal>
      )}
    </Panel>
  )
}
