// /recovery-codes — the codes just made (after enabling 2FA or regenerating),
// with copy / download, as the web frontend's RecoveryCodesPage. They are only
// shown once: opened without them, the page says so.
import React, { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { Notice } from '../org/orgUi'
import { SecurityShell, Card, RecoveryCodeList } from './securityUi'

export default function RecoveryCodesPage() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  // kept in this page only: the history entry is cleared, so a reload or Back does not show them again
  const [state] = useState(() => location.state || {})
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])
  const codes = state.codes || []
  return (
    <SecurityShell back="/two-factor" backLabel="Two-Factor Authentication">
      {state.fresh && <Notice tone="ok">2FA enabled successfully</Notice>}
      <Card title="Recovery codes">
        {codes.length ? (
          <div className="space-y-4">
            <Notice tone="warn">
              Save these codes somewhere safe. Each one signs you in once if you lose your authenticator app
              (enter it instead of the 6-digit code).{state.renewed ? ' Your old codes no longer work.' : ''} They will not be shown again.
            </Notice>
            <RecoveryCodeList codes={codes} email={user?.email} />
          </div>
        ) : (
          <p className="text-sm text-[#64748b] dark:text-[#94a3b8]">
            Recovery codes are shown only once, when they are made. To get a new set, regenerate them on the Two-Factor Authentication page.
          </p>
        )}
        <div className="mt-5 border-t border-[#e2e8f0] pt-4 dark:border-[#334155]">
          <Link to="/two-factor" className="inline-flex rounded bg-[#0A2F44] px-4 py-2 text-sm font-medium text-white hover:bg-[#0d3a54] dark:bg-[#66a4c2] dark:text-[#0b1620]" data-done>
            {codes.length ? 'I have saved them' : 'Back to Two-Factor Authentication'}
          </Link>
        </div>
      </Card>
    </SecurityShell>
  )
}
