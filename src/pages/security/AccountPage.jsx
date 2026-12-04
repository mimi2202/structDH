// /account — sign out, and delete the account, as the web frontend's AccountPage.
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FiLogOut, FiTrash2 } from 'react-icons/fi'
import { useAuth } from '../../contexts/AuthContext'
import { Btn, Notice, Modal, Field, TextInput, ConfirmLabel } from '../org/orgUi'
import { SecurityShell, Card } from './securityUi'

export default function AccountPage() {
  const { user, logout, deleteAccount } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const signOut = async () => { await logout(); navigate('/login', { replace: true }) }
  const remove = async () => {
    setBusy(true); setErr('')
    // signing out sends this page to /login at once, so the message waits there
    try { sessionStorage.setItem('login_message', 'Your account has been deleted.') } catch { /* storage */ }
    const r = await deleteAccount()
    if (r.success) navigate('/login', { replace: true })
    else {
      try { sessionStorage.removeItem('login_message') } catch { /* storage */ }
      setErr(r.error); setBusy(false)
    }
  }

  return (
    <SecurityShell intro="Manage your account session and permanently remove your account if required.">
      <Card title="Sign out">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#475569] dark:text-[#94a3b8]">Sign out from your current device.</p>
          <Btn onClick={signOut}><FiLogOut /> Sign out</Btn>
        </div>
      </Card>
      <Card title="Delete account" className="border-red-200 dark:border-red-500/30">
        <p className="text-sm text-[#475569] dark:text-[#94a3b8]">
          Deleting your account removes your profile and your access to your personal projects and quick designs. This action cannot be undone.
          Designs saved in an organisation’s projects stay with that organisation. If you own an organisation, transfer it or delete it first.
        </p>
        <Btn variant="dangerOutline" className="mt-4" onClick={() => { setOpen(true); setTyped(''); setErr('') }} data-delete-account><FiTrash2 /> Delete account</Btn>
      </Card>
      {open && (
        <Modal title="Delete account" onClose={() => setOpen(false)}
          footer={<><Btn onClick={() => setOpen(false)}>Cancel</Btn><Btn variant="danger" disabled={typed !== user?.username || busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete for good'}</Btn></>}>
          <p>This cannot be undone.</p>
          <Field label={<ConfirmLabel name={user?.username} />}><TextInput value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></Field>
          {err && <Notice tone="error">{err}</Notice>}
        </Modal>
      )}
    </SecurityShell>
  )
}
