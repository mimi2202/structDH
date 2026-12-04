// /notifications — every notification in full (the bell shows the same list).
// The server's invitation emails ("View Invitation") link here, as in the web
// frontend: organisation invitations and ownership offers (Accept / Decline),
// Community connection invitations (Accept / Decline), role changes.
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FiUserPlus, FiShield, FiMail, FiTrash2, FiCheck, FiBell, FiMessageSquare, FiAtSign } from 'react-icons/fi'
import { useNotifications } from '../contexts/NotificationContext'
import { useAuth } from '../contexts/AuthContext'
import * as orgStore from '../utils/orgStore'
import { Btn, Notice } from './org/orgUi'

const ICONS = {
  invite: <FiUserPlus className="text-blue-500" />,
  connect: <FiUserPlus className="text-emerald-500" />,
  transfer: <FiShield className="text-purple-500" />,
  role: <FiShield className="text-blue-500" />,
  chat: <FiMessageSquare className="text-sky-500" />,
  mention: <FiAtSign className="text-amber-500" />,
}
const KIND = { invite: 'Organisation', transfer: 'Organisation', role: 'Organisation', connect: 'Community', chat: 'Discussion', mention: 'Discussion' }

function when(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const mins = Math.floor((Date.now() - d) / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 1440) return `${Math.floor(mins / 60)} h ago`
  return d.toLocaleDateString()
}

export default function NotificationsPage() {
  const { user } = useAuth()
  const { notifications, unreadCount, markAsRead, markAllAsRead, acceptInvite, rejectInvite, deleteNotification, loadNotifications } = useNotifications()
  const navigate = useNavigate()
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [acting, setActing] = useState(null)
  const [msg, setMsg] = useState(null)

  // fresh from the server: an emailed invitation may be seconds old
  useEffect(() => {
    let live = true
    Promise.all([orgStore.syncOrgs(user, { fresh: true }).catch(() => {}), loadNotifications()])
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, [user?.id])

  const shown = notifications.filter((n) => (filter === 'unread' ? !n.read : filter === 'pending' ? n.status === 'pending' : true))
  const pendingCount = notifications.filter((n) => n.status === 'pending').length

  const open = (n) => {
    markAsRead(n.id)
    navigate(n.link ? n.link : n.type === 'connect' ? '/community/network' : n.type === 'invite' ? '/organisations' : `/workspace/${n.workspace_id}`)
  }
  const respond = async (n, accept) => {
    setActing(n.id); setMsg(null)
    const r = await (accept ? acceptInvite(n) : rejectInvite(n))
    setActing(null)
    if (!r?.success) { setMsg({ ok: false, text: r?.error || 'That did not work. Try again.' }); return }
    if (accept) navigate(r.to || (r.orgId ? `/workspace/${r.orgId}` : '/organisations'))
    else setMsg({ ok: true, text: n.type === 'connect' ? 'Invitation ignored.' : 'Invitation declined.' })
  }

  const tab = (key, label, count) => (
    <button type="button" onClick={() => setFilter(key)} aria-pressed={filter === key}
      className={`rounded-lg px-3 py-1.5 text-sm ${filter === key ? 'bg-[#0A2F44] text-white dark:bg-[#66a4c2] dark:text-[#0b1620]' : 'text-[#475569] hover:bg-[#f1f5f9] dark:text-[#94a3b8] dark:hover:bg-[#334155]'}`}>
      {label}{count ? ` (${count})` : ''}
    </button>
  )

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-8" data-notifications-page>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {tab('all', 'All', notifications.length)}
          {tab('pending', 'Invitations', pendingCount)}
          {tab('unread', 'Unread', unreadCount)}
        </div>
        {unreadCount > 0 && <Btn size="sm" onClick={markAllAsRead}><FiCheck /> Mark all as read</Btn>}
      </div>

      {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.text}</Notice>}

      <section className="overflow-hidden rounded-xl border border-[#e2e8f0] bg-white shadow-sm dark:border-[#334155] dark:bg-[#1f2937]">
        {loading && !notifications.length ? (
          <p className="px-5 py-10 text-center text-sm text-[#64748b] dark:text-[#94a3b8]" role="status">Loading your notifications…</p>
        ) : !shown.length ? (
          <div className="px-5 py-12 text-center">
            <FiBell className="mx-auto mb-2 text-3xl text-[#cbd5e1] dark:text-[#475569]" />
            <p className="text-sm text-[#64748b] dark:text-[#94a3b8]">
              {filter === 'pending' ? 'No invitations waiting.' : filter === 'unread' ? 'Nothing unread.' : 'No notifications yet.'}
            </p>
            <p className="mt-1 text-xs text-[#94a3b8]">An invitation that was already accepted, declined or withdrawn does not show here.</p>
          </div>
        ) : (
          <ul className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
            {shown.map((n) => (
              <li key={n.id} data-notification={n.type}
                className={`flex gap-3 px-4 py-4 sm:px-5 ${!n.read ? 'bg-[#f0f7fb] dark:bg-[#132b3a]/60' : ''}`}>
                <span className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#f1f5f9] dark:bg-[#0f172a]">{ICONS[n.type] || <FiMail className="text-gray-500" />}</span>
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => open(n)} className="block w-full text-left">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#0F172A] dark:text-white">{n.title}</span>
                      <span className="rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#64748b] dark:bg-[#0f172a] dark:text-[#94a3b8]">{n.scope === 'project' ? 'Project' : KIND[n.type] || 'Update'}</span>
                      {!n.read && <span className="h-2 w-2 rounded-full bg-[#0A2F44] dark:bg-[#66a4c2]" aria-label="Unread" />}
                    </span>
                    <span className="mt-0.5 block text-sm text-[#475569] dark:text-[#cbd5e1]">{n.message}</span>
                    <span className="mt-1 block text-xs text-[#94a3b8]">{when(n.created_at)}</span>
                  </button>
                  {n.status === 'pending' && (
                    <div className="mt-3 flex gap-2">
                      <Btn size="sm" variant="primary" disabled={!!acting} onClick={() => respond(n, true)}>{acting === n.id ? 'Working…' : 'Accept'}</Btn>
                      <Btn size="sm" disabled={!!acting} onClick={() => respond(n, false)}>Decline</Btn>
                    </div>
                  )}
                </div>
                <button type="button" onClick={() => deleteNotification(n.id)} aria-label="Remove notification"
                  className="h-8 w-8 flex-shrink-0 rounded-lg text-[#94a3b8] hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10">
                  <FiTrash2 className="mx-auto" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
