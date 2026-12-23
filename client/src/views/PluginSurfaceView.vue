<script setup>
import { computed } from 'vue'
import { useI18n } from '@core/useI18n.js'
import { useRegistry } from '@core/useRegistry.js'
import { useItems } from '@/composables/useItems.js'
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

const { items, ready, failed, reload } = useItems()

const plugin = computed(() => surfaceByPath(props.surface))
const available = computed(
  () => !!plugin.value && isPluginEnabled(plugin.value.pluginId) && placementOf(plugin.value) === 'tab'
)

const host = useWatchlistHost({ items: () => items.value, changed: reload })
</script>

<template>
  <HomeShell>
    <div class="max-w-4xl mx-auto">
      <div v-if="!ready && !failed" class="text-center py-16 text-[var(--wl-text-2)]">{{ t('watchlist.state.loading') }}</div>
      <EmptyState v-else-if="!available" icon="puzzle" :message="t('watchlist.surface.unavailable')">
        <RouterLink to="/" class="wl-btn wl-btn-secondary mt-2">{{ t('watchlist.header.backToList') }}</RouterLink>
      </EmptyState>
      <component :is="plugin.component" v-else :items="items" :host="host" placement="tab" @changed="reload" />
    </div>
  </HomeShell>
</template>
