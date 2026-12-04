// /community/network -- invitations to connect, your connections, invitations
// you sent, and people you may know (nearest first). API: /api/community/network/.
import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiUsers, FiMapPin, FiX, FiCheck } from 'react-icons/fi'
import AccountLayout from '../../components/layout/AccountLayout'
import { communityApi } from '../../services/accountsApi'
import { Notice } from '../org/orgUi'
import { Avatar } from './communityUi'
import { CARD, timeAgo } from './community'
import { PersonRow, PersonLink } from './feedUi'
import { placeLabel, CLOSENESS } from './location'

export default function NetworkPage() {
  const [net, setNet] = useState(null)
  const [people, setPeople] = useState(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const load = useCallback(() => {
    communityApi.network().then(setNet).catch((e) => setError(e.message))
    communityApi.suggestions(24).then(setPeople).catch(() => setPeople([]))
  }, [])
  useEffect(() => { Promise.resolve().then(load) }, [load])

  const act = async (fn) => {
    setError('')
    try { await fn(); load() } catch (e) { setError(e.message) }
  }
  const shown = (net?.connections || []).filter((p) => `${p.display_name} ${p.headline} ${p.city}`.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <AccountLayout title="My network" subtitle="Your connections and engineers near you">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          {error && <Notice tone="error">{error}</Notice>}
          <section className={CARD} data-received>
            <h2 className="border-b border-[#e2e8f0] px-4 py-3 text-sm font-semibold text-[#0F172A] dark:border-[#334155] dark:text-white">Invitations · {net?.received?.length ?? 0}</h2>
            {net?.received?.length === 0 && <p className="px-4 py-6 text-sm text-[#94a3b8]">No invitations waiting.</p>}
            <ul className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
              {net?.received?.map((p) => (
                <li key={p.username} className="flex flex-wrap items-center gap-3 px-4 py-3" data-invite-from={p.username}>
                  <PersonLink person={p}><Avatar person={p} size="md" /></PersonLink>
                  <div className="min-w-0 flex-1">
                    <PersonLink person={p} className="block truncate text-sm font-semibold text-[#0F172A] dark:text-white">{p.display_name}</PersonLink>
                    {p.headline && <p className="truncate text-xs text-[#64748b] dark:text-[#94a3b8]">{p.headline}</p>}
                    {p.message && <p className="mt-1 rounded-lg bg-[#f8fafc] px-2 py-1 text-xs text-[#334155] dark:bg-[#111827] dark:text-[#cbd5e1]">“{p.message}”</p>}
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => act(() => communityApi.removeConnection(p.username))} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm text-[#475569] hover:bg-[#f1f5f9] dark:text-[#cbd5e1] dark:hover:bg-[#334155]"><FiX /> Ignore</button>
                    <button type="button" onClick={() => act(() => communityApi.acceptConnection(p.username))} data-accept className="inline-flex items-center gap-1 rounded-full border border-[#0A2F44] px-4 py-1.5 text-sm font-semibold text-[#0A2F44] hover:bg-[#f0f7fb] dark:border-[#66a4c2] dark:text-[#66a4c2] dark:hover:bg-[#132b3a]"><FiCheck /> Accept</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className={CARD} data-connections>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e2e8f0] px-4 py-3 dark:border-[#334155]">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">Connections · {net?.connections?.length ?? 0}</h2>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search connections" aria-label="Search connections"
                className="w-56 max-w-full rounded-full border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#0A2F44] focus:outline-none dark:border-[#334155] dark:bg-[#0f172a] dark:text-white" />
            </div>
            {net && !net.connections.length && <p className="px-4 py-6 text-sm text-[#94a3b8]">No connections yet. Connect with engineers on the right, or from their profiles.</p>}
            <ul className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
              {shown.map((p) => {
                const close = p.closeness ? CLOSENESS[p.closeness] : null
                return (
                  <li key={p.username} className="flex items-center gap-3 px-4 py-3" data-connection={p.username}>
                    <PersonLink person={p}><Avatar person={p} size="md" /></PersonLink>
                    <div className="min-w-0 flex-1">
                      <PersonLink person={p} className="block truncate text-sm font-semibold text-[#0F172A] dark:text-white">{p.display_name}</PersonLink>
                      {p.headline && <p className="truncate text-xs text-[#64748b] dark:text-[#94a3b8]">{p.headline}</p>}
                      <p className="text-[11px] text-[#94a3b8]">
                        {placeLabel(p.city, p.country_code) && <><FiMapPin className="mr-0.5 inline text-[10px]" />{placeLabel(p.city, p.country_code)}</>}
                        {close && <span className={`ml-1 font-medium ${close.cls}`}>· {close.label}</span>}
                        <span className="ml-1">· connected {timeAgo(p.since)}</span>
                      </p>
                    </div>
                    <button type="button" onClick={() => act(() => communityApi.removeConnection(p.username))} className="rounded-full px-3 py-1 text-xs text-[#64748b] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20">Remove</button>
                  </li>
                )
              })}
            </ul>
          </section>

          {net?.sent?.length > 0 && (
            <section className={CARD}>
              <h2 className="border-b border-[#e2e8f0] px-4 py-3 text-sm font-semibold text-[#0F172A] dark:border-[#334155] dark:text-white">Sent · {net.sent.length}</h2>
              <ul className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
                {net.sent.map((p) => (
                  <li key={p.username} className="flex items-center gap-3 px-4 py-3">
                    <Avatar person={p} size="sm" />
                    <PersonLink person={p} className="min-w-0 flex-1 truncate text-sm text-[#0F172A] dark:text-white">{p.display_name}</PersonLink>
                    <button type="button" onClick={() => act(() => communityApi.removeConnection(p.username))} className="rounded-full px-3 py-1 text-xs text-[#64748b] hover:bg-[#f1f5f9] dark:hover:bg-[#334155]">Withdraw</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className={`${CARD} self-start p-4 lg:sticky lg:top-4`} data-suggestions>
          <p className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] dark:text-white"><FiUsers /> People you may know</p>
          <p className="text-xs text-[#94a3b8]">Nearest first, then same company or profession</p>
          {!people && <p className="py-3 text-xs text-[#94a3b8]">Loading…</p>}
          {people?.length === 0 && <p className="py-3 text-xs text-[#94a3b8]">No suggestions yet. <Link className="underline" to="/community">Back to the feed</Link></p>}
          <ul className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">{people?.map((p) => <PersonRow key={p.username} person={p} onChange={load} />)}</ul>
        </aside>
      </div>
    </AccountLayout>
  )
}
