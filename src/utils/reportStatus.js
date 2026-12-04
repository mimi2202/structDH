// Checking status of each calculation report (a saved design): Draft ->
// Checked -> Issued, with who and when, and a revision letter that moves on
// each time a report is issued again after a change.
//
// Designs kept on the server carry their record with them (the API stores it
// with the design and checks who may change it: apps/projects/app_api.py
// AppDesignReviewView); everyone who can see the design sees the same status.
// Designs still only in this browser keep it in localStorage `report_status`
// (keyed "<element>:<design id>"); it goes to the server with the design when
// the design is uploaded (savedDesigns.uploadLocalDesigns).
import { projectApi } from '../services/accountsApi';
import { updateServerReview } from './savedDesigns';

const KEY = 'report_status';

export const STATUS = {
  draft: { label: 'Draft', note: 'Not checked yet' },
  checked: { label: 'Checked', note: 'Checked by a second engineer' },
  issued: { label: 'Issued', note: 'Issued for use' },
};

const readAll = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
};
const writeAll = (all) => {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage full */ }
};
const keyOf = (d) => `${d.element}:${d.id}`;
const EMPTY = { status: 'draft', revision: null, history: [] };

// { status, revision, checked_by, checked_at, issued_by, issued_at, note, history[] }
export function getStatus(d) {
  if (d?.server_id) return { ...EMPTY, ...(d.review || {}) };
  return { ...EMPTY, ...(readAll()[keyOf(d)] || {}) };
}

const nextRevision = (rev) => (rev ? String.fromCharCode(rev.charCodeAt(0) + 1) : 'A');

// action: 'check' | 'issue' | 'draft'. person = name recorded; resolves to the new record.
export async function setStatus(d, action, person, note = '') {
  if (d?.server_id) {
    const next = await projectApi.review(d.server_id, { action, person, note });
    updateServerReview(d.server_id, next);
    return next;
  }
  const all = readAll();
  const cur = getStatus(d);
  const at = new Date().toISOString();
  let next = { ...cur };
  if (action === 'check') next = { ...cur, status: 'checked', checked_by: person, checked_at: at, note };
  else if (action === 'issue') {
    if (cur.status !== 'checked') throw new Error('Only a checked report can be issued.');
    next = { ...cur, status: 'issued', issued_by: person, issued_at: at, revision: nextRevision(cur.revision), note };
  } else if (action === 'draft') next = { ...cur, status: 'draft', note };
  next.history = [{ at, action, person, note, revision: next.revision }, ...(cur.history || [])].slice(0, 50);
  all[keyOf(d)] = next;
  writeAll(all);
  return next;
}

// The local record of a browser design (sent along when it is uploaded), then dropped.
export function takeLocalStatus(d) {
  const all = readAll();
  const rec = all[keyOf(d)] || null;
  if (rec) { delete all[keyOf(d)]; writeAll(all); }
  return rec;
}

export function clearStatus(d) {
  const all = readAll();
  delete all[keyOf(d)];
  writeAll(all);
}
