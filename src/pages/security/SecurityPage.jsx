// /security — hub, as the web frontend's SecurityPage: Set Password (accounts
// made with Google, no password yet), Change Password, Two-Factor
// Authentication; plus Account (sign out, delete).
import React from 'react'
import { useLocation } from 'react-router-dom'
import { FiKey, FiLock, FiShield, FiUser } from 'react-icons/fi'
import { useAuth } from '../../contexts/AuthContext'
import { Notice } from '../org/orgUi'
import { SecurityShell, Card, LinkCard, StatusChip } from './securityUi'
import { useAccountFacts } from './useAccountFacts'

export default function SecurityPage() {
  const { user } = useAuth()
  const message = useLocation().state?.message
  const facts = useAccountFacts()
  const acct = facts || {}
  const hasPassword = acct.has_password ?? true
  return (
    <SecurityShell back={null} intro="Manage your password and authentication settings.">
      {message && <Notice tone="ok">{message}</Notice>}
      <Card title="Security settings">
        {!facts ? <p className="text-sm text-[#64748b] dark:text-[#94a3b8]" role="status">Loading your account…</p> : <div className="space-y-3">
          {!hasPassword && <LinkCard to="/set-password" icon={FiKey} title="Set Password" text="Create a password for your account." />}
          {hasPassword && <LinkCard to="/change-password" icon={FiLock} title="Change Password" text="Update your existing password." />}
          <LinkCard to="/two-factor" icon={FiShield} title="Two-Factor Authentication" text="Secure your account with an extra verification step."
            badge={<StatusChip on={!!acct.two_factor_enabled} />} />
          <LinkCard to="/account" icon={FiUser} title="Account" text="Sign out, or permanently delete your account." />
        </div>}
      </Card>
      <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
        Signed in as <span className="font-medium">{user?.email}</span>
        {acct.auth_provider === 'google' ? ' with Google' : ''}.
      </p>
    </SecurityShell>
  )
}
