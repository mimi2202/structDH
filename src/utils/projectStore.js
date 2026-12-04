// Projects. The SERVER (API apps/projects/app_api.py) is the record; this
// browser keeps a copy in localStorage `mock_projects` (the key other code
// reads) so pages read synchronously. syncProjects() refreshes it, together
// with the list of designs saved in those projects (savedDesigns.js).
//
// Server projects have id "sp-<id>" and server_id; workspace_id is the app's
// organisation id ("srv-<org>") or null for personal. Projects from before the
// server (id "proj-...") are uploaded by syncProjects() when their owner signs
// in, with the designs saved in them. A project in an organisation that is
// still browser-only ("ws-...") stays local until that organisation is
// uploaded (orgStore.syncOrgs runs first). Without a server session
// everything stays local, as before.
import { projectApi, getTokens, tokenUserId } from '../services/accountsApi';
import { currentProjectDesign, startProjectDesign } from './designMode';
import { listDesigns, setServerDesigns, saveDesign, deleteDesign, ELEMENTS, uploadLocalDesigns } from './savedDesigns';
import { takeLocalStatus } from './reportStatus';

const KEY = 'mock_projects';
const ORG_EVENT = 'org-data';   // = orgStore.ORG_EVENT (not imported: orgStore imports this file)
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (list) => {
  localStorage.setItem(KEY, JSON.stringify(list));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ORG_EVENT));   // counts on organisation pages follow
};
const online = () => !!getTokens()?.access;
const fail = (error) => ({ success: false, error });
const errText = (e) => e?.message || 'The server refused the change.';
const now = () => new Date().toISOString();
const orgServerId = (wsId) => (typeof wsId === 'string' && /^srv-\d+$/.test(wsId) ? Number(wsId.slice(4)) : null);
const isServer = (p) => !!p?.server_id;

export const getProject = (id) => read().find((p) => p.id === id) || null;

function toLocal(p, user, prev = {}) {
  const me = tokenUserId(getTokens()?.access);
  const meta = p.app_meta || {};
  return {
    ...prev,
    id: `sp-${p.id}`, server_id: p.id,
    name: p.name, description: p.description || '', location: p.location || '',
    project_type: meta.project_type || prev.project_type || (p.building_type ? p.building_type[0].toUpperCase() + p.building_type.slice(1) : ''),
    settings: meta.settings || prev.settings,
    status: p.archived ? 'archived' : 'active',
    workspace_id: p.organization_id ? `srv-${p.organization_id}` : null,
    owner_id: String(p.owner_id) === String(me) ? user.id : `user_srv_${p.owner_id}`,
    owner_name: String(p.owner_id) === String(me) ? (user.name || p.owner_username) : p.owner_username,
    created_by_name: p.created_by || '',
    created_at: p.created_at, updated_at: p.updated_at,
    design_count: p.design_count, can_edit: p.can_edit, can_delete: p.can_delete, can_move: p.can_move,
    // invited from outside the organisation to this project only (Editor / Viewer)
    external: !!p.external, project_role: p.project_role || null,
    can_manage_collaborators: !!p.can_manage_collaborators, org_name: p.organization_name || null,
  };
}

const payload = (p) => ({
  name: p.name, location: p.location || '', description: p.description || '',
  building_type: p.project_type || '', app_meta: { project_type: p.project_type || '', settings: p.settings || null },
});

// Projects created in this browser before the server: upload the user's own
// (personal ones, and ones in an organisation that is on the server), with the
// designs saved in them; a name already taken there is adopted.
async function uploadLocal(user, serverList) {
  const mine = read().filter((p) => !isServer(p) && (!p.owner_id || p.owner_id === user.id)
    && (!p.workspace_id || orgServerId(p.workspace_id)));
  for (const p of mine) {
    const org = orgServerId(p.workspace_id);
    let made;
    try {
      made = await projectApi.create({ ...payload(p), organization: org });
    } catch (e) {
      made = e?.status === 409 && serverList.find((s) => s.name.toLowerCase() === String(p.name).toLowerCase() && (s.organization_id || null) === (org || null));
      if (!made) { console.warn(`Project "${p.name}" could not be uploaded:`, errText(e)); continue; }
    }
    if (p.status === 'archived') { try { await projectApi.update(made.id, { archived: true }); } catch { /* stays active */ } }
    const newId = `sp-${made.id}`;
    // its saved designs follow it to the server; any that fail stay here, re-linked
    for (const element of Object.keys(ELEMENTS)) {
      for (const d of listDesigns(element).filter((x) => x.project_id === p.id)) {
        try {
          await saveDesign(element, { name: d.name, status: d.status, subtitle: d.subtitle, route: d.route, state: d.state || { designResult: d.designResult, formData: d.formData }, project_id: newId, project: p.name, review: takeLocalStatus({ ...d, element }) });
          await deleteDesign(element, d.id);
        } catch (e) { console.warn(`Design "${d.name}" stays in this browser:`, errText(e)); }
      }
    }
    write(read().filter((x) => x.id !== p.id));
    // working in this project's design hub: carry on in the uploaded one
    if (currentProjectDesign()?.id === p.id) startProjectDesign({ id: newId, name: made.name, workspace_id: made.organization_id ? `srv-${made.organization_id}` : null });
  }
  return mine.length > 0;
}

let inFlight = null;
export function syncProjects(user, { fresh = false } = {}) {
  if (!user || !online()) return Promise.resolve({ success: true, offline: true });
  if (inFlight) return fresh ? inFlight.then(() => syncProjects(user)) : inFlight;
  inFlight = (async () => {
    try {
      let list = (await projectApi.list()).projects || [];
      if (await uploadLocal(user, list)) list = (await projectApi.list()).projects || [];
      const current = read();
      const keep = current.filter((p) => !isServer(p));
      const next = list.map((p) => toLocal(p, user, current.find((x) => x.id === `sp-${p.id}`)));
      write([...keep, ...next]);
      // quick designs (and stranded copies) kept in this browser go up too
      await uploadLocalDesigns(user, takeLocalStatus);
      setServerDesigns((await projectApi.designs()).designs || [], user);
      return { success: true };
    } catch (e) {
      return fail(errText(e));
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

async function after(user, call) {
  let out;
  try { out = await call(); } catch (e) { return fail(errText(e)); }
  await syncProjects(user, { fresh: true });
  return { ok: true, out };
}

// orgId: the app's organisation id, or null (personal)
export async function createProject(user, orgId, data) {
  const local = () => {
    const project = { id: `proj-${Date.now()}`, ...data, workspace_id: orgId, owner_id: user?.id || null, owner_name: user?.name || null, status: 'active', created_at: now(), updated_at: now() };
    write([...read(), project]);
    return { success: true, project };
  };
  if (!online() || (orgId && !orgServerId(orgId))) return local();   // no server, or a browser-only organisation
  const r = await after(user, () => projectApi.create({ ...payload(data), organization: orgServerId(orgId) }));
  if (!r.ok) return r;
  return { success: true, project: getProject(`sp-${r.out.id}`) };
}

// patch: { name, location, description, project_type, settings, status: 'active'|'archived' }
export async function updateProject(user, id, patch) {
  const p = getProject(id);
  if (!p) return fail('Project not found.');
  if (!isServer(p)) {
    write(read().map((x) => (x.id === id ? { ...x, ...patch, updated_at: now() } : x)));
    return { success: true };
  }
  const body = {};
  for (const k of ['name', 'location', 'description']) if (k in patch) body[k] = patch[k];
  if ('status' in patch) body.archived = patch.status === 'archived';
  if ('project_type' in patch) { body.building_type = patch.project_type; body.app_meta = { ...(body.app_meta || {}), project_type: patch.project_type }; }
  if ('settings' in patch) body.app_meta = { ...(body.app_meta || {}), settings: patch.settings };
  const r = await after(user, () => projectApi.update(p.server_id, body));
  return r.ok ? { success: true } : r;
}

// target: the app's organisation id, or null for personal (the owner's)
export async function moveProject(user, id, target) {
  const p = getProject(id);
  if (!p) return fail('Project not found.');
  if (!isServer(p) || (target && !orgServerId(target))) {
    if (isServer(p)) return fail('That organisation is not on the server yet. Open Organisations once so it is uploaded, then try again.');
    write(read().map((x) => (x.id === id ? { ...x, workspace_id: target, owner_id: x.owner_id || user?.id, updated_at: now() } : x)));
    return { success: true };
  }
  const r = await after(user, () => projectApi.move(p.server_id, target ? orgServerId(target) : null));
  return r.ok ? { success: true } : r;
}

// Deleting keeps the work: each design goes back to the Quick Design list of
// whoever saved it (done by the server for server projects).
export async function deleteProject(user, id) {
  const p = getProject(id);
  if (!p) return fail('Project not found.');
  if (isServer(p)) {
    // the server turns its designs into quick designs of whoever saved them
    const r = await after(user, () => projectApi.remove(p.server_id));
    return r.ok ? { success: true } : r;
  }
  write(read().filter((x) => x.id !== id));
  return { success: true };
}

// Before an organisation is deleted: its projects go to their owners' personal spaces.
export async function moveOrgProjectsToPersonal(user, orgId) {
  const list = read().filter((p) => p.workspace_id === orgId);
  for (const p of list.filter(isServer)) {
    try { await projectApi.move(p.server_id, null); } catch (e) { return fail(`"${p.name}" could not be moved out (${errText(e)}).`); }
  }
  write(read().map((p) => (p.workspace_id === orgId && !isServer(p) ? { ...p, workspace_id: null, owner_id: p.owner_id || user.id, updated_at: now() } : p)));
  return { success: true, moved: list.length };
}
