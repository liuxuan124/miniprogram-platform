<template>
  <div class="wch-style">
    <!--
      样式页签专属项只有「卡片圆角」—— 上下留白走下方通用「布局与间距」
      （margin_* 对全组件生效，不在此重复出控件，避免双入口双真源）。
      🔴 值存 props.card_radius（stylePanelMap 只接 props 通道，
         渲染器画布与端上均从 props 读，两端同一真源）。
    -->
    <StyleFoldGroup v-model:open="open" title="卡片外观" :summary="summary">
      <div class="wch-fld">
        <span class="wch-fld__lab">卡片圆角</span>
        <NumSliderRow
          :model-value="radius"
          :min="0"
          :max="24"
          :fallback="12"
          unit="px"
          aria-label="卡片圆角"
          @update:model-value="(v) => emit('update', { card_radius: v })"
        />
        <FieldHint text="作用于视频卡与主页卡；画布与真机取同一值。" />
      </div>
    </StyleFoldGroup>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import NumSliderRow from './NumSliderRow.vue'
import FieldHint from '../FieldHint.vue'
import StyleFoldGroup from '../StyleFoldGroup.vue'
import { normalizeWeChatChannelProps } from '../wechatChannel/wechatChannelSchema'

const props = defineProps<{ props: Record<string, any> }>()
const emit = defineEmits<{ update: [value: Record<string, any>] }>()

const open = ref(true)
const cfg = computed(() => normalizeWeChatChannelProps(props.props))
const radius = computed(() => cfg.value.card_radius)
const summary = computed(() => `圆角 ${radius.value}px`)
</script>

<style lang="scss" scoped>
.wch-fld {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;

  &__lab {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>
