// /setup-2fa — QR code, account, manual setup key, authenticator code; enabling
// shows the recovery codes (-> /recovery-codes), as the web frontend's
// SetupTwoFactorPage.
import React, { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { authApi } from '../../services/accountsApi'
import { Field, TextInput, Notice } from '../org/orgUi'
import { SecurityShell, Card, QrCode } from './securityUi'

export default function SetupTwoFactorPage() {
  const { user, refreshAccount } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const started = useRef(false)
  const enabled = !!user?.account?.two_factor_enabled

  useEffect(() => {
    // one secret per visit (React's dev double effect would make two)
    if (started.current || enabled) return
    started.current = true
    authApi.twoFactorSetup()
      .then((d) => setData(d))
      .catch((e) => setMsg(e.message))
      .finally(() => setLoading(false))
  }, [enabled])

  if (enabled && !busy) return <Navigate to="/two-factor" replace />

  const enable = async (e) => {
    e.preventDefault()
    if (!code.trim()) { setMsg('Enter the authenticator code.'); return }
    setBusy(true); setMsg('')
    try {
      const d = await authApi.twoFactorVerify(code.trim())
      await refreshAccount()
      navigate('/recovery-codes', { replace: true, state: { codes: d.recovery_codes || [], fresh: true } })
    } catch (ex) {
      setMsg(ex.message)
      setBusy(false)
    }
  }

  return (
    <SecurityShell back="/two-factor" backLabel="Two-Factor Authentication">
      {loading ? (
        <Card><p className="text-sm text-[#64748b] dark:text-[#94a3b8]" role="status">Preparing your authentication setup...</p></Card>
      ) : !data ? (
        <Notice tone="error">{msg || 'The setup could not be started.'}</Notice>
      ) : (
        <Card title="Configure authenticator">
          <p className="mb-4 text-sm text-[#475569] dark:text-[#94a3b8]">
            Scan the QR code below using Microsoft Authenticator, Google Authenticator or any compatible app.
          </p>
          <div className="flex flex-wrap items-start gap-6">
            <QrCode text={data.uri} />
            <dl className="min-w-0 flex-1 space-y-3 text-sm">
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569] dark:text-[#94a3b8]">Account</dt>
                <dd className="break-all text-[#0F172A] dark:text-white">{data.account_name}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569] dark:text-[#94a3b8]">Manual setup key</dt>
                <dd className="mt-1 break-all rounded bg-[#f1f5f9] px-2 py-1 font-mono text-[#0F172A] dark:bg-[#0f172a] dark:text-white" data-2fa-secret>{data.secret_key}</dd>
              </div>
            </dl>
          </div>
          <form onSubmit={enable} className="mt-6 space-y-3 border-t border-[#e2e8f0] pt-5 dark:border-[#334155]">
            <Field label="Authenticator code">
              <TextInput mono inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" className="max-w-[10rem] tracking-[0.3em]" />
            </Field>
            {msg && <Notice tone="error">{msg}</Notice>}
            <button type="submit" disabled={busy || code.length !== 6}
              className="rounded bg-[#0A2F44] px-4 py-2 text-sm font-medium text-white hover:bg-[#0d3a54] disabled:opacity-50 dark:bg-[#66a4c2] dark:text-[#0b1620]">
              {busy ? 'Checking…' : 'Enable Two-Factor Authentication'}
            </button>
          </form>
        </Card>
      )}
    </SecurityShell>
  )
}
