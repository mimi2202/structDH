// Password (or Google) accepted, authenticator code still needed: the server's
// pending token waits here while /login-2fa asks for the code (as the web
// frontend's Login2FAPage). Session storage: gone when the tab closes.
const KEY = 'pending_2fa'

// `to`: where to go once signed in (the page that asked for sign-in)
export function startTwoFactor(navigate, token, remember, to = null) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ token, remember: !!remember, to })) } catch { /* storage blocked */ }
  navigate('/login-2fa')
}

export function pendingTwoFactor() {
  try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') } catch { return null }
}

// a page inside the app to return to after sign-in, else the dashboard
export const afterSignIn = (to) => (typeof to === 'string' && to.startsWith('/') && !to.startsWith('//') && !/^\/(login|register|signup|login-2fa|verify-email)(\/|\?|$)/.test(to) ? to : '/dashboard')

export function clearTwoFactor() {
  try { sessionStorage.removeItem(KEY) } catch { /* storage blocked */ }
}
