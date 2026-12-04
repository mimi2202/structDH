// Dashboard prompt for accounts with no password (made with Google): create
// one and save it right there, so the account can also sign in with its email
// or username. Opens once per browser session, after the first-run tour; the
// banner stays on the dashboard until a password exists ("Remind me later"
// closes the dialog only).
import React, { useEffect, useState } from 'react'
import { FiLock, FiCheckCircle } from 'react-icons/fi'
import { useAuth } from '../../contexts/AuthContext'
import { authApi } from '../../services/accountsApi'
import { PASSWORD_RE, PASSWORD_RULE } from '../../utils/validation'
import { Field, Notice, Modal, Btn } from '../org/orgUi'
import { PasswordInput } from './PasswordPage'
import { useAccountFacts } from './useAccountFacts'

const LATER_KEY = 'set_password_prompt_later'   // sessionStorage: dismissed in this session

const laterSet = () => { try { return sessionStorage.getItem(LATER_KEY) === '1' } catch { return false } }

export default function SetPasswordPrompt() {
  const { user, refreshAccount } = useAuth()
  const facts = useAccountFacts()   // fetched for older sessions that have none
  const noPassword = facts?.has_password === false
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState({ next: '', confirm: '' })
  const [err, setErr] = useState({})
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  // open by itself once the first-run tour is over (not on top of it)
  useEffect(() => {
    if (noPassword && user?.tour_done_at && !laterSet()) {
      const t = setTimeout(() => setOpen(true), 400)
      return () => clearTimeout(t)
    }
  }, [noPassword, user?.tour_done_at])

  if (!noPassword && !saved) return null

  const later = () => {
    try { sessionStorage.setItem(LATER_KEY, '1') } catch { /* blocked */ }
    setOpen(false)
  }
  const close = () => { if (saved) { setOpen(false); setSaved(false) } else later() }

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!PASSWORD_RE.test(pw.next)) errs.next = PASSWORD_RULE
    else if (pw.next !== pw.confirm) errs.confirm = 'Passwords do not match.'
    setErr(errs); setMsg('')
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      await authApi.setPassword(pw.next)
      setSaved(true)
      setPw({ next: '', confirm: '' })
      await refreshAccount()
    } catch (ex) {
      setMsg(ex.fields?.password || ex.message || 'The password could not be saved.')
    } finally { setBusy(false) }
  }

  const login = user?.username ? `${user.email} or ${user.username}` : user?.email

  return (
    <>
      {noPassword && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#bfd7e4] bg-[#f0f7fb] px-5 py-4 dark:border-[#1e3a4a] dark:bg-[#132b3a]" data-password-banner>
          <div className="flex items-start gap-3">
            <FiLock className="mt-1 flex-shrink-0 text-[#0A2F44] dark:text-[#66a4c2]" />
            <div>
              <p className="font-semibold text-[#0A2F44] dark:text-white">Create a password for your account</p>
              <p className="text-sm text-[#475569] dark:text-[#cce1eb]">You signed up with Google. Add a password so you can also sign in with your email or username.</p>
            </div>
          </div>
          <button type="button" onClick={() => setOpen(true)} data-password-open
            className="inline-flex items-center gap-2 rounded-lg bg-[#0A2F44] px-4 py-2 text-sm font-medium text-white hover:bg-[#0d3a54] dark:bg-[#66a4c2] dark:text-[#0b1620]">
            Create password
          </button>
        </div>
      )}

      {open && (
        <Modal title={saved ? 'Password saved' : 'Create a password'} onClose={close}
          footer={saved
            ? <Btn variant="primary" onClick={close}>Done</Btn>
            : <><Btn onClick={later}>Remind me later</Btn><Btn variant="primary" type="submit" form="set-password-prompt" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Btn></>}>
          {saved ? (
            <div className="flex items-start gap-3" data-password-saved>
              <FiCheckCircle className="mt-0.5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p>Your password is saved. You can now sign in with Google, or with {login} and this password.</p>
            </div>
          ) : (
            <form id="set-password-prompt" onSubmit={submit} noValidate className="space-y-4" data-password-prompt>
              <p>You signed up with Google, so your account has no password yet. Create one to also sign in with {login}, for example if Google sign-in is not available.</p>
              <Field label="New password" error={err.next} hint={PASSWORD_RULE}>
                <PasswordInput value={pw.next} onChange={(e) => setPw((f) => ({ ...f, next: e.target.value }))} autoComplete="new-password" />
              </Field>
              <Field label="Confirm password" error={err.confirm}>
                <PasswordInput value={pw.confirm} onChange={(e) => setPw((f) => ({ ...f, confirm: e.target.value }))} autoComplete="new-password" />
              </Field>
              {msg && <Notice tone="error">{msg}</Notice>}
            </form>
          )}
        </Modal>
      )}
    </>
  )
}
