<template>
  <div class="fbs">
    <!-- ① 样式 -->
    <div class="fbs-sec">
      <div class="fbs-sec__title">按钮样式</div>

      <div class="fbs-row">
        <span class="fbs-label">形态</span>
        <div class="fbs-seg">
          <button
            v-for="s in SHAPES"
            :key="s.value"
            type="button"
            class="fbs-seg__btn"
            :class="{ 'is-active': d.shape === s.value }"
            @click="patch({ shape: s.value })"
          >
            <span class="fbs-seg__demo" :class="`fbs-seg__demo--${s.value}`"></span>
            {{ s.label }}
          </button>
        </div>
      </div>
      <p class="fbs-hint">
        <template v-if="d.shape === 'pill'">
          胶囊形态会显示「展示文案」；留空文案时自动退化为圆形图标。
        </template>
        <template v-else>圆形只显示图标，展示文案会被忽略。</template>
      </p>

      <div class="fbs-row">
        <span class="fbs-label">尺寸</span>
        <NumSliderRow
          :model-value="d.size"
          :min="44"
          :max="72"
          unit="px"
          @update:model-value="(v: number) => patch({ size: v })"
        />
      </div>
      <p class="fbs-hint">触控区域建议不小于 44×44 px（当前下限已按此设定）。</p>

      <div class="fbs-row">
        <span class="fbs-label">背景色</span>
        <ColorPickerField :model-value="d.color" @update:model-value="(v: string) => patch({ color: v })" />
      </div>
      <div class="fbs-row">
        <span class="fbs-label">图标色</span>
        <ColorPickerField :model-value="d.icon_color" @update:model-value="(v: string) => patch({ icon_color: v })" />
      </div>
      <div class="fbs-row">
        <span class="fbs-label">文字色</span>
        <ColorPickerField :model-value="d.text_color" @update:model-value="(v: string) => patch({ text_color: v })" />
      </div>

      <div class="fbs-row">
        <span class="fbs-label">阴影</span>
        <el-select :model-value="d.shadow" size="small" style="width: 130px" @change="(v: string) => patch({ shadow: v })">
          <el-option label="无" value="none" />
          <el-option label="轻" value="soft" />
          <el-option label="重" value="strong" />
        </el-select>
      </div>
    </div>

    <div class="fbs-divider"></div>

    <!-- ② 交互 -->
    <div class="fbs-sec">
      <div class="fbs-sec__title">停靠与行为</div>

      <div class="fbs-dock">
        <button
          v-for="spot in DOCK_SPOTS"
          :key="spot.value"
          type="button"
          class="fbs-dock__spot"
          :class="[`fbs-dock__spot--${spot.anchor}`, { 'is-active': d.dock === spot.value }]"
          :style="spot.style"
          :title="spot.label"
          @click="patch({ dock: spot.value })"
        >
          {{ spot.short }}
        </button>
      </div>
      <p class="fbs-hint">点小屏幕上的位置即可停靠；实际位置会自动避开底部导航与安全区。</p>

      <div class="fbs-row">
        <span class="fbs-label">{{ offsetXLabel }}</span>
        <NumSliderRow
          :model-value="d.offset_x"
          :min="0"
          :max="80"
          unit="px"
          @update:model-value="(v: number) => patch({ offset_x: v })"
        />
      </div>
      <div class="fbs-row">
        <span class="fbs-label">{{ offsetYLabel }}</span>
        <NumSliderRow
          :model-value="d.offset_y"
          :min="0"
          :max="400"
          unit="px"
          @update:model-value="(v: number) => patch({ offset_y: v })"
        />
      </div>

      <div class="fbs-row fbs-row--switch">
        <span class="fbs-label">避让底部导航</span>
        <el-switch :model-value="d.avoid_nav" @change="(v: boolean) => patch({ avoid_nav: v })" />
      </div>
      <p class="fbs-hint">开启后按钮会自动上移，避开 TabBar 与 iPhone 底部安全区。</p>

      <div class="fbs-row fbs-row--switch">
        <span class="fbs-label">可拖动</span>
        <el-switch :model-value="d.draggable" @change="(v: boolean) => patch({ draggable: v })" />
      </div>
      <p class="fbs-hint">
        开启后长按可拖到任意位置，松手吸附左右边缘；拖拽与点击已区分，松手不会误触发动作。
      </p>

      <div class="fbs-row fbs-row--switch">
        <span class="fbs-label">自动收边</span>
        <el-switch :model-value="d.edge_hide" @change="(v: boolean) => patch({ edge_hide: v })" />
      </div>
      <template v-if="d.edge_hide">
        <div class="fbs-row">
          <span class="fbs-label">收边延迟</span>
          <NumSliderRow
            :model-value="d.edge_delay"
            :min="800"
            :max="10000"
            :step="200"
            unit="ms"
            @update:model-value="(v: number) => patch({ edge_delay: v })"
          />
        </div>
        <p class="fbs-hint">空闲这么久后半藏进屏幕边缘。收边状态下第一次点击只展开，第二次才执行动作。</p>
      </template>

      <div class="fbs-row fbs-row--switch">
        <span class="fbs-label">滚动后出现</span>
        <el-switch :model-value="d.show_after_scroll" @change="(v: boolean) => patch({ show_after_scroll: v })" />
      </div>
      <template v-if="d.show_after_scroll">
        <div class="fbs-row">
          <span class="fbs-label">出现阈值</span>
          <NumSliderRow
            :model-value="d.scroll_threshold"
            :min="100"
            :max="3000"
            :step="50"
            unit="px"
            @update:model-value="(v: number) => patch({ scroll_threshold: v })" />
        </div>
        <p class="fbs-hint">页面下滑超过该距离后才显示（回到顶部按钮的常见做法）。</p>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 悬浮按钮 · 样式 / 交互面板（注册在 `PropsPanel.stylePanelMap`）
 * ============================================================================
 * 🔴 为什么要抽出来：重构前 `stylePanelMap` **没有登记 FloatButton**，
 *    于是「按钮形态 / 颜色 / 停靠 / 边距 / 拖动 / 收边」全部挤在**内容页签**里，
 *    一级「样式」页签对悬浮按钮一片空白 —— 这正是"信息层级混乱"的根因。
 *
 * 契约与其它 StyleProps 一致：`:props` 进、`@update` 出（局部 patch）。
 */
import { computed } from 'vue'
import NumSliderRow from './NumSliderRow.vue'
import ColorPickerField from '../ColorPickerField.vue'
import { normalizeFloatButtonProps } from '../floatButton/floatButtonSchema'

const props = defineProps<{ props: Record<string, any> }>()
const emit = defineEmits<{ update: [value: Record<string, any>] }>()

const d = computed(() => normalizeFloatButtonProps(props.props))
const patch = (p: Record<string, unknown>) => emit('update', p)

const SHAPES = [
  { value: 'circle' as const, label: '圆形图标' },
  { value: 'pill' as const, label: '图标＋文字胶囊' },
]

/** 可视化停靠：在一个迷你屏幕里点位置 */
const DOCK_SPOTS = [
  { value: 'right_bottom' as const, label: '右下角', short: '右下', anchor: 'bottom', style: { right: '8px', bottom: '8px' } },
  { value: 'left_bottom' as const, label: '左下角', short: '左下', anchor: 'bottom', style: { left: '8px', bottom: '8px' } },
  { value: 'right_middle' as const, label: '右侧中部', short: '右中', anchor: 'middle', style: { right: '8px', top: '50%' } },
  { value: 'left_middle' as const, label: '左侧中部', short: '左中', anchor: 'middle', style: { left: '8px', top: '50%' } },
]

const offsetXLabel = computed(() => (d.value.dock.includes('left') ? '距左侧' : '距右侧'))
const offsetYLabel = computed(() => (d.value.dock.includes('middle') ? '垂直偏移' : '距底部'))
</script>

<style scoped>
.fbs {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.fbs-sec {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.fbs-sec__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
}
.fbs-divider {
  height: 1px;
  background: var(--saas-border);
}
.fbs-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.fbs-row--switch {
  justify-content: space-between;
}
.fbs-label {
  flex: none;
  width: 68px;
  font-size: 12px;
  color: var(--saas-ink-2);
}
.fbs-hint {
  margin: -2px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--saas-ink-3);
}

/* 形态分段 */
.fbs-seg {
  display: inline-flex;
  gap: 6px;
}
.fbs-seg__btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  font-size: 12px;
  cursor: pointer;
  appearance: none;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-surface);
  color: var(--saas-ink-2);
}
.fbs-seg__btn.is-active {
  border-color: #e65308;
  color: var(--saas-ink);
  font-weight: 600;
  box-shadow: 0 0 0 1px #e65308;
}
.fbs-seg__demo {
  display: inline-block;
  background: var(--saas-ink-3);
}
.fbs-seg__demo--circle {
  width: 12px;
  height: 12px;
  border-radius: 50%;
}
.fbs-seg__demo--pill {
  width: 22px;
  height: 12px;
  border-radius: 99px;
}

/* 可视化停靠 */
.fbs-dock {
  position: relative;
  height: 132px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  background: repeating-linear-gradient(180deg, #fff, #fff 21px, #f1f5f9 21px, #f1f5f9 22px);
  overflow: hidden;
}
.fbs-dock__spot {
  position: absolute;
  padding: 3px 8px;
  font-size: 11px;
  cursor: pointer;
  appearance: none;
  border: 1px dashed var(--saas-border-strong);
  border-radius: 99px;
  background: #fff;
  color: var(--saas-ink-3);
}
.fbs-dock__spot--middle {
  transform: translateY(-50%);
}
.fbs-dock__spot.is-active {
  border-style: solid;
  border-color: #e65308;
  background: #fff4ec;
  color: #b4430f;
  font-weight: 600;
}
</style>
