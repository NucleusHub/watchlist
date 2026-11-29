<script setup>
import { ref, watch } from 'vue'
import TemplateModal from '@core/TemplateModal.vue'
import CollectionSelect from '@/components/CollectionSelect.vue'
import { useI18n } from '@core/useI18n.js'
import { useCollections } from '@/composables/useCollections.js'
import { updateOptimistic } from '@/api/watchlist.js'

const { t } = useI18n()
const { applyMembership } = useCollections()

const props = defineProps({
  show: { type: Boolean, default: false },
  item: { type: Object, default: null },
})
const emit = defineEmits(['close', 'updated'])

const selected = ref([])

watch(
  () => props.show,
  (val) => {
    if (!val) return
    selected.value = [...(props.item?.collectionIds || []).map(String)]
  },
  { immediate: true }
)

async function save() {
  if (!props.item) return
  const prev = props.item.collectionIds || []
  const next = [...selected.value]
  applyMembership(prev, next)
  emit('close')
  try {
    await updateOptimistic(props.item, { collectionIds: next }, (item) => emit('updated', item))
  } catch (e) {
    applyMembership(next, prev)
    throw e
  }
}
</script>

<template>
  <TemplateModal
    :show="show"
    header
    footer
    size="md"
    fixed-height="h-[70vh]"
    :title="t('watchlist.collections.manageTitle')"
    :description="item?.title || ''"
    :confirm-label="t('watchlist.collections.save')"
    body-class="px-5 sm:px-6 py-3"
    @cancel="$emit('close')"
    @confirm="save"
  >
    <CollectionSelect v-model="selected" list-class="max-h-[50vh] overflow-y-auto" />
  </TemplateModal>
</template>
