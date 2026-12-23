import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import mongoose from 'mongoose'
import multer from 'multer'
import path from 'path'
import { fileURLToPath } from 'url'
import watchlistRoutes from './routes/watchlist.js'
import collectionsRoutes from './routes/collections.js'
import newsRoutes from './routes/news.js'
import { loadPluginRoutes } from './pluginHost.js'
import WatchlistItem from './models/WatchlistItem.js'
import { republishOnWrite, startCrossApp } from './crossApp.js'
import { appDataRouter } from './core/server/appData.js'
import { requireAppEnabled } from './core/server/appAccess.js'
import { requireAuth } from './middleware/auth.js'
import { imageExtension } from './input.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const uploadsDir = path.resolve(__dirname, 'uploads')

const app = express()
const PORT = process.env.PORT || 3000

app.use(cors({ origin: true, credentials: true }))
app.use(cookieParser())
app.use(appDataRouter({ appId: 'watchlist' }))
// iOS inlines custom posters as data URLs, which outgrow the 100 KB default.
app.use(express.json({ limit: '1mb' }))
// Sandboxed so that no uploaded file, old ones included, can run script on this origin.
app.use('/uploads', express.static(uploadsDir, {
  setHeaders: (res) => res.set({ 'Content-Security-Policy': 'sandbox', 'X-Content-Type-Options': 'nosniff' }),
}))

const storage = multer.diskStorage({
  destination: uploadsDir,
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${imageExtension(file.mimetype)}`)
  },
})

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (imageExtension(file.mimetype)) cb(null, true)
    else cb(Object.assign(new Error('Only image files are allowed'), { status: 400 }))
  },
})

app.post('/api/upload', requireAppEnabled('watchlist'), requireAuth, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' })
  res.json({ url: `/uploads/${req.file.filename}` })
})

app.use('/api/upload', (err, _req, res, _next) => {
  const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : err.status || 500
  res.status(status).json({ error: err.message })
})

app.get('/api/watchlist/health', (_, res) => res.json({ ok: true }))
app.use('/api/watchlist', requireAppEnabled('watchlist'))
app.use('/api/watchlist/collections', collectionsRoutes)
app.use('/api/watchlist/news', newsRoutes)
const pluginRoutes = express.Router()
app.use('/api/watchlist/x', pluginRoutes)
app.use('/api/watchlist', republishOnWrite)
app.use('/api/watchlist', watchlistRoutes)

async function backfillDateAdded() {
  const items = await WatchlistItem.find({ dateAdded: { $exists: false } }).sort({ createdAt: 1, _id: 1 })
  if (!items.length) return
  const now = Date.now()
  for (let i = 0; i < items.length; i++) {
    await WatchlistItem.findByIdAndUpdate(items[i]._id, {
      dateAdded: new Date(now - (items.length - 1 - i) * 60_000),
    })
  }
  console.log(`Backfilled dateAdded for ${items.length} items`)
}

mongoose
  .connect(process.env.MONGODB_URI)
  .then(async () => {
    console.log('Connected to MongoDB')
    await backfillDateAdded()
    await startCrossApp().catch((err) => console.error('Cross-app start failed:', err))
    await loadPluginRoutes(pluginRoutes)
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`))
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err)
    process.exit(1)
  })
