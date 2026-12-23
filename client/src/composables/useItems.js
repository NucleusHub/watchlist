import { ref, watch, onActivated, onMounted } from 'vue'
import { getItems } from '@/api/watchlist.js'
import { itemsVersion } from '@/composables/useItemSheet.js'
import { onProfile, readSaved, save } from '@/utils/saved.js'

// The whole watchlist, one copy for every page: shown at once, refreshed quietly whenever a page opens.
const items = ref([])
const ready = ref(false)
const failed = ref(false)
let ticket = 0
let next = null

onProfile((id) => {
  ticket++
  const known = id ? readSaved('items') : null
  items.value = known ?? []
  ready.value = !!known
  failed.value = false
})

async function load() {
  const mine = ++ticket
  const before = items.value
  try {
    const fresh = await getItems()
    if (mine !== ticket) return
    // Edited here meanwhile, so this answer may be from before the edit.
    if (items.value !== before) return reloadItems()
    items.value = fresh
    ready.value = true
    failed.value = false
  } catch {
    if (mine === ticket) failed.value = true
  }
}

// Several parts of a page asking at once make one request.
export const reloadItems = () => (next ??= Promise.resolve().then(() => { next = null; return load() }))

watch(items, (list) => { if (ready.value) save('items', list) })
watch(itemsVersion, reloadItems)

// failed: the last refresh didn't work; what's shown is the last known list.
export function useItems() {
  onMounted(reloadItems)
  onActivated(reloadItems)
  return { items, ready, failed, reload: reloadItems }
}
