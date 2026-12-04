// Organisations, memberships, invitations and the audit log.
//
// The SERVER (API apps/organizations) is the record. This browser keeps a copy
// in localStorage so pages can read synchronously; syncOrgs() refreshes it
// (WorkspaceContext runs it on sign-in, every minute and when the tab gets
// focus). Changes go to the server first and then re-sync; each is still
// checked against utils/orgRbac.js here, so a page cannot even ask for what
// the actor's role does not allow. Server organisations have id "srv-<id>"
// and server_id; member rows carry server_user_id, invitation rows
// server_invite_id. Organisations from before the server (id "ws-...") are
// uploaded by syncOrgs() when their Owner signs in. Without a server session
// (tokens) everything stays local, as before.
//
//   mock_workspaces  [{ id, name, industry, description, website, owner_id, created_at, ... }]
//   mock_members     [{ id, workspace_id, user_id|null, email, name, role,
//                       status: 'active'|'invited', invited_by, invited_at, joined_at }]
//   org_audit        { [orgId]: [{ at, actor_id, actor_name, action, target, detail }] }
//   mock_projects    projects; workspace_id = organisation id or null (personal)
//
// The key names predate this file (other pages read them) and are kept.

import { can, canManage, assignableRoles, roleLabel } from './orgRbac';
import { orgApi, projectApi, getTokens, tokenUserId } from '../services/accountsApi';

const K = { orgs: 'mock_workspaces', members: 'mock_members', projects: 'mock_projects', audit: 'org_audit', users: 'local_users' };
const AUDIT_MAX = 300;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const read = (key, fallback) => {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
};
// Every write tells open pages (notification bell, lists) to re-read.
export const ORG_EVENT = 'org-data';
const write = (key, v) => {
  localStorage.setItem(key, JSON.stringify(v));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ORG_EVENT));
};
const now = () => new Date().toISOString();
const uid = (p) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const norm = (e) => String(e || '').trim().toLowerCase();

const orgs = () => read(K.orgs, []);
const members = () => read(K.members, []);
const fail = (error) => ({ success: false, error });

// Server organisations: the entry is recorded on the server (the actor is
// whoever is signed in; the server takes that from the session) and shown here
// at once; syncOrgs reads the log back. Local organisations: this browser.
const SERVER_AUDIT = 'org_server_audit';   // { [orgId]: entries } as the server returned them
function audit(orgId, actor, action, target = '', detail = '') {
  const entry = { at: now(), actor_id: actor?.id || null, actor_name: actor?.name || actor?.email || 'Unknown', action, target, detail };
  const serverId = orgs().find((o) => o.id === orgId)?.server_id;
  const key = serverId ? SERVER_AUDIT : K.audit;
  const all = read(key, {});
  all[orgId] = [entry, ...(all[orgId] || [])].slice(0, AUDIT_MAX);
  write(key, all);
  if (serverId) orgApi.logAudit(serverId, { action, target, detail }).catch((e) => console.warn('Audit entry not recorded on the server:', e?.message));
}

export const getAudit = (orgId) => {
  const serverId = orgs().find((o) => o.id === orgId)?.server_id;
  return (serverId ? read(SERVER_AUDIT, {}) : read(K.audit, {}))[orgId] || [];
};

// Browsers used before 2026-11-16 still hold the sample data the app used to
// seed (ws-1 "Acme Engineering", ws-2 "Personal Projects", proj-1..5, their
// members and invites). Removed once, keeping anything the user made; user
// projects that sat in a sample organisation become personal. Runs before
// migrate() so a sample organisation is never adopted as the user's own.
const SAMPLE_WS = ['ws-1', 'ws-2'];
const SAMPLE_FLAG = 'sample_data_removed_v1';
export function removeSampleData() {
  if (localStorage.getItem(SAMPLE_FLAG)) return;
  const keep = (key, isSample) => localStorage.setItem(key, JSON.stringify(read(key, []).filter((x) => !isSample(x))));
  keep(K.orgs, (w) => SAMPLE_WS.includes(w.id));
  keep(K.projects, (p) => /^proj-[1-5]$/.test(p.id));
  keep(K.members, (m) => SAMPLE_WS.includes(m.workspace_id));
  keep('mock_pending_invites', (i) => SAMPLE_WS.includes(i.workspace_id));
  keep('mock_failed_invites', (i) => SAMPLE_WS.includes(i.workspace_id));
  localStorage.setItem(K.projects, JSON.stringify(read(K.projects, []).map((p) =>
    SAMPLE_WS.includes(p.workspace_id) ? { ...p, workspace_id: null } : p)));
  localStorage.setItem(SAMPLE_FLAG, '1');
}

// Older data: organisations made before memberships were recorded have no
// owner row. The first signed-in user to open them (the creator, in practice)
// becomes the owner; member rows without a status are active.
function migrate(user) {
  removeSampleData();
  if (!user) return;
  let ms = members();
  let changed = false;
  ms = ms.map((m) => (m.status ? m : (changed = true, { ...m, status: 'active', email: m.email || '' })));
  const list = orgs().map((o) => {
    if (ms.some((m) => m.workspace_id === o.id && m.role === 'owner')) return o;
    ms.push({
      id: uid('mem'), workspace_id: o.id, user_id: user.id, email: user.email || '', name: user.name || user.email,
      role: 'owner', status: 'active', joined_at: o.created_at || now(),
    });
    changed = true;
    return { ...o, owner_id: user.id };
  });
  if (changed) { write(K.members, ms); write(K.orgs, list); }
}

const membership = (orgId, user) => user && members().find((m) =>
  m.workspace_id === orgId && m.status === 'active' && m.user_id === user.id);

export const roleIn = (orgId, user) => membership(orgId, user)?.role || null;

// ------------------------------------------------------------ server sync
const OFFERS = 'org_server_offers';   // { invites: [...], transfers: [...] } for the signed-in user
const EXTRA = 'org_extra';            // { [server id]: { industry, website, country, state } }: fields the server does not keep
const FAILED = 'org_server_failed_invites';   // { [org id]: [{ id, email, status, role }] }
const online = () => !!getTokens()?.access;
const sid = (orgId) => orgs().find((o) => o.id === orgId)?.server_id ?? null;
const localId = (serverId) => `srv-${serverId}`;
const errText = (e) => {
  if (e?.name === 'QuotaExceededError') return "This browser's storage for the site is full, so the organisation list could not be saved.";
  return e?.message || 'The server refused the change.';
};

// Re-id an organisation everywhere this browser refers to it.
function renameOrg(fromId, toId) {
  write(K.projects, read(K.projects, []).map((p) => (p.workspace_id === fromId ? { ...p, workspace_id: toId } : p)));
  const all = read(K.audit, {});
  if (all[fromId]) { all[toId] = [...(all[toId] || []), ...all[fromId]]; delete all[fromId]; write(K.audit, all); }
}

// Organisations made in this browser before the server kept them: the Owner's
// are created on the server (same name; the description is required there),
// their other members are invited by email (they accept to join; an Owner
// row cannot be invited, so it becomes Admin), then the local copy is dropped
// and re-read from the server under its new id.
async function uploadLocalOrgs(user, serverList) {
  const mine = orgs().filter((o) => !o.server_id && roleIn(o.id, user) === 'owner');
  for (const o of mine) {
    let serverId = null;
    try {
      serverId = (await orgApi.create(o.name, (o.description || '').trim() || o.name)).id;
    } catch (e) {
      // already there (an earlier upload that was not recorded): adopt it
      const same = serverList.find((s) => s.role === 'owner' && norm(s.name) === norm(o.name));
      if (e?.status === 409 && same) serverId = same.id;
      else { console.warn(`Organisation "${o.name}" could not be uploaded:`, errText(e)); continue; }
    }
    const others = members().filter((m) => m.workspace_id === o.id && !(m.user_id === user.id) && m.email);
    for (const m of others) {
      try { await orgApi.invite(serverId, norm(m.email), m.role === 'owner' ? 'admin' : m.role); } catch { /* already a member, or invalid: skip */ }
    }
    const extra = read(EXTRA, {});
    extra[serverId] = { industry: o.industry || '', website: o.website || '', country: o.country || '', state: o.state || '' };
    write(EXTRA, extra);
    renameOrg(o.id, localId(serverId));
    await uploadLocalAudit(localId(serverId), serverId);
    write(K.orgs, orgs().filter((x) => x.id !== o.id));
    write(K.members, members().filter((m) => m.workspace_id !== o.id));
  }
  return mine.length > 0;
}

// Audit entries this browser recorded before the server kept the log: sent
// oldest first, marked with their original time (the server records the
// uploader as the actor).
async function uploadLocalAudit(orgId, serverId) {
  const all = read(K.audit, {});
  const old = all[orgId] || [];
  for (const e of [...old].reverse()) {
    const when = String(e.at || '').slice(0, 16).replace('T', ' ');
    try { await orgApi.logAudit(serverId, { action: e.action, target: e.target || '', detail: `${e.detail || ''} (recorded in the browser ${when}${e.actor_name ? `, by ${e.actor_name}` : ''})`.trim() }); } catch { return; }
  }
  delete all[orgId];
  write(K.audit, all);
}

// Invitations and ownership offers waiting for this user, from the notifications
// feed (as the web frontend). The feed has no role or organisation id: the role
// is read from the invitation itself; the organisation is found by name once joined.
async function readOffers() {
  const notes = (await orgApi.inviteNotifications()) || [];
  const org = notes.filter((n) => n.entity === 'organization');
  const invites = await Promise.all(org.filter((n) => n.action_type === 'invite' && n.invite_id).map(async (n) => {
    const detail = await orgApi.inviteDetail(n.invite_id).catch(() => null);
    if (detail && detail.status && detail.status !== 'pending') return null;
    return { id: String(n.invite_id), organization_name: n.title || detail?.organization_name || '', role: detail?.role_offered || null, invited_by: n.actor || detail?.invited_by || '', created_at: n.created_at };
  }));
  const transfers = org.filter((n) => n.action_type === 'transfer' && n.transfer_id)
    .map((n) => ({ id: n.transfer_id, organization_name: n.title || '', from_user: n.actor || '', created_at: n.created_at }));
  // invitations to work on one project as an external collaborator
  const projects = notes.filter((n) => n.entity === 'project' && n.action_type === 'invite' && n.token && (!n.invite_status || n.invite_status === 'pending'))
    .map((n) => ({ token: n.token, project_id: n.project_id || null, project_name: n.title || '', organization_name: String(n.subtitle || '').replace(/^Organization:\s*/, ''), role: n.role || null, invited_by: n.actor || '', created_at: n.created_at }));
  return { invites: invites.filter(Boolean), transfers, projects };
}

// Declined, expired and cancelled invitations of a server organisation (Owner / Admins see them).
export const failedInvites = (orgId) => read(FAILED, {})[orgId] || [];

let inFlight = null;
// Refresh the browser copy from the server. Safe to call often (one at a
// time). fresh: the caller just changed something, so a refresh that started
// before the change is not enough; wait for it and run another.
export function syncOrgs(user, { fresh = false } = {}) {
  if (!user || !online()) return Promise.resolve({ success: true, offline: true });
  if (inFlight) return fresh ? inFlight.then(() => syncOrgs(user)) : inFlight;
  inFlight = (async () => {
    try {
      migrate(user);
      // external_organizations = "guest": an external collaborator on one of its
      // projects. They see that project only (projectStore), not the organisation.
      const flat = (s) => [...(s.your_organizations || []), ...(s.member_organizations || [])]
        .filter((o) => !o.is_personal && o.role !== 'guest');   // the server's personal organisation = the app's personal space
      let list = flat(await orgApi.list());
      if (await uploadLocalOrgs(user, list)) list = flat(await orgApi.list());

      const details = await Promise.all(list.map((o) => orgApi.members(o.id).catch(() => null)));
      const extra = read(EXTRA, {});
      const keep = orgs().filter((o) => !o.server_id);         // local-only ones stay as they are
      const keepIds = new Set(keep.map((o) => o.id));
      const next = []; const rows = []; const failed = {};
      list.forEach((o, i) => {
        const d = details[i]?.data || {};
        const id = localId(o.id);
        const prev = orgs().find((x) => x.id === id) || {};
        const owner = (d.members || []).find((m) => m.role === 'owner');
        next.push({
          ...prev, ...(extra[o.id] || {}),
          id, server_id: o.id, name: o.name, description: o.description || '',
          created_at: o.created_at || prev.created_at || now(), updated_at: prev.updated_at || o.created_at || now(),
          owner_id: owner ? (owner.is_you ? user.id : `user_srv_${owner.id}`) : null,
          owner_name: owner?.username || o.owner_username || '',
          pending_transfer: d.pending_transfer || null,
        });
        for (const m of (d.members || []).filter((x) => x.role !== 'guest')) {   // external collaborators: on the project's Team tab
          rows.push({
            id: `srvm-${o.id}-${m.id}`, workspace_id: id, server_user_id: m.id,
            user_id: m.is_you ? user.id : `user_srv_${m.id}`,
            email: m.is_you ? (user.email || m.email || '') : (m.email || ''),
            name: m.is_you ? (user.name || m.username) : m.username,
            role: m.role, status: 'active',
          });
        }
        if (!d.members && o.role) {   // members tab not readable: at least my own row
          rows.push({ id: `srvm-${o.id}-me`, workspace_id: id, user_id: user.id, email: user.email || '', name: user.name || '', role: o.role, status: 'active' });
        }
        for (const inv of d.pending_invites || []) {
          rows.push({ id: `srvi-${inv.id}`, workspace_id: id, server_invite_id: inv.id, user_id: null, email: inv.email, name: inv.email.split('@')[0], role: inv.role || 'member', status: 'invited' });
        }
        failed[id] = d.failed_invites || [];   // declined / expired / cancelled (Owner and Admins only)
      });
      // projects in a server organisation this user no longer belongs to become personal (this browser's copy)
      const gone = orgs().filter((o) => o.server_id && !next.some((f) => f.id === o.id)).map((o) => o.id);
      if (gone.length) write(K.projects, read(K.projects, []).map((p) => (gone.includes(p.workspace_id) ? { ...p, workspace_id: null } : p)));

      write(K.orgs, [...keep, ...next]);
      write(K.members, [...members().filter((m) => keepIds.has(m.workspace_id)), ...rows]);
      write(FAILED, failed);
      try { write(OFFERS, await readOffers()); } catch { /* keep the last copy */ }
      for (const o of list) if (o.role === 'owner' && (read(K.audit, {})[localId(o.id)] || []).length) await uploadLocalAudit(localId(o.id), o.id);
      // audit logs (Owner/Admin: everything; others: what they did or what names them)
      const me = tokenUserId(getTokens()?.access);
      const logs = await Promise.all(list.map((o) => orgApi.audit(o.id).then((r) => r.entries || []).catch(() => null)));
      const auditCopy = read(SERVER_AUDIT, {});
      list.forEach((o, i) => {
        if (!logs[i]) return;   // older API without /app-audit/: keep what we have
        auditCopy[localId(o.id)] = logs[i].map((e) => ({ ...e, actor_id: String(e.actor_id) === String(me) ? user.id : `user_srv_${e.actor_id}` }));
      });
      write(SERVER_AUDIT, auditCopy);
      return { success: true };
    } catch (e) {
      return fail(errText(e));
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

// After a server change: re-read, and report the server's refusal if any.
async function viaServer(user, call) {
  let out;
  try { out = await call(); } catch (e) { return fail(errText(e)); }
  const sync = await syncOrgs(user, { fresh: true });
  if (sync && !sync.success) console.warn('Organisation refresh failed after a change:', sync.error);
  return { ok: true, out, sync };
}

// Organisations the user belongs to, each with the user's role and counts.
export function listOrgsForUser(user) {
  migrate(user);
  if (!user) return [];
  const ms = members();
  const projects = read(K.projects, []);
  return orgs()
    .map((o) => {
      const mine = ms.find((m) => m.workspace_id === o.id && m.status === 'active' && m.user_id === user.id);
      if (!mine) return null;
      const orgMembers = ms.filter((m) => m.workspace_id === o.id);
      return {
        ...o,
        userRole: mine.role,
        member_count: orgMembers.filter((m) => m.status === 'active').length,
        invite_count: orgMembers.filter((m) => m.status === 'invited').length,
        project_count: projects.filter((p) => p.workspace_id === o.id).length,
      };
    })
    .filter(Boolean);
}

export function getOrg(orgId, user) {
  return listOrgsForUser(user).find((o) => o.id === orgId) || null;
}

export function getMembers(orgId) {
  return members().filter((m) => m.workspace_id === orgId)
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1));
}

// Invitations waiting for this user: the server's (by email, and ownership
// offers) plus any made in this browser for local-only organisations.
//   { id, kind: 'invite' | 'transfer', role, invited_by_name, org: { id, name } }
export function listInvitesForUser(user) {
  if (!user?.email) return [];
  const offers = online() ? read(OFFERS, { invites: [], transfers: [] }) : { invites: [], transfers: [] };
  const server = [
    ...(offers.invites || []).map((v) => ({
      id: `inv:${v.id}`, kind: 'invite', role: v.role || 'member', invited_by_name: v.invited_by || '',
      invited_at: v.created_at, org: { id: v.organization_id ? localId(v.organization_id) : null, name: v.organization_name },
    })),
    ...(offers.transfers || []).map((t) => ({
      id: `tr:${t.id}`, kind: 'transfer', role: 'owner', invited_by_name: t.from_user || '',
      invited_at: t.created_at, org: { id: t.organization_id ? localId(t.organization_id) : null, name: t.organization_name },
    })),
    ...(offers.projects || []).map((v) => ({
      id: `pinv:${v.token}`, kind: 'project', role: v.role || 'viewer', invited_by_name: v.invited_by || '',
      invited_at: v.created_at, org: { id: null, name: v.organization_name },
      project: { id: v.project_id ? `sp-${v.project_id}` : null, server_id: v.project_id, name: v.project_name },
    })),
  ];
  const all = orgs();
  const local = members()
    .filter((m) => m.status === 'invited' && !m.server_invite_id && norm(m.email) === norm(user.email))
    .map((m) => ({ ...m, kind: 'invite', org: all.find((o) => o.id === m.workspace_id) }))
    .filter((m) => m.org);
  return [...server, ...local];
}

export async function createOrg(user, data) {
  if (!user) return fail('Sign in first.');
  const name = String(data.name || '').trim();
  if (!name) return fail('Give the organisation a name.');
  if (orgs().some((o) => norm(o.name) === norm(name) && roleIn(o.id, user))) {
    return fail('You already belong to an organisation with that name.');
  }
  const extraFields = { industry: data.industry || '', website: String(data.website || '').trim(), country: String(data.country || '').trim(), state: String(data.state || '').trim() };
  if (online()) {
    if (norm(name) === 'personal') return fail('"Personal" is reserved for your personal space. Choose another name.');
    if (!String(data.description || '').trim()) return fail('Add a description: the organisation needs a name and a description.');
    const r = await viaServer(user, async () => {
      const made = await orgApi.create(name, String(data.description || '').trim() || name);
      const extra = read(EXTRA, {}); extra[made.id] = extraFields; write(EXTRA, extra);
      return made;
    });
    if (!r.ok) return r;
    const org = orgs().find((o) => o.server_id === r.out.id);
    if (!org) return fail(`The organisation was created, but could not be read back${r.sync?.error ? `: ${r.sync.error}` : '.'} Reload the page.`);
    audit(org.id, user, 'org.create', name, 'Organisation created; creator is Owner');
    return { success: true, org };
  }
  const org = {
    id: `ws-${Date.now()}`,
    name,
    ...extraFields,
    description: String(data.description || '').trim(),
    owner_id: user.id,
    created_by: user.id,
    created_at: now(),
    updated_at: now(),
  };
  write(K.orgs, [...orgs(), org]);
  write(K.members, [...members(), {
    id: uid('mem'), workspace_id: org.id, user_id: user.id, email: user.email || '', name: user.name || user.email,
    role: 'owner', status: 'active', joined_at: now(),
  }]);
  audit(org.id, user, 'org.create', name, 'Organisation created; creator is Owner');
  return { success: true, org };
}

export async function updateOrg(user, orgId, patch) {
  if (!can(roleIn(orgId, user), 'org.edit')) return fail('Only the Owner can edit organisation details.');
  const name = patch.name !== undefined ? String(patch.name).trim() : undefined;
  if (name !== undefined && !name) return fail('The name cannot be empty.');
  const allowed = ['name', 'industry', 'description', 'website', 'country', 'state'];
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)).map(([k, v]) => [k, String(v ?? '').trim()]));
  const before = orgs().find((o) => o.id === orgId);
  const changedKeys = Object.keys(clean).filter((k) => (before?.[k] || '') !== clean[k]);
  if (!changedKeys.length) return { success: true };
  const serverId = sid(orgId);
  if (serverId) {
    // name and description live on the server; industry, website, country and state only in this browser
    const extra = read(EXTRA, {});
    extra[serverId] = { ...(extra[serverId] || {}), ...Object.fromEntries(['industry', 'website', 'country', 'state'].filter((k) => k in clean).map((k) => [k, clean[k]])) };
    write(EXTRA, extra);
    const body = {};
    if ('name' in clean && clean.name !== before?.name) body.name = clean.name;
    if ('description' in clean && clean.description !== (before?.description || '')) body.description = clean.description || clean.name || before?.name;
    const r = await viaServer(user, () => (Object.keys(body).length ? orgApi.update(serverId, body) : null));
    if (!r.ok) return r;
  } else {
    write(K.orgs, orgs().map((o) => (o.id === orgId ? { ...o, ...clean, updated_at: now() } : o)));
  }
  audit(orgId, user, 'org.update', '', `Changed ${changedKeys.join(', ')}`);
  return { success: true };
}

// Server organisations invite registered accounts only (API /auth/verify-user/).
// -> { success, account: { id, username, email } } or { success: false, error }
export async function verifyAccount(email) {
  const e = norm(email);
  if (!EMAIL_RE.test(e)) return fail('Enter a valid email address.');
  try {
    const r = await orgApi.verifyUser(e);
    if (!r?.exists) return fail(r?.message || 'No registered account found with this email');
    return { success: true, account: r.user || { email: e } };
  } catch (err) { return fail(errText(err)); }
}

export async function inviteMember(user, orgId, email, role) {
  const actor = roleIn(orgId, user);
  if (!can(actor, 'members.invite')) return fail('Only the Owner or an Admin can invite members.');
  if (!assignableRoles(actor).includes(role)) return fail(`As ${roleLabel(actor)} you cannot invite someone as ${roleLabel(role)}.`);
  const e = norm(email);
  if (!EMAIL_RE.test(e)) return fail('Enter a valid email address.');
  const existing = members().find((m) => m.workspace_id === orgId && norm(m.email) === e);
  if (existing) return fail(existing.status === 'invited' ? 'That email already has a pending invitation.' : 'That person is already a member.');
  const serverId = sid(orgId);
  if (serverId) {
    // as the web frontend: only registered accounts are invited
    const v = await verifyAccount(e);
    if (!v.success) return v;
    const r = await viaServer(user, () => orgApi.invite(serverId, e, role));
    if (!r.ok) return r;
    audit(orgId, user, 'member.invite', e, `Invited as ${roleLabel(role)}`);
    return { success: true, member: members().find((m) => m.workspace_id === orgId && norm(m.email) === e) || null, emailed: true };
  }
  const account = read(K.users, []).find((u) => norm(u.email) === e);
  const row = {
    id: uid('mem'), workspace_id: orgId, user_id: null, email: e, name: account?.name || e.split('@')[0],
    role, status: 'invited', invited_by: user.id, invited_by_name: user.name || user.email, invited_at: now(),
  };
  write(K.members, [...members(), row]);
  audit(orgId, user, 'member.invite', e, `Invited as ${roleLabel(role)}`);
  return { success: true, member: row };
}

// id from listInvitesForUser: "inv:<uuid>" / "tr:<id>" / "pinv:<token>" (server) or a local member row id
async function respond(user, id, accept) {
  if (id.startsWith('pinv:')) {   // one project, as an external collaborator
    const offer = listInvitesForUser(user).find((x) => x.id === id);
    try { await (accept ? projectApi.acceptInvite(id.slice(5)) : projectApi.declineInvite(id.slice(5))); } catch (e) { return fail(errText(e)); }
    write(OFFERS, { ...read(OFFERS, {}), projects: (read(OFFERS, {}).projects || []).filter((v) => `pinv:${v.token}` !== id) });
    if (!accept) return { success: true };
    const { syncProjects } = await import('./projectStore');   // (projectStore does not import this file's functions)
    await syncProjects(user, { fresh: true });
    const p = offer?.project;
    return { success: true, to: p?.server_id ? `/workspace/all/projects/sp-${p.server_id}` : '/workspace/all/projects' };
  }
  if (id.startsWith('inv:') || id.startsWith('tr:')) {
    const offer = listInvitesForUser(user).find((x) => x.id === id);
    const isTransfer = id.startsWith('tr:');
    const action = accept ? 'accept' : 'reject';
    const r = await viaServer(user, () => (isTransfer ? orgApi.respondTransfer(id.slice(3), action) : orgApi.respondInvite(id.slice(4), action)));
    if (!r.ok) return r;
    let orgId = offer?.org?.id || null;
    if (accept && !orgId && offer?.org?.name) {
      // the notifications feed has no organisation id: find it by name once joined
      await syncOrgs(user, { fresh: true });
      orgId = orgs().find((o) => o.server_id && norm(o.name) === norm(offer.org.name) && roleIn(o.id, user))?.id || null;
    }
    if (orgId && accept) audit(orgId, user, isTransfer ? 'org.transfer' : 'member.join', user.email, isTransfer ? 'Accepted ownership' : `Accepted invitation as ${roleLabel(offer?.role)}`);
    return { success: true, orgId };
  }
  const row = members().find((m) => m.id === id);
  if (!row || row.status !== 'invited' || norm(row.email) !== norm(user?.email)) return fail('Invitation not found.');
  if (accept) {
    write(K.members, members().map((m) => (m.id === id ? { ...m, status: 'active', user_id: user.id, name: user.name || m.name, joined_at: now() } : m)));
    audit(row.workspace_id, user, 'member.join', user.email, `Accepted invitation as ${roleLabel(row.role)}`);
    return { success: true, orgId: row.workspace_id };
  }
  write(K.members, members().filter((m) => m.id !== id));
  audit(row.workspace_id, user, 'member.decline', user.email, 'Declined invitation');
  return { success: true };
}
export const acceptInvite = (user, id) => respond(user, id, true);
export const declineInvite = (user, id) => respond(user, id, false);

export async function changeRole(user, orgId, memberId, role) {
  const actor = roleIn(orgId, user);
  const target = members().find((m) => m.id === memberId && m.workspace_id === orgId);
  if (!target) return fail('Member not found.');
  if (!can(actor, 'members.role') || !canManage(actor, target.role)) return fail(`As ${roleLabel(actor)} you cannot change the role of a ${roleLabel(target.role)}.`);
  if (target.user_id && target.user_id === user.id) return fail('You cannot change your own role.');
  if (!assignableRoles(actor).includes(role)) return fail(`As ${roleLabel(actor)} you cannot assign ${roleLabel(role)}.`);
  const serverId = sid(orgId);
  // checked first: a stale copy could show an accepted invitation as still pending
  if (serverId && target.status === 'invited') return fail('Change the role after they accept, or revoke the invitation and invite again.');
  if (target.role === role) return { success: true };
  if (serverId) {
    const r = await viaServer(user, () => orgApi.changeRole(serverId, target.server_user_id, role));
    if (!r.ok) return r;
  } else {
    write(K.members, members().map((m) => (m.id === memberId ? { ...m, role } : m)));
  }
  audit(orgId, user, 'member.role', target.email || target.name, `${roleLabel(target.role)} -> ${roleLabel(role)}`);
  return { success: true };
}

export async function removeMember(user, orgId, memberId) {
  const actor = roleIn(orgId, user);
  const target = members().find((m) => m.id === memberId && m.workspace_id === orgId);
  if (!target) return fail('Member not found.');
  if (target.user_id && target.user_id === user.id) return fail('Use "Leave organisation" to remove yourself.');
  if (!can(actor, 'members.remove') || !canManage(actor, target.role)) return fail(`As ${roleLabel(actor)} you cannot remove a ${roleLabel(target.role)}.`);
  const serverId = sid(orgId);
  if (serverId) {
    const r = await viaServer(user, () => (target.server_invite_id
      ? orgApi.cancelInvite(serverId, target.server_invite_id)
      : orgApi.removeMember(serverId, target.server_user_id)));
    if (!r.ok) return r;
  } else {
    write(K.members, members().filter((m) => m.id !== memberId));
  }
  audit(orgId, user, target.status === 'invited' ? 'member.revoke' : 'member.remove', target.email || target.name,
    target.status === 'invited' ? 'Invitation revoked' : `Removed (${roleLabel(target.role)})`);
  return { success: true };
}

// Server organisations: the member is ASKED and accepts from their
// invitations -> { success, pending: true }. Local ones: done at once.
export async function transferOwnership(user, orgId, memberId) {
  if (!can(roleIn(orgId, user), 'org.transfer')) return fail('Only the Owner can transfer ownership.');
  const target = members().find((m) => m.id === memberId && m.workspace_id === orgId);
  if (!target || target.status !== 'active') return fail('Ownership can only go to an active member.');
  if (target.user_id === user.id) return fail('You already own this organisation.');
  const serverId = sid(orgId);
  if (serverId) {
    const r = await viaServer(user, () => orgApi.requestTransfer(serverId, target.server_user_id));
    if (!r.ok) return r;
    audit(orgId, user, 'org.transfer.request', target.email || target.name, 'Ownership offered; waiting for them to accept');
    return { success: true, pending: true };
  }
  write(K.members, members().map((m) => {
    if (m.workspace_id !== orgId) return m;
    if (m.id === memberId) return { ...m, role: 'owner' };
    if (m.user_id === user.id) return { ...m, role: 'admin' };
    return m;
  }));
  write(K.orgs, orgs().map((o) => (o.id === orgId ? { ...o, owner_id: target.user_id, updated_at: now() } : o)));
  audit(orgId, user, 'org.transfer', target.email || target.name, 'Ownership transferred; previous owner is now Admin');
  return { success: true };
}

export async function cancelTransfer(user, orgId) {
  const t = orgs().find((o) => o.id === orgId)?.pending_transfer;
  if (!t) return { success: true };
  const r = await viaServer(user, () => orgApi.cancelTransfer(t.id));
  if (!r.ok) return r;
  audit(orgId, user, 'org.transfer.cancel', t.to_user, 'Ownership offer withdrawn');
  return { success: true };
}

export async function leaveOrg(user, orgId) {
  const actor = roleIn(orgId, user);
  if (!actor) return fail('You are not a member.');
  if (actor === 'owner') return fail('The Owner cannot leave. Transfer ownership first, or delete the organisation.');
  const serverId = sid(orgId);
  if (serverId) {
    audit(orgId, user, 'member.leave', user.email || user.name, `Left (${roleLabel(actor)})`);
    const r = await viaServer(user, () => orgApi.leave(serverId));
    if (!r.ok) return r;
    return { success: true };
  }
  write(K.members, members().filter((m) => !(m.workspace_id === orgId && m.user_id === user.id)));
  audit(orgId, user, 'member.leave', user.email || user.name, `Left (${roleLabel(actor)})`);
  return { success: true };
}

// Deleting keeps the work: the organisation's projects become personal
// projects of whoever created them (the owner when that is not recorded).
export async function deleteOrg(user, orgId) {
  if (!can(roleIn(orgId, user), 'org.delete')) return fail('Only the Owner can delete the organisation.');
  const serverId = sid(orgId);
  let moved = 0;
  if (serverId) {
    // as the API (and the web frontend): an organisation with projects cannot be
    // deleted; its projects are moved out or deleted first
    const left = read(K.projects, []).filter((p) => p.workspace_id === orgId).length;
    if (left) return fail(`All projects must be deleted or moved before the organisation is deleted (${left} left).`);
    try { await orgApi.remove(serverId); } catch (e) { return fail(errText(e)); }
  }
  const projects = read(K.projects, []);
  write(K.projects, projects.map((p) => {
    if (p.workspace_id !== orgId) return p;
    moved += 1;
    return { ...p, workspace_id: null, owner_id: p.owner_id || user.id, updated_at: now() };
  }));
  write(K.orgs, orgs().filter((o) => o.id !== orgId));
  write(K.members, members().filter((m) => m.workspace_id !== orgId));
  const all = read(K.audit, {});
  delete all[orgId];
  write(K.audit, all);
  if (serverId) await syncOrgs(user, { fresh: true });
  return { success: true, movedProjects: moved };
}
