<script setup lang="ts">
/**
 * 「我的」页 · 外观皮肤选择器
 * ============================================================================
 *
 * 2026-10-11 重构：原来这段是写在 `views/page-builder/mine-config.vue` 里的裸
 * `<button>` 列表 —— **一个样式都没定义**，于是三张卡按 inline-block 挤在左边、
 * 用浏览器默认按钮外观、文字贴着边框。本组件把它换成等宽网格卡片。
 *
 * # 三个概念的关系（面板必须讲清，否则用户不知道点哪个）
 *
 * | 概念 | 改什么 | 在哪 |
 * |--|--|--|
 * | **外观皮肤**（本组件） | 配色预设：主色 / 辅色 + 卡片样式 | `MINE_STYLE_PRESETS` |
 * | **视觉主题** | 更完整的主题：配色 + 圆角 + 字号 + 密度 | `mp_global_theme` 表 |
 * | **主题配色** | 颜色的**来源**：继承全局品牌色 / 页面独立配色 | `themeSource` |
 *
 * 🔴 关键前提（也是这段历史上最容易误解的地方）：
 *    皮肤会**无条件**把 `themeColor / themeColorSecondary` 写进配置，
 *    但 `resolveMineEffectiveTheme` 规定「`themeSource=inherit` 时一律用全局品牌色，
 *    忽略 mineConfig.themeColor」—— 且端上 `mine.js` 会把生效主题色以 inline
 *    CSS 变量注入根节点，**覆盖** `.mn-page--basic/member` 里的 `--brand*` 定义。
 *    ⇒ 继承全局时，**皮肤自带的主色/辅色不生效**，只有底色/卡片/描边这些非品牌色部分会变。
 *    面板必须把这件事写在选择处，否则就是「选了皮肤但颜色没动」的高频误报。
 *
 * # 「使用中」怎么标才不骗人
 *    `resolveMineStyleKey` 对任何输入都兜底返回 `warm`，直接用会把「从没配过」的页面
 *    也标成「暖阁纸感」使用中。所以这里用 `resolveMineSkinSelection()` 区分
 *    explicit（有 `templateStyle`，与端上同一判据）/ inferred（只有颜色线索）/ default（没记录）。
 */
import { computed } from 'vue'
import {
  MINE_STYLE_PRESETS,
  MINE_STYLE_TEMPLATES,
  getMineStyleName,
  resolveMineSkinSelection,
} from '@/types/miniapp'
import type { MinePageConfig, MineStyleKey } from '@/types/miniapp'

const props = defineProps<{
  mineConfig: MinePageConfig
  /** 生效主题色（父组件用 `resolveMineEffectiveTheme` 算好，与端上同一口径） */
  palette?: { primary: string; secondary: string }
  /** 配色来源是否为「页面独立配色」（`themeSource === 'page'`）—— 决定皮肤色是否真生效 */
  themeFromPage?: boolean
}>()

const emit = defineEmits<{
  (e: 'apply', key: MineStyleKey): void
}>()

const selection = computed(() => resolveMineSkinSelection(props.mineConfig))

/** 皮肤自带主色是否真的生效（= 配色来源为页面独立配色） */
const skinColorsActive = computed(() => props.themeFromPage === true)

/** 提示条里展示的当前生效主色 */
const currentPrimary = computed(() => String(props.palette?.primary || '').toUpperCase())

function onPick(key: MineStyleKey) {
  if (key === selection.value.key) return
  emit('apply', key)
}
</script>

<template>
  <div class="skin">
    <div class="skin__hd">
      <div class="skin__hdmain">
        <div class="skin__title">外观皮肤</div>
        <!-- 用户指定文案：先说清「不会动什么」，再谈配色 -->
        <p class="skin__hint">只调整外观，不改变菜单和功能。</p>
      </div>
      <span class="skin__status" :class="`skin__status--${selection.source}`">
        {{ selection.label }}
      </span>
    </div>

    <div class="skin__grid">
      <button
        v-for="s in MINE_STYLE_TEMPLATES"
        :key="s.key"
        type="button"
        class="skin__card"
        :class="{ 'is-selected': selection.key === s.key }"
        :aria-pressed="selection.key === s.key"
        @click="onPick(s.key)"
      >
        <!-- 上半部：皮肤配色示意（渐变 + 主/辅色点），不放 emoji，避免与统一图标风格打架 -->
        <span class="skin__swatch" :style="{ background: s.gradient }" aria-hidden="true">
          <span class="skin__dots">
            <span
              class="skin__dot"
              :style="{ background: MINE_STYLE_PRESETS[s.key].themeColor }"
            ></span>
            <span
              class="skin__dot"
              :style="{ background: MINE_STYLE_PRESETS[s.key].themeColorSecondary }"
            ></span>
          </span>
        </span>

        <!-- 选中：橙色对勾（描边由 .is-selected 给，两处都不是唯一线索，色盲也可用 aria-pressed） -->
        <span v-if="selection.key === s.key" class="skin__check" aria-hidden="true">✓</span>

        <span class="skin__body">
          <span class="skin__name">{{ s.name }}</span>
          <span class="skin__desc">{{ s.desc }}</span>
        </span>
      </button>
    </div>

    <!-- 配色来源：这是「点了皮肤但颜色没变」的唯一解释处，必须显式写出来 -->
    <p class="skin__origin" :class="{ 'skin__origin--inactive': !skinColorsActive }">
      <template v-if="skinColorsActive">
        配色来源：<b>页面独立配色</b>
        <span v-if="currentPrimary" class="skin__hex">{{ currentPrimary }}</span>
        —— 皮肤自带的主色 / 辅色会完整应用。
      </template>
      <template v-else>
        配色来源：<b>继承全局品牌色</b>
        <span v-if="currentPrimary" class="skin__hex">{{ currentPrimary }}</span>
        —— 皮肤会切换页面底色、卡片与描边，但<b>主色 / 辅色仍跟随全局品牌色</b>（皮肤自带的主色被覆盖）。
        想连主色一起换，请在下方「主题配色」选<b>页面独立配色</b>后再选皮肤。
      </template>
    </p>

    <!-- 没显式选过就如实说，不让用户以为系统替他选过 -->
    <p v-if="selection.source !== 'explicit'" class="skin__note">
      配置里<b>没有皮肤记录</b>，端上目前按「{{ getMineStyleName(selection.effective) }}」渲染。
      选一套皮肤即可固定下来（不影响菜单与功能）。
    </p>

    <p class="skin__note skin__note--quiet">
      「视觉主题」是更完整的主题预设（配色 + 圆角 + 字号 + 密度），从主题库读取；
      它与皮肤都写颜色字段，以<b>最后应用</b>的为准。
    </p>
  </div>
</template>

<style scoped>
.skin {
  display: flex;
  flex-direction: column;
  gap: 10px;
  /*
   * 🔴 选中态**固定橙色**，故意不跟随后台主题：
   *    后台有 classic（克莱因蓝 #002fa7）/ warm（暖橙 #b4430f）两套主题，
   *    `--saas-accent`（= `--el-color-primary`）会随之变蓝 —— 实测 classic 下
   *    选中描边是 `rgb(0, 47, 167)`，与需求「橙色描边 + 对勾」不符。
   *    取值与「我的页」强调色同源（#E65308），保证任何后台主题下选中反馈都是橙的。
   */
  --skin-accent: #E65308;
}

/* ── 头部：标题 + 说明 + 当前判定 ───────────────────────────── */
.skin__hd {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.skin__hdmain {
  min-width: 0;
}
.skin__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--saas-ink);
}
.skin__hint {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-3);
}
.skin__status {
  flex: none;
  font-size: 12px;
  line-height: 1.5;
  padding: 3px 8px;
  border-radius: var(--saas-r-sm);
  border: 1px solid var(--saas-border);
  background: var(--saas-sunken, #f8fafc);
  color: var(--saas-ink-2);
  max-width: 100%;
}
.skin__status--explicit {
  border-color: var(--saas-success-line);
  background: var(--saas-success-bg);
  color: var(--saas-success);
}
.skin__status--inferred {
  border-color: var(--saas-warn-line);
  background: var(--saas-warn-bg);
  color: var(--saas-warn);
}

/* ── 网格：桌面三列等宽 16px；窄屏两列；再窄单列 ───────────────── */
.skin__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
@media (max-width: 1180px) {
  .skin__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 680px) {
  .skin__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* ── 卡片：上下结构，统一高度 / 内边距 / 圆角 / 浅色边框 ─────────── */
.skin__card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 10px;
  text-align: left;
  cursor: pointer;
  /* ⛔ 去掉浏览器默认按钮外观（原来是裸 button，边框/底色都来自 UA） */
  appearance: none;
  -webkit-appearance: none;
  font: inherit;
  color: inherit;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  background: var(--saas-surface);
  transition:
    border-color var(--saas-t-fast) var(--saas-ease),
    box-shadow var(--saas-t-fast) var(--saas-ease),
    transform var(--saas-t-fast) var(--saas-ease);
}
.skin__card:hover {
  border-color: var(--saas-border-strong);
  transform: translateY(-1px);
}
.skin__card.is-selected {
  border-color: var(--skin-accent);
  box-shadow: 0 0 0 1px var(--skin-accent);
}
/* 键盘焦点：与 hover/选中分开，避免"看起来选中了" */
.skin__card:focus-visible {
  outline: 2px solid var(--skin-accent);
  outline-offset: 2px;
  border-color: var(--skin-accent);
}

/* 色板：固定高度保证三卡等高 */
.skin__swatch {
  position: relative;
  display: block;
  height: 66px;
  border-radius: var(--saas-r-sm);
  overflow: hidden;
}
.skin__dots {
  position: absolute;
  left: 8px;
  bottom: 8px;
  display: flex;
  gap: 6px;
}
.skin__dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.9);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
}

.skin__check {
  position: absolute;
  top: 16px;
  right: 16px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--skin-accent);
  color: var(--saas-ink-inv);
  font-size: 12px;
  line-height: 1;
  display: grid;
  place-items: center;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}

.skin__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.skin__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
}
.skin__desc {
  font-size: 12px;
  line-height: 1.5;
  color: var(--saas-ink-2);
}

/* ── 配色来源 / 说明 ─────────────────────────────────────── */
.skin__origin {
  margin: 0;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--saas-ink-2);
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-sunken, #f8fafc);
}
.skin__origin--inactive {
  border-color: var(--saas-warn-line);
  background: var(--saas-warn-bg);
  color: var(--saas-warn);
}
.skin__hex {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.05);
  word-break: break-all;
}
.skin__note {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--saas-ink-3);
}
.skin__note--quiet {
  color: var(--saas-ink-3);
}
</style>
