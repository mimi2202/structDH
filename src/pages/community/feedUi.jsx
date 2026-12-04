// The professional feed: post cards with reactions, the "start a post" box,
// people cards with Connect, and the location editor. Data: the accounts
// server (/api/community/, location ranking in API apps/community/network.py).
import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FiThumbsUp, FiAward, FiZap, FiHeart, FiMessageSquare, FiMapPin, FiUserPlus, FiCheck, FiClock, FiLayers, FiHelpCircle, FiNavigation, FiExternalLink } from 'react-icons/fi'
import Dropdown from '../../components/Dropdown'
import { communityApi } from '../../services/accountsApi'
import { ELEMENTS } from '../../utils/savedDesigns'
import { Avatar, RichText } from './communityUi'
import { timeAgo, STATUS_CLS, REACTIONS, CARD } from './community'
import { CLOSENESS, COUNTRIES, placeLabel, distanceLabel, currentPosition, coordLabel } from './location'
import { regionsFor, regionOptions, regionLabel } from '../../utils/regions'

const R = Object.fromEntries(REACTIONS.map((r) => [r.key, r]))


function PlaceLine({ person, post }) {
  const close = post?.closeness ? CLOSENESS[post.closeness] : null
  const where = post ? placeLabel(post.location?.city, post.location?.country_code) : placeLabel(person.city, person.country_code)
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
      {post && <time dateTime={post.created_at} title={new Date(post.created_at).toLocaleString('en-GB')}>{timeAgo(post.created_at)}{post.edited_at ? ' · edited' : ''}</time>}
      {where && <>{post && <span aria-hidden="true">·</span>}<span className="inline-flex items-center gap-0.5"><FiMapPin className="text-[10px]" />{where}</span></>}
      {close && <><span aria-hidden="true">·</span><span className={`font-medium ${close.cls}`} title={distanceLabel(post.distance_km)}>{close.label}</span></>}
    </span>
  )
}

export function PersonLink({ person, children, className = '' }) {
  return <Link to={`/community/u/${encodeURIComponent(person.username)}`} className={`hover:underline ${className}`}>{children}</Link>
}

// Reactions: one per person, any kind; hovering (or long-press) shows the choice.
export function ReactionBar({ post, disabled, onChange }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const mine = post.my_reaction
  const set = async (key) => {
    if (busy || disabled) return
    setBusy(true); setOpen(false)
    try { onChange(await communityApi.react(post.id, key === mine ? null : key)) } catch { /* unchanged */ }
    setBusy(false)
  }
  const Mine = mine ? R[mine].icon : FiThumbsUp
  return (
    <div className="relative" onMouseLeave={() => setOpen(false)}>
      {open && (
        <div role="menu" className="absolute bottom-full left-0 z-20 mb-1 flex gap-1 rounded-full border border-[#e2e8f0] bg-white p-1 shadow-lg dark:border-[#334155] dark:bg-[#1f2937]">
          {REACTIONS.map((r) => { const Icon = r.icon; return (
            <button key={r.key} type="button" role="menuitem" onClick={() => set(r.key)} title={r.label} aria-label={r.label}
              className={`flex h-9 w-9 items-center justify-center rounded-full transition hover:-translate-y-0.5 hover:bg-[#f1f5f9] dark:hover:bg-[#334155] ${r.cls}`}><Icon /></button>
          ) })}
        </div>
      )}
      <button type="button" disabled={disabled} onMouseEnter={() => !disabled && setOpen(true)} onClick={() => set(mine || 'like')}
        aria-pressed={!!mine} data-react
        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition hover:bg-[#f1f5f9] disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-[#334155] ${mine ? R[mine].cls : 'text-[#475569] dark:text-[#cbd5e1]'}`}>
        <Mine /> {mine ? R[mine].label : 'Like'}
      </button>
    </div>
  )
}

export function ReactionSummary({ post }) {
  const kinds = Object.entries(post.reactions || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  if (!post.vote_count && !post.comment_count) return null
  return (
    <div className="flex items-center justify-between px-4 pb-1 pt-2 text-xs text-[#64748b] dark:text-[#94a3b8]">
      <span className="inline-flex items-center gap-1">
        {kinds.slice(0, 3).map(([k]) => { const Icon = R[k]?.icon || FiThumbsUp; return <Icon key={k} className={R[k]?.cls} /> })}
        {post.vote_count > 0 && <span>{post.vote_count}</span>}
      </span>
      {post.comment_count > 0 && <Link to={`/community/posts/${post.id}`} className="hover:underline">{post.comment_count} comment{post.comment_count === 1 ? '' : 's'}</Link>}
    </div>
  )
}

export function PostCard({ post, canWrite, onUpdate }) {
  const navigate = useNavigate()
  const a = post.author
  const text = post.kind === 'update' ? post.text : post.excerpt
  return (
    <article className={CARD} data-post={post.id}>
      <header className="flex items-start gap-3 p-4 pb-2">
        <PersonLink person={a}><Avatar person={a} size="md" /></PersonLink>
        <div className="min-w-0 flex-1">
          <PersonLink person={a} className="block truncate text-sm font-semibold text-[#0F172A] dark:text-white">{a.display_name}</PersonLink>
          {a.headline && <p className="truncate text-xs text-[#64748b] dark:text-[#94a3b8]">{a.headline}</p>}
          <PlaceLine person={a} post={post} />
        </div>
        {post.kind !== 'update' && (
          <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-[#e2e8f0] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#475569] dark:border-[#334155] dark:text-[#94a3b8]">
            {post.kind === 'question' ? <><FiHelpCircle /> Question</> : post.kind === 'design' ? <><FiLayers /> Design</> : <><FiMessageSquare /> Discussion</>}
          </span>
        )}
      </header>
      <div className="px-4">
        {post.title && <Link to={`/community/posts/${post.id}`} className="mb-1 block text-[15px] font-semibold text-[#0F172A] hover:underline dark:text-white">{post.title}</Link>}
        {text && <RichText text={text} />}
        {post.kind !== 'update' && post.excerpt && post.excerpt.endsWith('…') && <Link to={`/community/posts/${post.id}`} className="text-xs font-medium text-[#0A2F44] hover:underline dark:text-[#66a4c2]">…see more</Link>}
        {post.design && (
          <Link to={`/community/posts/${post.id}`} className="mt-3 flex items-center gap-3 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-3 hover:border-[#0A2F44] dark:border-[#334155] dark:bg-[#111827] dark:hover:border-[#66a4c2]">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-[#0A2F44] text-white dark:bg-[#66a4c2] dark:text-[#0b1620]"><FiLayers /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-[#0F172A] dark:text-white">{post.design.name}</span>
              <span className="block truncate text-xs text-[#64748b] dark:text-[#94a3b8]">{ELEMENTS[post.design.element]?.label || post.design.element}{post.design.subtitle ? ` · ${post.design.subtitle}` : ''}</span>
            </span>
            {post.design.status && <span className={`font-mono text-xs font-semibold uppercase ${STATUS_CLS[String(post.design.status).toUpperCase()] || ''}`}>{post.design.status}</span>}
            <FiExternalLink className="text-[#94a3b8]" />
          </Link>
        )}
      </div>
      <ReactionSummary post={post} />
      <footer className="mx-4 mt-1 flex items-center gap-1 border-t border-[#e2e8f0] py-1 dark:border-[#334155]">
        <ReactionBar post={post} disabled={!canWrite} onChange={(r) => onUpdate({ ...post, ...r })} />
        <button type="button" onClick={() => navigate(`/community/posts/${post.id}`)}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[#475569] hover:bg-[#f1f5f9] dark:text-[#cbd5e1] dark:hover:bg-[#334155]">
          <FiMessageSquare /> Comment
        </button>
      </footer>
    </article>
  )
}

// "Start a post": a short update in place; questions and design shares open the full form.
export function Composer({ me, place, onPosted }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const post = async () => {
    if (!text.trim() || busy) return
    setBusy(true); setErr('')
    try { onPosted(await communityApi.createPost({ kind: 'update', body: text.trim() })); setText('') } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return (
    <div className={`${CARD} p-4`} data-composer>
      <div className="flex gap-3">
        <Avatar person={me} size="md" />
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={text ? 3 : 1} maxLength={3000}
          placeholder="Start a post" aria-label="Start a post"
          className="min-h-[2.75rem] flex-1 resize-none rounded-2xl border border-[#cbd5e1] bg-white px-4 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94a3b8] focus:border-[#0A2F44] focus:outline-none dark:border-[#475569] dark:bg-[#0f172a] dark:text-white" />
      </div>
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link to="/community/new?kind=question" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#f1f5f9] dark:text-[#cbd5e1] dark:hover:bg-[#334155]"><FiHelpCircle className="text-blue-600" /> Ask a question</Link>
        <Link to="/community/new?kind=design" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#f1f5f9] dark:text-[#cbd5e1] dark:hover:bg-[#334155]"><FiLayers className="text-emerald-600" /> Share a design</Link>
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-[#94a3b8]"><FiMapPin /> {place || 'No location set'}</span>
        <button type="button" onClick={post} disabled={!text.trim() || busy} data-post-submit
          className="rounded-full bg-[#0A2F44] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#082436] disabled:opacity-50 dark:bg-[#66a4c2] dark:text-[#0b1620]">{busy ? 'Posting…' : 'Post'}</button>
      </div>
    </div>
  )
}

// A person with Connect / Pending / Accept / Connected.
export function ConnectButton({ person, onChange, size = 'sm' }) {
  const [state, setState] = useState(person.connection || 'none')
  const [busy, setBusy] = useState(false)
  const run = async (fn, next) => {
    setBusy(true)
    try { const r = await fn(); setState(r.connection || next); onChange?.(r.connection || next) } catch { /* unchanged */ }
    setBusy(false)
  }
  const pad = size === 'sm' ? 'px-3 py-1 text-xs' : 'px-4 py-1.5 text-sm'
  if (state === 'self') return null
  if (state === 'connected') return <span className={`inline-flex items-center gap-1 rounded-full border border-emerald-300 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-400 ${pad}`}><FiCheck /> Connected</span>
  if (state === 'sent') {
    return <button type="button" disabled={busy} onClick={() => run(() => communityApi.removeConnection(person.username), 'none')} title="Withdraw the invitation" data-connect="sent"
      className={`inline-flex items-center gap-1 rounded-full border border-[#cbd5e1] text-[#475569] hover:border-red-400 hover:text-red-600 dark:border-[#475569] dark:text-[#94a3b8] ${pad}`}><FiClock /> Pending</button>
  }
  if (state === 'received') {
    return <button type="button" disabled={busy} onClick={() => run(() => communityApi.acceptConnection(person.username), 'connected')} data-connect="accept"
      className={`inline-flex items-center gap-1 rounded-full bg-[#0A2F44] font-semibold text-white hover:bg-[#082436] dark:bg-[#66a4c2] dark:text-[#0b1620] ${pad}`}><FiCheck /> Accept</button>
  }
  return <button type="button" disabled={busy} onClick={() => run(() => communityApi.connect(person.username), 'sent')} data-connect="none"
    className={`inline-flex items-center gap-1 rounded-full border border-[#0A2F44] font-semibold text-[#0A2F44] hover:bg-[#f0f7fb] dark:border-[#66a4c2] dark:text-[#66a4c2] dark:hover:bg-[#132b3a] ${pad}`}><FiUserPlus /> Connect</button>
}

export function PersonRow({ person, onChange }) {
  const close = person.closeness ? CLOSENESS[person.closeness] : null
  return (
    <li className="flex items-start gap-3 py-3" data-person={person.username}>
      <PersonLink person={person}><Avatar person={person} size="md" /></PersonLink>
      <div className="min-w-0 flex-1">
        <PersonLink person={person} className="block truncate text-sm font-semibold text-[#0F172A] dark:text-white">{person.display_name}</PersonLink>
        {person.headline && <p className="truncate text-xs text-[#64748b] dark:text-[#94a3b8]">{person.headline}</p>}
        <p className="flex flex-wrap items-center gap-x-1 text-[11px] text-[#94a3b8]">
          {placeLabel(person.city, person.country_code) && <span className="inline-flex items-center gap-0.5"><FiMapPin className="text-[10px]" />{placeLabel(person.city, person.country_code)}</span>}
          {close && <span className={`font-medium ${close.cls}`}>· {close.label}</span>}
        </p>
        <div className="mt-1.5"><ConnectButton person={person} onChange={onChange} /></div>
      </div>
    </li>
  )
}

// City + country (+ state for Nigeria), and optionally the browser's position (rounded to ~10 km).
export function LocationEditor({ value, onChange }) {
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (v) => onChange({ ...value, [k]: v?.target ? v.target.value : v })
  const locate = async () => {
    setBusy(true); setMsg('')
    try {
      const pos = await currentPosition({ fresh: hasPos })   // "Update": ask the device again, not its cached fix
      const same = hasPos && pos.latitude === value.latitude && pos.longitude === value.longitude
      // nearest major city from the server's list (older API, or nothing within 75 km: city left as typed)
      const place = await communityApi.nearestPlace(pos.latitude, pos.longitude).then((r) => r?.place).catch(() => null)
      const fill = place && (place.city !== value.city || place.country_code !== value.country_code)
      onChange({ ...value, ...pos, ...(fill ? { city: place.city, country_code: place.country_code } : {}) })
      const where = coordLabel(pos.latitude, pos.longitude)
      const city = place ? ` Nearest listed city: ${place.city}${place.distance_km >= 15 ? ` (about ${place.distance_km} km away)` : ''}${fill ? ', filled in below' : ''}.` : ' No listed city near it: type your city.'
      setMsg(same && !fill
        ? `Your position is unchanged: ${where} (rounded to about 10 km).${city}`
        : `Position found: ${where} (rounded to about 10 km).${city} Check it, then save.`)
    } catch (e) { setMsg(e.message) }
    setBusy(false)
  }
  const hasPos = value.latitude != null && value.longitude != null
  return (
    <div className="space-y-3" data-location-editor>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569] dark:text-[#94a3b8]">City</span>
          <input value={value.city || ''} onChange={set('city')} maxLength={80} placeholder="e.g. Lagos" aria-label="City"
            className="w-full rounded-lg border border-[#e2e8f0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#0A2F44] focus:outline-none dark:border-[#334155] dark:bg-[#0f172a] dark:text-white" />
        </label>
        <div>
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569] dark:text-[#94a3b8]">Country</span>
          <Dropdown value={value.country_code || ''} onChange={(c) => onChange({ ...value, country_code: c, region: regionsFor(c)?.includes(value.region) ? value.region : '' })} options={COUNTRIES} placeholder="Choose a country" />
        </div>
        {regionsFor(value.country_code) && (
          <div data-location-state>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569] dark:text-[#94a3b8]">{regionLabel(value.country_code)}</span>
            <Dropdown value={value.region || ''} onChange={set('region')} options={regionOptions(value.country_code)} placeholder={`Choose a ${regionLabel(value.country_code).toLowerCase()}`} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" onClick={locate} disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd5e1] px-3 py-1.5 font-medium text-[#0A2F44] hover:bg-[#f0f7fb] dark:border-[#475569] dark:text-[#66a4c2] dark:hover:bg-[#132b3a]">
          <FiNavigation /> {busy ? 'Finding you…' : hasPos ? 'Update my position' : 'Use my current position'}
        </button>
        {hasPos && <button type="button" onClick={() => onChange({ ...value, latitude: null, longitude: null })} className="text-[#64748b] underline">Remove position</button>}
        <span className="text-[#94a3b8]">{hasPos ? 'Distances use your position, kept to about 10 km.' : 'Optional: major cities are placed from their name; a position makes distances more accurate.'}</span>
      </div>
      {msg && <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">{msg}</p>}
    </div>
  )
}
