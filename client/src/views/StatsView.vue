<script setup>
import { useI18n } from '@core/useI18n.js'
import { useItems } from '@/composables/useItems.js'
import WatchlistStats from '@/components/WatchlistStats.vue'
import PageShell from '@/ui/PageShell.vue'

const { t } = useI18n()
const { items, ready, failed } = useItems()
</script>

<template>
  <PageShell :title="t('watchlist.header.statistics')">
    <WatchlistStats v-if="ready || failed" :items="items" />
  </PageShell>
</template>
