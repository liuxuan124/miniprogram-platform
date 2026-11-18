<template>
  <div class="render-divider" :style="dividerSpacing">
    <hr :style="lineStyle" />
  </div>
</template>

<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'
import type { ComponentInstance } from '@/types/page'

const props = defineProps<{
  component: ComponentInstance
  previewMode?: boolean
}>()

const dividerSpacing = computed<CSSProperties>(() => ({
  padding: `${Number(props.component.props?.margin ?? 16)}px 0`,
}))

const lineStyle = computed<CSSProperties>(() => {
  const thicknessRaw = Number(props.component.props?.thickness ?? 1)
  const thickness = Number.isFinite(thicknessRaw) && thicknessRaw > 0 ? thicknessRaw : 1
  return {
    borderTopStyle: (props.component.props?.style || props.component.props?.style_type || 'solid') as CSSProperties['borderTopStyle'],
    borderTopWidth: `${thickness}px`,
    borderTopColor: props.component.props?.color || '#e5e5e5',
  }
})

defineEmits<{
  'preview-action': [payload: { tab: string; message: string; detailType?: string; detailTitle?: string; detailDesc?: string }]
}>()
</script>

<style lang="scss" scoped>
.render-divider {
  hr {
    border: none;
    border-top-width: 1px;
    border-top-color: #e5e5e5;
  }
}
</style>
