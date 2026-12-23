<script setup>
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'
import ItemSheet from '@/components/ItemSheet.vue'
import TitlePreviewSheet from '@/components/TitlePreviewSheet.vue'
import PluginSheet from '@/components/PluginSheet.vue'
import AuthGuard from '@core/auth/AuthGuard.vue'
import TrailerModal from '@/components/TrailerModal.vue'
import TourModal from '@/components/TourModal.vue'
import { playing } from '@/composables/useTrailerPlayer.js'
import { useRegistry } from '@core/useRegistry.js'
import { overlays } from '@/utils/pluginSurfaces.js'
import { loadAccent } from '@/utils/accent.js'
import { applyAccent } from '@/utils/applyAccent.js'

const TABS = ['WatchlistView', 'CollectionsView', 'PluginSurfaceView']
const route = useRoute()
const { isPluginEnabled } = useRegistry()
onMounted(() => applyAccent(loadAccent()))
</script>

<template>
  <AuthGuard>
    <!-- Tabs stay alive, so coming back finds them loaded and scrolled where they were. -->
    <RouterView v-slot="{ Component, route: shown }">
      <KeepAlive :include="TABS">
        <component :is="Component" :key="shown.name === 'plugin-surface' ? shown.path : undefined" />
      </KeepAlive>
    </RouterView>
    <ItemSheet v-if="route.query.item" :id="String(route.query.item)" :key="String(route.query.item)" />
    <TitlePreviewSheet v-else-if="route.query.preview" :id="String(route.query.preview)" :key="String(route.query.preview)" />
    <PluginSheet v-else-if="route.query.sheet" :target="String(route.query.sheet)" :key="String(route.query.sheet)" />
    <TrailerModal :video="playing" @close="playing = null" />
    <template v-for="o in overlays" :key="o.pluginId">
      <component :is="o.component" v-if="isPluginEnabled(o.pluginId)" />
    </template>
    <TourModal />
  </AuthGuard>
</template>
