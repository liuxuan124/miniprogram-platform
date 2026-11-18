<script setup lang="ts">
/**
 * 我的页缩略图 —— **真实页面结构 + 真实配色**，不是几个色块
 * ============================================================================
 *
 * 需求三原文：「主题缩略图必须体现真实页面效果，不能仅用几个色块代替。」
 *
 * 所以这里画的是一张缩小版「我的页」：头部形态、数据条位置、会员卡
 * 都按**目标版式的真实结构**（`minePageStyles.ts` 的 `structure`）渲染，
 * 颜色 / 圆角按**目标主题的真实字段**渲染。
 *
 * 🔴 结构与端上 `mine.wxml` 逐条对齐（classic / simple / creator 三分支），
 *    注释与实现的差异已在 `minePageStyles.ts` 记明，这里不美化。
 *
 * 同一份组件同时服务两处，避免两套画法漂移：
 *   · 样式卡 → 固定当前品牌色，只变结构（让用户看出三套版式的差别）
 *   · 主题卡 → 固定当前版式，只变颜色 / 圆角（让用户看出主题的差别）
 */
import { computed } from 'vue'
import { getMinePageStyle } from './minePageStyles'
import type { MinePageStyleKey } from './minePageStyles'

/** 缩略图配色。全部字段可选，缺省回落中性灰（= 还没配品牌的样子） */
export interface MineThumbPalette {
  primary?: string
  secondary?: string
  bg?: string
  surface?: string
  border?: string
  text?: string
  textSecondary?: string
  /** 圆角基准 px，用于卡片与头部 */
  radius?: number | null
}

const props = withDefaults(
  defineProps<{
    styleKey: MinePageStyleKey
    palette?: MineThumbPalette
    /** 菜单行数（只影响示意高度） */
    menuRows?: number
    /** 精简模式：不画菜单列表（卡片缩略图用） */
    compact?: boolean
  }>(),
  { palette: () => ({}), menuRows: 4, compact: false },
)

const preset = computed(() => getMinePageStyle(props.styleKey))
const structure = computed(() => preset.value.structure)

const p = computed(() => {
  const t = props.palette || {}
  return {
    primary: t.primary || '#C08E6E',
    secondary: t.secondary || t.primary || '#A9785A',
    bg: t.bg || '#F7F5F1',
    surface: t.surface || '#FFFFFF',
    border: t.border || '#E6E1DA',
    text: t.text || '#2B2723',
    textSecondary: t.textSecondary || 'rgba(43,39,35,.45)',
  }
})

/** 圆角：主题 radiusBase 越小越方正，直接映射到缩略图，让差别肉眼可见 */
const radius = computed(() => {
  const base = props.palette?.radius
  if (base === null || base === undefined) return 10
  return Math.max(3, Math.min(16, Math.round(base)))
})

const frameStyle = computed(() => ({
  background: p.value.bg,
  borderColor: p.value.border,
}))

/** 头部：渐变大头图 / 透明紧凑行 / 带边框横卡 */
const heroStyle = computed(() => {
  if (structure.value.hero === 'gradient') {
    return { background: `linear-gradient(135deg, ${p.value.primary} 0%, ${p.value.secondary} 100%)` }
  }
  if (structure.value.hero === 'bar') {
    return {
      background: p.value.surface,
      border: `1px solid ${p.value.border}`,
      boxShadow: '0 1px 3px rgba(0,0,0,.05)',
    }
  }
  // compact：透明、无装饰
  return { background: 'transparent' }
})

const avatarStyle = computed(() => ({
  background: structure.value.hero === 'gradient' ? 'rgba(255,255,255,.85)' : p.value.primary,
}))

const onHero = computed(() => structure.value.hero === 'gradient')

const nameBarStyle = computed(() => ({
  background: onHero.value ? 'rgba(255,255,255,.9)' : p.value.text,
  opacity: onHero.value ? 1 : 0.75,
}))

const subBarStyle = computed(() => ({
  background: onHero.value ? 'rgba(255,255,255,.55)' : p.value.textSecondary,
}))

const cardStyle = computed(() => ({
  background: p.value.surface,
  border: `1px solid ${p.value.border}`,
  borderRadius: `${radius.value}px`,
}))

const accentBarStyle = computed(() => ({
  background: p.value.primary,
  opacity: 0.85,
}))

const inlineStatsStyle = computed(() => ({
  borderTop: `1px solid ${p.value.border}`,
}))
</script>

<template>
  <div class="mph" :style="frameStyle" aria-hidden="true">
    <!-- 头部：三套版式的第一处真实差异 -->
    <div
      class="mph__hero"
      :class="[`mph__hero--${structure.hero}`]"
      :style="{ ...heroStyle, borderRadius: `${radius}px` }"
    >
      <div class="mph__idrow">
        <span class="mph__avatar" :style="avatarStyle" />
        <span class="mph__idmeta">
          <i class="mph__bar mph__bar--name" :style="nameBarStyle" />
          <i class="mph__bar mph__bar--sub" :style="subBarStyle" />
        </span>
      </div>

      <!-- 数据条内嵌在头卡内（creator）：带分隔线，不另起外框 -->
      <div
        v-if="structure.stats === 'hero-inline'"
        class="mph__stats mph__stats--inline"
        :style="inlineStatsStyle"
      >
        <span v-for="i in 4" :key="i" class="mph__stat">
          <i class="mph__bar mph__bar--num" :style="onHero ? nameBarStyle : { background: p.text, opacity: 0.7 }" />
          <i class="mph__bar mph__bar--lbl" :style="onHero ? subBarStyle : { background: p.textSecondary }" />
        </span>
      </div>
    </div>

    <!-- 数据条独立成条（classic）。simple 为 none → 什么都不画（与真机一致） -->
    <div v-if="structure.stats === 'bar'" class="mph__stats mph__stats--bar" :style="cardStyle">
      <span v-for="i in 4" :key="i" class="mph__stat">
        <i class="mph__bar mph__bar--num" :style="{ background: p.text, opacity: 0.7 }" />
        <i class="mph__bar mph__bar--lbl" :style="{ background: p.textSecondary }" />
      </span>
    </div>

    <!-- 会员卡：三种版式当前完全相同（端上 mn-vip 未按模板分支） -->
    <div class="mph__member" :style="cardStyle">
      <i class="mph__bar mph__bar--member" :style="accentBarStyle" />
      <i class="mph__bar mph__bar--member2" :style="{ background: p.border }" />
    </div>

    <!-- 菜单列表 -->
    <div v-if="!compact" class="mph__menu" :style="cardStyle">
      <div v-for="i in menuRows" :key="i" class="mph__row">
        <i class="mph__dot" :style="{ background: p.primary, opacity: 0.55 }" />
        <i class="mph__bar mph__bar--menu" :style="{ background: p.text, opacity: 0.28 }" />
        <i class="mph__chev" :style="{ borderColor: p.textSecondary }" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.mph {
  width: 100%;
  border: 1px solid;
  border-radius: 14px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  box-sizing: border-box;
}

/* 头部 */
.mph__hero {
  padding: 7px 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  box-sizing: border-box;
}
/* 紧凑单行（simple）：无装饰、更矮、头像更小 */
.mph__hero--compact {
  padding: 4px 2px 2px;
}
/* 带边框横卡（creator）：左右留边，卡片感 */
.mph__hero--bar {
  padding: 6px 7px;
}
.mph__idrow {
  display: flex;
  align-items: center;
  gap: 5px;
}
.mph__avatar {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  flex: none;
}
.mph__hero--compact .mph__avatar,
.mph__hero--bar .mph__avatar {
  width: 11px;
  height: 11px;
}
.mph__idmeta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.mph__bar {
  display: block;
  border-radius: 3px;
  height: 4px;
}
.mph__bar--name {
  width: 46%;
  height: 5px;
}
.mph__bar--sub {
  width: 66%;
  height: 3px;
}

/* 数据条 */
.mph__stats {
  display: flex;
}
.mph__stats--inline {
  gap: 6px;
  padding-top: 5px;
}
.mph__stats--bar {
  padding: 6px 8px;
  justify-content: space-between;
  box-sizing: border-box;
}
.mph__stat {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}
.mph__bar--num {
  width: 12px;
  height: 5px;
}
.mph__bar--lbl {
  width: 18px;
  height: 3px;
}

/* 会员卡 */
.mph__member {
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  box-sizing: border-box;
}
.mph__bar--member {
  width: 34%;
  height: 5px;
}
.mph__bar--member2 {
  width: 58%;
  height: 3px;
}

/* 菜单 */
.mph__menu {
  padding: 4px 8px;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
}
.mph__row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 0;
}
.mph__row + .mph__row {
  border-top: 1px solid rgba(0, 0, 0, 0.04);
}
.mph__dot {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  flex: none;
}
.mph__bar--menu {
  flex: 1;
  min-width: 0;
  height: 4px;
}
.mph__chev {
  width: 4px;
  height: 4px;
  border-right: 1px solid;
  border-top: 1px solid;
  transform: rotate(45deg);
  flex: none;
  opacity: 0.5;
}
</style>
