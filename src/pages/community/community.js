// Community helpers shared by the pages (non-component exports).
import { useCallback, useEffect, useState } from 'react'
import { FiHelpCircle, FiMessageSquare, FiLayers, FiThumbsUp, FiAward, FiZap, FiHeart } from 'react-icons/fi'
import { communityApi } from '../../services/accountsApi'

export const KIND = {
  update: { label: 'Post', icon: FiMessageSquare, cls: 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-500/40 dark:bg-slate-500/10 dark:text-slate-300' },
  question: { label: 'Question', icon: FiHelpCircle, cls: 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-500/40 dark:bg-blue-500/10 dark:text-blue-300' },
  discussion: { label: 'Discussion', icon: FiMessageSquare, cls: 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-500/40 dark:bg-slate-500/10 dark:text-slate-300' },
  design: { label: 'Shared design', icon: FiLayers, cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300' },
}

export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

// The viewer's community status (moderator, suspended, open reports).
export function useCommunityMe() {
  const [me, setMe] = useState(null)
  const load = useCallback(() => {
    communityApi.me().then(setMe).catch(() => setMe(null))
  }, [])
  useEffect(() => { load() }, [load])
  return [me, load]
}

export const REPORT_REASONS = [
  { value: 'spam', label: 'Spam or advertising' },
  { value: 'abuse', label: 'Abusive or harassing' },
  { value: 'unsafe', label: 'Dangerous engineering advice' },
  { value: 'off_topic', label: 'Off topic' },
  { value: 'private', label: 'Shares private or confidential data' },
  { value: 'other', label: 'Other' },
]

export const STATUS_CLS = {
  PASS: 'text-emerald-600 dark:text-emerald-400',
  FAIL: 'text-red-600 dark:text-red-400',
}

// Reactions to a post (API PostVote.REACTIONS) and the feed's card style
export const REACTIONS = [
  { key: 'like', label: 'Like', icon: FiThumbsUp, cls: 'text-[#0562c7] dark:text-[#66a4c2]' },
  { key: 'celebrate', label: 'Celebrate', icon: FiAward, cls: 'text-emerald-600 dark:text-emerald-400' },
  { key: 'insightful', label: 'Insightful', icon: FiZap, cls: 'text-amber-600 dark:text-amber-400' },
  { key: 'support', label: 'Support', icon: FiHeart, cls: 'text-rose-600 dark:text-rose-400' },
]

export const CARD = 'rounded-xl border border-[#e2e8f0] bg-white shadow-sm dark:border-[#334155] dark:bg-[#1f2937]'
