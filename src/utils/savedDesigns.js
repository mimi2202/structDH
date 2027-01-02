// src/utils/savedDesigns.js
import { currentProjectDesign } from "./designMode";
import { projectApi, getTokens, tokenUserId } from "../services/accountsApi";
// Saved designs.
//  - Signed in, designs are stored on the server: quick designs (in no
//    project; only their saver sees them) and designs in a server project
//    ("sp-<n>", see projectStore.js; every member of the project sees them).
//    This browser keeps only their list (`server_designs`, refreshed by
//    projectStore.syncProjects); the report itself is fetched when a design is
//    opened (loadDesignState) and kept in memory for the session.
//  - Signed out, and for designs of a browser-only project, they are kept in
//    this browser's localStorage: one list per element, newest first, capped so
//    a full report per entry cannot fill the storage quota. They are uploaded
//    at the next signed-in sync (uploadLocalDesigns).

const MAX_PER_ELEMENT = 20;
const key = (element) => `saved_designs_${element}`;
const LAST_PROJECT_KEY = "saved_designs_last_project";
const SERVER_KEY = "server_designs";
export const DESIGN_EVENT = "design-data";

// every element that can save a design: label for lists, results route to reopen it on
export const ELEMENTS = {
  slab: { label: "Slab", route: "/slab-results" },
  "continuous-slab": { label: "Continuous Slab", route: "/continuous-slab-results" },
  beam: { label: "Beam", route: "/beam-results" },
  "continuous-beam": { label: "Continuous Beam", route: "/continuous-beam-results" },
  column: { label: "Column", route: "/column-results" },
  foundation: { label: "Foundation", route: "/foundation-results" },
  staircase: { label: "Staircase", route: "/staircase-results" },
  detailing: { label: "Detailing", route: "/detailing", drawings: true },   // drawings and schedules, no calculation report
};

const changed = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(DESIGN_EVENT)); };
const online = () => !!getTokens()?.access;
const isServerProject = (projectId) => typeof projectId === "string" && projectId.startsWith("sp-");
const serverProjectId = (projectId) => Number(String(projectId).slice(3));
export const isServerDesign = (d) => !!d?.server_id;

// ---- report data of server designs (memory, per session)
const stateCache = new Map();   // server id -> router state

// Where and with what router state a saved design reopens. Entries saved
// before `route`/`state` existed (slab only) kept designResult/formData.
export const designRoute = (d, element) => d.route || ELEMENTS[element]?.route;
export const designState = (d) => {
  const st = isServerDesign(d) ? stateCache.get(d.server_id) : (d.state || { designResult: d.designResult, formData: d.formData });
  return { ...(st || {}), savedDesignId: d.id };
};

// The full router state, fetched from the server for a server design.
export async function loadDesignState(d) {
  if (isServerDesign(d) && !stateCache.has(d.server_id)) {
    const full = await projectApi.design(d.server_id);
    stateCache.set(d.server_id, full.state);
  }
  return designState(d);
}

// Open a saved design on its results page (fetching the report first for a
// server design). Resolves to null, or to an error message to show.
export async function openDesign(navigate, d) {
  try {
    navigate(designRoute(d, d.element), { state: await loadDesignState(d) });
    return null;
  } catch (e) {
    return `"${d.name}" could not be opened: ${e?.message || "the server did not answer"}.`;
  }
}

// Fetch the reports of several server designs (Reports page, packages).
export async function preloadStates(list) {
  const todo = list.filter((d) => isServerDesign(d) && !stateCache.has(d.server_id));
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map((d) => loadDesignState(d).catch(() => null)));
  }
  if (todo.length) changed();
}

// ---- lists
function readServer() {
  try { return JSON.parse(localStorage.getItem(SERVER_KEY) || "[]"); } catch { return []; }
}
function writeServer(list) {
  try { localStorage.setItem(SERVER_KEY, JSON.stringify(list)); } catch { /* list refreshes on the next sync */ }
  changed();
}
function projectNames() {
  try { return Object.fromEntries(JSON.parse(localStorage.getItem("mock_projects") || "[]").map((p) => [p.id, p.name])); } catch { return {}; }
}

function fromServer(r, user) {
  const me = tokenUserId(getTokens()?.access);
  return {
    id: `sd-${r.id}`, server_id: r.id, element: r.element, name: r.name, status: r.status || null,
    subtitle: r.subtitle || "", route: r.route || null, project_id: r.project_id ? `sp-${r.project_id}` : null,
    owner_id: String(r.owner_id) === String(me) ? user?.id || null : `user_srv_${r.owner_id}`,
    owner_name: r.owner_username || null, saved_at: r.saved_at, assigned_at: r.saved_at,
    can_delete: !!r.can_delete, can_review: !!r.can_review, review: r.review || null,
  };
}

// projectStore.syncProjects: the server's list of the user's designs (their
// quick designs and the designs in every project they can see)
export function setServerDesigns(rows, user) {
  writeServer(rows.map((r) => fromServer(r, user)));
}

// reportStatus.setStatus: the server's new checking record of one design
export function updateServerReview(serverId, review) {
  writeServer(readServer().map((d) => (d.server_id === serverId ? { ...d, review } : d)));
}

function serverDesigns() {
  if (!online()) return [];
  const names = projectNames();
  return readServer().map((d) => ({ ...d, project: d.project_id ? names[d.project_id] || d.project || "" : "", state: stateCache.get(d.server_id) }));
}

// All saved designs of every element, newest first, each tagged with its element.
export function listAllDesigns() {
  return [
    ...Object.keys(ELEMENTS).flatMap((element) => listDesigns(element).map((d) => ({ ...d, element }))),
    ...serverDesigns(),
  ].sort((a, b) => String(b.saved_at).localeCompare(String(a.saved_at)));
}

// Every saved design of one element (local and server).
export const listElementDesigns = (element) => listAllDesigns().filter((d) => d.element === element);

// the project name typed at the last save, offered again at the next one
export function lastProject() {
  try { return localStorage.getItem(LAST_PROJECT_KEY) || ""; } catch { return ""; }
}

// This browser's designs of one element (signed out, or in a browser-only project).
export function listDesigns(element) {
  try {
    return JSON.parse(localStorage.getItem(key(element)) || "[]");
  } catch {
    return [];
  }
}

// The signed-in account, recorded as the design's owner.
function currentUser() {
  try {
    const raw = localStorage.getItem("auth_user") || sessionStorage.getItem("auth_user");
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function writeLocal(element, saved) {
  let list = [saved, ...listDesigns(element)].slice(0, MAX_PER_ELEMENT);
  // drop the oldest until it fits
  for (;;) {
    try {
      localStorage.setItem(key(element), JSON.stringify(list));
      changed();
      return saved;
    } catch {
      if (list.length <= 1) throw new Error("Browser storage is full or disabled; the design could not be saved.");
      list = list.slice(0, -1);
    }
  }
}

// project: a server project { id: "sp-<n>", name } or null (a quick design)
async function saveToServer(element, entry, project, review = null) {
  const { savedDesignId: _drop, ...state } = entry.state || {};   // the local id means nothing on the server
  const row = await projectApi.saveDesign({
    project: project ? serverProjectId(project.id) : null, element, name: entry.name, status: entry.status || null,
    subtitle: entry.subtitle || "", route: entry.route || ELEMENTS[element]?.route, state, ...(review ? { review } : {}),
  });
  stateCache.set(row.id, state);
  const saved = fromServer(row, currentUser());
  writeServer([saved, ...readServer().filter((d) => d.id !== saved.id)]);
  return { ...saved, project: project?.name || "" };
}

// A browser-only project ("proj-..."): its designs stay in this browser.
const localProject = (projectId) => !!projectId && !isServerProject(projectId);

// entry: { project, name, status, subtitle, route, state }
// `project` is a free-text label; `project_id` links the design to a real
// project (absent = taken from the project design hub the user is working in;
// null = a quick design). Signed in, it goes to the server (quick designs
// too); a browser-only project's designs stay here. Resolves to the saved
// entry, or rejects with a readable message.
export async function saveDesign(element, entry) {
  const owner = currentUser();
  const project = entry.project_id === undefined ? currentProjectDesign()
    : entry.project_id ? { id: entry.project_id, name: entry.project } : null;
  try { if (entry.project) localStorage.setItem(LAST_PROJECT_KEY, entry.project); } catch { /* storage disabled */ }
  if (online() && !localProject(project?.id)) return saveToServer(element, entry, project, entry.review || null);
  if (project && isServerProject(project.id)) throw new Error("Sign in again to save into this project (it is kept on the server).");
  return writeLocal(element, {
    id: `${Date.now()}`, saved_at: new Date().toISOString(),
    owner_id: owner?.id || null, owner_name: owner?.name || owner?.email || null,
    ...entry,
    ...(project ? { project_id: project.id, project: project.name, assigned_at: new Date().toISOString() } : {}),
  });
}

export async function deleteDesign(element, id) {
  if (String(id).startsWith("sd-")) {
    const serverId = Number(String(id).slice(3));
    await projectApi.deleteDesign(serverId);
    stateCache.delete(serverId);
    writeServer(readServer().filter((d) => d.id !== id));
    return;
  }
  try {
    localStorage.setItem(key(element), JSON.stringify(listDesigns(element).filter((d) => d.id !== id)));
  } catch { /* storage disabled */ }
  changed();
}

function writeList(element, list) {
  localStorage.setItem(key(element), JSON.stringify(list));
  changed();
}

// Designs in no project (quick designs), every element, newest first.
export const listUnassigned = () => listAllDesigns().filter((d) => !d.project_id);

// Designs attached to one project.
export const listForProject = (projectId) => listAllDesigns().filter((d) => d.project_id === projectId);

// Attach a design to a project, or detach it (project = null: back to Quick
// Design). A server design moves on the server (same id, so its checking
// record and discussion stay with it); a browser design is uploaded.
export async function assignToProject(element, id, project) {
  const target = project ? { id: project.id, name: project.name } : null;
  if (String(id).startsWith("sd-")) {
    const d = readServer().find((x) => x.id === id);
    if (!d) throw new Error("Design not found.");
    if ((target?.id || null) === (d.project_id || null)) return;
    if (localProject(target?.id)) throw new Error("That project is only in this browser. Open your projects once while signed in so it is uploaded, then try again.");
    const row = await projectApi.moveDesign(d.server_id, target ? serverProjectId(target.id) : null);
    writeServer(readServer().map((x) => (x.id === id ? fromServer(row, currentUser()) : x)));
    return;
  }
  const list = listDesigns(element);
  const d = list.find((x) => x.id === id);
  if (!d) throw new Error("Design not found.");
  if (online() && !localProject(target?.id)) {
    await saveToServer(element, { name: d.name, status: d.status, subtitle: d.subtitle, route: d.route, state: designState(d) }, target);
    writeList(element, list.filter((x) => x.id !== id));
    return;
  }
  writeList(element, list.map((x) => (x.id === id
    ? { ...x, project_id: target?.id || null, project: target?.name || x.project, assigned_at: new Date().toISOString() }
    : x)));
}

// Signed in: designs kept only in this browser (quick designs, and designs of
// projects that no longer exist here) go to the server as the user's quick
// designs, with their checking record. Designs of a browser-only project wait
// for that project (projectStore uploads it with them). takeStatus(d) gives the
// local checking record (reportStatus.takeLocalStatus; passed in to avoid an
// import cycle).
export async function uploadLocalDesigns(user, takeStatus) {
  if (!online()) return 0;
  const projects = new Set(Object.keys(projectNames()));
  let moved = 0;
  for (const element of Object.keys(ELEMENTS)) {
    for (const d of listDesigns(element)) {
      if (localProject(d.project_id) && projects.has(d.project_id)) continue;   // waits for its project
      const into = isServerProject(d.project_id) && projects.has(d.project_id) ? { id: d.project_id, name: d.project } : null
      if (d.owner_id && user?.id && d.owner_id !== user.id) continue;   // another account's, in a shared browser
      try {
        const st = d.state || { designResult: d.designResult, formData: d.formData };
        if (!st?.designResult) continue;
        const review = takeStatus?.({ ...d, element }) || null;
        await saveToServer(element, { name: d.name || "Untitled design", status: d.status, subtitle: d.subtitle, route: d.route, state: st }, into, review);
        writeList(element, listDesigns(element).filter((x) => x.id !== d.id));
        moved += 1;
      } catch (e) { console.warn(`Design "${d.name}" stays in this browser:`, e?.message); }
    }
  }
  return moved;
}
