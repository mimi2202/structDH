// src/services/accountsApi.js
// Client for the accounts / community server (Django, repo
// struct-design-hub-api). Separate from api.js, which talks to the design
// engine (FastAPI, VITE_API_BASE).
//
// Tokens: JWT access (45 min) + refresh (7 days, rotated). Kept in
// localStorage with "remember me", else sessionStorage (closing the browser
// signs out), next to `auth_user`. A 401 refreshes once and retries.

export const ACCOUNTS_BASE = (import.meta.env.VITE_ACCOUNTS_API || 'http://localhost:8001').replace(/\/$/, '');

const TOKENS_KEY = 'auth_tokens';

const stores = () => [localStorage, sessionStorage];

export function getTokens() {
  for (const s of stores()) {
    try {
      const raw = s.getItem(TOKENS_KEY);
      if (raw) return { ...JSON.parse(raw), store: s };
    } catch { /* storage blocked */ }
  }
  return null;
}

export function setTokens({ access, refresh }, remember) {
  const current = getTokens();
  // keep the store chosen at sign-in when tokens are refreshed
  const store = remember === undefined ? (current?.store || sessionStorage) : (remember ? localStorage : sessionStorage);
  clearTokens();
  store.setItem(TOKENS_KEY, JSON.stringify({ access, refresh }));
  // utils/activity.js and other readers only check that a token exists
  store.setItem('auth_token', access);
}

export function clearTokens() {
  for (const s of stores()) {
    try { s.removeItem(TOKENS_KEY); s.removeItem('auth_token'); } catch { /* blocked */ }
  }
}

/** The signed-in server user id (JWT `user_id` claim), or null. */
export function tokenUserId(access) {
  try {
    const payload = JSON.parse(atob(access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.user_id ?? null;
  } catch { return null; }
}

export class ApiError extends Error {
  constructor(message, { status, data } = {}) {
    super(message);
    this.status = status;
    this.data = data;
    this.fields = fieldErrors(data);
  }
}

// DRF errors come as {detail}, {error}, {field: [msg]}, {non_field_errors: [..]}
// or a plain list. One readable sentence for the banner.
function firstMessage(data) {
  if (!data) return null;
  if (typeof data === 'string') return data;
  if (Array.isArray(data)) return firstMessage(data[0]);
  if (data.detail) return firstMessage(data.detail);
  if (data.error) return firstMessage(data.error);
  if (data.non_field_errors) return firstMessage(data.non_field_errors);
  for (const [k, v] of Object.entries(data)) {
    const m = firstMessage(v);
    if (m && typeof v !== 'boolean') return k === 'detail' ? m : `${label(k)}: ${m}`;
  }
  return null;
}
const label = (k) => k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function fieldErrors(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (['detail', 'error', 'non_field_errors'].includes(k)) continue;
    const m = Array.isArray(v) ? v[0] : v;
    if (typeof m === 'string') out[k] = m;
  }
  return out;
}

let refreshing = null;

async function refreshAccess() {
  const t = getTokens();
  if (!t?.refresh) return false;
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const r = await fetch(`${ACCOUNTS_BASE}/api/auth/refresh/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh: t.refresh }),
        });
        if (!r.ok) return false;
        const d = await r.json();
        setTokens({ access: d.access, refresh: d.refresh || t.refresh });
        return true;
      } catch { return false; }
      finally { setTimeout(() => { refreshing = null; }, 0); }
    })();
  }
  return refreshing;
}

/** Fired when the session can no longer be refreshed (AuthContext signs out). */
export const SESSION_EXPIRED = 'auth-session-expired';

/**
 * request('/api/community/posts/', { method, body, auth = true, query })
 * Resolves to parsed JSON (null for 204); throws ApiError.
 */
export async function request(path, { method = 'GET', body, auth = true, query, retry = true, blob = false } = {}) {
  const url = new URL(ACCOUNTS_BASE + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    }
  }
  const headers = { Accept: 'application/json' };
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;   // file uploads: the browser sets the boundary
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  const t = auth ? getTokens() : null;
  if (t?.access) headers.Authorization = `Bearer ${t.access}`;

  let res;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : isForm ? body : JSON.stringify(body) });
  } catch {
    throw new ApiError('Cannot reach the Sphere Design Hub server. Check your connection and try again.', { status: 0 });
  }

  if (res.status === 401 && auth && retry && t?.refresh) {
    if (await refreshAccess()) return request(path, { method, body, auth, query, retry: false, blob });
    clearTokens();
    window.dispatchEvent(new Event(SESSION_EXPIRED));
  }

  if (res.status === 204) return null;
  if (blob && res.ok) return res.blob();
  let data = null;
  const text = await res.text();
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) {
    let msg = firstMessage(data);
    if (res.status === 429) msg = msg || 'Too many requests. Wait a little and try again.';
    if (res.status >= 500) msg = 'The server had a problem. Try again in a moment.';
    throw new ApiError(msg || `Request failed (${res.status})`, { status: res.status, data });
  }
  return data;
}

// ---------------------------------------------------------------- accounts
export const authApi = {
  login: (identifier, password) => request('/api/auth/login/', { method: 'POST', auth: false, body: { identifier, password } }),
  verify2fa: (pending_token, code) => request('/api/auth/2fa/login-verify/', { method: 'POST', auth: false, body: { pending_token, code } }),
  register: ({ email, username, password, country }) => request('/api/auth/register/', { method: 'POST', auth: false, body: { email, username, password, country } }),
  verifyEmail: (email, code) => request('/api/auth/verify-email/', { method: 'POST', auth: false, body: { email, code } }),
  resendOtp: (email) => request('/api/auth/resend-otp/', { method: 'POST', auth: false, body: { email } }),
  forgotPassword: (email) => request('/api/auth/forgot-password/', { method: 'POST', auth: false, body: { email } }),
  resetPassword: (email, code, new_password) => request('/api/auth/reset-password/', { method: 'POST', auth: false, body: { email, code, new_password } }),
  profile: () => request('/api/auth/profile/'),   // { email, username, first_name, last_name, country, auth_provider, email_verified, two_factor_enabled, has_password, bio, avatar }
  updateProfile: (data) => request('/api/auth/profile/update/', { method: 'PATCH', body: data }), // { username, first_name, last_name, country, bio } -> { profile }
  changePassword: (old_password, new_password) => request('/api/auth/change-password/', { method: 'POST', body: { old_password, new_password } }),
  setPassword: (password) => request('/api/auth/set-password/', { method: 'POST', body: { password } }),   // accounts made with Google
  // two-step verification: setup -> { uri, secret_key }; verify(code) -> { recovery_codes } (turns it on)
  twoFactorSetup: () => request('/api/auth/2fa/setup/', { method: 'POST' }),
  twoFactorVerify: (code) => request('/api/auth/2fa/verify/', { method: 'POST', body: { code } }),
  twoFactorDisable: () => request('/api/auth/2fa/disable/', { method: 'POST' }),
  recoveryCodes: () => request('/api/auth/2fa/recovery-codes/'),
  newRecoveryCodes: () => request('/api/auth/2fa/recovery-codes/', { method: 'POST' }),
  deleteAccount: () => request('/api/auth/delete-account/', { method: 'DELETE' }),
  // one account-wide preference (same store as utils/userPrefs.js)
  prefs: () => request('/api/auth/prefs/'),
  putPref: (key, value) => request(`/api/auth/prefs/${key}/`, { method: 'PUT', body: { value, updated_at: new Date().toISOString() } }),
  // Google: start -> popup to Google -> API callback -> poll status (one-time)
  googleStart: () => request('/api/auth/social/google/start/', { auth: false, query: { client: 'web' } }),
  googleStatus: (sessionId) => request(`/api/auth/social/google/status/${sessionId}/`, { auth: false }),
};

// ------------------------------------------------------------- co-designer
const CD = '/api/co-designer';
export const coDesignerApi = {
  // -> 202 { conversation_id, job_id, status, conversation_usage }; 409 when the conversation is full
  chat: ({ message, prompt_type = 'question', task_target = null, conversation_id = null, attachments = [] }) =>
    request(`${CD}/chat/`, { method: 'POST', body: { message, prompt_type, ...(task_target ? { task_target } : {}), ...(conversation_id ? { conversation_id } : {}), ...(attachments.length ? { attachments } : {}) } }),
  // a picture, PDF or Word file -> { id, name, kind, pages, total_pages }; the id goes in chat's attachments
  attach: (file, name) => {
    const body = new FormData();
    body.append('file', file, name);
    return request(`${CD}/attachments/`, { method: 'POST', body });
  },
  detach: (id) => request(`${CD}/attachments/${id}/`, { method: 'DELETE' }),       // not sent yet
  attachmentPage: (id, number) => request(`${CD}/attachments/${id}/pages/${number}/`, { blob: true }),
  job: (id) => request(`${CD}/jobs/${id}/`),
  conversations: () => request(`${CD}/conversations/`),
  conversation: (id) => request(`${CD}/conversations/${id}/`),
  rename: (id, title) => request(`${CD}/conversations/${id}/`, { method: 'PATCH', body: { title } }),
  remove: (id) => request(`${CD}/conversations/${id}/`, { method: 'DELETE' }),
  targets: () => request(`${CD}/task-targets/`),
};

// ----------------------------------------------------------- organisations
// The server is the record (utils/orgSync.js keeps the browser copy in step).
// Members are addressed by server user id; invitations by their uuid.
const O = '/api/organizations';
export const orgApi = {
  list: () => request(`${O}/screen/`),                                  // { your_organizations, member_organizations, external_organizations }
  members: (id) => request(`${O}/detail/${id}/`, { query: { tab: 'members' } }), // { base, data: { members, pending_invites, pending_transfer } }
  create: (name, description) => request(`${O}/`, { method: 'POST', body: { name, description } }), // -> { id, name }
  update: (id, data) => request(`${O}/${id}/update/`, { method: 'PATCH', body: data }),
  remove: (id) => request(`${O}/${id}/update/`, { method: 'DELETE' }),
  // the web frontend invites registered accounts only: checked here first
  verifyUser: (email) => request('/api/auth/verify-user/', { method: 'POST', body: { email } }), // { exists, user: { id, username, email } } | { exists: false, message }
  invite: (id, email, role) => request(`${O}/${id}/invite/`, { method: 'POST', body: { email, role } }),
  cancelInvite: (id, inviteId) => request(`${O}/${id}/invites/${inviteId}/cancel/`, { method: 'POST' }),
  // what is waiting for the signed-in user, as the web frontend reads it: unanswered
  // invitation / ownership-transfer notifications (project ones too; filtered by entity)
  inviteNotifications: () => request('/api/notifications/invites/'),  // [{ action_type invite|transfer, entity organization|project, invite_id, transfer_id, title, actor, created_at }]
  inviteDetail: (inviteId) => request(`${O}/invites/${inviteId}/`),     // { organization_name, role_offered, invited_by, project_count, status }
  respondInvite: (inviteId, action) => request(`${O}/invites/${inviteId}/respond/`, { method: 'POST', body: { action } }),
  changeRole: (id, userId, role) => request(`${O}/${id}/members/${userId}/change-role/`, { method: 'POST', body: { role } }),
  removeMember: (id, userId) => request(`${O}/${id}/members/${userId}/remove/`, { method: 'DELETE' }),
  leave: (id) => request(`${O}/${id}/leave/`, { method: 'POST' }),
  requestTransfer: (id, userId) => request(`${O}/${id}/transfer/`, { method: 'POST', body: { user_id: userId } }),
  cancelTransfer: (transferId) => request(`${O}/transfers/${transferId}/cancel/`, { method: 'POST' }),
  respondTransfer: (transferId, action) => request(`${O}/transfers/${transferId}/respond/`, { method: 'POST', body: { action } }),
  audit: (id) => request(`${O}/${id}/app-audit/`),                      // { entries } (Owner/Admin: all; others: their own / naming them)
  logAudit: (id, entry) => request(`${O}/${id}/app-audit/`, { method: 'POST', body: entry }), // { action, target, detail }
};

// ---------------------------------------------------------------- projects
// Projects and the designs saved in them (API apps/projects/app_api.py, the
// app's access rules). utils/projectStore.js keeps the browser copy in step.
const P = '/api/projects/app';
export const projectApi = {
  // project discussions: channels with messages I have not read (notification bell)
  chatUnread: () => request(`${P}/chat/unread/`),   // { channels: [{ channel, project: {id, name}, unread, mentioned, last }] }
  list: () => request(`${P}/`),                                       // { projects: [...] }
  create: (data) => request(`${P}/`, { method: 'POST', body: data }),  // { name, organization|null, location, description, building_type, app_meta }
  update: (id, data) => request(`${P}/${id}/`, { method: 'PATCH', body: data }),
  remove: (id) => request(`${P}/${id}/`, { method: 'DELETE' }),
  move: (id, organization) => request(`${P}/${id}/move/`, { method: 'POST', body: { organization } }),
  designs: (project) => request(`${P}/designs/`, { query: { project } }), // { designs: [...] } without state
  design: (id) => request(`${P}/designs/${id}/`),                       // with state
  saveDesign: (data) => request(`${P}/designs/`, { method: 'POST', body: data }),   // project null = a quick design
  moveDesign: (id, project) => request(`${P}/designs/${id}/`, { method: 'PATCH', body: { project } }), // project null = to Quick Design
  deleteDesign: (id) => request(`${P}/designs/${id}/`, { method: 'DELETE' }),
  review: (id, body) => request(`${P}/designs/${id}/review/`, { method: 'POST', body }),   // { action, person, note }
  // external collaborators: people from outside the organisation, on one project only (Editor / Viewer)
  collaborators: (pid) => request(`${P}/${pid}/collaborators/`),   // { can_manage, collaborators, invites, team, organisation_name }
  inviteCollaborator: (pid, who, role) => request(`${P}/${pid}/collaborators/`, { method: 'POST', body: { who, role } }),
  setCollaboratorRole: (pid, userId, role) => request(`${P}/${pid}/collaborators/${userId}/`, { method: 'PATCH', body: { role } }),
  removeCollaborator: (pid, userId) => request(`${P}/${pid}/collaborators/${userId}/`, { method: 'DELETE' }),   // own id = leave
  cancelCollaboratorInvite: (pid, inviteId) => request(`${P}/${pid}/collaborators/invites/${inviteId}/`, { method: 'DELETE' }),
  // the invitee answers (the web frontend's endpoints)
  acceptInvite: (token) => request(`/api/projects/invite/accept/${token}/`, { method: 'POST' }),
  declineInvite: (token) => request(`/api/projects/invite/reject/${token}/`, { method: 'POST' }),
};

// ------------------------------------------------- external designs (SDH Sync)
// The web page (pages/external/ExternalDesignPage.jsx), on the same endpoints
// as the struct-design-hub-web frontend (API apps/results). External designs are
// DesignResults with source "external"; each row carries agent_status
// (running | stopped, for this user) and permissions { can_open, can_download,
// can_sync, can_delete, can_rename, can_stop }. The SDH Sync desktop companion
// talks to the agent endpoints itself.
export const externalApi = {
  quick: () => request('/api/quick-results/'),                         // { results: [...] } (my quick work, internal + external)
  projectWork: (projectId) => request(`/api/projects/${projectId}/work/`), // { users: [{ user, role, files: [...] }], can_create }
  create: (name, software, project) => request('/api/external/create/', { method: 'POST', body: { name, software, project } }), // { result_id, name, software, message }
  open: (id) => request(`/api/external/open/${id}/`, { method: 'POST' }),   // { message: "Opening in SDH Sync" | "Already running" }
  stop: (id) => request('/api/external/stop/', { method: 'POST', body: { result_id: id } }),
  download: (id) => request(`/api/external/download/${id}/`),               // { file_url, software, resource_type, name }; 404 = no file yet
  rename: (id, name) => request(`/api/results/${id}/`, { method: 'PATCH', body: { name } }),
  remove: (id) => request(`/api/results/${id}/`, { method: 'DELETE' }),
  // the same upload SDH Sync makes: a ZIP package and its SHA-256 (unchanged packages are skipped)
  upload: (id, file, hash) => {
    const form = new FormData();
    form.append('result_id', String(id));
    form.append('file', file);
    form.append('hash', hash);
    return request('/api/external/sync/', { method: 'POST', body: form });
  },
};

// --------------------------------------------------------------- community
const C = '/api/community';
/** Fired after a connection is asked for, accepted, ignored or removed. */
export const NETWORK_EVENT = 'community-network';
const networkChanged = (p) => p.then((r) => { window.dispatchEvent(new Event(NETWORK_EVENT)); return r; });
export const communityApi = {
  me: () => request(`${C}/me/`),
  myProfile: () => request(`${C}/me/profile/`),
  updateMyProfile: (data) => request(`${C}/me/profile/`, { method: 'PATCH', body: data }),
  profile: (username) => request(`${C}/profiles/${encodeURIComponent(username)}/`),
  follow: (username) => request(`${C}/profiles/${encodeURIComponent(username)}/follow/`, { method: 'POST' }),
  unfollow: (username) => request(`${C}/profiles/${encodeURIComponent(username)}/follow/`, { method: 'DELETE' }),
  followers: (username, page) => request(`${C}/profiles/${encodeURIComponent(username)}/followers/`, { query: { page } }),
  following: (username, page) => request(`${C}/profiles/${encodeURIComponent(username)}/following/`, { query: { page } }),
  people: (q) => request(`${C}/people/`, { query: { q } }),
  tags: () => request(`${C}/tags/`),
  posts: (query) => request(`${C}/posts/`, { query }),
  post: (id) => request(`${C}/posts/${id}/`),
  createPost: (data) => request(`${C}/posts/`, { method: 'POST', body: data }),
  updatePost: (id, data) => request(`${C}/posts/${id}/`, { method: 'PATCH', body: data }),
  deletePost: (id) => request(`${C}/posts/${id}/`, { method: 'DELETE' }),
  votePost: (id, on) => request(`${C}/posts/${id}/vote/`, { method: on ? 'POST' : 'DELETE' }),
  // reaction: like | celebrate | insightful | support; null removes it
  react: (id, reaction) => request(`${C}/posts/${id}/vote/`, reaction ? { method: 'POST', body: { reaction } } : { method: 'DELETE' }),
  // professional network
  network: () => request(`${C}/network/`),                         // { connections, received, sent }
  suggestions: (limit) => request(`${C}/network/suggestions/`, { query: { limit } }),
  nearestPlace: (lat, lng) => request(`${C}/places/nearest/`, { query: { lat, lng } }),   // { place: { city, country_code, distance_km } | null }
  // (each change tells the notification bell to re-read the invitations)
  connect: (username, message) => networkChanged(request(`${C}/network/${encodeURIComponent(username)}/`, { method: 'POST', body: { message } })),
  acceptConnection: (username) => networkChanged(request(`${C}/network/${encodeURIComponent(username)}/accept/`, { method: 'POST' })),
  removeConnection: (username) => networkChanged(request(`${C}/network/${encodeURIComponent(username)}/`, { method: 'DELETE' })),
  accept: (id, comment) => request(`${C}/posts/${id}/accept/`, { method: 'POST', body: { comment } }),
  comments: (id) => request(`${C}/posts/${id}/comments/`),
  addComment: (id, body, parent) => request(`${C}/posts/${id}/comments/`, { method: 'POST', body: { body, parent } }),
  editComment: (id, body) => request(`${C}/comments/${id}/`, { method: 'PATCH', body: { body } }),
  deleteComment: (id) => request(`${C}/comments/${id}/`, { method: 'DELETE' }),
  voteComment: (id, on) => request(`${C}/comments/${id}/vote/`, { method: on ? 'POST' : 'DELETE' }),
  design: (uuid) => request(`${C}/designs/${uuid}/`),
  activity: () => request(`${C}/activity/`),
  report: (target, reason, details) => request(`${C}/reports/`, { method: 'POST', body: { ...target, reason, details } }),
  // moderators
  reports: (status, page) => request(`${C}/mod/reports/`, { query: { status, page } }),
  resolveReport: (id, action, note) => request(`${C}/mod/reports/${id}/resolve/`, { method: 'POST', body: { action, note } }),
  moderate: (type, id, action, reason) => request(`${C}/mod/${type}/${id}/${action}/`, { method: 'POST', body: { reason } }),
  moderateUser: (username, action, reason) => request(`${C}/mod/users/${encodeURIComponent(username)}/${action}/`, { method: 'POST', body: { reason } }),
  modLog: () => request(`${C}/mod/log/`),
};
