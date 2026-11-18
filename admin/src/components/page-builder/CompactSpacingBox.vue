<template>
  <div class="csb" :class="{ 'is-disabled': disabled }">
    <!-- ============ 紧凑单行：名称 / 数值 / px / 链条 / 展开 ============ -->
    <div class="csb__row">
      <span class="csb__title">
        {{ label }}
        <el-tooltip v-if="hint" :content="hint" placement="top" :show-after="200">
          <span class="csb__q" :aria-label="`${label} 说明`" role="button" tabindex="0">?</span>
        </el-tooltip>
      </span>

      <!-- 数值框不再铺满整行：固定窄宽，右侧留给工具按钮 -->
      <el-input-number
        class="csb__num"
        :model-value="unifiedValue"
        :min="unifiedMin"
        :max="max"
        size="small"
        :controls="false"
        :disabled="disabled"
        :aria-label="`${label} 数值`"
        @change="(v: number | undefined) => onUnifiedInput(v)"
        @focus="emit('side-focus', null)"
        @blur="emit('side-focus', null)"
      />
      <span class="csb__unit">px</span>

      <!-- 链条图标表达联动状态（不是文字标签，窄栏放不下） -->
      <el-tooltip :content="linkedStateTip" placement="top" :show-after="200">
        <button
          type="button"
          class="csb__tool csb__tool--link"
          :class="{ 'is-on': linked }"
          :disabled="disabled"
          :aria-label="linked ? `${label}：四向联动，点击改为分别设置` : `${label}：分别设置，点击改为四向联动`"
          :aria-pressed="linked"
          @click="onToggleLinked"
        >
          <el-icon><component :is="linked ? Lock : Unlock" /></el-icon>
        </button>
      </el-tooltip>

      <!-- 展开 / 收起：只控制「详情区是否可见」，与联动状态完全无关 -->
      <button
        type="button"
        class="csb__tool csb__tool--fold"
        :class="{ 'is-on': expanded }"
        :disabled="disabled"
        :aria-label="expanded ? `收起${label}四向详情` : `展开${label}四向详情（不改变联动状态）`"
        :aria-expanded="expanded"
        @click="onToggleFold"
      >
        <el-icon><ArrowDown v-if="!expanded" /><ArrowUp v-else /></el-icon>
      </button>
    </div>

    <!--
      折叠态摘要（需求 6.8）：
      四边相同 → 只显示单值；四边不同 → 「上8 · 右16 · 下8 · 左16」。
      🔴 之前这里恒取 top，另外三向的差异被完全隐藏 ——
         用户看到「8」以为四边都是 8，展开才发现另外三个不一样。
      ⚠️ 也不允许「都显示 0」：那会让真实配置看起来像没配。
    -->
    <p v-if="!expanded" class="csb__summary">
      <template v-if="allSame">{{ unifiedValue }}px · 四向一致</template>
      <template v-else>上{{ valueOf('top') }} · 右{{ valueOf('right') }} · 下{{ valueOf('bottom') }} · 左{{ valueOf('left') }}</template>
      <span class="csb__summary-tag">{{ linked ? '四向联动' : '分别设置' }}</span>
    </p>

    <!-- ============ 展开：两列 × 带上/右/下/左 明确标签 ============
         🔴 不用 v-if：保留实例，展开/收起只是高度变化，下方字段不跳位。
         🔴 不用纯箭头表达方向 —— 箭头在四宫格里要靠位置猜「这是上还是下」，
            窄面板下极易误读。这里每格带「上/右/下/左」文字标签。 -->
    <div class="csb__fold" :class="{ 'is-closed': !expanded }">
      <div class="csb__fold-inner">
        <div class="csb__grid">
          <label v-for="side in SIDES" :key="side.key" class="csb__cell">
            <span class="csb__side">{{ side.label }}</span>
            <el-input-number
              class="csb__cell-num"
              :model-value="valueOf(side.key)"
              :min="minOf(side.key)"
              :max="max"
              size="small"
              :controls="false"
              :disabled="disabled"
              :aria-label="`${label} ${side.label}侧`"
              @change="(v: number | undefined) => onInput(side.key, v)"
              @focus="emit('side-focus', side.key)"
              @blur="emit('side-focus', null)"
            />
          </label>
        </div>
        <p v-if="linked" class="csb__linked-note">四向联动中，改任意一值即同步全部方向。</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Lock, Unlock, ArrowDown, ArrowUp } from '@element-plus/icons-vue'

/**
 * 间距输入：统一 / 独立双态（2026-10-06 样式 Tab 降噪新增 → 同日二次增强 →
 *                    第三轮重做布局与回显）。
 *
 * 🔴 为什么不一直平铺四宫格：四向各一个输入框 = 44px + 标题行，
 * 外边距 + 内边距两组就是 ~100px，占掉侧栏近三分之一。
 * 而绝大多数页面**四向就是同一个值**（外边距 0 / 20 这种），
 * 让运营为「反正都填 20」去点四个框，是纯浪费。
 * → 默认收起为**一行统一值**，右侧链条/箭头两个小按钮切态。
 *
 * 顺序刻意按 **上 右 下 左**（顺时针，与 Figma / CSS margin 速记一致）。
 */
const SIDES = [
  { key: 'top' as const, label: '上' },
  { key: 'right' as const, label: '右' },
  { key: 'bottom' as const, label: '下' },
  { key: 'left' as const, label: '左' },
]

export type SpacingSide = (typeof SIDES)[number]['key']

const props = withDefaults(
  defineProps<{
    /** 四向当前值（缺失按 0 处理；⚠️ 别用 `||0` 读「空字符串」以外的脏值） */
    modelValue?: Record<string, unknown>
    label?: string
    hint?: string
    /** 允许负值（外边距可用于与相邻组件重叠） */
    allowNegative?: boolean
    max?: number
    disabled?: boolean
    /** 四向等比联动；受控于父组件的 v-model:linked */
    linked?: boolean
  }>(),
  {
    modelValue: () => ({}),
    label: '',
    hint: '',
    allowNegative: false,
    max: 100,
    disabled: false,
    linked: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, number>]
  'update:linked': [value: boolean]
  /** 聚焦某个方向（null = 失焦/统一态）。用于画布高亮对应间距，纯编辑辅助。 */
  'side-focus': [side: SpacingSide | null]
}>()

function num(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function valueOf(side: SpacingSide): number {
  return num(props.modelValue?.[side])
}

function minOf(side: SpacingSide): number {
  // 只有「外边距」允许负值（上/下），左右为负会把组件挤出屏幕
  if (!props.allowNegative) return 0
  return side === 'left' || side === 'right' ? 0 : -120
}

/** 统一态输入框的 min：取四向里最宽松的那个，避免把已有合法值卡死 */
const unifiedMin = computed(() => minOf('top'))

/** 四向是否完全一致 */
const allSame = computed(() => {
  const t = valueOf('top')
  return SIDES.every((s) => valueOf(s.key) === t)
})

/**
 * 折叠态展示值。
 * 🔴 四向相同时显示单个值；不同时显示「上8 · 右16 · 下8 · 左16」摘要。
 * 之前这里恒取 top，四向不等时另外三边的差异被完全隐藏 ——
 * 用户看到「8」以为四边都是 8，切到独立态才发现另外三个不一样。
 */
const unifiedValue = computed(() => valueOf('top'))

/** 折叠态右侧摘要：只在四向不一致、且已展开时提示差异 */
const summaryText = computed(() => {
  if (allSame.value) return ''
  return SIDES.map((s) => `${s.label}${valueOf(s.key)}`).join(' · ')
})

const linkedStateTip = computed(() => {
  if (props.linked) {
    const base = valueOf('top')
    return allSame.value
      ? `四向联动：改一个即改全部，当前统一为 ${base}px。点击改为分别设置。`
      : `四向联动：改一个即改全部，将统一为 ${base}px（上边的值）。点击改为分别设置。`
  }
  return '分别设置：四边互不影响。点击改为四向联动。'
})

/**
 * 独立态下编辑某一边：只改这一边。
 * 🔴 **不联动** —— 独立态的语义就是「这四个不一样」，
 * 若还自动同步四向，切到独立态就毫无意义。
 * ⚠️ 只 emit 这一个键：父组件是浅合并，整包回写会把没动的三边覆盖掉。
 */
/**
 * 详情区展开态。
 *
 * 🔴 2026-10-06 与 `linked` **彻底分离**（需求 6.5）。
 * 原来展开态直接借用 `linked`：展开 = 切成「分别设置」、收起 = 抹平四向并联动，
 * 于是「看一眼四个边分别多大」会真的改联动状态、还抹掉已有差异值。
 * 现在展开/收起只动这个 ref（组件内部 UI 状态，不写 store、不进 DSL），
 * 联动只由链条按钮控制。
 */
const expanded = ref(false)

function onInput(side: SpacingSide, v: number | undefined) {
  const next = Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0
  emit('update:modelValue', { [side]: next })
}

/** 统一态改一个数 → 四向全改（这里四向确实都要动，整包回写是对的） */
function onUnifiedInput(v: number | undefined) {
  const next = Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0
  const patch: Record<string, number> = {}
  SIDES.forEach((it) => {
    patch[it.key] = next
  })
  emit('update:modelValue', patch)
}

/**
 * 切换统一 / 独立。
 * 🔴 从「独立」切回「统一」时**必须把四向抹平**，且必须让用户知道会用哪个值：
 * 只切 UI 不改值会出现「看着是统一态、实际四向不同」——
 * 运营改一个数就发现另外三个跳变，比不做这个功能还糟。
 * 这里以 **top（上边）** 为统一值，并在悬停提示里明确写出这个数字，
 * 避免「悄悄覆盖已有差异值」。
 * 反向（统一 → 独立）不改值：此时四向本来就一致，展开只是为了分别调。
 */
function onToggleLinked() {
  if (props.linked) {
    emit('update:linked', false)
    return
  }
  const base = valueOf('top')
  const patch: Record<string, number> = {}
  SIDES.forEach((it) => {
    patch[it.key] = base
  })
  emit('update:modelValue', patch)
  emit('update:linked', true)
}

function onToggleFold() {
  /*
   * 🔴 2026-10-06 修需求 6.5 的真实缺陷：**展开/收起与四向联动是两件事**。
   *
   * 原来这里直接复用 `linked` 当展开态：
   *   点展开 → emit(linked=false) → 四向从「联动」被切成「分别设置」
   *   点收起 → 走 onToggleLinked() → **抹平四向并写成联动**
   * 也就是说「看一眼四个边分别多大」这个纯浏览动作，
   * 会**真的改联动状态、还把已有的差异值抹掉**。
   *
   * 现在：`expanded` 是独立的 UI 状态（不写 store、不进 DSL），
   * 展开/收起只改它自己；联动只由链条按钮控制，且两条路径互不触发。
   */
  expanded.value = !expanded.value
}

defineExpose({ summaryText })
</script>

<style scoped>
/* ============ 容器 ============ */
.csb {
  padding: 2px 0;
}
.csb.is-disabled {
  opacity: 0.6;
}

/* ============ 紧凑单行 ============
   一行装下：名称 + 数值框 + px + 链条 + 展开。
   🔴 数值框用 flex:1 吃掉剩余宽度，但左右有 min/max 约束，
   保证在 ~300px 窄面板里不撑破也不挤成一条缝。 */
.csb__row {
  display: flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  min-height: 32px;
  padding: 0 6px 0 8px;
  background: var(--wb-soft, #fbf8f4);
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 7px;
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
}
.csb__row:hover {
  border-color: var(--border-strong, #d6c8b6);
}
.csb__row:focus-within {
  background: #fff;
  border-color: var(--el-color-primary, #b4430f);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--el-color-primary, #b4430f) 14%, transparent);
}

.csb__title {
  display: flex;
  align-items: center;
  gap: 3px;
  flex: none;
  color: var(--wb-mute, #6b5b4e);
  font-size: 12px;
  white-space: nowrap;
}

.csb__q {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 13px;
  height: 13px;
  color: var(--wb-faint, #7a6a5c);
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
  border: 1px solid var(--border-strong, #d6c8b6);
  border-radius: 50%;
  cursor: help;
}
.csb__q:hover,
.csb__q:focus-visible {
  color: var(--wb-ink, #2a1f17);
  background: var(--wb-accsoft, #fbeadf);
  border-color: var(--el-color-primary, #b4430f);
  outline: none;
}

.csb__unit {
  flex: none;
  color: var(--wb-faint, #7a6a5c);
  font-size: 11px;
}

/* ============ 图标按钮 ============
   链条 = 联动状态，箭头 = 展开/收起。两者都用 24×24 点击区，
   但视觉上是 20px 圆钮 —— 窄面板里既要放得下又要点得中。 */
.csb__tool {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  color: var(--wb-faint, #7a6a5c);
  font-size: 13px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.15s, background 0.15s, border-color 0.15s;
}
.csb__tool:hover:not(:disabled) {
  color: var(--wb-ink, #2a1f17);
  background: #fff;
  border-color: var(--border-strong, #d6c8b6);
}
.csb__tool:focus-visible {
  outline: 2px solid var(--el-color-primary, #b4430f);
  outline-offset: 1px;
}
.csb__tool:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
/* 锁定（联动中）才用主色，避免长期占视觉 */
.csb__tool--link.is-on {
  color: var(--el-color-primary, #b4430f);
  background: var(--wb-accsoft, #fbeadf);
  border-color: color-mix(in srgb, var(--el-color-primary, #b4430f) 40%, transparent);
}

/* ============ 展开区：两列 × 带上/右/下/左 标签 ============
   两列而非四列：四列每格只剩 ~55px，放「上」标签 + 数字太挤，
   两列每格 ~130px，标签与数值都从容。 */
.csb__fold {
  overflow: hidden;
  max-height: 132px;
  opacity: 1;
  transition: max-height 0.2s ease, opacity 0.16s ease;
}
.csb__fold.is-closed {
  max-height: 0;
  opacity: 0;
  pointer-events: none;
}

.csb__fold-inner {
  padding-top: 8px;
}

.csb__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.csb__cell {
  display: flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  min-width: 0;
  height: 32px;
  padding: 0 8px;
  background: var(--wb-soft, #fbf8f4);
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 7px;
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
}
.csb__cell:hover {
  border-color: var(--border-strong, #d6c8b6);
}
.csb__cell:focus-within {
  background: #fff;
  border-color: var(--el-color-primary, #b4430f);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--el-color-primary, #b4430f) 14%, transparent);
}

/* 方向标签：明确文字，不靠箭头猜 */
.csb__side {
  flex: none;
  width: 16px;
  color: var(--wb-mute, #6b5b4e);
  font-size: 11.5px;
  font-weight: 600;
  text-align: center;
}

.csb__cell-num {
  flex: 1 1 auto;
  min-width: 0;
}

/* 折叠态摘要行：四向一致显示单值，不一致显示方向摘要（需求 6.8） */
.csb__summary {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 0 0;
  color: var(--wb-mute, #6b5b4e);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
}
.csb__summary-tag {
  flex: none;
  padding: 1px 6px;
  color: var(--wb-faint, #7a6a5c);
  font-size: 10px;
  background: var(--wb-soft, #fbf8f4);
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 999px;
}

.csb__linked-note {
  margin: 6px 0 0;
  color: var(--wb-faint, #7a6a5c);
  font-size: 11px;
  line-height: 1.4;
}

/* 数字输入内部：去掉 EP 默认边框，用无框样式融入格子 */
:deep(.csb__num .el-input__wrapper),
:deep(.csb__cell-num .el-input__wrapper) {
  padding: 0;
  background: transparent;
  box-shadow: none;
}
:deep(.csb__num .el-input__inner),
:deep(.csb__cell-num .el-input__inner) {
  height: 24px;
  padding: 0 2px;
  color: var(--wb-ink, #2a1f17);
  font-size: 12px;
  font-weight: 600;
  text-align: right;
  background: transparent;
}
</style>
