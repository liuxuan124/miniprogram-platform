<script setup lang="ts">
/**
 * ============================================================================
 * 工作台环节①：业务方案与能力（SolutionStepPanel）
 * ============================================================================
 *
 * 2026-10-07 重构：这一步**只确定业务方案和能力范围**。
 * 品牌、系统页、导航分别在 ②③④ 步配置。
 *
 * ── 布局（需求三）──────────────────────────────────────────────────────
 *   左：业务方案列表（纵向卡片：名称 / 一句话定位 / 选中态 / 已应用标识）
 *   右：选中方案的详情，固定顺序
 *        1) 方案名称与适用场景
 *        2) 推荐业务能力
 *        3) 「调整业务能力」折叠区
 *        4) 后续系统页与导航建议（**明确标注"尚未应用"**）
 *        5) 本次配置变化摘要
 *   底：沿用当前配置（次）/ 应用方案并继续（主）
 *   窄屏改为纵向堆叠，不硬挤两栏。
 *
 * ── 🔴 这一步**不**做的事（需求五）──────────────────────────────────────
 *   · 不覆盖全局品牌主题      → 第②步
 *   · 不覆盖业务页面内容      → 第③步及以后由各自步骤处理
 *   · 不重建 / 自动增删导航   → 第④步
 *   · 不自动替换系统页模块与菜单
 *   对应地：调用参数里 `withPages/withNav/withTheme` **固定 false**（见 useSolutionFlow 的
 *   `STEP1_SCOPE`），而不是把前端选项藏起来 —— 藏起来但后端照旧执行等于骗人。
 *
 * ── 三种状态必须分开说（需求六）────────────────────────────────────────
 *   · 当前已保存的配置   → `currentCapabilityKeys`
 *   · 正在查看的方案     → `flow.selectedId`
 *   · 已调整但未应用的能力 → `flow.capabilityOverrides`
 *   点击方案卡片只更新选中与详情，**不写任何配置、不改品牌/页面/导航、不把步骤标成已完成**。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import { useSolutionFlow } from '@/composables/useSolutionFlow'
import { MINE_MODULE_LABELS } from '@/types/miniapp'
import { impactOf } from '@/constants/capabilityDeps'
import {
  CAPABILITY_STATUS_TEXT,
  disableImpactText,
  fieldLabel,
  type CapabilityRow,
} from '@/utils/solutionCapabilities'
import type { MineModuleKey } from '@/types/miniapp'

const props = defineProps<{
  /** 已应用的方案 code（null = 没应用过任何方案） */
  appliedKey?: string | null
  /** 用户是否选择了「沿用当前配置」 */
  adoptedExisting?: boolean
}>()

const emit = defineEmits<{
  (
    e: 'applied',
    payload: {
      solutionKey?: string
      enabled: number
      disabled: number
      kept: number
    },
  ): void
  /** 已有配置的用户：不套预设，直接继续 */
  (e: 'adopt-existing'): void
  /** 「去配系统页」——留在工作台内切到第③步 */
  (e: 'goto-systems'): void
}>()

const flow = useSolutionFlow()

const capsExpanded = ref(false)

/**
 * 首次加载后自动**查看**一个方案，避免右侧空着。
 *
 * 优先「当前已应用」的那个，否则列表第一个。
 * ⚠️ 这只是查看：不写配置、不改品牌/页面/导航，也不把步骤置成已完成
 *    （`appliedKey` 仍然只由父级根据后端记录传进来）。
 */
watch(
  () => flow.solutions.value.length,
  () => {
    const list = flow.solutions.value
    if (flow.selectedId.value || !list.length) return
    const target = list.find((s) => s.code === props.appliedKey) || list[0]
    void flow.select(target.id).then(() => { void flow.runPreview() })
  },
)

onMounted(() => {
  void flow.loadSolutions()
  void flow.loadCurrentCapabilities()
})

/* ── 右侧：推荐能力 ─────────────────────────────────────────────────── */

const recommendedRows = computed(() => flow.capabilityRows.value.filter((r) => r.recommended))

/**
 * 摘要文案（需求四给了例子：「会员社区推荐：内容、社区、会员」）。
 * 没有任何推荐项时**明说**，不留空标题。
 */
const recommendedSummary = computed(() => {
  const name = flow.current.value?.name || ''
  const labels = recommendedRows.value.map((r) => r.label)
  if (!labels.length) return `${name}未推荐任何业务能力，可在下方按需调整`
  return `${name}推荐：${labels.join('、')}`
})

/** 推荐能力里每项要显示的简短说明（取 featureMeta 的真实 effect，不另编） */
function shortEffect(r: CapabilityRow): string {
  return r.effect || '（该能力未登记说明）'
}

/* ── 右侧：调整业务能力 ─────────────────────────────────────────────── */

const groups = computed(() => flow.capabilityGroups.value)

function onToggle(row: CapabilityRow, on: boolean) {
  flow.setCapability(row.key, on)
}

/** 状态标签的色调（真实存在的 pill 修饰类：accent/danger/info/success/warn） */
function statusTone(s: CapabilityRow['status']): string {
  if (s === 'will-enable') return 'success'
  if (s === 'will-disable') return 'danger'
  if (s === 'keep-on') return 'info'
  if (s === 'recommend-on') return 'accent'
  return ''
}

/* ── 右侧：后续配置建议（**尚未应用**）─────────────────────────────── */

/** 我的页建议：由「推荐能力」已登记的影响面推出来，不是凭空写的模块名 */
const minePageSuggestions = computed(() => {
  const out: Array<{ key: string; label: string; reason: string }> = []
  const seen = new Set<string>()
  for (const r of recommendedRows.value) {
    for (const m of impactOf(r.key).modules) {
      if (seen.has(m)) continue
      seen.add(m)
      out.push({
        key: m,
        label: MINE_MODULE_LABELS[m as MineModuleKey] || m,
        reason: `来自「${r.label}」能力`,
      })
    }
  }
  return out
})

/** 导航建议：取自方案自带的推荐导航（真实数据） */
const navSuggestions = computed(() => {
  const list = flow.current.value?.recommendedNav || []
  return list
    .map((n) => String(n.text || n.key || '').trim())
    .filter(Boolean)
})

/** 业务页面建议：方案推荐的业务页面（系统页除外） */
const businessPageSuggestions = computed(() =>
  flow.recommendedBusinessPages.value.map((p) => p.name).filter(Boolean))

/* ── 右侧：变化摘要 ─────────────────────────────────────────────────── */

const summary = computed(() => flow.capabilitySummary.value)
const disableImpact = computed(() => disableImpactText(summary.value))

/* ── 身份规则与待补齐项：内部字段→业务名称 ──────────────────────────── */

/** 把内部字段名映射成业务名称；未登记的不显示原始标识（需求九） */
function mapFields(items: string[] | undefined): Array<{ label: string; resolved: boolean }> {
  return (items || []).map((raw) => fieldLabel(raw))
}

const identityGroups = computed(() => {
  const rules = flow.current.value?.identityRules || {}
  return [
    { key: 'guest', label: '游客可见', items: mapFields(rules.guest) },
    { key: 'user', label: '已登录可见', items: mapFields(rules.user) },
    { key: 'member', label: '会员可见', items: mapFields(rules.member) },
  ].filter((g) => g.items.length > 0)
})

/**
 * 「应用后还需要补齐」—— 需求九要求**指出具体事项和原因**，
 * 不能只罗列「商城、订单」这种模糊名称。
 * 事项 = 能力名；原因 = 该能力在方案里未被推荐 + 它会影响什么（来自登记表）。
 */
const pendingCapabilities = computed(() => {
  const pend = (flow.current.value?.pendingItems || [])
  const rows = flow.capabilityRows.value
  return pend.map((p) => {
    const row = rows.find((r) => r.key === p.key)
    const impacts = row?.impacts || []
    return {
      key: p.key,
      label: p.label || p.key,
      reason: impacts.length
        ? `方案的推荐能力里没有它；开启后才会影响 ${impacts.join('、')}`
        : '方案的推荐能力里没有它，需要时可在「调整业务能力」里手动开启',
    }
  })
})

/** 切换方案后提示：已保留的能力调整（需求六要求"向用户说明"） */
const overrideKeptNotice = computed(() => {
  const n = flow.lastOverrideCountOnSwitch.value
  if (!n) return ''
  return `已保留你在上一个方案上调整的 ${n} 项能力（调整跟的是能力本身，与选哪个方案无关）`
})

/* ── 动作 ───────────────────────────────────────────────────────────── */

function onSelect(id: number) {
  void flow.select(id).then(() => {
    // 选中后立刻预检：用户不必先点一个「查看影响范围」才知道有没有阻断项
    void flow.runPreview()
  })
}

/**
 * 「沿用当前配置」。
 *
 * 🔴 有未应用的能力调整时必须先问一句：沿用 = 不调用 apply，那些调整会**被丢弃**。
 *    直接放行就是"静默丢掉用户刚勾的东西"，正是需求反复禁止的那类行为。
 */
async function onAdopt() {
  if (flow.overrideCount.value > 0) {
    try {
      await ElMessageBox.confirm(
        `你有 ${flow.overrideCount.value} 项业务能力调整尚未应用。`
        + '「沿用当前配置」不会保存这些调整，它们会被丢弃。',
        '确定要沿用当前配置吗？',
        { confirmButtonText: '沿用并丢弃调整', cancelButtonText: '返回', type: 'warning' },
      )
    } catch {
      return
    }
    flow.resetCapabilityOverrides()
  }
  emit('adopt-existing')
}

async function onApply() {
  const res = await flow.apply()
  if (!res) return
  embedApplied(res)
}

function embedApplied(res: NonNullable<Awaited<ReturnType<typeof flow.apply>>>) {
  emit('applied', {
    solutionKey: flow.current.value?.code || undefined,
    enabled: summary.value.enable.length,
    disabled: summary.value.disable.length,
    kept: summary.value.keepOn.length,
  })
  void res
}

/** 阻断项（后端说了算，前端不做第二套判定） */
const blockers = computed(() => flow.preview.value?.blockers || [])

defineExpose({ flow })
</script>

<template>
  <div class="sol">
    <!-- ── 顶部状态：已应用 / 已沿用 ───────────────────────────────── -->
    <div v-if="props.adoptedExisting || props.appliedKey" class="sol-status">
      <MiniIcon name="check" :size="15" />
      <span v-if="props.appliedKey">
        已应用方案：<b>{{ flow.solutions.value.find((s) => s.code === props.appliedKey)?.name || props.appliedKey }}</b>
        <span class="sol-status__hint">继续在下方步骤里配置品牌、系统页与导航。</span>
      </span>
      <span v-else>
        已选择<b>沿用当前配置</b>
        <span class="sol-status__hint">不会套用任何预设，可直接在下方步骤里修改。</span>
      </span>
    </div>

    <div v-if="flow.listError.value" class="saas-note saas-note--danger">
      <MiniIcon name="warn" :size="15" />
      <span>{{ flow.listError.value }}</span>
    </div>

    <div v-if="flow.capabilitiesError.value" class="saas-note saas-note--warn">
      <MiniIcon name="warn" :size="15" />
      <span>
        读取当前业务能力失败：{{ flow.capabilitiesError.value }}。
        为避免误判「将要开启/关闭」，<b>应用已暂时禁用</b>。
        <button type="button" class="sol-link" @click="flow.loadCurrentCapabilities()">重试</button>
      </span>
    </div>

    <!-- ── 两栏：左列表 / 右详情 ────────────────────────────────────── -->
    <div class="sol-cols">
      <!-- 左：方案列表 -->
      <aside class="sol-list" aria-label="业务方案列表">
        <div class="sol-list__hd">
          业务方案
          <span class="sol-list__n">{{ flow.solutions.value.length }} 个</span>
        </div>

        <div v-if="flow.listLoading.value" class="sol-list__state">正在加载方案…</div>
        <div v-else-if="!flow.solutions.value.length" class="sol-list__state">
          没有可用方案。请确认后台已配置业务方案种子。
        </div>

        <button
          v-for="s in flow.solutions.value"
          :key="s.id"
          type="button"
          class="sol-item"
          :class="{ 'is-viewing': flow.selectedId.value === s.id, 'is-applied': props.appliedKey === s.code }"
          :aria-pressed="flow.selectedId.value === s.id"
          @click="onSelect(s.id)"
        >
          <span class="sol-item__top">
            <span class="sol-item__name">{{ s.name }}</span>
            <span v-if="props.appliedKey === s.code" class="sol-item__flag sol-item__flag--applied">当前已应用</span>
            <span v-else-if="flow.selectedId.value === s.id" class="sol-item__flag">正在查看</span>
          </span>
          <span v-if="s.description" class="sol-item__desc">{{ s.description }}</span>
          <span v-if="s.tags && s.tags.length" class="sol-item__tags">
            <em v-for="t in s.tags" :key="t">{{ t }}</em>
          </span>
        </button>
      </aside>

      <!-- 右：详情 -->
      <section class="sol-detail" aria-label="方案详情">
        <div v-if="!flow.current.value" class="sol-empty">
          <MiniIcon name="info" :size="16" />
          <span>从左侧选择一个业务方案，这里会显示它的推荐能力与本次变化。</span>
        </div>

        <template v-else>
          <!-- 1. 名称与适用场景 -->
          <header class="sol-head">
            <h3 class="sol-head__t">{{ flow.current.value.name }}</h3>
            <p v-if="flow.current.value.description" class="sol-head__d">
              {{ flow.current.value.description }}
            </p>
            <div class="sol-head__meta">
              <span v-if="flow.current.value.scene" class="sol-head__scene">
                适用场景：{{ flow.current.value.scene }}
              </span>
              <span v-if="flow.current.value.industryCode" class="sol-head__scene">
                行业：{{ flow.current.value.industryCode }}
              </span>
            </div>
            <div v-if="flow.current.value.tags?.length" class="sol-head__tags">
              <em v-for="t in flow.current.value.tags" :key="t">{{ t }}</em>
            </div>
          </header>

          <div v-if="overrideKeptNotice" class="saas-note saas-note--info">
            <MiniIcon name="info" :size="15" />
            <span>{{ overrideKeptNotice }}</span>
          </div>

          <!-- 2. 推荐业务能力 -->
          <section class="sol-block">
            <div class="sol-block__hd">
              <span class="sol-block__t">推荐业务能力</span>
            </div>
            <p class="sol-block__sum">{{ recommendedSummary }}</p>

            <ul v-if="recommendedRows.length" class="sol-recs">
              <li v-for="r in recommendedRows" :key="r.key" class="sol-rec">
                <span class="sol-rec__main">
                  <span class="sol-rec__name">{{ r.label }}</span>
                  <span class="sol-rec__why">{{ shortEffect(r) }}</span>
                </span>
                <span class="saas-pill" :class="`saas-pill--${statusTone(r.status)}`">
                  {{ CAPABILITY_STATUS_TEXT[r.status] }}
                </span>
              </li>
            </ul>

            <div v-if="pendingCapabilities.length" class="sol-pending">
              <div class="sol-pending__t">应用后仍需要补齐的能力</div>
              <ul class="sol-pending__list">
                <li v-for="p in pendingCapabilities" :key="p.key">
                  <b>{{ p.label }}</b> —— {{ p.reason }}
                </li>
              </ul>
            </div>
          </section>

          <!-- 3. 调整业务能力（默认收起） -->
          <section class="sol-block">
            <div class="sol-block__hd">
              <span class="sol-block__t">调整业务能力</span>
              <button
                type="button"
                class="saas-btn saas-btn--sm"
                data-test="sol-caps-toggle"
                :aria-expanded="capsExpanded"
                @click="capsExpanded = !capsExpanded"
              >
                {{ capsExpanded ? '收起' : `展开 ${flow.capabilityRows.value.length} 项能力` }}
              </button>
            </div>
            <p class="sol-block__hint">
              只决定小程序能做什么，不会自动往系统页或底部导航加东西。
              <template v-if="flow.overrideCount.value">
                已调整 <b>{{ flow.overrideCount.value }}</b> 项，尚未应用。
              </template>
            </p>

            <div v-if="capsExpanded" class="sol-caps">
              <div v-for="g in groups" :key="g.name" class="sol-caps__group">
                <div class="sol-caps__gt">{{ g.name }}</div>
                <label v-for="r in g.items" :key="r.key" class="sol-cap">
                  <span class="sol-cap__main">
                    <span class="sol-cap__name">{{ r.label }}</span>
                    <span class="sol-cap__eff">{{ shortEffect(r) }}</span>
                    <span v-if="r.impacts.length" class="sol-cap__dep">
                      会影响：{{ r.impacts.join('、') }}
                    </span>
                  </span>
                  <span class="sol-cap__state">{{ CAPABILITY_STATUS_TEXT[r.status] }}</span>
                  <span class="ap-switch">
                    <input
                      type="checkbox"
                      :checked="r.nextOn"
                      @change="onToggle(r, ($event.target as HTMLInputElement).checked)"
                    />
                    <span class="ap-switch__track"><span class="ap-switch__dot" /></span>
                  </span>
                </label>
              </div>
            </div>
          </section>

          <!-- 4. 后续配置建议（尚未应用） -->
          <section class="sol-block">
            <div class="sol-block__hd">
              <span class="sol-block__t">后续配置建议</span>
              <span class="sol-tag sol-tag--muted">尚未应用</span>
            </div>
            <p class="sol-block__hint">
              以下只是本方案的推荐结果，需要到对应步骤里自己确认后才会生效。
            </p>

            <div class="sol-advice">
              <div class="sol-advice__col">
                <div class="sol-advice__t">我的页建议</div>
                <ul v-if="minePageSuggestions.length" class="sol-advice__list">
                  <li v-for="m in minePageSuggestions" :key="m.key">
                    {{ m.label }}<span class="sol-advice__why">{{ m.reason }}</span>
                  </li>
                </ul>
                <div v-else class="sol-advice__empty">该方案没有登记到我的页模块的建议</div>
              </div>

              <div class="sol-advice__col">
                <div class="sol-advice__t">导航建议</div>
                <ul v-if="navSuggestions.length" class="sol-advice__list">
                  <li v-for="(n, i) in navSuggestions" :key="i">{{ n }}</li>
                </ul>
                <div v-else class="sol-advice__empty">该方案没有推荐导航</div>
              </div>

              <div v-if="businessPageSuggestions.length" class="sol-advice__col">
                <div class="sol-advice__t">业务页面建议</div>
                <ul class="sol-advice__list">
                  <li v-for="(p, i) in businessPageSuggestions" :key="i">{{ p }}</li>
                </ul>
              </div>
            </div>
            <p class="sol-advice__foot">
              这些建议<b>不会</b>在本步执行 —— 系统页在第③步、导航在第④步，都由你确认后才写入。
            </p>
          </section>

          <!-- 5. 本次配置变化摘要 -->
          <section class="sol-block sol-block--sum" data-test="sol-change-summary">
            <div class="sol-block__hd">
              <span class="sol-block__t">本次配置变化</span>
            </div>
            <p class="sol-sum__text">{{ flow.overrideCount.value ? summary.text : '业务能力保持不变' }}</p>

            <ul v-if="flow.overrideCount.value" class="sol-sum__list">
              <li v-for="r in summary.enable" :key="`e-${r.key}`">
                <span class="saas-pill saas-pill--success">本次将开启</span> {{ r.label }}
              </li>
              <li v-for="r in summary.disable" :key="`d-${r.key}`">
                <span class="saas-pill saas-pill--danger">本次将关闭</span> {{ r.label }}
              </li>
            </ul>

            <div v-if="disableImpact" class="saas-note saas-note--warn">
              <MiniIcon name="warn" :size="15" />
              <span>关闭后会保留相关配置、不删除，但下列入口会暂时不可用：{{ disableImpact }}</span>
            </div>

            <div v-if="blockers.length" class="saas-note saas-note--danger">
              <MiniIcon name="warn" :size="15" />
              <span>
                预检发现 {{ blockers.length }} 个阻断项，需先处理：
                {{ blockers[0]?.message }}
              </span>
            </div>

            <div v-if="flow.previewError.value" class="saas-note saas-note--danger">
              <MiniIcon name="warn" :size="15" />
              <span>
                影响范围预检失败：{{ flow.previewError.value }}。
                <button type="button" class="sol-link" @click="flow.runPreview()">重试</button>
              </span>
            </div>

            <div v-if="flow.applyError.value" class="saas-note saas-note--danger">
              <MiniIcon name="warn" :size="15" />
              <span>
                应用失败：{{ flow.applyError.value }}。你的能力调整已保留，可直接重试。
              </span>
            </div>
          </section>
        </template>
      </section>
    </div>

    <!-- ── 底部统一操作 ─────────────────────────────────────────────── -->
    <footer class="sol-foot" data-test="sol-foot">
      <button
        type="button"
        class="saas-btn"
        data-test="sol-adopt"
        @click="onAdopt"
      >
        沿用当前配置
      </button>

      <span class="sol-foot__sum">{{ flow.overrideCount.value ? summary.text : '业务能力保持不变' }}</span>

      <button
        type="button"
        class="saas-btn saas-btn--primary"
        data-test="sol-apply"
        :disabled="!flow.canApply.value"
        @click="onApply"
      >
        {{ flow.applying.value ? '应用中…' : '应用方案并继续' }}
      </button>
    </footer>
  </div>
</template>

<style scoped>
.sol {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* ── 顶部状态 ───────────────────────────────────────────────────────── */
.sol-status {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-radius: 10px;
  border: 1px solid var(--saas-success-line);
  background: var(--saas-success-bg);
  color: var(--saas-ink-2);
  font-size: 13px;
  line-height: 1.6;
}
.sol-status__hint {
  margin-left: 6px;
  color: var(--saas-ink-3);
}

/* ── 两栏 ───────────────────────────────────────────────────────────── */
.sol-cols {
  display: grid;
  grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
  gap: 20px;
  /*
   * 🔴 原来是 align-items: start —— 两栏各占内容高，右栏（详情 5 个区块）通常
   *    比左栏（方案列表）高一截，左栏下方就空出一大片**页面**背景。
   *    而"谁更高"完全取决于真实数据：方案描述长短、推荐能力条数都会改变结果，
   *    所以靠挪区块 / 给左栏加内容都治不了根。
   *    stretch 让两栏永远等高，多余空间被收进左栏卡片内部（有边框包着，
   *    不再是"页面破了个洞"那种观感）；左栏内容超出时它自己内部滚动。
   */
  align-items: stretch;
}
/* 窄屏改纵向，不硬挤两栏 */
@media (max-width: 1100px) {
  .sol-cols {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* ── 左：方案列表 ───────────────────────────────────────────────────── */
.sol-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  /*
   * 左栏做成卡片：与右栏等高（见 .sol-cols 的 stretch），
   * 多出来的空间收在卡片里，视觉上是一个完整的「方案列表」面板。
   */
  padding: 14px;
  background: var(--saas-surface);
  border: 1px solid var(--saas-border);
  border-radius: 12px;
  /* 方案很多时左栏内部滚动，不把整页撑长 */
  overflow-y: auto;
  min-height: 0;
  /*
   * 刻意**不用** position: sticky：
   *   ① 它和 stretch 互斥 —— 撑满容器后没有任何活动余量，sticky 必然失效；
   *   ② 两栏已等高、一起滚动，本来也不需要"钉住"。
   *   （sticky 曾在这里失效的真正原因见 appearance-hub.vue 的 markWorkbenchHost 注释。）
   */
}
.sol-list__hd {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
  padding: 0 2px 4px;
}
.sol-list__n {
  font-size: 12px;
  font-weight: 400;
  color: var(--saas-ink-3);
}
.sol-list__state {
  padding: 16px;
  font-size: 12px;
  color: var(--saas-ink-3);
  border: 1px dashed var(--saas-border);
  border-radius: 10px;
}

.sol-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  text-align: left;
  cursor: pointer;
  border: 1px solid var(--saas-border);
  border-radius: 10px;
  background: var(--saas-surface);
  transition: border-color var(--saas-t-fast) var(--saas-ease),
    box-shadow var(--saas-t-fast) var(--saas-ease);
}
.sol-item:hover {
  border-color: var(--saas-border-strong);
}
.sol-item.is-viewing {
  border-color: var(--saas-accent);
  box-shadow: 0 0 0 2px var(--saas-accent-subtle);
}
.sol-item.is-applied {
  border-color: var(--saas-success);
}
.sol-item__top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.sol-item__name {
  font-size: 14px;
  font-weight: 600;
  color: var(--saas-ink);
}
.sol-item__flag {
  font-size: 11px;
  line-height: 1;
  padding: 3px 6px;
  border-radius: 999px;
  background: var(--saas-accent-subtle);
  color: var(--saas-accent);
}
.sol-item__flag--applied {
  background: var(--saas-success-bg);
  color: var(--saas-success);
}
.sol-item__desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-2);
}
.sol-item__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sol-item__tags em,
.sol-head__tags em {
  font-style: normal;
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--saas-sunken);
  border: 1px solid var(--saas-border);
  color: var(--saas-ink-3);
}

/* ── 右：详情 ───────────────────────────────────────────────────────── */
.sol-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.sol-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 24px;
  font-size: 13px;
  color: var(--saas-ink-3);
  border: 1px dashed var(--saas-border);
  border-radius: 12px;
}

.sol-head {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sol-head__t {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: var(--saas-ink);
  line-height: 1.4;
}
.sol-head__d {
  margin: 0;
  font-size: 13px;
  line-height: 1.75;
  color: var(--saas-ink-2);
}
.sol-head__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}
.sol-head__scene {
  font-size: 12px;
  color: var(--saas-ink-3);
}
.sol-head__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* ── 详情内的区块：统一内边距 20px / 分组间距 16px ─────────────────── */
.sol-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border: 1px solid var(--saas-border);
  border-radius: 12px;
  background: var(--saas-surface);
}
.sol-block__hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.sol-block__t {
  font-size: 14px;
  font-weight: 600;
  color: var(--saas-ink);
}
.sol-block__sum {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--saas-ink-2);
}
.sol-block__hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--saas-ink-3);
}
.sol-tag {
  font-size: 11px;
  line-height: 1;
  padding: 4px 8px;
  border-radius: 999px;
}
.sol-tag--muted {
  background: var(--saas-warn-bg);
  color: var(--saas-warn);
  border: 1px solid var(--saas-warn-line);
}

/* 推荐能力列表：单列流式，不留长短不齐的两列空白 */
.sol-recs {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sol-rec {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--saas-sunken);
}
.sol-rec__main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.sol-rec__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
}
.sol-rec__why {
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-2);
}

/* 待补齐 */
.sol-pending {
  padding: 14px;
  border-radius: 10px;
  border: 1px solid var(--saas-info-line);
  background: var(--saas-info-bg);
}
.sol-pending__t {
  font-size: 12px;
  font-weight: 600;
  color: var(--saas-ink);
  margin-bottom: 8px;
}
.sol-pending__list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--saas-ink-2);
}

/* 调整能力 */
.sol-caps {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.sol-caps__group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sol-caps__gt {
  font-size: 12px;
  font-weight: 600;
  color: var(--saas-ink-3);
}
.sol-cap {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--saas-border);
  background: var(--saas-surface);
}
.sol-cap__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.sol-cap__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
}
.sol-cap__eff {
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-2);
}
.sol-cap__dep {
  font-size: 11px;
  line-height: 1.6;
  color: var(--saas-ink-3);
}
.sol-cap__state {
  font-size: 12px;
  color: var(--saas-ink-3);
  white-space: nowrap;
}

/* 后续建议 */
.sol-advice {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
}
.sol-advice__col {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sol-advice__t {
  font-size: 12px;
  font-weight: 600;
  color: var(--saas-ink-3);
}
.sol-advice__list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--saas-ink-2);
}
.sol-advice__why {
  margin-left: 6px;
  font-size: 11px;
  color: var(--saas-ink-3);
}
.sol-advice__empty {
  font-size: 12px;
  color: var(--saas-ink-3);
}
.sol-advice__foot {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--saas-ink-3);
}

/* 变化摘要 */
.sol-sum__text {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--saas-ink);
  font-weight: 600;
}
.sol-sum__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  color: var(--saas-ink-2);
}

/* ── 底部操作：不遮挡内容 ───────────────────────────────────────────── */
.sol-foot {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  padding: 14px 16px;
  border-radius: 12px;
  border: 1px solid var(--saas-border);
  background: var(--saas-surface);
}
.sol-foot__sum {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-2);
}

.sol-link {
  border: none;
  background: none;
  padding: 0;
  margin-left: 6px;
  font-size: 12px;
  color: var(--saas-accent);
  text-decoration: underline;
  cursor: pointer;
}
</style>
