// The server account's facts (has_password, two_factor_enabled, auth_provider)
// for the security pages. A session from before they were kept has none yet:
// fetch them, and report "not known" until they arrive so a page does not
// guess (e.g. offer Change Password to an account made with Google).
import { useEffect } from 'react'
import { useAuth } from '../../contexts/AuthContext'

export function useAccountFacts() {
  const { user, refreshAccount } = useAuth()
  const known = !!user?.account
  useEffect(() => { if (!known) refreshAccount() }, [known, refreshAccount])
  return known ? user.account : null
}
