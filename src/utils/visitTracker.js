// Visitor tracking, adopted from the web frontend (sdh-dev-web
// src/core/visitationTracker.js + components/auth/VisitationTracker.jsx).
// One visit per browser tab (sessionStorage id); page events are queued and
// posted to the API's POST /api/auth/visitation/ (apps/users VisitSession,
// listed in Django admin): every 30 s, at 5 events, and when the page is hidden.
// Signed in, the token is sent so the visit is attached to the account.
// Changes from the web frontend's copy:
//   - the exit flush goes to the API (it posted to the website's own /auth/...);
//   - landing page, referrer and utm_* are the ones of the first page of the visit;
//   - an expired token is retried without it; tracking never throws.
import { ACCOUNTS_BASE, getTokens } from '../services/accountsApi'

const VISIT_ID_KEY = 'sdh_visit_id'
const QUEUE_KEY = 'sdh_visit_queue'
const LANDING_KEY = 'sdh_visit_landing'
const URL_ = `${ACCOUNTS_BASE}/api/auth/visitation/`
const FLUSH_LIMIT = 5
const FLUSH_INTERVAL = 30000

let timer = null
let flushing = false

const ss = {
  get(k) { try { return sessionStorage.getItem(k) } catch { return null } },
  set(k, v) { try { sessionStorage.setItem(k, v) } catch { /* storage blocked */ } },
  del(k) { try { sessionStorage.removeItem(k) } catch { /* storage blocked */ } },
}

const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  }))

export function getVisitId() {
  let id = ss.get(VISIT_ID_KEY)
  if (!id) {
    id = uuid()
    ss.set(VISIT_ID_KEY, id)
  }
  return id
}

// first page of the visit: where the visitor landed and came from
function landing() {
  try {
    const saved = JSON.parse(ss.get(LANDING_KEY) || 'null')
    if (saved) return saved
  } catch { /* ignore */ }
  const q = new URLSearchParams(window.location.search)
  const l = {
    landing_page: window.location.pathname.slice(0, 500),
    referrer: /^https?:\/\//.test(document.referrer) ? document.referrer.slice(0, 1000) : '',
    utm_source: (q.get('utm_source') || '').slice(0, 200),
    utm_medium: (q.get('utm_medium') || '').slice(0, 200),
    utm_campaign: (q.get('utm_campaign') || '').slice(0, 200),
  }
  ss.set(LANDING_KEY, JSON.stringify(l))
  return l
}

const deviceType = () => (window.innerWidth < 768 ? 'mobile' : window.innerWidth < 1024 ? 'tablet' : 'desktop')
function browser() {
  const ua = navigator.userAgent
  if (ua.includes('Edg/')) return 'Edge'
  if (ua.includes('Chrome/')) return 'Chrome'
  if (ua.includes('Firefox/')) return 'Firefox'
  if (ua.includes('Safari/')) return 'Safari'
  return 'Unknown'
}
function os() {
  const ua = navigator.userAgent
  if (ua.includes('Windows')) return 'Windows'
  if (ua.includes('Android')) return 'Android'
  if (ua.includes('iPhone') || ua.includes('iPad')) return 'iOS'
  if (ua.includes('Mac OS')) return 'macOS'
  if (ua.includes('Linux')) return 'Linux'
  return 'Unknown'
}

function getQueue() {
  try {
    const q = JSON.parse(ss.get(QUEUE_KEY) || '[]')
    return Array.isArray(q) ? q : []
  } catch { return [] }
}

function payload(events) {
  let tz = ''
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { /* old browser */ }
  return {
    visit_id: getVisitId(), ...landing(),
    device_type: deviceType(), browser: browser(), os: os(),
    language: navigator.language || '', timezone: tz, events,
  }
}

async function post(body, { keepalive = false } = {}) {
  const send = (token) => fetch(URL_, {
    method: 'POST', keepalive,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  const token = getTokens()?.access
  let r = await send(token)
  if (r.status === 401 && token) r = await send(null)   // expired token: log it anonymously
  return r.ok
}

export function trackEvent(type, page = window.location.pathname, metadata = {}) {
  landing()
  const q = getQueue()
  q.push({ event_type: type, page, metadata })
  ss.set(QUEUE_KEY, JSON.stringify(q.slice(-50)))
  if (q.length >= FLUSH_LIMIT) flushVisits()
}

export async function flushVisits() {
  if (flushing) return
  const q = getQueue()
  if (!q.length) return
  flushing = true
  ss.del(QUEUE_KEY)
  try {
    if (!(await post(payload(q)))) throw new Error('not saved')
  } catch {
    ss.set(QUEUE_KEY, JSON.stringify([...q, ...getQueue()].slice(-50)))   // try again later
  } finally {
    flushing = false
  }
}

// leaving or hiding the tab: send what is queued (keepalive survives unload)
function flushOnExit() {
  const q = getQueue()
  if (!q.length) return
  ss.del(QUEUE_KEY)
  post(payload(q), { keepalive: true }).catch(() => {})
}

export function startVisitTracking() {
  if (timer) return () => {}
  getVisitId()
  landing()
  timer = setInterval(flushVisits, FLUSH_INTERVAL)
  const onHide = () => { if (document.visibilityState === 'hidden') flushOnExit() }
  window.addEventListener('pagehide', flushOnExit)
  document.addEventListener('visibilitychange', onHide)
  return () => {
    clearInterval(timer)
    timer = null
    window.removeEventListener('pagehide', flushOnExit)
    document.removeEventListener('visibilitychange', onHide)
  }
}
