<template>
  <div
    class="component-item"
    :class="{
      selected,
      'is-hidden': isHidden,
      'stack-on-top': stackOnTop,
      'spacing-hl': !!spacingHighlight,
      [`spacing-hl--${spacingHighlight}`]: !!spacingHighlight,
    }"
    :style="marginStyle"
    @click.stop="$emit('select')"
  >
    <!--
      🔴 间距高亮（编辑辅助，2026-10-06）
      运营在右侧聚焦「上/右/下/左」某个输入框时，用伪元素在该侧画一道淡色带，
      帮运营判断「我要改的是哪一边」。

      关键约束：**必须是 absolute 定位的伪元素**。
      若改成真实 DOM 节点或改 padding/margin，会把画布上的预览排版顶偏 ——
      高亮是编辑期的辅助信息，不能污染所见即所得的还原度。
      pointer-events:none 保证不影响点选与拖拽。
    -->
    <span v-if="spacingHighlight" class="spacing-hl-band" aria-hidden="true"></span>
    <div v-if="selected" class="component-toolbar" :class="{ 'component-toolbar--below': index === 0 || toolbarAlwaysBelow }">
      <span class="toolbar-label">{{ label }}</span>
      <span class="toolbar-sep" aria-hidden="true"></span>
      <div class="toolbar-actions">
        <button type="button" class="toolbar-btn" :disabled="index === 0" aria-label="上移组件" title="上移" @click.stop="emit('move-up')">
          <el-icon><Top /></el-icon>
        </button>
        <button type="button" class="toolbar-btn" aria-label="下移组件" title="下移" @click.stop="emit('move-down')">
          <el-icon><Bottom /></el-icon>
        </button>
        <button
          v-if="allowSaveAsBlock"
          type="button"
          class="toolbar-btn"
          aria-label="另存为区块"
          title="另存为区块（可复用到其他页）"
          @click.stop="emit('save-as-block')"
        >
          <el-icon><Collection /></el-icon>
        </button>
        <button type="button" class="toolbar-btn" aria-label="复制组件" title="复制" @click.stop="emit('copy')">
          <el-icon><CopyDocument /></el-icon>
        </button>
        <button type="button" class="toolbar-btn toolbar-btn--danger" aria-label="删除组件" title="删除" @click.stop="emit('delete')">
          <el-icon><Delete /></el-icon>
        </button>
      </div>
    </div>
    <div v-if="isHidden" class="hidden-badge">已隐藏</div>
    <div class="component-render" :style="surfaceStyle">
      <!-- 通过 --card-radius 变量下发圆角：只影响组件内的卡片/按钮，背景层永远保持直角 -->
      <div class="component-render-inner" :class="textStyleClass" :style="innerStyle">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Top, Bottom, CopyDocument, Delete, Collection } from '@element-plus/icons-vue'
import type { ComponentStyle } from '@/types/page'
import { supportsShadow } from '../styleCapability'
import { usePageStore } from '@/stores/page'
import '../componentTextStyle.scss'

const pageStore = usePageStore()

const props = withDefaults(defineProps<{
  index: number
  selected: boolean
  label: string
  componentStyle?: ComponentStyle
  /**
   * 组件类型。仅用于**能力门禁**（当前是阴影：`shadow_*` 只对 SHADOW_TYPES 生效）。
   * 不传 = 不做门禁（保持旧行为），避免影响未升级的调用点。
   */
  componentType?: string
  /** 列表类：外壳透明，避免整块白框包住条目（已全局透明，保留字段兼容） */
  shellTransparent?: boolean
  /** 导航栏等：负边距重叠时保持在最上层 */
  stackOnTop?: boolean
  /** 编辑工具条始终显示在组件下方（品牌顶栏） */
  toolbarAlwaysBelow?: boolean
  /** 是否展示「另存为区块」按钮（仅容器类组件由调用方开启） */
  allowSaveAsBlock?: boolean
}>(), { allowSaveAsBlock: false })

const emit = defineEmits<{
  select: []
  delete: []
  copy: []
  'move-up': []
  'move-down': []
  'save-as-block': []
}>()

const isHidden = computed(() => props.componentStyle?.visible === false)

/**
 * 当前是否要画间距高亮，以及高亮哪一侧。
 * 🔴 只有「选中状态下」才画：高亮是「正在编辑这一项」的辅助提示，
 * 未选中组件上画出来会变成一堆噪声。
 * 🔴 负边距（重叠）时这一侧本来就没有空间，用 outline 画在边界上，
 * 避免高亮本身把组件「顶」回去。
 */
const spacingHighlight = computed<'top' | 'right' | 'bottom' | 'left' | null>(() => {
  if (!props.selected) return null
  const f = pageStore.spacingFocus
  if (!f || f.kind !== 'margin') return null
  return f.side
})

function formatMargin(value: unknown) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const marginStyle = computed(() => {
  const s = props.componentStyle || {}
  return {
    marginTop: `${formatMargin(s.margin_top)}px`,
    marginBottom: `${formatMargin(s.margin_bottom)}px`,
    marginLeft: `${formatMargin(s.margin_left)}px`,
    marginRight: `${formatMargin(s.margin_right)}px`,
  }
})

const surfaceStyle = computed(() => {
  // 外壳透明、无内边距，避免「整块白外框」；相对屏幕的间距用外边距
  return {
    paddingTop: '0px',
    paddingBottom: '0px',
    paddingLeft: '0px',
    paddingRight: '0px',
    backgroundColor: 'transparent',
  }
})

const innerStyle = computed(() => {
  const s = props.componentStyle || {}
  const style: Record<string, string> = {}

  const radius = s.border_radius
  if (radius !== undefined && radius !== null) {
    style['--card-radius'] = `${Number(radius)}px`
  }

  if (s.text_color) {
    style['--component-text-color'] = s.text_color
  }
  if (s.font_size !== undefined && s.font_size !== null && Number(s.font_size) > 0) {
    style['--component-font-size'] = `${Number(s.font_size)}px`
  }

  // 暖调环境阴影：shadow_* 字段合成 box-shadow（与小程序端 parseStyle 同规则）
  //
  // 🔴 2026-10-11 加能力门禁：`shadow_*` 只对 `SHADOW_TYPES` 里的组件生效。
  //    此前**无条件**消费 —— 于是清单外组件（如笔记流 note_feed）一旦在历史数据里
  //    残留了阴影值，就变成「外观面板根本不显示阴影控件、两端却照常渲染阴影」，
  //    运营看得见阴影、却找不到任何地方能关掉它（只能改库）。
  //    现在门槛与面板同源（supportsShadow），两端同口径。
  if (supportsShadow(props.componentType)) {
    const sx = Number(s.shadow_x || 0)
    const sy = Number(s.shadow_y || 0)
    const sb = Number(s.shadow_blur || 0)
    const ss = Number(s.shadow_spread || 0)
    const sc = typeof s.shadow_color === 'string' && s.shadow_color ? s.shadow_color : 'rgba(0, 0, 0, 0)'
    if (sx !== 0 || sy !== 0 || sb !== 0 || ss !== 0) {
      style['--component-shadow'] = `${sx}px ${sy}px ${sb}px ${ss}px ${sc}`
    }
  }

  return style
})

const textStyleClass = computed(() => {
  const s = props.componentStyle || {}
  return {
    'has-text-color': !!s.text_color,
    'has-text-size': Number(s.font_size) > 0,
  }
})
</script>

<style scoped>
.component-item {
  position: relative;
  cursor: pointer;
  /* 🔴 2026-10-06 修正：`outline` 本身**不可动画**（可过渡的只有 outline-color），
     原来写 `transition: outline 0.15s` 实际不生效，鼠标扫过时选中框是「跳」出来的。
     改为显式列出真正可过渡的属性。 */
  transition: outline-color 0.15s ease, box-shadow 0.15s ease;
}
/* hover 用极淡实线，不再是蓝色虚线（虚线在小屏上会显脏）。
   🔴 与 selected 的区分从「粗细」改为**颜色深浅 + 无附加层**：
   密集长页上划过时，一串组件同时亮起同款描边才是噪声的真正来源。 */
.component-item:hover {
  outline: 1px solid color-mix(in srgb, var(--color-primary) 26%, transparent);
  outline-offset: 2px;
}
.component-item.is-hidden .component-render {
  opacity: 0.42;
}
.hidden-badge {
  position: absolute;
  top: 6px;
  left: 6px;
  z-index: 3;
  padding: 1px 6px;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  background: #909399;
  border-radius: 4px;
}
.component-item.stack-on-top {
  z-index: 10;
}
.component-item.selected {
  z-index: 2;
  /*
   * 1.5px 品牌色实线 + 极轻外发光。
   * 🔴 2026-10-06 补上注释里说了但一直没写的 box-shadow ——
   *    之前只有实线，hover 也是实线，只差粗细与透明度；
   *    现在选中多一层 6px 的极淡主色光晕，hover 完全没有这一层，
   *    「鼠标经过」与「正在编辑」在密集长页上也能一眼分开。
   * 用 outline 而非 border：border 会参与布局（撑宽 3px、影响相邻元素位置）。
   */
  outline: 1.5px solid var(--color-primary);
  outline-offset: 2px;
  border-radius: 3px;
  box-shadow: 0 0 0 6px color-mix(in srgb, var(--color-primary) 9%, transparent);
}
.component-item.stack-on-top.selected {
  z-index: 11;
}

/* ---------------- 间距高亮（编辑辅助，2026-10-06） ----------------
   🔴 全部用 absolute 定位的伪元素 / 子节点，**绝不进文档流**：
   进流会把相邻组件顶偏，画布就不再是「所见即所得」了。
   定位用负值 outset 到 margin 那一侧，正好压在间距区域上。 */
.spacing-hl-band {
  position: absolute;
  z-index: 6;
  pointer-events: none;
  background: color-mix(in srgb, var(--el-color-primary, #b4430f) 16%, transparent);
  border: 1px dashed color-mix(in srgb, var(--el-color-primary, #b4430f) 55%, transparent);
  border-radius: 3px;
  animation: spacing-hl-in 0.16s ease-out;
}

@keyframes spacing-hl-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

.component-item.spacing-hl--top .spacing-hl-band {
  top: -14px;
  right: -4px;
  left: -4px;
  height: 12px;
}
.component-item.spacing-hl--bottom .spacing-hl-band {
  right: -4px;
  bottom: -14px;
  left: -4px;
  height: 12px;
}
.component-item.spacing-hl--left .spacing-hl-band {
  top: -4px;
  bottom: -4px;
  left: -14px;
  width: 12px;
}
.component-item.spacing-hl--right .spacing-hl-band {
  top: -4px;
  right: -14px;
  bottom: -4px;
  width: 12px;
}

/* 浅色毛玻璃工具条：贴右上角，不再是黑底大色块 */
.component-toolbar {
  position: absolute;
  /*
   * 🔴 2026-10-06 统一放**右下方**。
   * 原来贴右上（top:-32px; right:0），而负边距/吸顶类组件的上方往往压着
   * **上一个组件**，工具条会被误认成上面那个的操作条（归属混淆）。
   * 放下方：下方始终是本组件之后的空白，归属无歧义。
   * 仍用 absolute（不进文档流）→ 不会把相邻组件顶偏，保持「所见即所得」。
   */
  bottom: -32px;
  right: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 4px 0 9px;
  z-index: 20;
  white-space: nowrap;
  background: rgb(255 255 255 / 82%);
  border: 1px solid rgb(42 31 23 / 8%);
  border-radius: 8px;
  box-shadow: 0 4px 14px rgb(42 31 23 / 12%);
  backdrop-filter: blur(10px) saturate(1.4);
}

/* 工具条默认已在下方（见 .component-toolbar）。
   保留这个修饰类：ComponentItem 一律传 toolbarBelow=true，
   语义上「默认下方」由基类承担，这里的 class 只作显式标记，
   万一将来某个组件要回到上方，改一处即可，不必动基类。 */
.component-toolbar--below {
  top: auto;
  bottom: -32px;
}

.toolbar-label {
  color: #2a1f17;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.1px;
}

.toolbar-sep {
  width: 1px;
  height: 12px;
  background: rgb(42 31 23 / 12%);
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 1px;
}

.toolbar-btn {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 20px;
  padding: 0;
  color: #6b5b4e;
  font-size: 13px;
  background: transparent;
  border: 0;
  border-radius: 5px;
  cursor: pointer;
  transition: color 0.14s, background 0.14s;
}

.toolbar-btn:hover:not(:disabled) {
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, #fff);
}

.toolbar-btn:disabled {
  opacity: 0.32;
  cursor: not-allowed;
}

.toolbar-btn--danger:hover:not(:disabled) {
  color: #c0392b;
  background: #fdeef0;
}
.component-render {
  min-height: 20px;
  /* 不再给外壳加阴影/描边，避免「整块外框」 */
  box-shadow: none;
  background: transparent;
}
.component-render-inner {
  display: flow-root;
  min-width: 0;
  overflow: visible;
  /* 暖调环境阴影由 innerStyle 注入 --component-shadow；未配置时为 none */
  box-shadow: var(--component-shadow, none);
}
</style>
