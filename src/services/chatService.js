// src/services/chatService.js
//
// Project chat. Projects kept on the server ("sp-<id>", utils/projectStore.js)
// use the API (apps/projects/app_chat.py): channels, messages, resolved state
// and read markers live there, so every member of the project sees them. New
// messages arrive by polling (subscribe() fires every few seconds while a chat
// is open). Browser-only projects keep the old local demo store (localStorage
// + BroadcastChannel between tabs of one browser).
//
// Data shapes (both stores)
//   Channel  { id, project_id, kind: 'general' | 'design', name,
//              design_ref: { element, id, name } | null, resolved, created_at, last_message_at }
//   Message  { id, channel_id, author: { id, name, email }, body, mentions: [userId],
//              created_at, edited_at: null, system }
// Server channel ids are "sc-<id>"; user ids are the app's ("user_srv_<n>", or
// the signed-in user's own id), mapped to and from server user ids here.
//
// All functions are async; the UI (components/chat/ProjectChat.jsx) only talks to this module.
import { request, getTokens, tokenUserId } from './accountsApi';

const K = { channels: 'chat_channels', messages: 'chat_messages', reads: 'chat_reads' };
const BUS = 'sdh-chat';
const MAX_PER_CHANNEL = 500;

const read = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const now = () => new Date().toISOString();
const uid = (p) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

let bus = null;
const getBus = () => {
  if (!bus && typeof BroadcastChannel !== 'undefined') bus = new BroadcastChannel(BUS);
  return bus;
};
const listeners = new Set();
const emit = (event) => {
  listeners.forEach((fn) => fn(event));        // this tab
  try { getBus()?.postMessage(event); } catch { /* closed */ }  // other tabs
};
if (typeof window !== 'undefined') {
  const b = getBus();
  if (b) b.onmessage = (e) => listeners.forEach((fn) => fn(e.data));
}

// Every project has a "General" channel; design threads are added on demand.
async function ensureGeneral(projectId) {
  const all = read(K.channels, []);
  if (all.some((c) => c.project_id === projectId && c.kind === 'general')) return;
  all.push({ id: uid('ch'), project_id: projectId, kind: 'general', name: 'General', design_ref: null, resolved: false, created_at: now(), last_message_at: null });
  write(K.channels, all);
}

/** Channels of a project: General first, then design threads (open before resolved, newest activity first). */
async function local_listChannels(projectId) {
  await ensureGeneral(projectId);
  return read(K.channels, [])
    .filter((c) => c.project_id === projectId)
    .sort((a, b) => (a.kind === 'general' ? -1 : b.kind === 'general' ? 1
      : (a.resolved - b.resolved) || String(b.last_message_at || b.created_at).localeCompare(String(a.last_message_at || a.created_at))));
}

/** The review thread for one saved design, created if missing. design = { element, id, name } */
async function local_openDesignThread(projectId, design) {
  const all = read(K.channels, []);
  let ch = all.find((c) => c.project_id === projectId && c.kind === 'design' && c.design_ref?.id === design.id && c.design_ref?.element === design.element);
  if (!ch) {
    ch = { id: uid('ch'), project_id: projectId, kind: 'design', name: design.name, design_ref: { element: design.element, id: design.id, name: design.name }, resolved: false, created_at: now(), last_message_at: null };
    write(K.channels, [...all, ch]);
    emit({ type: 'channel.created', channel: ch });
  }
  return ch;
}

/** Messages of a channel, oldest first. */
async function local_listMessages(channelId) {
  return (read(K.messages, {})[channelId] || []);
}

/** Post a message. author = { id, name, email }. Returns the Message. */
async function local_sendMessage(channelId, author, body, mentions = []) {
  const text = String(body || '').trim();
  if (!text) throw new Error('Empty message');
  const msg = { id: uid('msg'), channel_id: channelId, author: { id: author.id, name: author.name || author.email, email: author.email || '' }, body: text, mentions, created_at: now(), edited_at: null, system: false };
  const all = read(K.messages, {});
  all[channelId] = [...(all[channelId] || []), msg].slice(-MAX_PER_CHANNEL);
  write(K.messages, all);
  write(K.channels, read(K.channels, []).map((c) => (c.id === channelId ? { ...c, last_message_at: msg.created_at } : c)));
  emit({ type: 'message.created', message: msg });
  return msg;
}

/** Mark a design thread resolved / reopened (adds a system message). */
async function local_setResolved(channelId, resolved, author) {
  let updated = null;
  write(K.channels, read(K.channels, []).map((c) => (c.id === channelId ? (updated = { ...c, resolved }) : c)));
  const all = read(K.messages, {});
  const sys = { id: uid('msg'), channel_id: channelId, author: { id: author.id, name: author.name || author.email, email: author.email || '' }, body: resolved ? 'marked this thread resolved' : 'reopened this thread', mentions: [], created_at: now(), edited_at: null, system: true };
  all[channelId] = [...(all[channelId] || []), sys];
  write(K.messages, all);
  emit({ type: 'channel.updated', channel: updated });
  emit({ type: 'message.created', message: sys });
  return updated;
}

/** Record that userId has read the channel up to now. */
async function local_markRead(channelId, userId) {
  const all = read(K.reads, {});
  all[`${userId}:${channelId}`] = now();
  write(K.reads, all);
  emit({ type: 'read', channel_id: channelId, user_id: userId });
}

/** Unread messages per channel for a user: { [channelId]: count } (own messages never count). */
async function local_unreadCounts(projectId, userId) {
  const reads = read(K.reads, {});
  const msgs = read(K.messages, {});
  const out = {};
  for (const c of read(K.channels, []).filter((x) => x.project_id === projectId)) {
    const since = reads[`${userId}:${c.id}`] || '';
    out[c.id] = (msgs[c.id] || []).filter((m) => m.author.id !== userId && m.created_at > since).length;
  }
  return out;
}

/** Live updates. fn(event) for message.created / channel.created / channel.updated / read. Returns unsubscribe. */
function local_subscribe(fn) {
  listeners.add(fn);
  const onStorage = (e) => { if (e.key && e.key.startsWith('chat_')) fn({ type: 'storage' }); };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}


// ------------------------------------------------------------------ server
const isServerProject = (projectId) => typeof projectId === 'string' && projectId.startsWith('sp-');
/** Fired after a discussion channel is marked read (NotificationContext). */
export const CHAT_READ_EVENT = 'chat-read';
const isServerChannel = (channelId) => typeof channelId === 'string' && channelId.startsWith('sc-');
const pid = (projectId) => projectId.slice(3);
const cid = (channelId) => channelId.slice(3);
const myServerId = () => tokenUserId(getTokens()?.access);
const myAppId = () => {
  try { return JSON.parse(localStorage.getItem('auth_user') || sessionStorage.getItem('auth_user'))?.id || null; } catch { return null; }
};
const toApp = (serverId) => (serverId == null ? null : String(serverId) === String(myServerId()) ? myAppId() : `user_srv_${serverId}`);
const toServer = (appId) => (appId === myAppId() ? Number(myServerId()) : /^user_srv_\d+$/.test(String(appId)) ? Number(String(appId).slice(9)) : null);

const channelFrom = (c) => ({
  ...c, id: `sc-${c.id}`, project_id: `sp-${c.project_id}`,
  design_ref: c.design_ref ? { element: c.design_ref.element, id: c.design_ref.id, name: c.design_ref.name } : null,
});
const photos = new Map();   // server user id -> profile photo (community profile), from message lists
const messageFrom = (m) => ({
  id: `sm-${m.id}`, channel_id: `sc-${m.channel_id}`,
  author: { id: toApp(m.author?.id), name: m.author?.name || 'Former member', email: '', avatar: photos.get(String(m.author?.id)) || null },
  body: m.body, mentions: (m.mentions || []).map(toApp), created_at: m.created_at, edited_at: null, system: !!m.system,
});
const sortChannels = (list) => list.sort((a, b) => (a.kind === 'general' ? -1 : b.kind === 'general' ? 1
  : (a.resolved - b.resolved) || String(b.last_message_at || b.created_at).localeCompare(String(a.last_message_at || a.created_at))));

const lastMarked = new Map();   // channel -> newest message id already marked read (no repeat POSTs while polling)
const newest = new Map();       // channel -> newest message id seen

/** Channels of a project: General first, then design threads (open before resolved, newest activity first). */
export async function listChannels(projectId) {
  if (!isServerProject(projectId)) return local_listChannels(projectId);
  const { channels } = await request(`/api/projects/app/${pid(projectId)}/chat/channels/`);
  return sortChannels(channels.map(channelFrom));
}

/** The review thread for one saved design, created if missing. design = { element, id, name } */
export async function openDesignThread(projectId, design) {
  if (!isServerProject(projectId)) return local_openDesignThread(projectId, design);
  const c = await request(`/api/projects/app/${pid(projectId)}/chat/channels/`, { method: 'POST', body: { design_element: design.element, design_ref: String(design.id), name: design.name } });
  emit({ type: 'channel.created' });
  return channelFrom(c);
}

/** Messages of a channel, oldest first. */
export async function listMessages(channelId) {
  if (!isServerChannel(channelId)) return local_listMessages(channelId);
  const { messages, people } = await request(`/api/projects/app/chat/channels/${cid(channelId)}/messages/`);
  for (const [id, photo] of Object.entries(people || {})) photos.set(String(id), photo);
  if (messages.length) newest.set(channelId, messages[messages.length - 1].id);
  return messages.map(messageFrom);
}

/** Post a message. author = { id, name, email }. Returns the Message. */
export async function sendMessage(channelId, author, body, mentions = []) {
  if (!isServerChannel(channelId)) return local_sendMessage(channelId, author, body, mentions);
  const text = String(body || '').trim();
  if (!text) throw new Error('Empty message');
  const m = await request(`/api/projects/app/chat/channels/${cid(channelId)}/messages/`, {
    method: 'POST', body: { body: text, mentions: mentions.map(toServer).filter((x) => x != null) },
  });
  newest.set(channelId, m.id); lastMarked.set(channelId, m.id);   // sending marks the channel read on the server
  const msg = messageFrom(m);
  emit({ type: 'message.created', message: msg });
  return msg;
}

/** Mark a design thread resolved / reopened (the server adds a system message). */
export async function setResolved(channelId, resolved, author) {
  if (!isServerChannel(channelId)) return local_setResolved(channelId, resolved, author);
  const c = channelFrom(await request(`/api/projects/app/chat/channels/${cid(channelId)}/`, { method: 'PATCH', body: { resolved } }));
  emit({ type: 'channel.updated', channel: c });
  emit({ type: 'message.created', message: { channel_id: channelId } });
  return c;
}

/** Record that the user has read the channel up to now. */
export async function markRead(channelId, userId) {
  if (!isServerChannel(channelId)) return local_markRead(channelId, userId);
  const top = newest.get(channelId);
  if (top != null && lastMarked.get(channelId) === top) return;
  await request(`/api/projects/app/chat/channels/${cid(channelId)}/read/`, { method: 'POST' });
  lastMarked.set(channelId, top);
  emit({ type: 'read', channel_id: channelId, user_id: userId });
  window.dispatchEvent(new Event(CHAT_READ_EVENT));   // the notification bell re-reads
}

/** Unread messages per channel for a user: { [channelId]: count } (own messages never count). */
export async function unreadCounts(projectId, userId) {
  if (!isServerProject(projectId)) return local_unreadCounts(projectId, userId);
  const { channels } = await request(`/api/projects/app/${pid(projectId)}/chat/channels/`);
  return Object.fromEntries(channels.map((c) => [`sc-${c.id}`, c.unread || 0]));
}

const POLL_MS = 4000;
/** Updates. fn(event) for message.created / channel.created / channel.updated / read, and
 *  { type: 'storage' } every few seconds (server chats are polled; listeners re-read). */
export function subscribe(fn) {
  const off = local_subscribe(fn);
  const timer = setInterval(() => { if (document.visibilityState !== 'hidden') fn({ type: 'storage' }); }, POLL_MS);
  return () => { off(); clearInterval(timer); };
}

/** true when this project's chat is the local demo (browser-only project). */
export const isDemo = (projectId) => !isServerProject(projectId);
