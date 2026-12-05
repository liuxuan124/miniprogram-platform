<template>
  <!-- 🔴 split-text-typography 必须保留：否则组件级 component.style.font_size / text_color
       的 !important 会把面额大字压成 13px，并把券名/条件/标题全部刷成同一种颜色 -->
  <div class="render-coupon split-text-typography" :style="rootStyle">
    <!-- auto_hide_when_empty=true 且无券：整块不渲染（不留空壳） -->
    <template v-if="!displayCoupons.length && cfg.auto_hide_when_empty && !loadingRemote && !loadFailed">
      <div class="cp-preview-empty cp-preview-empty--hidden">
        暂无优惠券且已开启「自动隐藏」，真机不渲染这块
      </div>
    </template>

    <template v-else>
      <!-- 标题栏 -->
      <div v-if="cfg.title" class="cp-title-row" :style="{ fontSize: `${cfg.title_size}px` }">
        <span class="cp-title">{{ cfg.title }}</span>
        <button
          v-if="cfg.show_more"
          type="button"
          class="cp-more"
          @click.stop="onMoreTap"
        >
          {{ cfg.more_text }} ›
        </button>
      </div>

      <!-- 加载 / 失败 / 空 -->
      <div v-if="loadFailed" class="cp-preview-empty">优惠券数据请求失败，请稍后重试</div>
      <div v-else-if="loadingRemote" class="cp-preview-empty">正在读取优惠券…</div>
      <div v-else-if="!displayCoupons.length" class="cp-preview-empty">暂无可用优惠券</div>

      <!-- 券列表 -->
      <template v-else>
        <!-- 🔴 无券时画布给「示例券」：否则运营拖任何字号/风格/布局滑块都看不到变化，
             会误判成「这些控件改不了」。真机不显示示例券。 -->
        <div v-if="demoMode" class="cp-demo-note">{{ demoNote }}</div>
        <div class="cp-list" :class="[`is-${cfg.layout}`, `theme-${cfg.theme}`, { 'is-dark-bg': isDarkBg }]" :style="listStyle">
          <div
            v-for="(item, i) in displayCoupons"
            :key="item.id"
            class="cp-card"
            :class="{ 'is-dim': item.state !== 'claim' }"
            :style="cardStyle"
            @click.stop="onClaim(item)"
          >
            <span class="cp-card__amount" :style="{ fontSize: `${cfg.amount_size}px`, color: amountColor(item) }">
              {{ item.displayValue }}
            </span>
            <span class="cp-card__body">
              <span class="cp-card__name" :style="nameStyle">{{ item.name }}</span>
              <span class="cp-card__cond" :style="condStyle">{{ item.condition }}</span>
            </span>
            <span
              class="cp-card__btn"
              :style="btnStyle(item)"
            >{{ item.buttonText }}</span>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { getCouponList } from '@/api/coupon'
import type { ComponentInstance } from '@/types/page'
import { formatPercentDiscount } from '@/utils/couponDisplay'
import {
  normalizeCouponProps,
  resolveButtonText,
  resolveCouponState,
  type CouponDisplayState,
  type CouponFilterType,
  type CouponProps as CouponConfig,
} from '../coupon/couponSchema'

const props = defineProps<{
  component: ComponentInstance
  previewMode?: boolean
}>()

const emit = defineEmits<{
  'preview-action': [payload: { tab: string; message: string; detailType?: string; detailTitle?: string; detailDesc?: string }]
}>()

/** 归一化配置：与属性面板读同一份 Schema，避免两边漂移 */
const cfg = computed<CouponConfig>(() => normalizeCouponProps(props.component.props))

type DisplayCoupon = {
  id: string | number
  name: string
  displayValue: string
  condition: string
  state: CouponDisplayState
  buttonText: string
}

const remoteCoupons = ref<DisplayCoupon[]>([])
const loadingRemote = ref(false)
const loadFailed = ref(false)

/* ---------------- 样式 ---------------- */

const rootStyle = computed(() => ({
  padding: `${cfg.value.block_padding}px`,
}))

const listStyle = computed(() => ({
  gap: `${cfg.value.card_gap}px`,
}))

function isDarkHex(color: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec((color || '').trim())
  if (!m) return false
  const n = parseInt(m[1], 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55
}

const isDarkBg = computed(() => isDarkHex(cfg.value.bg_color))

const cardStyle = computed(() => ({
  background: cfg.value.bg_color,
  '--cp-accent': cfg.value.amount_color,
}))

const nameStyle = computed(() => ({
  fontSize: `${cfg.value.desc_size + 1}px`,
  color: isDarkBg.value ? '#FFFFFF' : '#172033',
}))

const condStyle = computed(() => ({
  fontSize: `${cfg.value.desc_size}px`,
  color: isDarkBg.value ? 'rgba(255, 255, 255, 0.78)' : '#7D8796',
}))

/** 已领取 / 已抢光：金额与文字置灰（灰度由系统算，避免再配一套灰） */
function toGray(color: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec((color || '').trim())
  if (!m) return '#b8bfc9'
  const n = parseInt(m[1], 16)
  // 与白底按 55% 混合
  const mix = (c: number) => Math.round(c * 0.45 + 255 * 0.55)
  const r = mix((n >> 16) & 255)
  const g = mix((n >> 8) & 255)
  const b = mix(n & 255)
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

function amountColor(item: DisplayCoupon): string {
  return item.state === 'claim' ? cfg.value.amount_color : toGray(cfg.value.amount_color)
}

function btnStyle(item: DisplayCoupon) {
  const bg = item.state === 'claim' ? cfg.value.btn_color : toGray(cfg.value.btn_color)
  const fg = isDarkHex(bg) ? '#FFFFFF' : '#2B1B12'
  return { background: bg, color: fg, borderColor: bg }
}

/* ---------------- 数据加载 ---------------- */

function formatCoupon(raw: any): DisplayCoupon {
  const type = String(raw?.type || 'fixed')
  const value = Number(raw?.value ?? raw?.amount ?? raw?.discount ?? 0)
  const min = Number(raw?.minOrderAmount ?? raw?.min_amount ?? raw?.minAmount ?? 0)
  const state = resolveCouponState(
    { totalCount: raw?.totalCount, usedCount: raw?.usedCount, claimed: raw?.claimed },
    cfg.value,
  )
  return {
    id: raw?.id ?? `coupon-${raw?.name ?? Math.random()}`,
    name: raw?.name || raw?.title || '优惠券',
    displayValue: type === 'percent' ? formatPercentDiscount(value) : `¥${value}`,
    condition: min > 0 ? `满${min}可用` : '无门槛',
    state,
    buttonText: resolveButtonText(state, cfg.value),
  }
}

/** 折扣券的「折后让利」估算：9 折 ≈ 让利 10%，用于面额排序时跨类型可比 */
function amountWeight(c: any): number {
  const type = String(c?.type || 'fixed')
  const value = Number(c?.value ?? 0)
  if (type === 'percent') {
    const zhe = value > 0 && value <= 1 ? value * 10 : value
    // 折扣率越低让利越大 → 用 (10 - 折数) 折算成「等效让利额」
    return Math.max(0, 10 - zhe)
  }
  return value
}

function matchFilter(c: any, types: CouponFilterType[]): boolean {
  if (!types.length) return true
  const type = String(c?.type || '')
  const scope = String(c?.scope || '')
  const audience = String(c?.claimAudience ?? c?.claim_audience ?? '')
  return types.some((t) => {
    if (t === 'fixed') return type === 'fixed'
    if (t === 'percent') return type === 'percent'
    if (t === 'all') return scope === 'all' || scope === ''
    if (t === 'newcomer') {
      // 「新人券」= 限定新用户/会员等级领取；接口无该字段时按命名兜底
      return /newcomer|new_user|新人/i.test(audience) || /新人|新客/.test(String(c?.name || ''))
    }
    return false
  })
}

function sortCoupons(list: any[], sort: CouponConfig['sort']): any[] {
  const arr = [...list]
  if (sort === 'amountDesc') {
    arr.sort((a, b) => amountWeight(b) - amountWeight(a))
  } else if (sort === 'expiringSoon') {
    arr.sort((a, b) => String(a?.endTime || a?.end_time || '9999').localeCompare(String(b?.endTime || b?.end_time || '9999')))
  } else {
    // latest：创建时间倒序；缺 createdAt 时保持接口返回顺序（通常已是倒序）
    arr.sort((a, b) => String(b?.createdAt || b?.created_at || '').localeCompare(String(a?.createdAt || a?.created_at || '')))
  }
  return arr
}

async function loadCoupons() {
  loadingRemote.value = true
  loadFailed.value = false
  try {
    if (cfg.value.data_mode === 'manual') {
      // 手动模式：直接用面板勾选的券，**不发请求**
      remoteCoupons.value = cfg.value.manual_items.map((it) => {
        const state = resolveCouponState(undefined, cfg.value)
        return {
          id: it.id,
          name: it.name || `券 #${it.id}`,
          displayValue: it.display_value || '—',
          condition: it.condition || '',
          state,
          buttonText: resolveButtonText(state, cfg.value),
        }
      })
      return
    }

    const res = await getCouponList({ page: 1, page_size: 50, status: 'published' } as any)
    const payload = (res as any)?.data || {}
    const records = payload.records || payload.list || []
    const list = Array.isArray(records) ? records : []
    const filtered = list.filter((c: any) => matchFilter(c, cfg.value.filter_types))
    remoteCoupons.value = sortCoupons(filtered, cfg.value.sort).map(formatCoupon)
  } catch {
    remoteCoupons.value = []
    loadFailed.value = true
  } finally {
    loadingRemote.value = false
  }
}

/**
 * 编辑态示例券。
 * 🔴 目的只有一个：让「字号 / 券背景 / 金额色 / 按钮色 / 票券风格 / 排列布局」这些
 *   样式控件在**没有任何已发布券**时也能看到效果。以前这里没有兜底，画布只有一句
 *   「暂无可用优惠券」，运营拖滑块毫无反馈 → 会报「这些控件改了没用」。
 */
const DEMO_COUPONS: Array<{ id: string; name: string; displayValue: string; condition: string }> = [
  { id: 'demo-coupon-1', name: '新客立减券', displayValue: '¥10', condition: '满100可用' },
  { id: 'demo-coupon-2', name: '全场通用券', displayValue: '¥30', condition: '满199可用' },
  { id: 'demo-coupon-3', name: '会员折扣券', displayValue: '8.5折', condition: '无门槛' },
]

/** 仅在「非预览 + 没在请求 + 没失败 + 确实一张券都没有」时进入示例态 */
const demoMode = computed(() => (
  !props.previewMode
  && !loadingRemote.value
  && !loadFailed.value
  && !remoteCoupons.value.length
))

/** 示例态说明：把「真机会不会显示」一次讲清楚，免得运营以为画布有券就上线了 */
const demoNote = computed(() => (
  cfg.value.auto_hide_when_empty
    ? '示例券 · 当前没有可用券且已开启「自动隐藏」，真机不渲染这块'
    : '示例券 · 当前没有可用券，真机显示「暂无可用优惠券」'
))

const displayCoupons = computed<DisplayCoupon[]>(() => {
  if (demoMode.value) {
    return DEMO_COUPONS.slice(0, cfg.value.display_limit).map((d) => ({
      ...d,
      state: 'claim' as CouponDisplayState,
      buttonText: resolveButtonText('claim', cfg.value),
    }))
  }
  return remoteCoupons.value.slice(0, cfg.value.display_limit)
})

/* ---------------- 交互 ---------------- */

function onClaim(item: DisplayCoupon) {
  if (!props.previewMode) return
  const stateText = item.state === 'claim' ? '可领取' : item.state === 'used' ? '已领取' : '已抢光'
  emit('preview-action', {
    tab: 'home',
    message: item.state === 'claim' ? `领取优惠券：${item.name}` : `${item.name}（${stateText}）`,
    detailType: 'coupon',
    detailTitle: item.name,
    detailDesc: `${item.displayValue} · ${item.condition}`,
  })
}

function onMoreTap() {
  if (!props.previewMode) return
  emit('preview-action', {
    tab: 'home',
    message: cfg.value.more_link
      ? `「${cfg.value.more_text}」→ ${cfg.value.more_link.split('?')[0].split('/').filter(Boolean).pop() || cfg.value.more_link}`
      : '「查看更多」还没设跳转，真机点了不会有反应',
  })
}

onMounted(loadCoupons)

// 筛选/排序/数量/模式变化都要重新取，避免「改了没反应」
watch(
  () => [
    cfg.value.data_mode,
    cfg.value.filter_types.join(','),
    cfg.value.sort,
    JSON.stringify(cfg.value.manual_items),
  ].join('|'),
  () => { void loadCoupons() },
)
</script>

<style lang="scss" scoped>
.render-coupon {
  background: transparent;
}

.cp-title-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
}

.cp-title {
  color: #172033;
  font-weight: 700;
}

.cp-more {
  padding: 0;
  font-size: 11px;
  color: #8a94a6;
  cursor: pointer;
  background: transparent;
  border: 0;

  &:hover {
    color: var(--el-color-primary, #c08e6e);
  }
}

.cp-preview-empty {
  padding: 14px 10px;
  font-size: 11.5px;
  color: #909399;
  text-align: center;
  background: #f8faff;
  border-radius: 8px;
}

.cp-preview-empty--hidden {
  color: #a3aebd;
  background: #fafbfc;
  border: 1px dashed #e3e8f0;
}

/* 示例态说明条：轻量、不抢券卡视觉 */
.cp-demo-note {
  margin-bottom: 6px;
  padding: 4px 8px;
  font-size: 10.5px;
  line-height: 1.4;
  color: #9a8b7c;
  background: #faf7f2;
  border: 1px dashed #e6ded2;
  border-radius: 6px;
}

.cp-list {
  display: flex;
}

/* ---------- 布局 ---------- */
.cp-list.is-scroll {
  flex-direction: row;
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  .cp-card {
    flex: 0 0 218px;
  }
}

.cp-list.is-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

/* 双列网格：第 1 行「大面额 + 领取胶囊」左右对齐，第 2 行虚线分隔 + 券名/条件，
   彻底消除原先全靠左堆叠、右侧大片空白的廉价感 */
.cp-list.is-grid .cp-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto auto;
  gap: 8px 6px;
  align-items: center;
  padding: 12px 12px 11px;
}

.cp-list.is-grid .cp-card__amount {
  grid-column: 1;
  grid-row: 1;
  min-width: 0;
  padding-right: 0;
  line-height: 1.08;
  text-align: left;
  border-right: 0;
}

.cp-list.is-grid .cp-card__btn {
  grid-column: 2;
  grid-row: 1;
  align-self: center;
  margin-top: 0;
}

.cp-list.is-grid .cp-card__body {
  grid-column: 1 / -1;
  grid-row: 2;
  flex: none;
  padding-top: 7px;
  border-top: 1px dashed rgba(0, 0, 0, 0.1);
}

.cp-list.is-grid.is-dark-bg .cp-card__body {
  border-top-color: rgba(255, 255, 255, 0.18);
}

.cp-list.is-stack {
  flex-direction: column;
}

/* ---------- 券卡 ---------- */
.cp-card {
  position: relative;
  display: flex;
  gap: 10px;
  align-items: center;
  min-width: 0;
  overflow: hidden;
  padding: 12px;
  border: 1px solid rgba(0, 0, 0, 0.06);
}

.cp-list.is-stack .cp-card {
  min-height: 60px;
}

.cp-card.is-dim {
  opacity: 0.72;
}

.cp-card__amount {
  flex: none;
  min-width: 60px;
  padding-right: 10px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.5px;
  text-align: center;
  border-right: 1px dashed rgba(0, 0, 0, 0.1);
}

.cp-list.is-dark-bg .cp-card__amount {
  border-right-color: rgba(255, 255, 255, 0.18);
}

.cp-card__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.cp-card__name {
  overflow: hidden;
  color: #172033;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cp-card__cond {
  overflow: hidden;
  color: #909399;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cp-card__btn {
  flex: none;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  border: 1px solid transparent;
  border-radius: 999px;
}

/* ---------- 风格：经典锯齿撕边 ---------- */
.cp-list.theme-tear .cp-card {
  border-radius: 8px;
}

/* 右侧一排密集半圆缺口。
   🔴 原来用双层 mask（linear + repeating-linear）打缺口，但第二层 mask-size 只有 6px，
   而渐变的不透明段是 8px → 整条始终不透明，**缺口从未渲染出来**，撕边与圆角看起来一模一样。
   改用伪元素 + radial-gradient 画缺口：不依赖 mask-composite，在浅色券底上也能看见。 */
.cp-list.theme-tear .cp-card::after {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 5px;
  content: '';
  pointer-events: none;
  background-image: radial-gradient(circle at 100% 50%, rgba(0, 0, 0, 0.16) 2px, transparent 2.5px);
  background-repeat: repeat-y;
  background-size: 5px 10px;
}

/* ---------- 风格：内凹打孔卡片 ---------- */
.cp-list.theme-punch .cp-card {
  border-radius: 8px;
}

.cp-list.theme-punch .cp-card::before,
.cp-list.theme-punch .cp-card::after {
  position: absolute;
  top: 50%;
  width: 10px;
  height: 20px;
  content: '';
  /* 🔴 打孔缺口：原来写死 #fff，在浅色券底（白/暖米）上完全看不见 —— 三种风格看起来没区别。
     改用半透明深色，在任何浅色券底上都能读出「两侧半圆打孔」。 */
  background: rgba(0, 0, 0, 0.14);
  border-radius: 50%;
  transform: translateY(-50%);
}

.cp-list.theme-punch .cp-card::before { left: -5px; }
.cp-list.theme-punch .cp-card::after { right: -5px; }

/* ---------- 风格：极简圆角卡片 ---------- */
.cp-list.theme-rounded .cp-card {
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(42, 31, 23, 0.06);
}

/* ---------- 风格：黑金尊享 ---------- */
.cp-list.theme-luxe .cp-card {
  border: 1px solid rgba(232, 196, 128, 0.42);
  border-radius: 12px;
  box-shadow: 0 4px 14px rgba(18, 14, 10, 0.22);
}

.cp-list.theme-luxe .cp-card::before {
  position: absolute;
  inset: 3px;
  pointer-events: none;
  content: '';
  border: 1px solid rgba(232, 196, 128, 0.16);
  border-radius: 9px;
}

/* ---------- 风格：国风朱砂 ---------- */
.cp-list.theme-stamp .cp-card {
  border: 1px solid rgba(192, 57, 43, 0.22);
  border-top: 3px solid var(--cp-accent, #c0392b);
  border-radius: 10px;
  box-shadow: 0 2px 8px rgba(140, 56, 36, 0.07);
}

/* ---------- 风格：清爽白卡 ---------- */
.cp-list.theme-split .cp-card {
  border: 1px solid #eceef2;
  border-left: 4px solid var(--cp-accent, #e04832);
  border-radius: 10px;
  box-shadow: 0 3px 12px rgba(23, 32, 51, 0.06);
}
</style>
