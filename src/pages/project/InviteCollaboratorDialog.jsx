// Invite an external collaborator (someone outside the organisation) to ONE
// organisation project, as Editor or Viewer. Opened from the project page,
// the project design hub and the organisation console (Members / Projects).
// With several projects the dialog asks which one. API: app_collab.py.
import React, { useState } from 'react'
import { FiUserPlus } from 'react-icons/fi'
import Dropdown from '../../components/Dropdown'
import { projectApi } from '../../services/accountsApi'
import { Btn, Field, TextInput, Notice, Modal } from '../org/orgUi'
import { COLLAB_ROLES } from './collaborators'

// projects: [{ id, server_id, name }] (server organisation projects only)
export default function InviteCollaboratorDialog({ projects, defaultProjectId, orgName, onClose, onSent }) {
  const [pid, setPid] = useState(String(defaultProjectId || projects[0]?.server_id || ''))
  const [who, setWho] = useState('')
  const [role, setRole] = useState('editor')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState('')
  const project = projects.find((p) => String(p.server_id) === pid)

  const submit = async (e) => {
    e?.preventDefault()
    const v = who.trim()
    if (!project) { setErr('Choose the project.'); return }
    if (!v) { setErr('Enter their email address or username.'); return }
    setBusy(true); setErr('')
    try {
      const r = await projectApi.inviteCollaborator(project.server_id, v, role)
      const text = `Invitation sent to ${r?.username || v} as ${role === 'editor' ? 'Editor' : 'Viewer'} on “${project.name}”. They get an email and a notification, and can accept for 7 days.`
      setSent(text); setWho('')
      onSent?.(project, text)
    } catch (e2) { setErr(e2.message || 'The invitation could not be sent.') }
    setBusy(false)
  }

  return (
    <Modal title="Invite an external collaborator" onClose={onClose}
      footer={<><Btn onClick={onClose}>{sent ? 'Done' : 'Cancel'}</Btn>
        <Btn variant="primary" type="submit" form="invite-collaborator" disabled={busy}><FiUserPlus /> {busy ? 'Sending…' : sent ? 'Invite another' : 'Send invitation'}</Btn></>}>
      <form id="invite-collaborator" onSubmit={submit} className="space-y-4" data-invite-collaborator-dialog>
        <p className="text-sm">
          Someone from outside {orgName || 'the organisation'} whose expertise one project needs. They see that project, its designs and
          its discussion, nothing else of the organisation. They need a Sphere Design Hub account.
        </p>
        {sent && <Notice tone="ok">{sent}</Notice>}
        {projects.length > 1 ? (
          <Field label="Project">
            <Dropdown value={pid} onChange={(v) => { setPid(v); setErr('') }} options={projects.map((p) => ({ value: String(p.server_id), label: p.name }))} />
          </Field>
        ) : project && <p className="text-sm"><span className="font-semibold">Project:</span> {project.name}</p>}
        <Field label="Email or username" error={err}>
          <TextInput value={who} onChange={(e) => { setWho(e.target.value); setErr('') }} placeholder="e.g. jane@consult.co.uk or jane_eng" autoComplete="off" autoFocus />
        </Field>
        <Field label="Role" hint={COLLAB_ROLES.find((r) => r.value === role)?.text}>
          <Dropdown value={role} onChange={setRole} options={COLLAB_ROLES.map((r) => ({ value: r.value, label: r.label }))} />
        </Field>
      </form>
    </Modal>
  )
}
