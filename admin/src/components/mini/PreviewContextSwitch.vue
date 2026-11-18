<script setup lang="ts">
/**
 * ============================================================================
 * 预览身份 / 数据状态切换器
 * ============================================================================
 *
 * 放在预览框上方，回答两个发布前必须能回答的问题：
 *   ·「游客看到的是什么？」 —— 付费墙、星球加入按钮、登录引导都随身份变
 *   ·「一条内容都没有时长什么样？」 —— 真实预览永远有数据，
 *     所以空状态是**唯一一种上线后才第一次看到**的界面
 *
 * ---------------------------------------------------------------------------
 * 🔴 为什么要显示"实际会写成什么"（identityMapping 那一行）
 * ---------------------------------------------------------------------------
 * 仓里 `preview_identity` 有**两套不兼容枚举**：
 *   · 付费墙 dsl-paywall.ts      'guest' | 'logged_unpaid' | 'unlocked'
 *   · 星球 PlanetHeroRenderer    'guest' | 'member'
 *
 * 同一个「已开通会员」要写成两个不同的词。用户看不到这层，
 * 于是"我选了会员，付费墙怎么还在"就成了查不出原因的问题。
 * 把映射结果显式写出来，等于把内部实现翻译成人话。
 *
 * 映射逻辑本身在 `@/utils/previewContext`，有单测锁住；这里只负责展示。
 */
import { computed } from 'vue'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import {
  PREVIEW_IDENTITIES,
  PREVIEW_DATA_STATES,
  describeMapping,
  type PreviewIdentity,
  type PreviewDataState,
} from '@/utils/previewContext'

const props = defineProps<{
  identity: PreviewIdentity
  dataState: PreviewDataState
  /** 紧凑模式：给右侧窄栏用，隐藏说明文案只留分段器 */
  compact?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:identity', v: PreviewIdentity): void
  (e: 'update:dataState', v: PreviewDataState): void
}>()

const mapping = computed(() => describeMapping(props.identity))

const identityDesc = computed(
  () => PREVIEW_IDENTITIES.find((i) => i.key === props.identity)?.desc || '',
)

const dataDesc = computed(
  () => PREVIEW_DATA_STATES.find((s) => s.key === props.dataState)?.desc || '',
)

/** 空数据/加载中时要提醒：这是在模拟，不代表线上真实状态 */
const isSimulated = computed(() => props.dataState !== 'normal')

function pickIdentity(v: PreviewIdentity) {
  if (v === props.identity) return
  emit('update:identity', v)
}

function pickData(v: PreviewDataState) {
  if (v === props.dataState) return
  emit('update:dataState', v)
}
</script>

<template>
  <div class="pcx" :class="{ 'is-compact': compact }">
    <!-- 身份 -->
    <div class="pcx__row">
      <span class="pcx__label">查看身份</span>
      <div class="pcx__seg" role="radiogroup" aria-label="预览身份">
        <button
          v-for="i in PREVIEW_IDENTITIES"
          :key="i.key"
          type="button"
          role="radio"
          class="pcx__seg-i"
          :class="{ 'is-on': identity === i.key }"
          :aria-checked="identity === i.key"
          :title="compact ? i.desc : ''"
          @click="pickIdentity(i.key)"
        >
          {{ i.label }}
        </button>
      </div>
    </div>

    <!-- 数据状态 -->
    <div class="pcx__row">
      <span class="pcx__label">数据状态</span>
      <div class="pcx__seg" role="radiogroup" aria-label="数据状态">
        <button
          v-for="s in PREVIEW_DATA_STATES"
          :key="s.key"
          type="button"
          role="radio"
          class="pcx__seg-i"
          :class="{ 'is-on': dataState === s.key }"
          :aria-checked="dataState === s.key"
          :title="compact ? s.desc : ''"
          @click="pickData(s.key)"
        >
          {{ s.label }}
        </button>
      </div>
      <span v-if="isSimulated" class="pcx__sim">
        <MiniIcon name="info" :size="12" />
        模拟
      </span>
    </div>

    <!-- 说明 + 映射 -->
    <div v-if="!compact" class="pcx__note">
      <p class="pcx__desc">{{ identityDesc }}</p>
      <p v-if="isSimulated" class="pcx__desc">{{ dataDesc }}</p>
      <!--
        🔴 这行是"为什么选了会员付费墙没变"的答案。
        内部枚举名直接暴露给运营是合理的 —— 他要判断的是"付费墙按已解锁处理了没有"，
        而不是"我该用哪个英文单词"。
      -->
      <p class="pcx__map">
        当前写入：
        <code>付费墙 = {{ mapping.paywall }}</code>
        <code>星球 = {{ mapping.planet }}</code>
      </p>
    </div>
  </div>
</template>

<style scoped>
.pcx {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pcx__row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.pcx__label {
  flex: none;
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-2);
}

.pcx__seg {
  display: flex;
  flex: none;
  gap: 2px;
  padding: 2px;
  background: var(--saas-neutral-bg);
  border-radius: var(--saas-r-md);
}

.pcx__seg-i {
  padding: 4px 10px;
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-2);
  white-space: nowrap;
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: var(--saas-r-sm);
  transition: background 0.15s, color 0.15s;
}

.pcx__seg-i:hover { color: var(--saas-ink); }

/* 🔴 选中态用「白底 + 深字 + 轻阴影」而不是品牌蓝：
   预览区本身大量用品牌色做强调，切换器再用同色会跟页面主按钮抢注意力，
   用户分不清哪个才是主操作。 */
.pcx__seg-i.is-on {
  font-weight: 600;
  color: var(--saas-ink);
  background: var(--saas-surface);
  box-shadow: var(--saas-shadow-xs);
}

.pcx__sim {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
  font-size: 11px;
  color: var(--saas-warn);
}

.pcx__note {
  display: flex;
  flex-direction: column;
  gap: 3px;
  /* min-width:0：不加的话 code 里的长枚举名会把整行撑破 */
  min-width: 0;
}

.pcx__desc {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--saas-ink-3);
}

.pcx__map {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  font-size: 11px;
  color: var(--saas-ink-3);
}

.pcx__map code {
  padding: 1px 5px;
  font-family: var(--saas-mono);
  font-size: 11px;
  color: var(--saas-ink-2);
  background: var(--saas-neutral-bg);
  border-radius: var(--saas-r-xs);
}
</style>
