// Re-render when the browser copies of organisations, projects or saved
// designs change (a server sync finished, or another page saved something).
import { useEffect, useState } from 'react'
import { ORG_EVENT } from './orgStore'
import { DESIGN_EVENT } from './savedDesigns'

export default function useStoreRefresh() {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1)
    window.addEventListener(ORG_EVENT, bump)
    window.addEventListener(DESIGN_EVENT, bump)
    return () => { window.removeEventListener(ORG_EVENT, bump); window.removeEventListener(DESIGN_EVENT, bump) }
  }, [])
  return version
}
