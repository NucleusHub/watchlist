import { Router } from 'express'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import WatchlistItem from '../models/WatchlistItem.js'
import { requireAuth } from '../middleware/auth.js'
import { loadJwtSecret } from '../core/server/auth.js'
import {
  JellyfinError, addFolder, browse, connect, disconnect, findLocal, loadConfig, openStream, preparePlayback, removeFolder, scan, status,
} from '../jellyfin.js'
import { HLS_FILE, normalizeUrl, rewritePlaylist, segmentParams } from '../jellyfinLogic.js'

const STREAM_TTL = '12h'
const AUDIENCE = 'watchlist-stream'

let secret = null
const streamSecret = async () => (secret ??= await loadJwtSecret(mongoose.connection.db))

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res)
  } catch (err) {
    if (res.headersSent) return res.destroy()
    if (err instanceof JellyfinError) return res.status(err.status).json({ error: err.message, code: err.code })
    res.status(500).json({ error: err.message })
  }
}

// Video players can't send an auth header, so the signed URL is the permission. Mounted before requireAuth.
export const streamRouter = Router()

async function readToken(req, kind) {
  try {
    const claims = jwt.verify(req.params.token, await streamSecret(), { audience: AUDIENCE, algorithms: ['HS256'] })
    return claims.kind === kind ? claims : null
  } catch {
    return null
  }
}

const PASS_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges']

async function forward(req, res, path, query) {
  const abort = new AbortController()
  res.on('close', () => abort.abort())
  let upstream
  try {
    upstream = await openStream(path, query, { method: req.method, range: req.headers.range, signal: abort.signal })
  } catch (err) {
    if (abort.signal.aborted) return
    throw err instanceof JellyfinError ? err : new JellyfinError('unreachable')
  }
  res.status(upstream.status)
  // Without this nginx would spool the whole film to disk.
  res.set('X-Accel-Buffering', 'no').set('Cache-Control', 'private, no-store')
  if (path.endsWith('.m3u8') && upstream.ok) {
    return res.type('application/vnd.apple.mpegurl').send(rewritePlaylist(await upstream.text()))
  }
  for (const name of PASS_HEADERS) {
    const value = upstream.headers.get(name)
    if (value) res.set(name, value)
  }
  if (!upstream.body || req.method === 'HEAD') return res.end()
  // A viewer who seeks or leaves drops the connection; that's not an error.
  await pipeline(Readable.fromWeb(upstream.body), res).catch(() => res.destroy())
}

streamRouter.get('/:token/file', handle(async (req, res) => {
  const claims = await readToken(req, 'file')
  if (!claims) return res.status(401).json({ error: 'Link expired' })
  await forward(req, res, `/Videos/${claims.id}/stream`, new URLSearchParams({ static: 'true', mediaSourceId: claims.source }))
}))

streamRouter.get('/:token/hls/*file', handle(async (req, res) => {
  const claims = await readToken(req, 'hls')
  if (!claims) return res.status(401).json({ error: 'Link expired' })
  const file = req.params.file.join('/')
  if (!HLS_FILE.test(file)) return res.status(404).json({ error: 'Not found' })
  const query = new URLSearchParams(claims.query)
  for (const [key, value] of segmentParams(req.query)) query.set(key, value)
  await forward(req, res, `/Videos/${claims.id}/${file}`, query)
}))

const router = Router()
router.use(requireAuth)

function requireAdmin(req, res, next) {
  if (req.profile?.role !== 'admin') return res.status(403).json({ error: 'Admin required' })
  next()
}

async function ownItem(req) {
  if (!mongoose.isValidObjectId(req.params.id)) return null
  return WatchlistItem.findOne({ _id: req.params.id, profileId: req.profile.profileId }).select('title type year tmdbId').lean()
}

router.get('/items/:id', handle(async (req, res) => {
  const item = await ownItem(req)
  if (!item) return res.status(404).json({ error: 'Not found' })
  const local = await findLocal(item)
  if (!local) return res.json({ available: false })
  res.json({ available: true, episodes: local.episodes?.map(({ id, ...episode }) => episode) ?? null })
}))

router.post('/items/:id/play', handle(async (req, res) => {
  const item = await ownItem(req)
  const local = item && await findLocal(item)
  if (!local) return res.status(404).json({ error: 'Not found' })
  const { season, episode } = req.body ?? {}
  const file = local.episodes ? local.episodes.find((e) => e.season === season && e.episode === episode) : local
  if (!file) return res.status(404).json({ error: 'Not found' })
  const { duration, ...claims } = await preparePlayback(local.config, file.id, req.profile.profileId)
  const token = jwt.sign(claims, await streamSecret(), { audience: AUDIENCE, expiresIn: STREAM_TTL, algorithm: 'HS256' })
  const path = claims.kind === 'file' ? 'file' : 'hls/master.m3u8'
  res.json({ url: `/api/watchlist/stream/${token}/${path}`, kind: claims.kind, duration })
}))

router.use(requireAdmin)

const TYPES = ['movie', 'show']
function folderFrom(source) {
  const path = typeof source?.path === 'string' ? source.path.trim() : ''
  return TYPES.includes(source?.type) && path ? { type: source.type, path } : null
}

router.get('/admin', handle(async (_req, res) => res.json(await status())))

router.put('/admin', handle(async (req, res) => {
  const url = normalizeUrl(req.body?.url)
  if (!url) throw new JellyfinError('bad_url', 400)
  let apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : ''
  if (!apiKey) {
    // A saved key is only ever sent to the server it was saved for.
    const saved = await loadConfig()
    if (saved?.url !== url) throw new JellyfinError('key_required', 400)
    apiKey = saved.apiKey
  }
  if (!/^[\w-]{1,256}$/.test(apiKey)) throw new JellyfinError('bad_key', 400)
  await connect(url, apiKey)
  res.json(await status())
}))

router.delete('/admin', handle(async (_req, res) => {
  await disconnect()
  res.json({ configured: false })
}))

router.get('/browse', handle(async (req, res) => {
  res.json(await browse(typeof req.query.path === 'string' ? req.query.path : ''))
}))

router.post('/folders', handle(async (req, res) => {
  const folder = folderFrom(req.body)
  if (!folder) return res.status(400).json({ error: 'type and path are required' })
  await addFolder(folder.type, folder.path)
  res.status(201).json(await status())
}))

router.delete('/folders', handle(async (req, res) => {
  const folder = folderFrom(req.query)
  if (!folder) return res.status(400).json({ error: 'type and path are required' })
  await removeFolder(folder.type, folder.path)
  res.json(await status())
}))

router.post('/scan', handle(async (_req, res) => {
  await scan()
  res.json(await status())
}))

export default router
