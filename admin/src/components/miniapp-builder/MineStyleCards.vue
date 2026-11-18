<script setup lang="ts">
/**
 * 我的页「页面样式」选择器（工作台第③步 · 我的页配置区顶部）
 * ============================================================================
 *
 * 需求二：
 *   · 三种样式都要展示 —— 真实名称 + 缩略图 + 布局特点 + 当前标识
 *   · 点击后展示该样式的主题和预览（由父组件接 `preview` 事件联动）
 *   · 选择 / 预览 / 应用全在工作台内完成，不跳页
 *
 * 需求四（切换与数据保留）：
 *   · 应用前若涉及结构变化，先列出**不兼容项及处理方式**，用户确认后才写
 *   · 取消 → 回到原配置（本组件只清掉待应用的预览态，不动任何数据）
 *
 * 🔴 「当前使用」与「当前生效」必须分开说：
 *   `template` 缺失时端上确实按经典版式渲染，但用户从没选过，
 *   写成「当前使用」等于替用户宣称一个他没做过的选择。
 */
import { computed, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import MinePageThumb from './MinePageThumb.vue'
import type { MineThumbPalette } from './MinePageThumb.vue'
import {
  MINE_PAGE_STYLES,
  collectMineStyleConflicts,
  resolveMinePageStyleSelection,
} from './minePageStyles'
import type { MinePageStyleKey } from './minePageStyles'
import { MINE_MODULE_LABELS } from '@/types/miniapp'
import type { MinePageConfig } from '@/types/miniapp'

const props = defineProps<{
  mineConfig: MinePageConfig
  palette?: MineThumbPalette
}>()

const emit = defineEmits<{
  /** 预览某版式；传 null = 取消预览（回到已生效配置） */
  (e: 'preview', key: MinePageStyleKey | null): void
  (e: 'apply', key: MinePageStyleKey): void
}>()

/** 当前**已生效**的样式（来自已保存配置） */
const selection = computed(() => resolveMinePageStyleSelection(props.mineConfig))

/** 正在预览、但还没应用的样式 —— 只影响本页展示，不写任何数据 */
const pendingKey = ref<MinePageStyleKey | null>(null)

/** 配置变化（例如保存/外部切换系统页）后清掉预览态，避免残留 */
watch(
  () => props.mineConfig?.template,
  () => {
    pendingKey.value = null
  },
)

/** 面板上「高亮」的那张卡：优先显示正在预览的 */
const activeKey = computed<MinePageStyleKey | null>(() => pendingKey.value || selection.value.key)

const canApply = computed(
  () => !!pendingKey.value && pendingKey.value !== selection.value.key,
)

function onCardClick(key: MinePageStyleKey) {
  pendingKey.value = key
  emit('preview', key)
}

function onCancelPreview() {
  pendingKey.value = null
  // 取消 = 预览回到已生效配置；不触碰任何数据
  emit('preview', null)
}

async function onApply() {
  const key = pendingKey.value
  if (!key) return

  const conflicts = collectMineStyleConflicts(props.mineConfig, key)
  const style = MINE_PAGE_STYLES.find((s) => s.key === key)!

  if (conflicts.length) {
    // 🔴 不静默丢弃：把「哪一项 / 会怎么处理 / 能否恢复」逐条列出来再让用户决定
    const rows = conflicts
      .map((c) => `<li class="msc-li"><b>${c.label}</b><br><span>${c.resolution}</span></li>`)
      .join('')
    try {
      await ElMessageBox.confirm(
        `<p class="msc-p">切到<b>${style.name}</b>会涉及以下结构变化：</p>` +
          `<ul class="msc-ul">${rows}</ul>` +
          `<p class="msc-p">菜单、文案、可见性配置与当前主题都会保留。</p>`,
        '确认应用这版样式？',
        {
          dangerouslyUseHTMLString: true,
          confirmButtonText: '应用并保留兼容项',
          cancelButtonText: '取消',
          type: 'warning',
        },
      )
    } catch {
      // 取消 → 保留待应用预览态，用户可继续比较；不写任何数据
      return
    }
  }

  emit('apply', key)
  pendingKey.value = null
}

const statusTone = computed(() => {
  if (selection.value.source === 'explicit') return 'ok'
  if (selection.value.source === 'default') return 'muted'
  return 'warn'
})
</script>

<template>
  <div class="msc">
    <div class="msc__hd">
      <div>
        <div class="msc__title">页面样式</div>
        <!--
          🔴 2026-10-11 补一句「装饰色不跟随品牌色」。
          每套版式自带一组**固定装饰色**：头部装饰渐变、会员卡卡面渐变、
          以及会员卡 CTA 的金色渐变（`#fbd38d → #e0a355`，与端上
          `miniapp/pages/mine/mine.wxss` 的 `.mn-vip__cta` 同值）。
          这些是版式设计的一部分，**不会**跟着品牌主色走 ——
          不写明就会被当成「改了主色但这里没生效」，是高频误报。
        -->
        <div class="msc__hint">
          决定页面的<b>结构</b>（头部形态、统计条、会员卡），与配色主题相互独立，可任意组合。
          每套版式自带的<b>装饰色</b>（头部装饰渐变、会员卡卡面与按钮渐变等）属于版式设计，
          <b>不跟随品牌主色</b>。
        </div>
      </div>
      <span class="msc__status" :class="`msc__status--${statusTone}`">{{ selection.label }}</span>
    </div>

    <div class="msc__grid">
      <button
        v-for="s in MINE_PAGE_STYLES"
        :key="s.key"
        type="button"
        class="msc__card"
        :class="{ 'is-active': activeKey === s.key, 'is-current': selection.key === s.key }"
        :aria-pressed="activeKey === s.key"
        @click="onCardClick(s.key)"
      >
        <div class="msc__thumb">
          <MinePageThumb :style-key="s.key" :palette="palette" :menu-rows="3" compact />
        </div>

        <div class="msc__body">
          <div class="msc__namerow">
            <span class="msc__name">{{ s.name }}</span>
            <span v-if="selection.key === s.key" class="msc__badge">使用中</span>
            <span v-else-if="pendingKey === s.key" class="msc__badge msc__badge--preview">预览中</span>
          </div>
          <div class="msc__desc">{{ s.desc }}</div>
          <ul class="msc__layout">
            <li v-for="(l, i) in s.layout" :key="i">{{ l }}</li>
          </ul>
        </div>
      </button>
    </div>

    <!-- 缺省 / 无法识别 时把话说清楚，不要让用户以为系统替他选过 -->
    <div v-if="selection.source !== 'explicit'" class="msc__note" :class="`msc__note--${statusTone}`">
      <template v-if="selection.source === 'default'">
        当前线上按<b>{{ MINE_PAGE_STYLES[0].name }}</b>渲染，但配置里<b>没有显式样式记录</b>
        —— 可能是历史配置。选择任一版式并应用后即可固定下来。
      </template>
      <template v-else>
        配置里的样式值无法识别，面板不预选任何卡片。选择任一版式并应用即可修正。
      </template>
    </div>

    <!-- 应用动作只在「选了但还没应用」时出现 -->
    <div v-if="canApply" class="msc__actions">
      <span class="msc__pending">
        待应用：<b>{{ MINE_PAGE_STYLES.find((s) => s.key === pendingKey)?.name }}</b>
        <template v-if="pendingKey === 'creator'">
          （必需模块：{{ Object.keys(MINE_PAGE_STYLES[2].fixedModules).map((k) => MINE_MODULE_LABELS[k as never]).join('、') }}）
        </template>
      </span>
      <div class="msc__btns">
        <button type="button" class="msc__btn" @click="onCancelPreview">取消</button>
        <button type="button" class="msc__btn msc__btn--primary" @click="onApply">应用此版式</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.msc {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.msc__hd {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.msc__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--saas-ink);
}
.msc__hint {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-3);
}
.msc__status {
  flex: none;
  font-size: 12px;
  padding: 3px 8px;
  border-radius: var(--saas-r-sm);
  border: 1px solid var(--saas-border);
  background: var(--saas-sunken);
  color: var(--saas-ink-2);
}
.msc__status--ok {
  border-color: var(--saas-success-line);
  background: var(--saas-success-bg);
  color: var(--saas-success);
}
.msc__status--warn {
  border-color: var(--saas-warn-line);
  background: var(--saas-warn-bg);
  color: var(--saas-warn);
}

.msc__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
@media (max-width: 1180px) {
  .msc__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.msc__card {
  display: flex;
  gap: 8px;
  padding: 8px;
  text-align: left;
  cursor: pointer;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  background: var(--saas-surface);
  transition: border-color var(--saas-t-fast) var(--saas-ease),
    box-shadow var(--saas-t-fast) var(--saas-ease);
  min-width: 0;
}
.msc__card:hover {
  border-color: var(--saas-border-strong);
}
.msc__card.is-active {
  border-color: var(--saas-accent);
  box-shadow: 0 0 0 2px var(--saas-accent-subtle);
}
.msc__card.is-current:not(.is-active) {
  border-color: var(--saas-accent);
}
.msc__thumb {
  width: 74px;
  flex: none;
}
.msc__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.msc__namerow {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.msc__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
}
.msc__badge {
  font-size: 11px;
  line-height: 1;
  padding: 3px 5px;
  border-radius: var(--saas-r-xs);
  background: var(--saas-accent);
  color: var(--saas-ink-inv);
}
.msc__badge--preview {
  background: var(--saas-info);
}
.msc__desc {
  font-size: 12px;
  line-height: 1.5;
  color: var(--saas-ink-2);
}
.msc__layout {
  margin: 0;
  padding-left: 14px;
  font-size: 11px;
  line-height: 1.7;
  color: var(--saas-ink-3);
}

.msc__note {
  font-size: 12px;
  line-height: 1.7;
  padding: 8px 10px;
  border-radius: var(--saas-r-sm);
  border: 1px solid var(--saas-border);
  background: var(--saas-sunken);
  color: var(--saas-ink-2);
}
.msc__note--warn {
  border-color: var(--saas-warn-line);
  background: var(--saas-warn-bg);
  color: var(--saas-warn);
}

.msc__actions {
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
.msc__pending {
  font-size: 12px;
  color: var(--saas-ink-2);
}
.msc__btns {
  display: flex;
  gap: 8px;
}
.msc__btn {
  font-size: 12px;
  padding: 5px 12px;
  border-radius: var(--saas-r-sm);
  border: 1px solid var(--saas-border);
  background: var(--saas-surface);
  color: var(--saas-ink-2);
  cursor: pointer;
}
.msc__btn--primary {
  border-color: var(--saas-accent);
  background: var(--saas-accent);
  color: var(--saas-ink-inv);
}
</style>

<style>
/* ElMessageBox 内容不在 scoped 范围内，单独给全局类 */
.msc-p {
  margin: 0 0 6px;
  font-size: 13px;
  line-height: 1.6;
}
.msc-ul {
  margin: 0 0 6px;
  padding-left: 18px;
}
.msc-li {
  font-size: 13px;
  line-height: 1.7;
  margin-bottom: 6px;
}
.msc-li span {
  color: var(--saas-ink-3);
  font-size: 12px;
}
</style>
