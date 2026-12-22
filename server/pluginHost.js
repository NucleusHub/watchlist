import { readdirSync, readFileSync } from 'fs'
import { fileURLToPath, pathToFileURL } from 'url'
import { join } from 'path'

const PLUGINS_DIR = process.env.PLUGINS_DIR || fileURLToPath(new URL('./plugins', import.meta.url))

function watchlistPlugins() {
  let names
  try {
    names = readdirSync(PLUGINS_DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {
    return []
  }
  return names.flatMap((name) => {
    try {
      const manifest = JSON.parse(readFileSync(join(PLUGINS_DIR, name, 'nucleus.plugin.json'), 'utf8'))
      return [manifest.target].flat().includes('watchlist') ? [[name, manifest]] : []
    } catch {
      return []
    }
  })
}

// Mounts each file in a plugin's `extensions.watchlistRoutes` at /api/watchlist/x/<plugin>. A broken plugin is skipped.
export async function loadPluginRoutes(router) {
  for (const [name, manifest] of watchlistPlugins()) {
    const files = manifest.extensions?.watchlistRoutes
    if (!Array.isArray(files)) continue
    for (const file of files) {
      try {
        const { default: routes } = await import(pathToFileURL(join(PLUGINS_DIR, name, file)).href)
        if (typeof routes !== 'function') throw new Error('no default-exported router')
        router.use(`/${name}`, routes)
        console.log(`[watchlist] plugin "${name}" mounted at /api/watchlist/x/${name}`)
      } catch (err) {
        console.error(`[watchlist] plugin "${name}" failed to load ${file}, skipped:`, err)
      }
    }
  }
}
