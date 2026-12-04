// Records each page the visitor opens (utils/visitTracker.js). Inside the router.
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { startVisitTracking, trackEvent } from '../utils/visitTracker'

export default function VisitTracker() {
  const { pathname } = useLocation()
  const last = useRef(null)
  useEffect(() => startVisitTracking(), [])
  useEffect(() => {
    if (last.current === pathname) return
    last.current = pathname
    trackEvent('page_enter', pathname)
  }, [pathname])
  return null
}
