<script setup>
// The sheet a title opens in, over the page it was opened from. Escape, the backdrop and × close it.
import { onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { pushModal, dropModal, isTopModal } from '@core/modalStack.js'
import { useI18n } from '@core/useI18n.js'
import { closeSheet } from '@/composables/useItemSheet.js'
import GlassCircleButton from '@/ui/GlassCircleButton.vue'

defineProps({ poster: { type: String, default: '' } })

const { t } = useI18n()
const router = useRouter()
const close = () => closeSheet(router)
const me = Symbol('sheet')
const onKey = (e) => {
  // The player is a plugin's and handles its own Escape.
  if (e.key === 'Escape' && isTopModal(me) && !document.querySelector('.wl-player')) close()
}
onMounted(() => {
  pushModal(me)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  dropModal(me)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-6">
    <div class="sheet-backdrop absolute inset-0 bg-black/45 backdrop-blur-md" @click="close" />
    <div
      role="dialog"
      aria-modal="true"
      class="sheet-panel wl-card relative w-full sm:max-w-[760px] h-[94vh] sm:h-auto sm:max-h-[90vh] overflow-y-auto overscroll-contain no-scrollbar rounded-t-[32px] sm:rounded-[32px] bg-[color-mix(in_oklab,var(--wl-base)_86%,transparent)] backdrop-blur-[40px] border-[0.5px] border-[var(--wl-glass-edge)] shadow-[0_30px_80px_-20px_rgb(0_0_0/0.6)]"
    >
      <div v-if="poster" class="absolute inset-x-0 top-0 h-[420px] overflow-hidden pointer-events-none" aria-hidden="true">
        <img :src="poster" alt="" class="w-full h-full object-cover scale-125 blur-3xl opacity-45 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      </div>

      <div class="sticky top-0 z-10 flex items-center gap-2 px-4 pt-4 pb-2">
        <GlassCircleButton icon="close" :title="t('watchlist.detail.close')" @click="close" />
        <div class="flex-1" />
        <slot name="actions" />
      </div>

      <div class="relative px-5 sm:px-8 pb-8">
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.sheet-panel { animation: sheet-in 0.42s var(--nuc-ease) both; }
.sheet-backdrop { animation: nuc-fade 0.25s ease both; }
@keyframes sheet-in {
  from { opacity: 0; transform: translateY(40px) scale(0.98); }
  to { opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: reduce) { .sheet-panel { animation: none; } }
</style>
