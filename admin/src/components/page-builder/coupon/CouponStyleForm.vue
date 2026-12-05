<template>
  <div class="cp-style">
    <!-- ============ 精选模版（一键套用配色 + 风格） ============ -->
    <div class="cp-sfield">
      <label class="cp-slabel">
        精选模版
        <FieldHint text="一键套用整套配色与票券风格，套用后仍可在下方微调字号、颜色与布局。" />
      </label>
      <div class="cp-preset-grid">
        <button
          v-for="preset in PRESETS"
          :key="preset.id"
          type="button"
          class="cp-preset"
          :class="{ 'is-on': isPresetActive(preset) }"
          @click="applyPreset(preset)"
        >
          <span
            class="cp-preset__card"
            :class="`is-${preset.theme}`"
            :style="{ background: preset.bg_color }"
          >
            <span class="cp-preset__top">
              <span class="cp-preset__amt" :style="{ color: preset.amount_color }">¥30</span>
              <span
                class="cp-preset__btn"
                :style="{ background: preset.btn_color, color: isLightHex(preset.btn_color) ? '#2b1b12' : '#fff' }"
              >领取</span>
            </span>
            <span
              class="cp-preset__meta"
              :style="{ color: isLightHex(preset.bg_color) ? '#6b5b4e' : 'rgba(255,255,255,0.78)' }"
            >新人专享 · 满99可用</span>
          </span>
          <span class="cp-preset__foot">
            <span class="cp-preset__name">{{ preset.name }}</span>
            <span class="cp-preset__tag">{{ preset.tag }}</span>
          </span>
        </button>
      </div>
    </div>

    <!-- ============ 排列布局 ============ -->
    <div class="cp-sfield">
      <label class="cp-slabel">
        排列布局
        <FieldHint text="横向滑动最省高度；双列网格信息密度高；纵向平铺每张能放更多信息。" />
      </label>
      <div class="cp-layout-row">
        <button
          v-for="opt in LAYOUT_OPTIONS"
          :key="opt.value"
          type="button"
          class="cp-layout"
          :class="{ 'is-on': config.layout === opt.value }"
          @click="patch({ layout: opt.value })"
        >
          <span class="cp-layout__demo" :class="`is-${opt.value}`">
            <i v-for="n in (opt.value === 'grid' ? 4 : 3)" :key="n" />
          </span>
          <span class="cp-layout__label">{{ opt.label }}</span>
        </button>
      </div>
    </div>

    <!-- ============ 票券风格 ============ -->
    <div class="cp-sfield">
      <label class="cp-slabel">
        票券风格
        <FieldHint text="撕边最有票券感；打孔更柔和；极简圆角最干净。风格只影响外观，不影响领取逻辑。" />
      </label>
      <div class="cp-theme-row">
        <button
          v-for="opt in THEME_OPTIONS"
          :key="opt.value"
          type="button"
          class="cp-theme"
          :class="{ 'is-on': config.theme === opt.value }"
          @click="patch({ theme: opt.value })"
        >
          <span class="cp-theme__demo" :class="`is-${opt.value}`">
            <span class="cp-theme__amount">¥30</span>
            <span class="cp-theme__body"></span>
          </span>
          <span class="cp-theme__label">{{ opt.label }}</span>
        </button>
      </div>
    </div>

    <!-- ============ 文字与色彩 ============ -->
    <div class="cp-sfield">
      <label class="cp-slabel">字号</label>
      <div class="cp-size-row">
        <div class="cp-size">
          <span class="cp-size__label">标题</span>
          <NumSliderRow
            :model-value="config.title_size"
            :min="TITLE_SIZE.min"
            :max="TITLE_SIZE.max"
            :step="TITLE_SIZE.step"
            :fallback="TITLE_SIZE.fallback"
            @update:model-value="(v: number) => patch({ title_size: v })"
          />
        </div>
        <div class="cp-size">
          <span class="cp-size__label">面额</span>
          <NumSliderRow
            :model-value="config.amount_size"
            :min="AMOUNT_SIZE.min"
            :max="AMOUNT_SIZE.max"
            :step="AMOUNT_SIZE.step"
            :fallback="AMOUNT_SIZE.fallback"
            @update:model-value="(v: number) => patch({ amount_size: v })"
          />
        </div>
        <div class="cp-size">
          <span class="cp-size__label">券名</span>
          <NumSliderRow
            :model-value="config.desc_size"
            :min="DESC_SIZE.min"
            :max="DESC_SIZE.max"
            :step="DESC_SIZE.step"
            :fallback="DESC_SIZE.fallback"
            @update:model-value="(v: number) => patch({ desc_size: v })"
          />
        </div>
      </div>
      <div class="cp-hint">
        「券名」同时控制券名与下方使用条件，券名比条件大 1px。
      </div>
    </div>

    <div class="cp-sfield">
      <label class="cp-slabel">
        色彩
        <FieldHint text="已领取 / 已抢光的券会自动置灰并弱化按钮，灰度由系统按底色自动算，无需单独配。" />
      </label>
      <div class="cp-color">
        <span class="cp-color__label">券背景</span>
        <ColorPickerField
          class="cp-color__ctrl"
          :model-value="config.bg_color"
          :show-alpha="true"
          :default-value="DEFAULTS.bg_color"
          @update:model-value="(v: string) => patch({ bg_color: v })"
        />
      </div>
      <div class="cp-color">
        <span class="cp-color__label">金额色</span>
        <ColorPickerField
          class="cp-color__ctrl"
          :model-value="config.amount_color"
          :show-alpha="true"
          :default-value="DEFAULTS.amount_color"
          @update:model-value="(v: string) => patch({ amount_color: v })"
        />
      </div>
      <div class="cp-color">
        <span class="cp-color__label">按钮色</span>
        <ColorPickerField
          class="cp-color__ctrl"
          :model-value="config.btn_color"
          :show-alpha="true"
          :default-value="DEFAULTS.btn_color"
          @update:model-value="(v: string) => patch({ btn_color: v })"
        />
      </div>
    </div>

    <!-- ============ 间距 ============ -->
    <div class="cp-sfield">
      <label class="cp-slabel">间距</label>
      <div class="cp-size">
        <span class="cp-size__label">卡片间距</span>
        <NumSliderRow
          :model-value="config.card_gap"
          :min="GAP.min"
          :max="GAP.max"
          :step="GAP.step"
          :fallback="GAP.fallback"
          @update:model-value="(v: number) => patch({ card_gap: v })"
        />
      </div>
      <div class="cp-size">
        <span class="cp-size__label">内边距</span>
        <NumSliderRow
          :model-value="config.block_padding"
          :min="PADDING.min"
          :max="PADDING.max"
          :step="PADDING.step"
          :fallback="PADDING.fallback"
          @update:model-value="(v: number) => patch({ block_padding: v })"
        />
      </div>
      <div class="cp-hint">
        「内边距」是组件四周（上下左右）的内边距；组件与页面其它模块之间的间距请在下方「外边距」里调。
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ColorPickerField from '../ColorPickerField.vue'
import FieldHint from '../FieldHint.vue'
// ⚠️ NumSliderRow 在 props/ 目录，不在本目录；写 ./NumSliderRow.vue 会在vite build
//    报Could not resolve（vue-tsc 查不出相对路径解析失败）。
import NumSliderRow from '../props/NumSliderRow.vue'
import {
  COUPON_AMOUNT_SIZE,
  COUPON_DEFAULT_PROPS,
  COUPON_DESC_SIZE,
  COUPON_GAP,
  COUPON_LAYOUT_OPTIONS,
  COUPON_PADDING,
  COUPON_PRESETS,
  COUPON_THEME_OPTIONS,
  COUPON_TITLE_SIZE,
  type CouponPreset,
  type CouponProps,
} from '../coupon/couponSchema'

/**
 * 优惠券「样式」窗格。
 * 需求明确要求把「标题字号 / 内容字号 / 样式（横向纵向）」从内容面板迁到这里 ——
 * 这三项此前混在内容页签里，导致运营改字号要穿过数据源配置。
 */
const props = defineProps<{ config: CouponProps }>()
const emit = defineEmits<{ patch: [partial: Record<string, unknown>] }>()

const PRESETS = COUPON_PRESETS
const LAYOUT_OPTIONS = COUPON_LAYOUT_OPTIONS
const THEME_OPTIONS = COUPON_THEME_OPTIONS
const TITLE_SIZE = COUPON_TITLE_SIZE
const AMOUNT_SIZE = COUPON_AMOUNT_SIZE
const DESC_SIZE = COUPON_DESC_SIZE
const GAP = COUPON_GAP
const PADDING = COUPON_PADDING
const DEFAULTS = COUPON_DEFAULT_PROPS

function patch(partial: Record<string, unknown>) {
  emit('patch', partial)
}

function isLightHex(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim())
  if (!m) return true
  const n = parseInt(m[1], 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62
}

function isPresetActive(preset: CouponPreset): boolean {
  return (
    props.config.theme === preset.theme &&
    props.config.bg_color.toUpperCase() === preset.bg_color.toUpperCase() &&
    props.config.amount_color.toUpperCase() === preset.amount_color.toUpperCase()
  )
}

function applyPreset(preset: CouponPreset) {
  patch({
    theme: preset.theme,
    bg_color: preset.bg_color,
    amount_color: preset.amount_color,
    btn_color: preset.btn_color,
    title_size: 15,
    amount_size: preset.amount_size,
    desc_size: preset.desc_size,
    card_gap: 10,
    block_padding: 10,
  })
}
</script>

<style lang="scss" scoped>
.cp-sfield {
  margin-top: 14px;
}

.cp-sfield:first-child {
  margin-top: 2px;
}

.cp-slabel {
  display: flex;
  align-items: center;
  margin-bottom: 7px;
  font-size: 12px;
  color: #6b5b4e;
}

.cp-hint {
  margin-top: 6px;
  font-size: 11px;
  line-height: 1.5;
  color: #a89c8d;
}

/* ---------- 布局 ---------- */
.cp-layout-row {
  display: flex;
  gap: 6px;
}

.cp-layout {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 5px;
  align-items: center;
  padding: 8px 3px 6px;
  cursor: pointer;
  background: #fff;
  border: 1px solid #e8e2d9;
  border-radius: 8px;

  &:hover {
    border-color: #d8cfc2;
  }

  &.is-on {
    background: #fdf6f1;
    border-color: var(--el-color-primary, #c08e6e);
  }
}

.cp-layout__demo {
  display: grid;
  gap: 3px;
  width: 100%;
  height: 32px;
  padding: 3px;
  background: #f7f3ec;
  border-radius: 5px;

  i {
    display: block;
    background: #e8b4ae;
    border-radius: 2px;
  }
}

.cp-layout__demo.is-scroll {
  grid-template-columns: repeat(3, 1fr);
  grid-auto-flow: column;
}

.cp-layout__demo.is-grid {
  grid-template-columns: repeat(2, 1fr);
}

.cp-layout__demo.is-stack {
  grid-template-rows: repeat(3, 1fr);
}

.cp-layout__label {
  font-size: 11px;
  color: #6b5b4e;
}

.cp-layout.is-on .cp-layout__label {
  font-weight: 600;
  color: var(--el-color-primary, #c08e6e);
}

/* ---------- 精选模版（2 列可视画廊） ---------- */
.cp-preset-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.cp-preset {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px;
  text-align: left;
  cursor: pointer;
  background: #fff;
  border: 1.5px solid #e8e2d9;
  border-radius: 10px;
  transition: border-color 0.16s, box-shadow 0.16s, transform 0.12s;

  &:hover {
    border-color: #d2c5b4;
    box-shadow: 0 2px 8px rgba(42, 31, 23, 0.06);
  }

  &.is-on {
    background: #fdf8f3;
    border-color: var(--el-color-primary, #c08e6e);
    box-shadow: 0 0 0 2px rgba(192, 142, 110, 0.16);
  }
}

.cp-preset__card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  padding: 7px 8px;
  overflow: hidden;
  border: 1px solid rgba(0, 0, 0, 0.07);
  border-radius: 7px;

  &.is-stamp {
    border-top: 2.5px solid #c0392b;
  }

  &.is-luxe {
    border-color: rgba(232, 196, 128, 0.45);
  }

  &.is-split {
    border-left: 3px solid #e04832;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
  }
}

.cp-preset__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

.cp-preset__amt {
  font-size: 14px;
  font-weight: 800;
  line-height: 1;
}

.cp-preset__btn {
  padding: 2px 6px;
  font-size: 9px;
  font-weight: 700;
  line-height: 1.2;
  border-radius: 999px;
}

.cp-preset__meta {
  overflow: hidden;
  font-size: 9.5px;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cp-preset__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 0 2px;
}

.cp-preset__name {
  font-size: 11.5px;
  font-weight: 600;
  color: #3f3a35;
}

.cp-preset__tag {
  font-size: 9.5px;
  color: #a89c8d;
}

.cp-preset.is-on .cp-preset__name {
  color: var(--el-color-primary, #c08e6e);
}

/* ---------- 票券风格（3 列 × 2 行） ---------- */
.cp-theme-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.cp-theme {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 5px;
  align-items: center;
  padding: 8px 3px 6px;
  cursor: pointer;
  background: #fff;
  border: 1px solid #e8e2d9;
  border-radius: 8px;

  &:hover {
    border-color: #d8cfc2;
  }

  &.is-on {
    background: #fdf6f1;
    border-color: var(--el-color-primary, #c08e6e);
  }
}

.cp-theme__demo {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  height: 26px;
  overflow: hidden;
  background: #ffeceb;
  border: 1px solid #f6d5d2;
}

.cp-theme__amount {
  flex: none;
  width: 24%;
  font-size: 10px;
  font-weight: 700;
  color: #f56c6c;
  text-align: center;
}

.cp-theme__body {
  flex: 1;
  height: 12px;
  background: rgba(245, 108, 108, 0.28);
  border-radius: 2px;
}

/* 经典锯齿撕边：右缘一排密集半圆缺口（与画布/真机同一画法） */
.cp-theme__demo.is-tear::after {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 4px;
  content: '';
  background-image: radial-gradient(circle at 100% 50%, rgba(0, 0, 0, 0.16) 1.5px, transparent 2px);
  background-repeat: repeat-y;
  background-size: 4px 7px;
}

/* 内凹打孔：左右各一个半圆缺口。
   ⚠️ 别写死 #fff —— 小样底色是浅粉，白点几乎看不见，用户会以为三档风格没区别。 */
.cp-theme__demo.is-punch::before,
.cp-theme__demo.is-punch::after {
  position: absolute;
  top: 50%;
  z-index: 1;
  width: 8px;
  height: 16px;
  content: '';
  background: rgba(0, 0, 0, 0.14);
  border-radius: 50%;
  transform: translateY(-50%);
}

.cp-theme__demo.is-punch::before { left: -4px; }
.cp-theme__demo.is-punch::after { right: -4px; }

/* 极简圆角 */
.cp-theme__demo.is-rounded {
  border-radius: 7px;
}

.cp-theme__label {
  font-size: 11px;
  color: #6b5b4e;
}

.cp-theme.is-on .cp-theme__label {
  font-weight: 600;
  color: var(--el-color-primary, #c08e6e);
}

/* ---------- 字号 / 间距 ---------- */
.cp-size-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cp-size {
  display: flex;
  gap: 8px;
  align-items: center;
}

.cp-size__label {
  flex: none;
  width: 52px;
  font-size: 12px;
  color: #8a7d6f;
}

/* ---------- 颜色 ---------- */
.cp-color {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 7px;
}

.cp-color__label {
  flex: none;
  width: 52px;
  font-size: 12px;
  color: #8a7d6f;
}

.cp-color__ctrl {
  flex: 1;
  min-width: 0;
}
</style>
