// /community -- the professional feed. Posts are ranked by your network and by
// where you are (API apps/community/network.py): For you, Near you, your
// country, Everywhere, My network. Left: your profile card; right: people near
// you to connect with, and topics. Data: the accounts server (/api/community/).
import React, { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FiSearch, FiShield, FiUsers, FiBell, FiAlertTriangle, FiMapPin, FiGlobe, FiCompass, FiStar, FiEdit2, FiFlag } from 'react-icons/fi'
import AccountLayout from '../../components/layout/AccountLayout'
import Dropdown from '../../components/Dropdown'
import { communityApi } from '../../services/accountsApi'
import { Panel, Empty, Notice } from '../org/orgUi'
import { TagChip, Avatar } from './communityUi'
import { timeAgo, useCommunityMe, CARD } from './community'
import { PostCard, Composer, PersonRow, LocationEditor } from './feedUi'
import { countryName, placeLabel, regionFromLocation } from './location'

const KINDS = [
  { value: '', label: 'All posts' },
  { value: 'update', label: 'Updates' },
  { value: 'question', label: 'Questions' },
  { value: 'design', label: 'Shared designs' },
  { value: 'discussion', label: 'Discussions' },
]

export default function CommunityHome() {
  const [params, setParams] = useSearchParams()
  const [me] = useCommunityMe()
  const [profile, setProfile] = useState(null)
  const [tags, setTags] = useState([])
  const [network, setNetwork] = useState(null)
  const loadProfile = useCallback(() => communityApi.myProfile().then(setProfile).catch(() => setProfile(null)), [])
  useEffect(() => {
    loadProfile()
    communityApi.tags().then(setTags).catch(() => setTags([]))
    communityApi.network().then(setNetwork).catch(() => setNetwork(null))
  }, [loadProfile])

  const hasPlace = !!(profile && (profile.city || profile.country_code))
  const feeds = [
    { key: 'for_you', label: 'For you', icon: FiStar },
    { key: 'near', label: profile?.city ? `Near ${profile.city}` : 'Near you', icon: FiMapPin, needsPlace: true },
    { key: 'country', label: profile?.country_code ? countryName(profile.country_code) : 'Your country', icon: FiCompass, needsPlace: true },
    { key: 'everywhere', label: 'Everywhere', icon: FiGlobe },
    { key: 'network', label: 'My network', icon: FiUsers },
  ]
  const tab = params.get('tab') === 'activity' ? 'activity' : null
  const feed = feeds.some((f) => f.key === params.get('feed')) ? params.get('feed') : 'for_you'
  const set = (patch) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k) }
    setParams(next, { replace: true })
  }
  const canWrite = !me?.is_banned

  return (
    <AccountLayout title="Community" subtitle="Engineers near you and in your network">
      <div className="mx-auto grid max-w-[96rem] grid-cols-1 gap-5 p-4 sm:p-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start 2xl:grid-cols-[17rem_minmax(0,1fr)_20rem]">
        {/* left: you */}
        <aside className="space-y-4 lg:col-start-1 lg:row-start-1 2xl:sticky 2xl:top-4">
          <ProfileCard profile={profile} network={network} me={me} onActivity={() => set({ tab: 'activity' })} />
        </aside>

        {/* centre: the feed */}
        <main className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {me?.is_banned && <Notice tone="error">Your community account is suspended{me.banned_reason ? `: ${me.banned_reason}` : ''}. You can read, but not post, comment or react.</Notice>}
          {tab === 'activity' ? (
            <>
              <button type="button" onClick={() => set({ tab: '' })} className="text-sm font-medium text-[#0A2F44] hover:underline dark:text-[#66a4c2]">← Back to the feed</button>
              <ActivityList />
            </>
          ) : (
            <>
              {profile && !hasPlace && <SetLocation profile={profile} onSaved={setProfile} />}
              {canWrite && profile && <Composer me={profile} place={placeLabel(profile.city, profile.country_code)} onPosted={() => set({ feed: feed === 'for_you' ? '' : feed, r: String(Date.now()) })} />}
              <FeedTabs feeds={feeds} feed={feed} hasPlace={hasPlace} onPick={(k) => set({ feed: k === 'for_you' ? '' : k })} />
              <Feed key={`${feed}:${params.get('kind') || ''}:${params.get('tag') || ''}:${params.get('q') || ''}:${params.get('r') || ''}`}
                feed={feed} params={params} set={set} canWrite={canWrite} hasPlace={hasPlace} />
            </>
          )}
        </main>

        {/* right: people near you, topics */}
        <aside className="space-y-4 lg:col-start-1 lg:row-start-2 2xl:col-start-3 2xl:row-span-2 2xl:row-start-1 2xl:sticky 2xl:top-4">
          <Suggestions key={`${profile?.city || ''}|${profile?.country_code || ''}`} />
          <Panel index="#" title="Topics" bodyClass="p-3">
            <div className="flex flex-wrap gap-1.5">
              {tags.map((t) => (
                <TagChip key={t.slug} tag={t} active={params.get('tag') === t.slug}
                  onClick={() => set({ tag: params.get('tag') === t.slug ? '' : t.slug, tab: '' })} />
              ))}
            </div>
          </Panel>
          <p className="px-1 text-[11px] leading-relaxed text-[#94a3b8]">
            Posts are peer opinions, not checked designs; the engineer of record stays responsible. Do not share client data you may not share. Use Report on anything spammy, abusive or unsafe.
          </p>
        </aside>
      </div>
    </AccountLayout>
  )
}

function ProfileCard({ profile, network, me, onActivity }) {
  if (!profile) return <div className={`${CARD} h-48 animate-pulse`} />
  const invites = network?.received?.length || 0
  return (
    <div className={`${CARD} overflow-hidden`} data-profile-card>
      <div className="h-14 bg-gradient-to-r from-[#0A2F44] to-[#1c4f6b] dark:from-[#132b3a] dark:to-[#1e3a4a]" />
      <div className="-mt-8 px-4 pb-4">
        <Link to={`/community/u/${encodeURIComponent(profile.username)}`} className="inline-block rounded-full ring-4 ring-white dark:ring-[#1f2937]"><Avatar person={profile} size="lg" /></Link>
        <Link to={`/community/u/${encodeURIComponent(profile.username)}`} className="mt-2 block text-base font-semibold text-[#0F172A] hover:underline dark:text-white">{profile.display_name || profile.username}</Link>
        {profile.headline && <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">{profile.headline}</p>}
        {placeLabel(profile.city, profile.country_code) && <p className="mt-1 flex items-center gap-1 text-xs text-[#94a3b8]"><FiMapPin /> {placeLabel(profile.city, profile.country_code)}</p>}
      </div>
      <div className="divide-y divide-[#e2e8f0] border-t border-[#e2e8f0] text-sm dark:divide-[#334155] dark:border-[#334155]">
        <Link to="/community/network" className="flex items-center justify-between px-4 py-2.5 hover:bg-[#f8fafc] dark:hover:bg-[#172030]">
          <span className="text-[#475569] dark:text-[#cbd5e1]">Connections</span>
          <span className="font-semibold text-[#0A2F44] dark:text-[#66a4c2]">{profile.connection_count ?? 0}</span>
        </Link>
        <Link to="/community/network" className="flex items-center justify-between px-4 py-2.5 hover:bg-[#f8fafc] dark:hover:bg-[#172030]" data-invitations>
          <span className="text-[#475569] dark:text-[#cbd5e1]">Invitations</span>
          {invites > 0 ? <span className="rounded-full bg-red-500 px-2 text-xs font-semibold text-white">{invites}</span> : <span className="text-[#94a3b8]">0</span>}
        </Link>
        <button type="button" onClick={onActivity} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[#475569] hover:bg-[#f8fafc] dark:text-[#cbd5e1] dark:hover:bg-[#172030]"><FiBell /> Activity</button>
        <Link to={`/community/u/${encodeURIComponent(profile.username)}?edit=1`} className="flex items-center gap-2 px-4 py-2.5 text-[#475569] hover:bg-[#f8fafc] dark:text-[#cbd5e1] dark:hover:bg-[#172030]"><FiEdit2 /> Edit profile and location</Link>
        {me?.is_moderator && <Link to="/community/moderation" className="flex items-center gap-2 px-4 py-2.5 text-amber-700 hover:bg-[#f8fafc] dark:text-amber-400 dark:hover:bg-[#172030]"><FiShield /> Moderation{me.open_reports ? ` · ${me.open_reports}` : ''}</Link>}
      </div>
    </div>
  )
}

function SetLocation({ profile, onSaved }) {
  const [value, setValue] = useState({ city: profile.city || '', country_code: profile.country_code || '', region: regionFromLocation(profile.location, profile.country_code), latitude: profile.latitude, longitude: profile.longitude })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async () => {
    if (!value.city.trim() && !value.country_code) { setErr('Enter your city or choose your country.'); return }
    setBusy(true); setErr('')
    try { const { region, ...rest } = value; onSaved(await communityApi.updateMyProfile({ ...rest, location: placeLabel(value.city.trim(), value.country_code, region) })) } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return (
    <div className={`${CARD} p-4`} data-set-location>
      <p className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] dark:text-white"><FiMapPin /> Where do you work?</p>
      <p className="mb-3 mt-0.5 text-xs text-[#64748b] dark:text-[#94a3b8]">Your feed puts posts and engineers near you first. Other members see your city and country on your posts.</p>
      <LocationEditor value={value} onChange={setValue} />
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
      <div className="mt-3 flex justify-end">
        <button type="button" onClick={save} disabled={busy} className="rounded-full bg-[#0A2F44] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#082436] disabled:opacity-50 dark:bg-[#66a4c2] dark:text-[#0b1620]">{busy ? 'Saving…' : 'Save location'}</button>
      </div>
    </div>
  )
}

function FeedTabs({ feeds, feed, hasPlace, onPick }) {
  return (
    <div role="tablist" aria-label="Feed" className="flex gap-1 overflow-x-auto rounded-xl border border-[#e2e8f0] bg-white p-1 dark:border-[#334155] dark:bg-[#1f2937]">
      {feeds.map((f) => { const Icon = f.icon; const off = f.needsPlace && !hasPlace; return (
        <button key={f.key} type="button" role="tab" aria-selected={feed === f.key} disabled={off} onClick={() => onPick(f.key)}
          title={off ? 'Set your location first' : ''} data-feed={f.key}
          className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${feed === f.key ? 'bg-[#0A2F44] text-white dark:bg-[#66a4c2] dark:text-[#0b1620]' : 'text-[#475569] hover:bg-[#f1f5f9] dark:text-[#cbd5e1] dark:hover:bg-[#334155]'}`}>
          <Icon /> <span className="whitespace-nowrap">{f.label}</span>
        </button>
      ) })}
    </div>
  )
}

function Feed({ feed, params, set, canWrite, hasPlace }) {
  const [posts, setPosts] = useState(null)
  const [next, setNext] = useState(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState(params.get('q') || '')
  const kind = params.get('kind') || ''
  const tag = params.get('tag') || ''
  const load = useCallback(async (page) => {
    try {
      const data = await communityApi.posts({ feed, kind, tag, q: params.get('q') || '', page })
      setPosts((cur) => (page > 1 ? [...(cur || []), ...data.results] : data.results))
      setNext(data.next)
    } catch (e) { setError(e.message) }
  }, [feed, kind, tag, params])
  useEffect(() => { Promise.resolve().then(() => load(1)) }, [load])

  const empty = {
    for_you: 'Nothing here yet. Post an update, or connect with engineers near you.',
    near: 'No posts near you yet. Be the first: share what you are working on.',
    country: 'No posts from your country yet.',
    everywhere: 'No posts yet.',
    network: 'No posts from your network yet. Connect with people to see their updates here.',
  }[feed]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form className="relative min-w-[12rem] flex-1" onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() }) }}>
          <FiSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#94a3b8]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search posts" aria-label="Search posts"
            className="w-full rounded-full border border-[#e2e8f0] bg-white py-2 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#0A2F44] focus:outline-none dark:border-[#334155] dark:bg-[#1f2937] dark:text-white" />
        </form>
        <div className="w-44"><Dropdown value={kind} onChange={(v) => set({ kind: v })} options={KINDS} /></div>
        {tag && <button type="button" onClick={() => set({ tag: '' })} className="rounded-full border border-[#cbd5e1] px-3 py-1 text-xs text-[#475569] dark:border-[#475569] dark:text-[#cbd5e1]">#{tag} ✕</button>}
      </div>
      {feed === 'for_you' && !hasPlace && <p className="text-xs text-[#94a3b8]">Set your location to see posts from engineers near you first.</p>}
      {error && <Notice tone="error">{error}</Notice>}
      {!posts && !error && [0, 1].map((i) => <div key={i} className={`${CARD} h-40 animate-pulse`} />)}
      {posts?.length === 0 && <div className={`${CARD} p-8 text-center text-sm text-[#64748b] dark:text-[#94a3b8]`}>{empty}</div>}
      {posts?.map((p) => <PostCard key={p.id} post={p} canWrite={canWrite} onUpdate={(np) => setPosts((cur) => cur.map((x) => (x.id === np.id ? np : x)))} />)}
      {next && <button type="button" onClick={() => load(next)} className="w-full rounded-xl border border-[#e2e8f0] bg-white py-2.5 text-sm font-medium text-[#0A2F44] hover:bg-[#f8fafc] dark:border-[#334155] dark:bg-[#1f2937] dark:text-[#66a4c2]">Show more posts</button>}
    </div>
  )
}

function Suggestions() {
  const [people, setPeople] = useState(null)
  useEffect(() => { communityApi.suggestions(6).then(setPeople).catch(() => setPeople([])) }, [])
  return (
    <div className={`${CARD} p-4`} data-suggestions>
      <p className="text-sm font-semibold text-[#0F172A] dark:text-white">People near you</p>
      <p className="text-xs text-[#94a3b8]">Engineers to connect with, nearest first</p>
      {!people && <p className="py-3 text-xs text-[#94a3b8]">Loading…</p>}
      {people?.length === 0 && <p className="py-3 text-xs text-[#94a3b8]">No suggestions yet.</p>}
      <ul className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">{people?.map((p) => <PersonRow key={p.username} person={p} />)}</ul>
      <Link to="/community/network" className="mt-1 block text-xs font-medium text-[#0A2F44] hover:underline dark:text-[#66a4c2]">See all in My network →</Link>
    </div>
  )
}

const ACTIVITY_TEXT = {
  answer: 'answered your question',
  comment: 'replied to your post',
  reply: 'replied to your comment on',
  accepted: 'accepted your answer to',
  follow: 'started following you',
  hidden: 'A moderator hid your post',
}

function ActivityList() {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { communityApi.activity().then(setItems).catch((e) => setError(e.message)) }, [])
  return (
    <Panel index="04" title="Activity · last 90 days" bodyClass="">
      {error && <div className="p-3"><Notice tone="error">{error}</Notice></div>}
      {!items && !error && <Empty>Loading…</Empty>}
      {items?.length === 0 && <Empty>No activity yet: replies, answers and new followers appear here</Empty>}
      {items?.length > 0 && (
        <ul className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
          {items.map((it, i) => (
            <li key={i} className="flex items-start gap-3 px-4 py-3 text-sm">
              {it.actor ? <Avatar person={it.actor} size="sm" /> : <FiAlertTriangle className="mt-0.5 text-red-600" />}
              <div className="min-w-0 flex-1">
                <p className="text-[#334155] dark:text-[#cbd5e1]">
                  {it.actor && <Link to={`/community/u/${encodeURIComponent(it.actor.username)}`} className="font-semibold text-[#0F172A] hover:underline dark:text-white">{it.actor.display_name}</Link>}
                  {' '}{ACTIVITY_TEXT[it.type]}{' '}
                  {it.post_id && <Link to={`/community/posts/${it.post_id}`} className="font-medium text-[#0A2F44] hover:underline dark:text-[#66a4c2]">{it.post_title}</Link>}
                </p>
                {it.text && <p className="mt-0.5 line-clamp-2 text-xs text-[#64748b]">{it.type === 'hidden' ? `Reason: ${it.text}` : it.text}</p>}
              </div>
              <time className="flex-shrink-0 font-mono text-[11px] text-[#94a3b8]" dateTime={it.created_at}>{timeAgo(it.created_at)}</time>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
