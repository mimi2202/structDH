// External collaborators of a server organisation project: people from outside
// the organisation invited to this one project (Editor or Viewer). API:
// /api/projects/app/<id>/collaborators/ (struct-design-hub-api apps/projects/app_collab.py).
import { useCallback, useEffect, useState } from 'react'
import { projectApi } from '../../services/accountsApi'

export const COLLAB_ROLES = [
  { value: 'editor', label: 'Editor', text: 'Runs and saves designs in this project, takes part in its discussion.' },
  { value: 'viewer', label: 'Viewer', text: 'Opens the designs and reports, takes part in the discussion. Cannot run or save designs.' },
]

const serverProject = (p) => (p?.server_id && p.workspace_id ? p.server_id : null)

// { data, error, loading, reload } for a server organisation project; data null otherwise
export function useCollaborators(project) {
  const pid = serverProject(project)
  const [state, setState] = useState({ data: null, error: '', loading: !!pid })
  const reload = useCallback(async () => {
    if (!pid) { setState({ data: null, error: '', loading: false }); return }
    try {
      const data = await projectApi.collaborators(pid)
      setState({ data, error: '', loading: false })
    } catch (e) {
      setState((s) => ({ ...s, error: e.message || 'Collaborators could not be loaded.', loading: false }))
    }
  }, [pid])
  useEffect(() => { reload() }, [reload])
  return { ...state, reload }
}

// people who can be @mentioned in the project chat: the organisation's members
// (from the browser copy, when this user is one) + the API's team + collaborators.
// With the API's answer, organisation members who cannot see the project (Editors
// and Members not assigned to it) are left out.
export function chatPeople(base, data, user) {
  const sees = data?.team ? new Set([...data.team, ...(data.collaborators || [])].map((p) => String(p.user_id))) : null
  const out = base.filter((m) => !sees || !m.server_user_id || sees.has(String(m.server_user_id)))
  const seen = new Set(out.map((m) => String(m.id)))
  const add = (p) => {
    const id = p.is_you ? user.id : `user_srv_${p.user_id}`
    if (seen.has(String(id))) return
    seen.add(String(id))
    out.push({ id, name: p.is_you ? (user.name || p.name) : p.name, email: p.email || '' })
  }
  for (const p of data?.team || []) add(p)
  for (const p of data?.collaborators || []) add(p)
  return out
}
