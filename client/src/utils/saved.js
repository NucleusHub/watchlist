import { watch } from 'vue'
import { useAuth } from '@core/auth/useAuth.js'

// Lists as they were last seen, kept in the browser so a page shows them at once and refreshes behind.
// Only the signed-in profile's; signing out or switching removes them.
const PREFIX = 'watchlist-saved:'
const { profile } = useAuth()
const mine = () => `${PREFIX}${profile.value?._id}:`

function clearOthers() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX) && !key.startsWith(mine())) localStorage.removeItem(key)
  } catch {}
}

export function readSaved(name) {
  if (!profile.value?._id) return null
  try { return JSON.parse(localStorage.getItem(mine() + name)) } catch { return null }
}

export function save(name, data) {
  if (!profile.value?._id) return
  // Too big or blocked: it just loads next time.
  try { localStorage.setItem(mine() + name, JSON.stringify(data)) } catch { try { localStorage.removeItem(mine() + name) } catch {} }
}

// Runs now and whenever someone else signs in, so what's in memory follows the profile too.
export function onProfile(fn) {
  watch(() => profile.value?._id ?? null, (id, before) => {
    if (id || before) clearOthers()
    fn(id)
  }, { immediate: true, flush: 'sync' })
}
