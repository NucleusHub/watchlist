import { deriveStatus, showTotals } from './progress.js'

// Saved time for a local file is kept under this app's own link, so other clients can still open it.
export function localPlayUrl(origin, itemId, ep) {
  return `${origin}/watchlist/?item=${itemId}&play=${ep ? `s${ep.season}e${ep.episode}` : 'movie'}`
}

// { season, episode } for an episode, {} for a movie, null for anything else.
export function parsePlay(value) {
  if (value === 'movie') return {}
  const m = /^s(\d+)e(\d+)$/.exec(value ?? '')
  return m ? { season: Number(m[1]), episode: Number(m[2]) } : null
}

export function parseLocalUrl(url) {
  try {
    const u = new URL(url)
    return u.pathname === '/watchlist/' && u.searchParams.has('item') ? parsePlay(u.searchParams.get('play')) : null
  } catch {
    return null
  }
}

export const sameEpisode = (a, b) => a?.season === b?.season && a?.episode === b?.episode

// Where playing a show picks up: the saved episode, else the first unwatched one, else the start.
export function episodeToPlay(item, episodes) {
  if (!episodes?.length) return null
  const saved = parseLocalUrl(item.playback?.url)
  const resumed = saved && episodes.find((e) => sameEpisode(e, saved))
  if (resumed) return resumed
  const watched = (n) => item.seasonProgress?.find((s) => s.seasonNumber === n)?.watched || 0
  return episodes.find((e) => e.season > 0 && e.episode > watched(e.season)) ?? episodes[0]
}

export function episodeAfter(ep, episodes) {
  const i = episodes?.findIndex((e) => sameEpisode(e, ep)) ?? -1
  return i === -1 ? null : episodes[i + 1] ?? null
}

// Seconds to resume from when the saved time belongs to this file; the last moments start over.
export function resumeAt(item, ep) {
  const p = item.playback
  const saved = parseLocalUrl(p?.url)
  if (!saved || !sameEpisode(saved, ep ?? {})) return 0
  return p.position < p.duration * 0.95 ? p.position : 0
}

export function episodeWatchedPatch(item, ep) {
  const patch = { playback: null, lastPage: null }
  const season = item.seasonProgress?.find((s) => s.seasonNumber === ep.season)
  if (!season) return patch
  patch.seasonProgress = item.seasonProgress.map((s) =>
    s === season ? { ...s, watched: Math.max(s.watched || 0, Math.min(ep.episode, s.episodeCount || ep.episode)) } : s)
  const { totalEp, watchedEp } = showTotals(patch)
  patch.status = deriveStatus(watchedEp, totalEp)
  return patch
}
