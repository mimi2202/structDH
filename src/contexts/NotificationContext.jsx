// src/contexts/NotificationContext.jsx
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import * as orgStore from '../utils/orgStore';
import { communityApi, projectApi, NETWORK_EVENT } from '../services/accountsApi';
import { CHAT_READ_EVENT } from '../services/chatService';
import { getProject } from '../utils/projectStore';
import { roleLabel } from '../utils/orgRbac';
import { useAuth } from './AuthContext';

const NotificationContext = createContext();

export const useNotifications = () => useContext(NotificationContext);

// Real notifications only (they used to be four hard-coded samples about
// "Acme Engineering"). Built on every read from the organisation data:
//   - pending invitations for the signed-in user's email (accept / decline here);
//   - audit-log events in the user's organisations that were done TO the user
//     by someone else: role changed, ownership transferred to them;
//   - Community connection invitations waiting for the user (accept / ignore
//     here), read from the server every minute, on focus and after any change;
//   - unread messages in project discussions (one item per channel, newest
//     message; a mention of the user says so), every 30 s, on focus and when a
//     channel is read. Opening one goes to that discussion (or design thread).
// Read / dismissed ids are kept per user in localStorage.
const stateKey = (uid) => `notifications_state_${uid}`;
const readState = (uid) => {
  try { return { read: [], dismissed: [], ...JSON.parse(localStorage.getItem(stateKey(uid))) }; }
  catch { return { read: [], dismissed: [] }; }
};
const saveState = (uid, st) => {
  try { localStorage.setItem(stateKey(uid), JSON.stringify(st)); } catch { /* storage full */ }
};

// the project page's Discussion tab for a channel (design threads by their design)
function discussionLink(row) {
  const pid = `sp-${row.project.id}`;
  const ws = getProject(pid)?.workspace_id || 'personal';
  const ref = row.channel.kind === 'design' && row.channel.design_ref;
  const design = ref ? `&design=${encodeURIComponent(`${ref.element}:${ref.id}`)}` : '';
  return `/workspace/${ws}/projects/${pid}?tab=discussion${design}`;
}

function buildNotifications(user, received = [], chats = []) {
  if (!user) return [];
  const email = (user.email || '').toLowerCase();
  const list = orgStore.listInvitesForUser(user).map((inv) => ({
    id: `invite:${inv.id}`,
    member_id: inv.id,
    type: 'invite',
    scope: inv.kind === 'project' ? 'project' : 'organisation',
    status: 'pending',
    title: inv.kind === 'transfer' ? 'Ownership offered' : inv.kind === 'project' ? 'Project invitation' : 'Organisation invitation',
    message: inv.kind === 'transfer'
      ? `${inv.invited_by_name || 'The Owner'} offers you ownership of "${inv.org.name}"`
      : inv.kind === 'project'
        ? `${inv.invited_by_name || 'A member'} of ${inv.org.name || 'an organisation'} invited you to work on the project "${inv.project?.name || ''}" as ${roleLabel(inv.role)} (external collaborator: this project and its chat only)`
        : `${inv.invited_by_name || 'A member'} invited you to join "${inv.org.name}" as ${roleLabel(inv.role)}`,
    workspace_id: inv.org.id,
    workspace_name: inv.org.name,
    role: roleLabel(inv.role),
    created_at: inv.invited_at,
  }));
  for (const row of chats) {
    const who = row.last?.author?.name || 'Someone';
    const where = row.channel.kind === 'design' ? `${row.channel.name} thread` : row.channel.name || 'General';
    const more = row.unread > 1 ? ` (+${row.unread - 1} more)` : '';
    list.push({
      id: `chat:${row.channel.id}:${row.last?.id}`,   // a newer message is a new notification
      type: row.mentioned ? 'mention' : 'chat',
      title: row.mentioned ? `${who} mentioned you in ${row.project.name}` : `New message${row.unread > 1 ? 's' : ''} in ${row.project.name}`,
      message: `${where} · ${who}: ${row.last?.body || ''}${more}`,
      link: discussionLink(row),
      created_at: row.last?.created_at,
    });
  }
  for (const p of received) {
    list.push({
      id: `connect:${p.username}:${p.since}`,
      type: 'connect',
      status: 'pending',
      username: p.username,
      title: 'Community invitation',
      message: `${p.display_name || p.username}${p.headline ? ` (${p.headline})` : ''} wants to connect with you${p.message ? `: "${p.message}"` : ''}`,
      created_at: p.since,
    });
  }
  for (const org of orgStore.listOrgsForUser(user)) {
    orgStore.getAudit(org.id).forEach((a, i) => {
      if (a.actor_id === user.id || (a.target || '').toLowerCase() !== email) return;
      if (a.action !== 'member.role' && a.action !== 'org.transfer') return;
      list.push({
        id: `audit:${org.id}:${a.at}:${i}`,
        type: a.action === 'org.transfer' ? 'transfer' : 'role',
        title: a.action === 'org.transfer' ? 'You are now the Owner' : 'Your role changed',
        message: a.action === 'org.transfer'
          ? `${a.actor_name} transferred "${org.name}" to you`
          : `${a.actor_name} changed your role in "${org.name}": ${a.detail}`,
        workspace_id: org.id,
        workspace_name: org.name,
        created_at: a.at,
      });
    });
  }
  const st = readState(user.id);
  return list
    .filter((n) => !st.dismissed.includes(n.id))
    .map((n) => ({ ...n, read: st.read.includes(n.id) }))
    .sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
}

export const NotificationProvider = ({ children }) => {
  const { user } = useAuth();
  const [tick, setTick] = useState(0);
  const [received, setReceived] = useState([]);   // Community connection invitations
  const [chats, setChats] = useState([]);         // project discussion channels with unread messages

  const loadChats = useCallback(async () => {
    if (!user?.server_id) { setChats([]); return; }
    try { setChats((await projectApi.chatUnread()).channels || []); }
    catch { /* offline: keep the last list */ }
  }, [user?.server_id]);

  useEffect(() => {
    loadChats();
    const t = setInterval(loadChats, 30000);
    window.addEventListener(CHAT_READ_EVENT, loadChats);
    window.addEventListener('focus', loadChats);
    return () => {
      clearInterval(t);
      window.removeEventListener(CHAT_READ_EVENT, loadChats);
      window.removeEventListener('focus', loadChats);
    };
  }, [loadChats]);

  const loadNetwork = useCallback(async () => {
    if (!user?.server_id) { setReceived([]); return; }
    try { setReceived((await communityApi.network()).received || []); }
    catch { /* Community unavailable: keep the last list */ }
  }, [user?.server_id]);

  useEffect(() => {
    loadNetwork();
    const t = setInterval(loadNetwork, 60000);
    window.addEventListener(NETWORK_EVENT, loadNetwork);
    window.addEventListener('focus', loadNetwork);
    return () => {
      clearInterval(t);
      window.removeEventListener(NETWORK_EVENT, loadNetwork);
      window.removeEventListener('focus', loadNetwork);
    };
  }, [loadNetwork]);

  // Re-read when organisation data changes (this tab or another).
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener(orgStore.ORG_EVENT, bump);
    window.addEventListener('storage', bump);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener(orgStore.ORG_EVENT, bump);
      window.removeEventListener('storage', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick re-reads storage
  const notifications = useMemo(() => buildNotifications(user, received, chats), [user, tick, received, chats]);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const loading = false;

  const update = (fn) => {
    if (!user) return;
    const st = readState(user.id);
    fn(st);
    saveState(user.id, st);
    setTick((t) => t + 1);
  };

  const loadNotifications = async () => { setTick((t) => t + 1); await Promise.all([loadNetwork(), loadChats()]); };

  const markAsRead = async (id) => update((st) => { if (!st.read.includes(id)) st.read.push(id); });

  const markAllAsRead = async () => update((st) => {
    notifications.forEach((n) => { if (!st.read.includes(n.id)) st.read.push(n.id); });
  });

  // Organisation: the orgStore result ({ success, orgId } / { success, error }).
  // Community: { success, to } (the new connection's profile).
  const acceptInvite = async (n) => {
    if (n.type !== 'connect') return orgStore.acceptInvite(user, n.member_id);
    try { await communityApi.acceptConnection(n.username); return { success: true, to: `/community/u/${encodeURIComponent(n.username)}` }; }
    catch (e) { return { success: false, error: e.message }; }
  };
  const rejectInvite = async (n) => {
    if (n.type !== 'connect') return orgStore.declineInvite(user, n.member_id);
    try { await communityApi.removeConnection(n.username); return { success: true }; }
    catch (e) { return { success: false, error: e.message }; }
  };
  const acceptTransfer = async (n) => { markAsRead(n.id); return { success: true, orgId: n.workspace_id }; };

  const deleteNotification = async (id) => update((st) => { if (!st.dismissed.includes(id)) st.dismissed.push(id); });

  const value = {
    notifications,
    unreadCount,
    loading,
    markAsRead,
    markAllAsRead,
    acceptInvite,
    rejectInvite,
    acceptTransfer,
    deleteNotification,
    loadNotifications
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};