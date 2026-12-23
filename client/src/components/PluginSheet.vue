<script setup>
// A plugin's page shown over the current one: `target` is '<plugin>/<page>/<arg>'.
import { ref, computed } from 'vue'
import { useI18n } from '@core/useI18n.js'
import { useRegistry } from '@core/useRegistry.js'
import { getItems } from '@/api/watchlist.js'
import { pageOf } from '@/utils/pluginSurfaces.js'
import { useWatchlistHost } from '@/composables/useWatchlistHost.js'
import SheetFrame from '@/ui/SheetFrame.vue'
import EmptyState from '@/ui/EmptyState.vue'

const props = defineProps({ target: { type: String, required: true } })
const [plugin, id, ...rest] = props.target.split('/')

const { t } = useI18n()
const { isPluginEnabled } = useRegistry()
const page = computed(() => (isPluginEnabled(plugin) ? pageOf(plugin, id) : null))

const items = ref([])
const load = async () => { items.value = await getItems().catch(() => items.value) }
load()
const host = useWatchlistHost({ items: () => items.value, changed: load })
</script>

<template>
  <SheetFrame>
    <component :is="page.component" v-if="page" :page="id" :arg="rest.join('/')" :host="host" />
    <EmptyState v-else icon="puzzle" :message="t('watchlist.surface.unavailable')" class="pt-16" />
  </SheetFrame>
</template>
