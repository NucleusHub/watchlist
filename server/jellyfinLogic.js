// Pure parts of the Jellyfin link: matching titles, reading episodes and keeping its API key out of playlists.

const lower = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), v]))

export const normalizeTitle = (s) =>
  String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

export function normalizeUrl(value) {
  let url
  try {
    url = new URL(String(value ?? '').trim())
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
  return (url.origin + url.pathname).replace(/\/+$/, '')
}

export function toLibrary(items) {
  return (items ?? []).map((i) => ({
    id: i.Id,
    type: i.Type === 'Series' ? 'show' : 'movie',
    title: i.Name ?? '',
    originalTitle: i.OriginalTitle ?? '',
    year: i.ProductionYear ?? null,
    tmdbId: Number(lower(i.ProviderIds).tmdb) || null,
    path: i.Path ?? '',
  }))
}

// TMDb id first; the title only counts when one side has no id, so remakes don't mix.
export function findMatch(item, library) {
  const sameType = library.filter((l) => l.type === item.type)
  if (item.tmdbId) {
    const hit = sameType.find((l) => l.tmdbId === item.tmdbId)
    if (hit) return hit
  }
  const title = normalizeTitle(item.title)
  if (!title) return null
  return sameType.find((l) =>
    !(l.tmdbId && item.tmdbId)
    && (normalizeTitle(l.title) === title || normalizeTitle(l.originalTitle) === title)
    && (!l.year || !item.year || Math.abs(l.year - item.year) <= 1)) ?? null
}

const seconds = (ticks) => Math.round((ticks ?? 0) / 1e7)

// Only episodes with a file; specials (season 0) go last.
export function toEpisodes(items) {
  return (items ?? [])
    .filter((e) => e.LocationType !== 'Virtual' && Number.isInteger(e.ParentIndexNumber) && Number.isInteger(e.IndexNumber))
    .map((e) => ({ id: e.Id, season: e.ParentIndexNumber, episode: e.IndexNumber, title: e.Name ?? '', duration: seconds(e.RunTimeTicks) }))
    .sort((a, b) => (a.season || Infinity) - (b.season || Infinity) || a.episode - b.episode)
}

const parts = (p) => String(p ?? '').split(/[\\/]+/).filter(Boolean)

// Jellyfin would list the same files twice if one location sits inside another.
export function pathsOverlap(a, b) {
  const [x, y] = [parts(a), parts(b)].sort((m, n) => m.length - n.length)
  return x.every((seg, i) => seg === y[i])
}

export const HLS_FILE = /^(master\.m3u8|main\.m3u8|hls1\/main\/\d+\.ts)$/
const SEGMENT_PARAMS = ['runtimeTicks', 'actualSegmentLengthTicks']

export function segmentParams(query) {
  const out = new URLSearchParams()
  for (const key of SEGMENT_PARAMS) {
    if (/^\d+$/.test(query?.[key] ?? '')) out.set(key, query[key])
  }
  return out
}

function cleanUri(uri) {
  const [path, query] = uri.split('?')
  const kept = segmentParams(Object.fromEntries(new URLSearchParams(query)))
  return kept.size ? `${path}?${kept}` : path
}

// Jellyfin repeats the API key in every URI; the proxy adds the query back from the signed token.
export function rewritePlaylist(text) {
  return text.split(/\r?\n/).map((line) => {
    if (!line || line.startsWith('#')) return line.replace(/URI="([^"]*)"/g, (_, uri) => `URI="${cleanUri(uri)}"`)
    return cleanUri(line)
  }).join('\n')
}

export function transcodeQuery(transcodingUrl) {
  const query = new URLSearchParams(String(transcodingUrl).split('?')[1] ?? '')
  for (const key of [...query.keys()]) {
    if (['apikey', 'api_key'].includes(key.toLowerCase())) query.delete(key)
  }
  return query.toString()
}

// What every current browser and iOS can play as is; anything else Jellyfin converts to HLS.
export const DEVICE_PROFILE = {
  MaxStreamingBitrate: 40_000_000,
  DirectPlayProfiles: [{ Type: 'Video', Container: 'mp4,m4v', VideoCodec: 'h264', AudioCodec: 'aac,mp3' }],
  TranscodingProfiles: [{
    Type: 'Video', Container: 'ts', Protocol: 'hls', VideoCodec: 'h264', AudioCodec: 'aac',
    Context: 'Streaming', MaxAudioChannels: '2', BreakOnNonKeyFrames: true,
  }],
  CodecProfiles: [{
    Type: 'Video', Codec: 'h264',
    Conditions: [{ Condition: 'LessThanEqual', Property: 'VideoBitDepth', Value: '8', IsRequired: false }],
  }],
  SubtitleProfiles: [],
}
