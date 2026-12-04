// /change-password (current + new) and /set-password (accounts made with
// Google: new only), as the web frontend's ChangePasswordPage / SetPasswordPage.
import React, { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { FiEye, FiEyeOff } from 'react-icons/fi'
import { useAuth } from '../../contexts/AuthContext'
import { authApi } from '../../services/accountsApi'
import { PASSWORD_RE, PASSWORD_RULE } from '../../utils/validation'
import { Field, TextInput, Notice } from '../org/orgUi'
import { SecurityShell, Card } from './securityUi'
import { useAccountFacts } from './useAccountFacts'

export function PasswordInput({ value, onChange, autoComplete }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <TextInput type={show ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} className="pr-10" />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#64748b] dark:text-[#94a3b8]">{show ? <FiEyeOff /> : <FiEye />}</button>
    </div>
  )
}

export default function PasswordPage({ mode = 'change' }) {
  const { refreshAccount } = useAuth()
  const facts = useAccountFacts()
  const navigate = useNavigate()
  const setting = mode === 'set'
  const [pw, setPw] = useState({ old: '', next: '', confirm: '' })
  const [err, setErr] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)   // saved: leaving for /security, no redirect
  const hasPassword = facts?.has_password ?? true

  if (!facts) return <SecurityShell><Card><p className="text-sm text-[#64748b] dark:text-[#94a3b8]" role="status">Loading your account…</p></Card></SecurityShell>
  // a password exists: set -> change; none: change -> set
  if (!done && setting && hasPassword) return <Navigate to="/change-password" replace />
  if (!done && !setting && !hasPassword) return <Navigate to="/set-password" replace />

  const setP = (k) => (e) => setPw((f) => ({ ...f, [k]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!setting && !pw.old) errs.old = 'Enter your current password.'
    if (!PASSWORD_RE.test(pw.next)) errs.next = PASSWORD_RULE
    else if (pw.next !== pw.confirm) errs.confirm = 'Passwords do not match.'
    setErr(errs); setMsg(null)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      if (setting) await authApi.setPassword(pw.next)
      else await authApi.changePassword(pw.old, pw.next)
      setDone(true)
      await refreshAccount()
      navigate('/security', { replace: true, state: { message: setting ? 'Password set. You can now also sign in with your email or username.' : 'Password changed.' } })
    } catch (ex) {
      if (ex.fields?.old_password) setErr({ old: ex.fields.old_password })
      else setMsg(ex.message)
      setBusy(false)
    }
  }

  return (
    <SecurityShell intro={setting ? 'You signed up with Google. Create a password to also sign in with your email or username.' : 'Choose a new password for your account.'}>
      <Card title={setting ? 'Create password' : 'Update password'}>
        <form onSubmit={submit} noValidate className="space-y-4" data-password-form={mode}>
          {!setting && <Field label="Current password" error={err.old}><PasswordInput value={pw.old} onChange={setP('old')} autoComplete="current-password" /></Field>}
          <Field label="New password" error={err.next} hint={PASSWORD_RULE}><PasswordInput value={pw.next} onChange={setP('next')} autoComplete="new-password" /></Field>
          <Field label={setting ? 'Confirm password' : 'Confirm new password'} error={err.confirm}><PasswordInput value={pw.confirm} onChange={setP('confirm')} autoComplete="new-password" /></Field>
          {msg && <Notice tone="error">{msg}</Notice>}
          <div className="flex justify-end">
            <button type="submit" disabled={busy}
              className="rounded bg-[#0A2F44] px-4 py-2 text-sm font-medium text-white hover:bg-[#0d3a54] disabled:opacity-50 dark:bg-[#66a4c2] dark:text-[#0b1620]">
              {busy ? 'Saving…' : setting ? 'Set password' : 'Change password'}
            </button>
          </div>
        </form>
      </Card>
    </SecurityShell>
  )
}
