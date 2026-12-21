import JellyfinConfig from './models/JellyfinConfig.js'
import { DEVICE_PROFILE, findMatch, pathsOverlap, toEpisodes, toLibrary, transcodeQuery } from './jellyfinLogic.js'

const TIMEOUT_MS = 10_000
const LIBRARY_TTL_MS = 60_000
const MANAGED = { movie: 'Watchlist Movies', show: 'Watchlist Shows' }
const COLLECTION = { movie: 'movies', show: 'tvshows' }

export class JellyfinError extends Error {
  constructor(code, status = 502) {
    super(`Jellyfin: ${code}`)
    this.code = code
    this.status = status
  }
}

const authHeader = (config, deviceId = 'watchlist') =>
  `MediaBrowser Client="Watchlist", Device="Watchlist", DeviceId="${deviceId}", Version="1", Token="${config.apiKey}"`

export const loadConfig = () => JellyfinConfig.findById('jellyfin').lean()

async function requireConfig() {
  const config = await loadConfig()
  if (!config) throw new JellyfinError('not_configured', 404)
  return config
}

async function call(config, path, { method = 'GET', query, body, deviceId } = {}) {
  const qs = query ? `?${new URLSearchParams(query)}` : ''
  let res
  try {
    res = await fetch(`${config.url}${path}${qs}`, {
      method,
      headers: { Authorization: authHeader(config, deviceId), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new JellyfinError('unreachable')
  }
  if (res.status === 401 || res.status === 403) throw new JellyfinError('bad_key')
  if (!res.ok) throw new JellyfinError(res.status === 404 ? 'not_found' : 'refused')
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    throw new JellyfinError('not_jellyfin')
  }
}

export async function connect(url, apiKey) {
  const config = { url, apiKey }
  const info = await call(config, '/System/Info').catch((err) => {
    throw err.code === 'not_found' ? new JellyfinError('not_jellyfin') : err
  })
  if (!info?.Version) throw new JellyfinError('not_jellyfin')
  // Playback calls need a user; an administrator sees every library.
  const users = await call(config, '/Users')
  const user = users?.find((u) => u.Policy?.IsAdministrator && !u.Policy?.IsDisabled)
  if (!user) throw new JellyfinError('no_user')
  await JellyfinConfig.findByIdAndUpdate('jellyfin', { url, apiKey, userId: user.Id }, { upsert: true, runValidators: true })
  forgetLibrary()
}

export async function disconnect() {
  await JellyfinConfig.deleteOne({ _id: 'jellyfin' })
  forgetLibrary()
}

let cache = null
export const forgetLibrary = () => { cache = null }

function library(config) {
  if (cache && Date.now() - cache.at < LIBRARY_TTL_MS) return cache.items
  const items = call(config, '/Items', {
    query: { userId: config.userId, recursive: true, includeItemTypes: 'Series,Movie', fields: 'ProviderIds,Path,OriginalTitle' },
  }).then((r) => toLibrary(r?.Items))
  cache = { at: Date.now(), items }
  // A failed load must not be served for the next minute.
  items.catch(() => { if (cache?.items === items) cache = null })
  return items
}

async function virtualFolders(config) {
  const all = (await call(config, '/Library/VirtualFolders')) ?? []
  return all.filter((f) => Object.values(COLLECTION).includes(f.CollectionType)).map((f) => ({
    name: f.Name,
    type: f.CollectionType === 'movies' ? 'movie' : 'show',
    managed: Object.values(MANAGED).includes(f.Name),
    paths: f.Locations ?? [],
  }))
}

const isScanning = async (config) =>
  !!(await call(config, '/ScheduledTasks'))?.some((t) => t.Key === 'RefreshLibrary' && t.State !== 'Idle')

export async function status() {
  const config = await loadConfig()
  if (!config) return { configured: false }
  try {
    const [info, folders, scanning, items] = await Promise.all([
      call(config, '/System/Info'), virtualFolders(config), isScanning(config), library(config),
    ])
    if (scanning) forgetLibrary()
    return {
      configured: true,
      url: config.url,
      server: { name: info.ServerName, version: info.Version },
      folders: folders.flatMap((f) => f.paths.map((path) => ({ path, type: f.type, library: f.name, managed: f.managed }))),
      scanning,
      counts: { movies: items.filter((i) => i.type === 'movie').length, shows: items.filter((i) => i.type === 'show').length },
      unmatched: items.filter((i) => !i.tmdbId).map(({ title, type, path }) => ({ title, type, path })),
    }
  } catch (err) {
    if (!(err instanceof JellyfinError)) throw err
    return { configured: true, url: config.url, error: err.code }
  }
}

export async function browse(path) {
  const config = await requireConfig()
  const rows = path
    ? await call(config, '/Environment/DirectoryContents', { query: { path, includeDirectories: true } })
    : await call(config, '/Environment/Drives')
  return (rows ?? []).map((r) => ({ name: r.Name, path: r.Path }))
}

export async function scan(config) {
  config ??= await requireConfig()
  await call(config, '/Library/Refresh', { method: 'POST' })
  forgetLibrary()
}

export async function addFolder(type, path) {
  const config = await requireConfig()
  const folders = await virtualFolders(config)
  if (folders.some((f) => f.paths.some((p) => pathsOverlap(p, path)))) throw new JellyfinError('overlap', 409)
  const name = MANAGED[type]
  const added = folders.some((f) => f.name === name)
    ? call(config, '/Library/VirtualFolders/Paths', {
        method: 'POST', query: { refreshLibrary: false }, body: { Name: name, PathInfo: { Path: path } },
      })
    : call(config, '/Library/VirtualFolders', {
        method: 'POST',
        query: { name, collectionType: COLLECTION[type], refreshLibrary: false },
        body: { LibraryOptions: { EnableRealtimeMonitor: true, PathInfos: [{ Path: path }] } },
      })
  // Jellyfin refuses a folder it can't see.
  await added.catch((err) => {
    throw ['refused', 'not_found'].includes(err.code) ? new JellyfinError('bad_path', 400) : err
  })
  await scan(config)
}

// Libraries the admin made in Jellyfin itself are never touched.
export async function removeFolder(type, path) {
  const config = await requireConfig()
  const own = (await virtualFolders(config)).find((f) => f.name === MANAGED[type])
  if (!own?.paths.includes(path)) throw new JellyfinError('not_found', 404)
  await call(config, '/Library/VirtualFolders/Paths', { method: 'DELETE', query: { name: own.name, path, refreshLibrary: false } })
  await scan(config)
}

// The local copy of a watchlist item, or null; a show without episode files doesn't count.
export async function findLocal(item) {
  const config = await loadConfig()
  if (!config) return null
  const match = findMatch(item, await library(config))
  if (!match) return null
  if (match.type === 'movie') return { config, id: match.id, episodes: null }
  const res = await call(config, `/Shows/${match.id}/Episodes`, { query: { userId: config.userId } })
  const episodes = toEpisodes(res?.Items)
  return episodes.length ? { config, id: match.id, episodes } : null
}

// How to stream one file: as is when the device can play it, otherwise converted to HLS.
export async function preparePlayback(config, id, profileId) {
  const deviceId = `watchlist-${profileId}`
  const info = await call(config, `/Items/${id}/PlaybackInfo`, {
    method: 'POST', query: { userId: config.userId }, body: { DeviceProfile: DEVICE_PROFILE }, deviceId,
  })
  const source = info?.MediaSources?.[0]
  if (!source) throw new JellyfinError('not_playable')
  const base = { id, source: source.Id, duration: Math.round((source.RunTimeTicks ?? 0) / 1e7) }
  if (source.SupportsDirectPlay) return { ...base, kind: 'file' }
  if (!source.TranscodingUrl) throw new JellyfinError('not_playable')
  return { ...base, kind: 'hls', query: transcodeQuery(source.TranscodingUrl) }
}

// No timeout here: a film streams for as long as it's watched.
export async function openStream(path, query, { method, range, signal }) {
  const config = await requireConfig()
  return fetch(`${config.url}${path}?${query}`, {
    method,
    headers: { Authorization: authHeader(config), ...(range ? { Range: range } : {}) },
    signal,
  })
}
