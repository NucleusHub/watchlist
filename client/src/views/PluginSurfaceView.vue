<script setup>
import { ref, computed, watch, onActivated } from 'vue'
import { itemsVersion } from '@/composables/useItemSheet.js'
import { useI18n } from '@core/useI18n.js'
import { useRegistry } from '@core/useRegistry.js'
import { getItems } from '@/api/watchlist.js'
import { surfaceByPath } from '@/utils/pluginSurfaces.js'
import { useOpenSettings } from '@/composables/useOpenSettings.js'
import { useWatchlistHost } from '@/composables/useWatchlistHost.js'
import HomeShell from '@/ui/HomeShell.vue'
import EmptyState from '@/ui/EmptyState.vue'

// Kept alive while another page shows, so it can't read the current route.
const props = defineProps({ surface: { type: String, required: true } })

const { t } = useI18n()
const { isPluginEnabled } = useRegistry()
const { placementOf } = useOpenSettings()

const items = ref([])
const loading = ref(true)

const plugin = computed(() => surfaceByPath(props.surface))
const available = computed(
  () => !!plugin.value && isPluginEnabled(plugin.value.pluginId) && placementOf(plugin.value) === 'tab'
)

async function load() {
  try {
    items.value = await getItems()
  } catch {
    // Keeps what's already shown.
  } finally {
    loading.value = false
  }
}

const host = useWatchlistHost({ items: () => items.value, changed: load })

onActivated(load)
watch(itemsVersion, load)
</script>

<template>
  <HomeShell :items="items">
    <div class="max-w-4xl mx-auto">
      <div v-if="loading" class="text-center py-16 text-[var(--wl-text-2)]">{{ t('watchlist.state.loading') }}</div>
      <EmptyState v-else-if="!available" icon="puzzle" :message="t('watchlist.surface.unavailable')">
        <RouterLink to="/" class="wl-btn wl-btn-secondary mt-2">{{ t('watchlist.header.backToList') }}</RouterLink>
      </EmptyState>
      <component :is="plugin.component" v-else :items="items" :host="host" placement="tab" @changed="load" />
    </div>
  </HomeShell>
</template>
