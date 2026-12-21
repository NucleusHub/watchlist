<script setup>
// Admin only: the Jellyfin server and the folders it reads films and shows from.
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from '@core/useI18n.js'
import {
  getStatus, saveServer, removeServer, browseFolders, addFolder, removeFolder, scanLibrary,
} from '@/api/jellyfin.js'
import PageShell from '@/ui/PageShell.vue'
import WlSection from '@/ui/WlSection.vue'
import WlRow from '@/ui/WlRow.vue'

const KNOWN = ['bad_url', 'key_required', 'bad_key', 'unreachable', 'not_jellyfin', 'no_user', 'overlap', 'bad_path']
const SCAN_POLL_MS = 3_000

const { t } = useI18n()
const status = ref(null)
const url = ref('')
const apiKey = ref('')
const problem = ref('')
const busy = ref(false)
const path = ref('')
const listing = ref([])

const online = computed(() => status.value?.configured && !status.value.error)
const reason = (code) => t(`watchlist.local.error.${KNOWN.includes(code) ? code : 'other'}`)
const serverLine = computed(() => {
  const s = status.value
  if (s.error) return reason(s.error)
  return `${s.server.name} · Jellyfin ${s.server.version}`
})

let timer = null
function show(next) {
  status.value = next
  clearTimeout(timer)
  if (next.scanning) timer = setTimeout(() => getStatus().then(show).catch(() => {}), SCAN_POLL_MS)
}

async function run(action) {
  if (busy.value) return false
  busy.value = true
  problem.value = ''
  try {
    show(await action())
    return true
  } catch (err) {
    problem.value = reason(err.response?.data?.code)
    return false
  } finally {
    busy.value = false
  }
}

async function browse(to) {
  path.value = to
  listing.value = await browseFolders(to).catch(() => [])
}

async function connect() {
  if (!(await run(() => saveServer({ url: url.value, apiKey: apiKey.value })))) return
  apiKey.value = ''
  browse('')
}

async function add(type) {
  if (await run(() => addFolder({ type, path: path.value.trim() }))) browse('')
}

onMounted(async () => {
  if (!(await run(getStatus))) return
  url.value = status.value.url ?? ''
  if (online.value) browse('')
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <PageShell :title="t('watchlist.local.title')" back="/settings">
    <p v-if="problem" role="alert" class="mb-5 text-sm text-[var(--wl-danger)]">{{ problem }}</p>

    <WlSection :title="t('watchlist.local.server')" :footer="t('watchlist.local.serverFoot')">
      <WlRow v-if="status?.configured" icon="tv" :tint="status.error ? 'rose' : 'teal'" :title="status.url" :subtitle="serverLine" />
      <form class="flex flex-col gap-3 p-4" @submit.prevent="connect">
        <input v-model="url" type="url" autocomplete="off" spellcheck="false" :aria-label="t('watchlist.local.url')" placeholder="http://192.168.1.10:8096" class="wl-field font-mono" />
        <input v-model="apiKey" type="password" autocomplete="off" :placeholder="t(status?.configured ? 'watchlist.local.keyKeep' : 'watchlist.local.key')" class="wl-field font-mono" />
        <button type="submit" class="wl-btn wl-btn-primary" :disabled="busy || !url.trim() || (!apiKey.trim() && !status?.configured)">{{ t('watchlist.local.connect') }}</button>
      </form>
      <WlRow v-if="status?.configured" button danger :disabled="busy" :title="t('watchlist.local.disconnect')" @click="run(removeServer)" />
    </WlSection>

    <template v-if="online">
      <WlSection
        :title="t('watchlist.local.folders')"
        :footer="status.scanning ? t('watchlist.local.scanning') : t('watchlist.local.found', status.counts)"
      >
        <WlRow v-for="f in status.folders" :key="f.type + f.path" :icon="f.type === 'movie' ? 'film' : 'tv'" :tint="f.type === 'movie' ? 'violet' : 'blue'" :title="f.path" :subtitle="f.library">
          <template #trailing>
            <button v-if="f.managed" type="button" :disabled="busy" class="cursor-pointer text-sm text-[var(--wl-danger)]" @click="run(() => removeFolder(f))">{{ t('watchlist.form.remove') }}</button>
          </template>
        </WlRow>
        <WlRow button :disabled="busy || status.scanning" icon="arrowPath" tint="amber" :title="t('watchlist.local.scan')" @click="run(scanLibrary)" />
      </WlSection>

      <WlSection :title="t('watchlist.local.addFolder')" :footer="t('watchlist.local.addFolderFoot')">
        <form class="flex flex-col gap-3 p-4" @submit.prevent="browse(path.trim())">
          <input v-model="path" type="text" spellcheck="false" :aria-label="t('watchlist.local.addFolder')" placeholder="/media/MCU Shows" class="wl-field font-mono" />
          <div class="flex gap-2">
            <button type="button" class="wl-btn wl-btn-secondary flex-1" :disabled="busy || !path.trim()" @click="add('show')">{{ t('watchlist.local.addShows') }}</button>
            <button type="button" class="wl-btn wl-btn-secondary flex-1" :disabled="busy || !path.trim()" @click="add('movie')">{{ t('watchlist.local.addMovies') }}</button>
          </div>
        </form>
        <div class="max-h-72 overflow-y-auto">
          <WlRow v-for="d in listing" :key="d.path" button icon="folder" tint="slate" :title="d.name" chevron @click="browse(d.path)" />
        </div>
      </WlSection>

      <WlSection v-if="!status.scanning && status.unmatched.length" :title="t('watchlist.local.unmatched')" :footer="t('watchlist.local.unmatchedFoot')">
        <WlRow v-for="u in status.unmatched" :key="u.path" :title="u.title" :subtitle="u.path" />
      </WlSection>
    </template>
  </PageShell>
</template>
