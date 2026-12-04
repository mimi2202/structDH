// Members tab: list, search/filter, invite, change role, remove / revoke.
import React, { useState } from 'react'
import { FiUserPlus, FiSearch, FiTrash2 } from 'react-icons/fi'
import Dropdown from '../../components/Dropdown'
import { Avatar } from '../../components/ui/UserMenu'
import * as store from '../../utils/orgStore'
import { can, canManage, assignableRoles, ROLE_DEFS, ROLE_ORDER, roleLabel } from '../../utils/orgRbac'
import { fmtDate, accountFor } from './orgFormat'
import { Panel, RoleBadge, StatusTag, Btn, Field, TextInput, Notice, Modal, Th, Empty } from './orgUi'

export default function OrgMembers({ org, role, members, user, onChange }) {
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState(null)
  const [msg, setMsg] = useState(null)

  const mayInvite = can(role, 'members.invite')
  const options = assignableRoles(role)
  const shown = members.filter((m) => {
    const t = `${m.name || ''} ${m.email || ''}`.toLowerCase()
    return t.includes(q.trim().toLowerCase()) && (roleFilter === 'all' || m.role === roleFilter
      || (roleFilter === 'invited' && m.status === 'invited'))
  })

  // store calls are async now (server); report waits for the answer
  const report = async (pending, okText) => {
    const res = await pending
    setMsg(res.success ? { tone: 'ok', text: okText } : { tone: 'error', text: res.error })
    if (res.success) onChange()
    return res.success
  }

  const isMe = (m) => m.user_id && m.user_id === user?.id

  return (
    <div className="space-y-4">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <Panel index="01" title={`Members · ${members.filter((m) => m.status === 'active').length} active`} bodyClass=""
        actions={mayInvite
          ? <Btn variant="primary" size="sm" onClick={() => { setMsg(null); setInviting(true) }}><FiUserPlus /> Invite member</Btn>
          : <span className="font-mono text-[11px] uppercase tracking-wider text-[#94a3b8]">View only</span>}>
        <div className="flex flex-col gap-2 border-b border-[#e2e8f0] dark:border-[#334155] p-3 sm:flex-row">
          <div className="relative flex-1">
            <FiSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#94a3b8]" />
            <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="pl-9" aria-label="Search members" />
          </div>
          <div className="sm:w-48">
            <Dropdown value={roleFilter} onChange={setRoleFilter}
              options={[{ value: 'all', label: 'All roles' }, ...ROLE_ORDER.map((r) => ({ value: r, label: roleLabel(r) })), { value: 'invited', label: 'Pending invitations' }]} />
          </div>
        </div>

        {shown.length === 0 ? <Empty>No members match</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="border-b border-[#e2e8f0] dark:border-[#334155] bg-[#f8fafc] dark:bg-[#172030]">
                <tr><Th>Member</Th><Th>Role</Th><Th>Status</Th><Th>Since</Th><Th className="text-right">Actions</Th></tr>
              </thead>
              <tbody className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
                {shown.map((m) => {
                  // a server invitation's role is fixed until it is accepted
                  const manage = !isMe(m) && can(role, 'members.role') && canManage(role, m.role) && !m.server_invite_id
                  const account = accountFor(m)
                  return (
                    <tr key={m.id} className="hover:bg-[#f8fafc] dark:hover:bg-[#172030]" data-member={m.email}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <Avatar user={{ name: account?.name || m.name, email: m.email, avatar: m.status === 'active' ? account?.avatar : null }} size="md" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-medium text-[#0F172A] dark:text-white">
                              <span className="truncate">{m.status === 'active' ? (account?.name || m.name) : m.name}</span>
                              {isMe(m) && <span className="rounded bg-[#e6f0f5] dark:bg-[#1e3a4a] px-1.5 font-mono text-[10px] uppercase text-[#0A2F44] dark:text-[#66a4c2]">You</span>}
                            </div>
                            <div className="truncate font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">{m.email || '-'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {manage ? (
                          <div className="w-36" data-role-select>
                            <Dropdown value={m.role} className="!py-1 !text-xs"
                              onChange={(r) => report(store.changeRole(user, org.id, m.id, r), `${m.email}: role set to ${roleLabel(r)}.`)}
                              options={options.map((r) => ({ value: r, label: roleLabel(r) }))} />
                          </div>
                        ) : <RoleBadge role={m.role} />}
                      </td>
                      <td className="px-4 py-2.5"><StatusTag status={m.status} /></td>
                      <td className="px-4 py-2.5 font-mono text-xs text-[#64748b] dark:text-[#94a3b8] tabular-nums">
                        {fmtDate(m.status === 'invited' ? m.invited_at : m.joined_at)}
                        {m.status === 'invited' && m.invited_by_name && <div className="text-[10px] normal-case">by {m.invited_by_name}</div>}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {!isMe(m) && can(role, 'members.remove') && canManage(role, m.role) ? (
                          <Btn size="sm" variant="dangerOutline" onClick={() => { setMsg(null); setRemoving(m) }}>
                            <FiTrash2 /> {m.status === 'invited' ? 'Revoke' : 'Remove'}
                          </Btn>
                        ) : <span className="font-mono text-[11px] text-[#cbd5e1] dark:text-[#475569]">-</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {mayInvite && store.failedInvites(org.id).length > 0 && (
        <Panel index="02" title={`Failed invitations · ${store.failedInvites(org.id).length}`} bodyClass="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
          {store.failedInvites(org.id).map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5" data-failed-invite={inv.email}>
              <div className="min-w-0">
                <div className="truncate font-mono text-xs text-[#0F172A] dark:text-white">{inv.email || 'N/A'}</div>
                {inv.role && <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">Role: {roleLabel(inv.role)}</div>}
              </div>
              <span className="rounded border border-red-300 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-red-700 dark:border-red-500/40 dark:text-red-400">{inv.status || 'Unknown'}</span>
            </div>
          ))}
        </Panel>
      )}

      {role === 'admin' && (
        <p className="font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">As Admin you can manage Editors and Members. Admins and the Owner are managed by the Owner.</p>
      )}

      {inviting && (
        <InviteModal role={role} options={options} verify={org.server_id ? store.verifyAccount : null} onClose={() => setInviting(false)}
          onInvite={async (email, r) => {
            const res = await store.inviteMember(user, org.id, email, r)
            if (res.success) { setInviting(false); report(res, `Invitation sent to ${email.trim().toLowerCase()} as ${roleLabel(r)}.`) }
            return res
          }} />
      )}

      {removing && (
        <Modal title={removing.status === 'invited' ? 'Revoke invitation' : 'Remove member'} onClose={() => setRemoving(null)}
          footer={<>
            <Btn onClick={() => setRemoving(null)}>Cancel</Btn>
            <Btn variant="danger" onClick={() => { report(store.removeMember(user, org.id, removing.id), removing.status === 'invited' ? `Invitation for ${removing.email} revoked.` : `${removing.email} removed.`); setRemoving(null) }}>
              {removing.status === 'invited' ? 'Revoke' : 'Remove'}
            </Btn>
          </>}>
          <p>
            {removing.status === 'invited'
              ? <>Cancel the invitation for <span className="font-mono">{removing.email}</span>?</>
              : <>Remove <strong>{removing.name}</strong> (<span className="font-mono">{removing.email}</span>, {roleLabel(removing.role)}) from the organisation? They lose access to its projects. Projects they created stay in the organisation.</>}
          </p>
        </Modal>
      )}
    </div>
  )
}

// Server organisations (as the web frontend): the email must belong to a
// registered account; it is checked first and shown before the invitation is sent.
function InviteModal({ role, options, verify, onClose, onInvite }) {
  const [email, setEmail] = useState('')
  const [r, setR] = useState(options.includes('editor') ? 'editor' : options[0])
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [account, setAccount] = useState(null)   // verified account
  const submit = async (e) => {
    e?.preventDefault()
    if (sending) return
    setSending(true)
    if (verify && !account) {
      const v = await verify(email)
      setSending(false)
      if (!v.success) { setError(v.error); return }
      setAccount(v.account)
      return
    }
    const res = await onInvite(email, r)
    setSending(false)
    if (!res.success) setError(res.error)
  }
  const label = sending ? (verify && !account ? 'Checking…' : 'Sending…') : (verify && !account ? 'Check account' : 'Send invitation')
  return (
    <Modal title="Invite member" onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" onClick={submit} disabled={sending}>{label}</Btn></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" error={error}>
          <TextInput type="email" mono autoFocus value={email} onChange={(e) => { setEmail(e.target.value); setError(''); setAccount(null) }} placeholder="name@company.com" />
        </Field>
        {account && (
          <div className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm dark:border-emerald-500/40 dark:bg-emerald-500/10" data-verified-account>
            <span className="font-medium text-emerald-800 dark:text-emerald-300">Registered account found:</span>{' '}
            <span className="text-[#0F172A] dark:text-white">{account.username}</span>{' '}
            <span className="font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">{account.email}</span>
          </div>
        )}
        <Field label="Role" hint={ROLE_DEFS[r]?.summary}>
          <Dropdown value={r} onChange={setR} options={options.map((x) => ({ value: x, label: roleLabel(x) }))} />
        </Field>
        {role === 'admin' && <p className="text-xs text-[#64748b]">Admins can invite Editors and Members.</p>}
        <Notice tone="info">
          {verify ? 'Only people with a Sphere Design Hub account can be invited. ' : ''}An email is sent to that address. The invitation also appears for that person under Organisations when they sign in with this email, where they can accept or decline it.
        </Notice>
      </form>
    </Modal>
  )
}
