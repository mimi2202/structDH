// Personal preferences kept on the server per account (API /api/auth/prefs/):
// Settings, Load Cases, theme and the drafts of the design input forms. Pages
// keep using their usual storage keys; this module copies those keys to the
// server when they change (debounced) and back from it at sign-in / start-up
// (pullPrefs). Last write wins: each value carries the time it was changed.
import { request, getTokens } from '../services/accountsApi';

const LOCAL = ['app_settings', 'load_sets', 'theme'];
const SESSION = ['structuralInputDraft', 'continuousSlabInputDraft', 'beamInputDraft', 'columnInputDraft', 'foundationInputDraft', 'staircaseInputDraft'];
const META = 'prefs_meta';   // { serverKey: updated_at } of what this browser holds
const serverKey = (store, key) => `${store === 'ls' ? 'ls' : 'ss'}:${key}`;
const online = () => !!getTokens()?.access;

let applying = false;
const timers = new Map();
const readMeta = () => { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch { return {}; } };
const writeMeta = (m) => { applying = true; try { localStorage.setItem(META, JSON.stringify(m)); } catch { /* full */ } applying = false; };
const storeOf = (store) => (store === 'ls' ? localStorage : sessionStorage);
const parse = (raw) => { if (raw == null) return null; try { return JSON.parse(raw); } catch { return raw; } };

async function push(store, key) {
  if (!online()) return;
  const sk = serverKey(store, key);
  const at = readMeta()[sk] || new Date().toISOString();
  const raw = storeOf(store).getItem(key);
  try {
    if (raw == null) await request(`/api/auth/prefs/${sk}/`, { method: 'DELETE' });
    else await request(`/api/auth/prefs/${sk}/`, { method: 'PUT', body: { value: parse(raw), updated_at: at } });
  } catch (e) {
    if (e?.status === 409 && e.data?.current) apply(store, key, e.data.current);   // a newer copy exists elsewhere
  }
}

function apply(store, key, row) {
  applying = true;
  try {
    const v = row.value;
    if (v == null) storeOf(store).removeItem(key);
    else storeOf(store).setItem(key, typeof v === 'string' ? v : JSON.stringify(v));
  } catch { /* storage blocked */ }
  applying = false;
  writeMeta({ ...readMeta(), [serverKey(store, key)]: row.updated_at });
}

function changed(store, key) {
  if (applying) return;
  writeMeta({ ...readMeta(), [serverKey(store, key)]: new Date().toISOString() });
  clearTimeout(timers.get(serverKey(store, key)));
  timers.set(serverKey(store, key), setTimeout(() => push(store, key), 1200));
}

// Watch the synced keys (pages write them as before).
export function installPrefSync() {
  if (typeof window === 'undefined' || window.__sdhPrefs) return;
  window.__sdhPrefs = true;
  const set = Storage.prototype.setItem;
  const del = Storage.prototype.removeItem;
  const which = (storage, key) => (storage === localStorage && LOCAL.includes(key) ? 'ls' : storage === sessionStorage && SESSION.includes(key) ? 'ss' : null);
  Storage.prototype.setItem = function (key, value) {
    set.call(this, key, value);
    const s = which(this, key);
    if (s) changed(s, key);
  };
  Storage.prototype.removeItem = function (key) {
    del.call(this, key);
    const s = which(this, key);
    if (s) changed(s, key);
  };
}

// Server -> this browser (newer wins both ways). Call before the app renders.
export async function pullPrefs() {
  if (!online()) return;
  let prefs = {};
  try { prefs = (await request('/api/auth/prefs/')).prefs || {}; } catch { return; }
  const meta = readMeta();
  for (const [store, keys] of [['ls', LOCAL], ['ss', SESSION]]) {
    for (const key of keys) {
      const sk = serverKey(store, key);
      const srv = prefs[sk];
      const mine = meta[sk];
      if (srv && (!mine || srv.updated_at > mine)) apply(store, key, srv);
      else if (storeOf(store).getItem(key) != null && (!srv || (mine && mine > srv.updated_at))) {
        if (!mine) writeMeta({ ...readMeta(), [sk]: new Date().toISOString() });
        push(store, key);
      }
    }
  }
}

// Sign out: this account's preferences leave the browser (they come back at the next sign-in).
export function clearLocalPrefs() {
  applying = true;
  try {
    LOCAL.filter((k) => k !== 'theme').forEach((k) => localStorage.removeItem(k));
    SESSION.forEach((k) => sessionStorage.removeItem(k));
    localStorage.removeItem(META);
  } catch { /* storage blocked */ }
  applying = false;
}
