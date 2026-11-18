<template>
  <aside class="card tpl-preview-panel">
    <div class="tpl-preview-head">
      <h2 class="h2" style="font-size: 17px">{{ title }}</h2>
      <button type="button" class="btn sm" aria-label="关闭预览" @click="$emit('close')">关闭</button>
    </div>
    <div class="tpl-preview-actions">
      <button v-if="showApply" type="button" class="btn sm primary" @click="$emit('apply')">应用这套</button>
      <button v-if="showQr" type="button" class="btn sm" @click="$emit('qr')">
        <MiniIcon name="qr" :size="14" />
        扫码
      </button>
    </div>
    <!-- 🔴 失败态：面板保持打开，明确原因 + 重试（原来是空白或直接关闭） -->
    <div v-if="error" class="tpl-pv-error">
      <MiniIcon name="warn" :size="22" />
      <div class="tpl-pv-error__t">预览加载失败</div>
      <div class="tpl-pv-error__d">{{ error }}</div>
      <button type="button" class="tpl-pv-error__btn" @click="$emit('retry')">重试</button>
    </div>

    <!-- 加载态：不能留空白 -->
    <div v-else-if="loading && !previewSrc" class="tpl-pv-error">
      <div class="tpl-pv-error__t">正在准备预览…</div>
      <div class="tpl-pv-error__d">正在生成临时预览内容，不会创建正式页面</div>
    </div>

    <div v-else v-loading="loading" class="tpl-preview-phone-wrap">
      <!-- 🔴 有骨架 → 可交互手机壳（底部 tab 可点击切页） -->
      <TemplatePhonePreview v-if="usePhone" :item="item" :title="title" />
      <!-- 取不到骨架 → 退回原来的静态图预览 -->
      <DevicePreview
        v-else-if="previewSrc"
        frame-only
        :preview-url="previewSrc"
        :iframe-key="'tpl-preview'"
      />
      <div v-else class="gen-empty" style="min-height: 200px">暂无预览</div>
    </div>
    <!-- 兜底：所有来源都没有内容时也不留空白 -->
    <div
      v-if="!error && !loading && !previewSrc && !usePhone"
      class="tpl-pv-error"
    >
      <div class="tpl-pv-error__t">没有可显示的预览内容</div>
      <div class="tpl-pv-error__d">该模板缺少 dslContent 或封面图，请检查模板数据</div>
      <button type="button" class="tpl-pv-error__btn" @click="$emit('retry')">重新加载</button>
    </div>

    <p v-if="usePhone && skeleton.length > 1" class="tpl-preview-tip">
      共 {{ skeleton.length }} 个页面，点底部标签可切换查看
    </p>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import DevicePreview from '@/components/mini/DevicePreview.vue'
import TemplatePhonePreview from '@/components/mini/TemplatePhonePreview.vue'
import { extractTemplateSkeleton } from '@/utils/template-thumb'
import MiniIcon from '@/components/mini/MiniIcon.vue'

const props = withDefaults(
  defineProps<{
    title: string
    previewSrc: string
    loading?: boolean
    showApply?: boolean
    showQr?: boolean
    /**
     * 🔴 2026-10-06 新增：整店模板记录。
     *   有它就能渲染**可交互**的多页手机壳（底部 tab 可点）。
     *   没有它（页面模板）时退回原来的单张静态图。
     */
    item?: Record<string, any> | null
    /**
     * 🔴 2026-10-06 新增：预览失败原因。
     *   之前失败时父组件直接 closeSidePanel()，面板一闪就没了 ——
     *   用户看到的是「点了没反应」，而不是「出错了」。
     *   现在把错误传进来，面板保持打开并显示原因 + 重试入口。
     */
    error?: string
  }>(),
  { item: null, error: '' },
)

/** 取得到骨架就用可交互壳；取不到才退回静态图 */
const skeleton = computed(() => (props.item ? extractTemplateSkeleton(props.item) : []))
const usePhone = computed(() => skeleton.value.length > 0)

defineEmits<{
  close: []
  apply: []
  qr: []
  /** 🔴 2026-10-06：预览失败后的重试（之前失败就关面板，用户无从重试） */
  retry: []
}>()
</script>

<style scoped lang="scss">
/* 🔴 2026-10-06：原来是 position: sticky; top: 72px，
   但它的父容器不是滚动容器 → sticky 完全无效，
   面板被排在长列表下方，视觉上「点了预览没反应」。
   现在由父组件的 .tpl-pv-dock 浮层定位（fixed + flex），
   组件自身只负责纵向布局。 */
.tpl-preview-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  background: var(--saas-surface, #fff);
}
.tpl-preview-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.tpl-preview-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.tpl-preview-phone-wrap {
  display: flex;
  justify-content: center;
  min-height: 420px;
}
/* ── 预览三态（2026-10-06）──────────────────────────────────── */
.tpl-pv-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 36px 20px;
  text-align: center;
  color: var(--saas-ink-2);
}
.tpl-pv-error__t {
  font-size: 14px;
  font-weight: 600;
  color: var(--saas-ink);
}
.tpl-pv-error__d {
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-3);
  max-width: 260px;
}
.tpl-pv-error__btn {
  margin-top: 4px;
  padding: 5px 14px;
  font-size: 12px;
  border: 1px solid var(--saas-border-strong);
  border-radius: 6px;
  background: var(--saas-accent-subtle);
  color: var(--saas-accent);
  cursor: pointer;
}
.tpl-pv-error__btn:hover {
  border-color: var(--saas-accent);
}

.tpl-preview-tip {
  margin: 0;
  text-align: center;
  font-size: 12px;
  color: var(--saas-ink-3);
}
</style>
