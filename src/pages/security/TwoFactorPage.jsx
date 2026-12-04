// /two-factor — status, enable (-> /setup-2fa), disable, regenerate recovery
// codes (-> /recovery-codes), as the web frontend's TwoFactorPage.
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FiShield } from 'react-icons/fi'
import { useAuth } from '../../contexts/AuthContext'
import { authApi } from '../../services/accountsApi'
import { Btn, Notice, Modal } from '../org/orgUi'
import { SecurityShell, Card, StatusChip } from './securityUi'

export default function TwoFactorPage() {
  const { user, refreshAccount } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [confirm, setConfirm] = useState(null)   // 'disable' | 'regenerate'
  useEffect(() => { refreshAccount() }, [refreshAccount])
  const enabled = !!user?.account?.two_factor_enabled

  const disable = async () => {
    setConfirm(null); setBusy(true); setMsg(null)
    try { await authApi.twoFactorDisable(); await refreshAccount(); setMsg({ ok: true, text: '2FA disabled' }) }
    catch (e) { setMsg({ ok: false, text: e.message }) }
    setBusy(false)
  }
  const regenerate = async () => {
    setConfirm(null); setBusy(true); setMsg(null)
    try {
      const d = await authApi.newRecoveryCodes()
      navigate('/recovery-codes', { state: { codes: d.recovery_codes || [], renewed: true } })
    } catch (e) { setMsg({ ok: false, text: e.message }); setBusy(false) }
  }

  return (
    <SecurityShell intro="Add an extra layer of protection to your account using an authenticator app.">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-[#e8f1f6] text-[#0A2F44] dark:bg-[#132b3a] dark:text-[#66a4c2]"><FiShield /></span>
            <div>
              <p className="font-semibold text-[#0F172A] dark:text-white">Current Status</p>
              <p className="text-sm text-[#64748b] dark:text-[#94a3b8]" data-2fa-state>
                {enabled ? 'Two-factor authentication is enabled.' : 'Two-factor authentication is disabled.'}
              </p>
            </div>
          </div>
          <StatusChip on={enabled} />
        </div>
        <div className="mt-5 flex flex-wrap gap-2 border-t border-[#e2e8f0] pt-5 dark:border-[#334155]">
          {enabled ? (
            <>
              <Btn variant="dangerOutline" disabled={busy} onClick={() => setConfirm('disable')} data-2fa-off>Disable Two-Factor Authentication</Btn>
              <Btn disabled={busy} onClick={() => setConfirm('regenerate')} data-2fa-regenerate>Regenerate Recovery Codes</Btn>
            </>
          ) : (
            <Btn variant="primary" disabled={busy} onClick={() => navigate('/setup-2fa')} data-2fa-start>Enable Two-Factor Authentication</Btn>
          )}
        </div>
        {msg && <Notice tone={msg.ok ? 'ok' : 'error'} className="mt-4">{msg.text}</Notice>}
      </Card>
      <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
        Works with Google Authenticator, Microsoft Authenticator, 1Password, Authy and other time-based (TOTP) apps.
      </p>

      {confirm === 'disable' && (
        <Modal title="Disable two-factor authentication" onClose={() => setConfirm(null)}
          footer={<><Btn onClick={() => setConfirm(null)}>Cancel</Btn><Btn variant="danger" onClick={disable}>Disable</Btn></>}>
          <p>Signing in will need only your password.</p>
        </Modal>
      )}
      {confirm === 'regenerate' && (
        <Modal title="Regenerate recovery codes" onClose={() => setConfirm(null)}
          footer={<><Btn onClick={() => setConfirm(null)}>Cancel</Btn><Btn variant="primary" onClick={regenerate}>Regenerate</Btn></>}>
          <p>Your current recovery codes will stop working. Save the new ones straight away.</p>
        </Modal>
      )}
    </SecurityShell>
  )
}
