<script setup lang="ts">
/**
 * 我的页「视觉主题」筛选与选择器（工作台第③步 · 样式选择之后）
 * ============================================================================
 *
 * 需求三逐条落点：
 *   · 卡片：名称 + 缩略图 + 主要视觉特点 + 当前标识
 *   · 筛选项（含「全部」）**由实际返回的主题聚合**，不虚构分类与数量
 *   · **筛选只改变列表**，不修改当前配置（纯函数 + 本地 ref）
 *   · **点击先预览**，点「应用主题」才写草稿
 *   · 无匹配结果 → 给「清空筛选」入口
 *
 * 需求五：保留「继承品牌 / 使用主题配色」的选择并明确状态 ——
 *   本组件只**展示**该状态并说明应用主题在两种状态下的不同结果；
 *   切换控件仍在下方「配色来源」处（同一字段只留一个控件，避免两处漂移）。
 */
import { computed, ref, watch } from 'vue'
import MinePageThumb from './MinePageThumb.vue'
import {
  THEME_CATEGORY_ALL,
  buildThemeFacets,
  filterThemes,
  resolveMineThemeSelection,
  themePalette,
  themeVisualTraits,
} from '@/utils/themeCatalog'
import type { ThemeRecord } from '@/utils/themeCatalog'
import { normalizeMineThemeSource } from '@/types/miniapp'
import type { MinePageConfig } from '@/types/miniapp'
import type { MinePageStyleKey } from './minePageStyles'
import { getMinePageStyle } from './minePageStyles'

const props = defineProps<{
  mineConfig: MinePageConfig
  themes: ThemeRecord[]
  /** 当前预览中的版式 —— 缩略图按它渲染，保证「版式 + 主题」的组合是真的 */
  styleKey: MinePageStyleKey
  loading?: boolean
}>()

const emit = defineEmits<{
  /** 预览某主题；传 null = 取消预览（回到已生效配置） */
  (e: 'preview', theme: ThemeRecord | null): void
  (e: 'apply', theme: ThemeRecord): void
}>()

/** 筛选分类 —— 纯本地 UI 状态，与配置无关 */
const category = ref<string>(THEME_CATEGORY_ALL)

const facets = computed(() => buildThemeFacets(props.themes))
const filtered = computed(() => filterThemes(props.themes, category.value))

/** 已保存配置命中的主题（含「已自定义」判定） */
const selection = computed(() => resolveMineThemeSelection(props.mineConfig, props.themes))

/** 正在预览、尚未应用的主题 */
const previewCode = ref<string>('')

const activeCode = computed(() => previewCode.value || selection.value.theme?.code || '')

const pendingTheme = computed<ThemeRecord | null>(
  () => props.themes.find((t) => t.code === previewCode.value) || null,
)

/** 选中的就是要应用的目标：把待应用态清掉 */
const canApply = computed(
  () => !!pendingTheme.value && pendingTheme.value.code !== selection.value.theme?.code,
)

const themeSource = computed(() => normalizeMineThemeSource(props.mineConfig.themeSource))
const colorsSkipped = computed(() => themeSource.value !== 'page')

const styleName = computed(() => getMinePageStyle(props.styleKey).name)

/** 主题列表变化（重新拉取）后清理失效的预览态 */
watch(
  () => props.themes,
  () => {
    if (previewCode.value && !props.themes.some((t) => t.code === previewCode.value)) {
      previewCode.value = ''
    }
  },
)

function onCardClick(theme: ThemeRecord) {
  previewCode.value = theme.code
  emit('preview', theme)
}

function onCancelPreview() {
  previewCode.value = ''
  emit('preview', null)
}

function onApply() {
  const t = pendingTheme.value
  if (!t) return
  emit('apply', t)
  previewCode.value = ''
}

function clearFilter() {
  category.value = THEME_CATEGORY_ALL
}

function restoreDefault() {
  previewCode.value = selection.value.theme?.code || ''
  if (selection.value.theme) emit('preview', selection.value.theme)
}
</script>

<template>
  <div class="mtp">
    <div class="mtp__hd">
      <div>
        <div class="mtp__title">视觉主题</div>
        <div class="mtp__hint">
          决定<b>颜色 / 圆角 / 字号 / 密度</b>。与上方页面样式相互独立，
          当前按「<b>{{ styleName }}</b>」渲染缩略图。
        </div>
      </div>
      <span class="mtp__status" :class="{ 'is-custom': selection.customized }">
        {{ selection.label }}
      </span>
    </div>

    <!-- 需求五：明确当前「继承品牌 / 使用主题配色」状态 -->
    <div class="mtp__source" :class="{ 'is-inherit': colorsSkipped }">
      <template v-if="colorsSkipped">
        <b>继承品牌色</b>：应用主题只改<b>头部与卡片等非颜色装饰</b>，不会改动品牌主色。
        要改用主题配色，请在下方「配色来源」里切换为「页面独立配色」。
      </template>
      <template v-else>
        <b>使用主题配色</b>：应用主题会把主题的主色 / 辅色 / 页面背景写入本页。
      </template>
    </div>

    <!-- 分类筛选：全部 + 实际分类（数量来自数据） -->
    <div v-if="facets.length > 1" class="mtp__facets" role="tablist" aria-label="主题分类筛选">
      <button
        v-for="f in facets"
        :key="f.key"
        type="button"
        role="tab"
        class="mtp__facet"
        :aria-selected="category === f.key"
        :class="{ 'is-on': category === f.key }"
        @click="category = f.key"
      >
        {{ f.label }}<span class="mtp__facet-n">{{ f.count }}</span>
      </button>
    </div>

    <div v-if="loading" class="mtp__state">正在读取主题…</div>

    <div v-else-if="!themes.length" class="mtp__state mtp__state--warn">
      没有读取到任何主题。主题来自 <code>mp_global_theme</code>，
      此状态<b>不代表</b>页面出了问题，请确认后端主题接口可用后重试。
    </div>

    <!-- 筛选无结果：只给清空入口，不动配置 -->
    <div v-else-if="!filtered.length" class="mtp__state">
      该分类下没有主题。
      <button type="button" class="mtp__link" @click="clearFilter">清空筛选</button>
    </div>

    <div v-else class="mtp__grid">
      <button
        v-for="t in filtered"
        :key="t.code"
        type="button"
        class="mtp__card"
        :class="{ 'is-active': activeCode === t.code, 'is-current': selection.theme?.code === t.code }"
        :aria-pressed="activeCode === t.code"
        @click="onCardClick(t)"
      >
        <div class="mtp__thumb">
          <MinePageThumb :style-key="styleKey" :palette="themePalette(t)" :menu-rows="3" compact />
        </div>
        <div class="mtp__body">
          <div class="mtp__namerow">
            <span class="mtp__name">{{ t.name }}</span>
            <span v-if="selection.theme?.code === t.code && !selection.customized" class="mtp__badge">使用中</span>
            <span v-else-if="selection.theme?.code === t.code" class="mtp__badge mtp__badge--custom">已自定义</span>
            <span v-else-if="previewCode === t.code" class="mtp__badge mtp__badge--preview">预览中</span>
          </div>
          <div v-if="t.description" class="mtp__desc">{{ t.description }}</div>
          <ul class="mtp__traits">
            <li v-for="(tr, i) in themeVisualTraits(t)" :key="i">{{ tr }}</li>
          </ul>
        </div>
      </button>
    </div>

    <!-- 应用 / 恢复默认 -->
    <div v-if="canApply" class="mtp__actions">
      <span class="mtp__pending">
        待应用：<b>{{ pendingTheme?.name }}</b>
        <template v-if="colorsSkipped">（仅装饰，颜色仍继承品牌）</template>
      </span>
      <div class="mtp__btns">
        <button type="button" class="mtp__btn" @click="onCancelPreview">取消</button>
        <button type="button" class="mtp__btn mtp__btn--primary" @click="onApply">应用主题</button>
      </div>
    </div>

    <div v-else-if="selection.customized" class="mtp__actions mtp__actions--soft">
      <span class="mtp__pending">
        视觉字段已被手动改过（{{ selection.driftedFields.map((f) => f.label).join('、') }}）。
      </span>
      <button type="button" class="mtp__btn" @click="restoreDefault">恢复主题默认值</button>
    </div>
  </div>
</template>

<style scoped>
.mtp {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.mtp__hd {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.mtp__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--saas-ink);
}
.mtp__hint {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-3);
}
.mtp__status {
  flex: none;
  font-size: 12px;
  padding: 3px 8px;
  border-radius: var(--saas-r-sm);
  border: 1px solid var(--saas-success-line);
  background: var(--saas-success-bg);
  color: var(--saas-success);
}
.mtp__status.is-custom {
  border-color: var(--saas-warn-line);
  background: var(--saas-warn-bg);
  color: var(--saas-warn);
}

.mtp__source {
  font-size: 12px;
  line-height: 1.7;
  padding: 8px 10px;
  border-radius: var(--saas-r-sm);
  border: 1px solid var(--saas-border);
  background: var(--saas-sunken);
  color: var(--saas-ink-2);
}
.mtp__source.is-inherit {
  border-color: var(--saas-info-line);
  background: var(--saas-info-bg);
}

.mtp__facets {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.mtp__facet {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: var(--saas-r-full);
  border: 1px solid var(--saas-border);
  background: var(--saas-surface);
  color: var(--saas-ink-2);
  cursor: pointer;
}
.mtp__facet.is-on {
  border-color: var(--saas-accent);
  background: var(--saas-accent-subtle);
  color: var(--saas-accent);
}
.mtp__facet-n {
  margin-left: 5px;
  color: var(--saas-ink-3);
}
.mtp__facet.is-on .mtp__facet-n {
  color: var(--saas-accent);
}

.mtp__state {
  font-size: 12px;
  line-height: 1.7;
  color: var(--saas-ink-3);
  padding: 12px;
  border: 1px dashed var(--saas-border);
  border-radius: var(--saas-r-sm);
}
.mtp__state--warn {
  border-color: var(--saas-warn-line);
  background: var(--saas-warn-bg);
  color: var(--saas-warn);
}
.mtp__link {
  border: none;
  background: none;
  padding: 0;
  margin-left: 6px;
  color: var(--saas-accent);
  cursor: pointer;
  font-size: 12px;
  text-decoration: underline;
}

.mtp__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
@media (max-width: 1180px) {
  .mtp__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.mtp__card {
  display: flex;
  gap: 8px;
  padding: 8px;
  text-align: left;
  cursor: pointer;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  background: var(--saas-surface);
  min-width: 0;
  transition: border-color var(--saas-t-fast) var(--saas-ease),
    box-shadow var(--saas-t-fast) var(--saas-ease);
}
.mtp__card:hover {
  border-color: var(--saas-border-strong);
}
.mtp__card.is-active {
  border-color: var(--saas-accent);
  box-shadow: 0 0 0 2px var(--saas-accent-subtle);
}
.mtp__thumb {
  width: 74px;
  flex: none;
}
.mtp__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.mtp__namerow {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.mtp__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
}
.mtp__badge {
  font-size: 11px;
  line-height: 1;
  padding: 3px 5px;
  border-radius: var(--saas-r-xs);
  background: var(--saas-accent);
  color: var(--saas-ink-inv);
}
.mtp__badge--preview {
  background: var(--saas-info);
}
.mtp__badge--custom {
  background: var(--saas-warn);
}
.mtp__desc {
  font-size: 12px;
  line-height: 1.5;
  color: var(--saas-ink-2);
}
.mtp__traits {
  margin: 0;
  padding-left: 14px;
  font-size: 11px;
  line-height: 1.7;
  color: var(--saas-ink-3);
}

.mtp__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-radius: var(--saas-r-sm);
  border: 1px solid var(--saas-accent);
  background: var(--saas-accent-subtle);
}
.mtp__actions--soft {
  border-color: var(--saas-warn-line);
  background: var(--saas-warn-bg);
}
.mtp__pending {
  font-size: 12px;
  color: var(--saas-ink-2);
}
.mtp__btns {
  display: flex;
  gap: 8px;
}
.mtp__btn {
  font-size: 12px;
  padding: 5px 12px;
  border-radius: var(--saas-r-sm);
  border: 1px solid var(--saas-border);
  background: var(--saas-surface);
  color: var(--saas-ink-2);
  cursor: pointer;
}
.mtp__btn--primary {
  border-color: var(--saas-accent);
  background: var(--saas-accent);
  color: var(--saas-ink-inv);
}
</style>
