import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
// About page styles (scoped under .ab / .beam-figure). Loaded with the page's
// CSS so the prerendered /about is styled before the public bundle arrives.
import './public/about/about.css'
import './public/about/BeamFigure.css'
import { publicRoute } from './public/routes'
import { installScrollbars } from './utils/scrollbars'
import { installPrefSync, pullPrefs } from './utils/userPrefs'

installScrollbars()

// Public pages (src/public) are prerendered to HTML at build time and use a
// small bundle of their own; everything else is the app, loaded on demand so
// visitors to the public pages never download it.
const root = document.getElementById('root')
const path = window.location.pathname

// "/" is where search results and typed addresses land: signed in -> the app
// (dashboard); signed out -> the About page, which has Sign in / Sign up.
const signedIn = () => {
  try { return !!(localStorage.getItem('auth_tokens') || sessionStorage.getItem('auth_tokens')) } catch { return false }
}
if (path === '/' && !signedIn()) {
  window.location.replace('/about' + window.location.search + window.location.hash)
} else

if (publicRoute(path) || document.documentElement.dataset.page === '404') {
  import('./public/PublicApp.jsx').then((mod) => {
    const PublicApp = mod.default
    const tree = <StrictMode><PublicApp pathname={document.documentElement.dataset.page === '404' ? '/404' : path} /></StrictMode>
    // the prerendered HTML is already in #root (built site); in dev it is empty
    if (root.firstElementChild) hydrateRoot(root, tree)
    else createRoot(root).render(tree)
    // visitor tracking (utils/visitTracker.js); loaded after the page shows
    import('./utils/visitTracker.js').then((t) => { t.startVisitTracking(); t.trackEvent('page_enter', path) }).catch(() => {})
  })
} else {
  installPrefSync()
  // signed in: this account's settings, load sets, theme and form drafts first (at most 2 s)
  Promise.all([import('./App.jsx'), Promise.race([pullPrefs(), new Promise((r) => setTimeout(r, 2000))])]).then(([mod]) => {
    const App = mod.default
    createRoot(root).render(<StrictMode><App /></StrictMode>)
  })
}
