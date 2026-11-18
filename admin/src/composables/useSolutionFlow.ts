/**
 * 业务方案 composable —— 工作台「① 选业务方案与能力」环节的全部状态与动作
 *
 * ============================================================================
 * 为什么单独抽 composable 而不是写在 view 里
 * ============================================================================
 * 这个环节的**状态机最容易被写坏**，而且坏得不报错：
 *
 *   · preview 是异步的，用户可以在 preview 还没回来时又点了别的方案
 *     → 回包串位，A 方案的差异显示在 B 方案上（不报错，纯错）
 *   · 用户改了 conflictPolicy，旧的 preview 结果已经失效
 *     → 显示「将覆盖 3 个页面」但实际按 keep 写库（危险）
 *   · apply 期间用户又点了一次 → 双写
 *
 * 三件事在这里统一收口，view 只负责渲染：
 *   1. **回包防串位**：每次 preview 带自增 token，回来时 token 不匹配就丢弃
 *   2. **参数变更即失效**：scope / conflictPolicy 任一变化 → 立刻把 preview 清空
 *   3. **apply 期间禁重入**：applying 为 true 时直接 return，不排队
 *
 * ============================================================================
 * 🔴 2026-10-07 第二步重构：应用范围收窄到「方案标识 + 业务能力」
 * ============================================================================
 * 需求五：「第一步只保存方案标识和业务能力选择，而不是只隐藏前端选项」。
 * 所以这里**固定** `withPages=false / withNav=false / withTheme=false`，
 * 并由后端按这个范围执行（后端已支持 `withPages` 开关）。
 *
 * ⛔ 不要再把「覆盖品牌主题」「覆盖业务页面」「重建导航」的选项放回这一步 ——
 *    它们分别属于第②③④步。前端选项与后端行为必须同时收窄，否则就是假的。
 *
 * 语红线（都是需求原文）：
 *  · 套用**只写草稿**，不发布线上 → apply 成功后的提示必须说清"还要去发布"
 *  · 关闭能力**必须由用户明确选择** → overrides 只记显式改动，不猜
 *  · 已有能力**默认保留** → 未被用户改动的能力一律维持当前值
 */
import { computed, ref, watch } from 'vue'
import {
  listSolutions,
  getSolution,
  previewSolution,
  applySolution,
  newClientRequestId,
  type ApplyResult,
  type PlanItem,
  type Solution,
  type SolutionPreview,
} from '@/api/solution'
import { getConfigsSilent } from '@/api/system'
import { parseFeatureFlags } from '@/constants/featureMeta'
import { flattenConfigs } from '@/utils/system-config'
import {
  buildCapabilityRows,
  groupCapabilityRows,
  summarizeCapabilityChange,
  type CapabilityOverrides,
} from '@/utils/solutionCapabilities'

/** 覆盖策略 */
export type ConflictPolicy = 'keep' | 'overwrite'

/**
 * 第一步的应用范围（固定值）。
 *
 * 🔴 抽成常量而不是散在调用处：范围是本环节的**契约**，
 *    散着写迟早会出现"预览按 A 范围、应用按 B 范围"。
 */
export const STEP1_SCOPE = {
  withPages: false,
  withNav: false,
  withTheme: false,
} as const

export function useSolutionFlow() {
  /* ── 列表 ─────────────────────────────────────────────────────────── */
  const solutions = ref<Solution[]>([])
  const listLoading = ref(false)
  const listError = ref('')

  /** 首次进入是否有方案可选（0 = 后端没种子/全下架，要提示而不是空白） */
  const noSolutionAvailable = computed(() => !listLoading.value && solutions.value.length === 0)

  async function loadSolutions() {
    listLoading.value = true
    listError.value = ''
    try {
      solutions.value = await listSolutions()
    } catch (e: unknown) {
      listError.value = e instanceof Error ? e.message : '方案列表加载失败'
    } finally {
      listLoading.value = false
    }
  }

  /* ── 选中与详情 ───────────────────────────────────────────────────── */

  const selectedId = ref<number | null>(null)
  const detail = ref<Solution | null>(null)
  const detailLoading = ref(false)

  /** 有详情优先看详情（详情含完整推荐清单），否则退到列表项 */
  const current = computed<Solution | null>(() => detail.value || solutions.value.find((s) => s.id === selectedId.value) || null)

  const recommendedPages = computed<PlanItem[]>(() => {
    const list = current.value?.recommendedPages || []
    return list.map((p) => ({
      slot: p.key,
      name: p.name,
      pageType: p.pageType,
      action: 'create' as const,
      reason: p.systemSlot ? '系统页 · 只改模板不改路径' : undefined,
    }))
  })

  /** 推荐的系统页（用于「后续配置建议」，第一步**不执行**） */
  const recommendedSystemPages = computed(() =>
    recommendedPages.value.filter((p) => p.slot === 'mine' || p.slot === 'login'))

  /** 推荐的业务页面（用于「后续配置建议」） */
  const recommendedBusinessPages = computed(() =>
    recommendedPages.value.filter((p) => p.slot !== 'mine' && p.slot !== 'login'))

  /* ── 当前能力（已保存配置）────────────────────────────────────────── */

  const currentCapabilityKeys = ref<Set<string>>(new Set())
  const capabilitiesLoaded = ref(false)
  const capabilitiesError = ref('')

  async function loadCurrentCapabilities() {
    try {
      const res = await getConfigsSilent()
      /*
       * 🔴 用 `flattenConfigs` 而不是 `readConfigEntry` 手工取：
       *    · `readConfigEntry` 返回的是 **JSON 字符串**（`String(configValue)`），
       *      直接喂 `parseFeatureFlags` 会因为"既不是数组也不是对象"而返回 null，
       *      表现为**所有能力都被当成关闭**（本轮实测踩过：摘要恒显示"保持不变"）。
       *    · 工作台本页也是用 `flattenConfigs` 读同一批配置 ——
       *      两处必须同源，否则"面板说关闭、真机说开启"。
       */
      const cfg = flattenConfigs((res as any)?.data ?? res) as Record<string, unknown>
      const parsed = parseFeatureFlags(cfg.plugins) || []
      currentCapabilityKeys.value = new Set(parsed.filter((f) => f.on).map((f) => f.key))
      capabilitiesError.value = ''
    } catch (e: unknown) {
      // 读不到就当作"没有已开启能力"，但必须把错误暴露出去 ——
      // 静默当成空会让摘要显示"将开启 N 项"，而真实情况是"没读到"
      capabilitiesError.value = e instanceof Error ? e.message : '读取当前业务能力失败'
    } finally {
      capabilitiesLoaded.value = true
    }
  }

  /* ── 用户在本地的能力调整（**未应用**）────────────────────────────── */

  /**
   * 只记**显式改动**：`{ member: false }` 表示"用户要求关闭会员"。
   * 没有 key = 用户没动过 = 沿用当前值（= 需求「已有能力默认保留」）。
   */
  const capabilityOverrides = ref<CapabilityOverrides>({})

  function setCapability(key: string, on: boolean) {
    const currentOn = currentCapabilityKeys.value.has(key)
    const next = { ...capabilityOverrides.value }
    if (on === currentOn) delete next[key] // 改回原值 = 不再是"改动"
    else next[key] = on
    capabilityOverrides.value = next
  }

  function resetCapabilityOverrides() {
    capabilityOverrides.value = {}
  }

  const overrideCount = computed(() => Object.keys(capabilityOverrides.value).length)

  /** 方案自己给的中文名（后端 featureLabel 的结果），用于兜底显示 */
  const planLabels = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    for (const f of current.value?.recommendedFeatures || []) {
      if (f.key) out[f.key] = f.label || f.key
    }
    return out
  })

  /**
   * 方案推荐 → `{ 能力key: 是否推荐开启 }`。
   *
   * 🔴 用后端已返回的 `recommendedFeatures`（它带中文 label 与 enabled 布尔），
   *    而不是去猜详情里有没有原始 `plugin_plan` —— 详情接口不保证回传后者，
   *    拿不到就会静默退化成"方案没推荐任何能力"。
   */
  const planRecommendations = computed<Record<string, unknown>>(() => {
    const out: Record<string, unknown> = {}
    for (const f of current.value?.recommendedFeatures || []) {
      if (f.key) out[f.key] = f.enabled === true
    }
    return out
  })

  /**
   * 组装「业务能力」列表。
   *
   * 说明见 `utils/solutionCapabilities.ts`。
   */
  const capabilityModel = computed(() => buildCapabilityRows(
    planRecommendations.value,
    currentCapabilityKeys.value,
    capabilityOverrides.value,
    planLabels.value,
  ))

  const capabilityRows = computed(() => capabilityModel.value.rows)
  const capabilityGroups = computed(() => groupCapabilityRows(capabilityRows.value))
  const capabilitySummary = computed(() => summarizeCapabilityChange(capabilityRows.value))

  /* ── 套用参数 ─────────────────────────────────────────────────────── */

  const conflictPolicy = ref<ConflictPolicy>('keep')

  /* ── dry-run ──────────────────────────────────────────────────────── */

  const preview = ref<SolutionPreview | null>(null)
  const previewLoading = ref(false)
  const previewError = ref('')

  /**
   * 🔴 回包防串位令牌。
   * 每次发起 preview 自增；回包时若 token 已变，说明用户期间又点了别的方案 →
   * 这份结果是过期的，直接丢弃。**这是最容易静默出错的地方**。
   */
  let previewToken = 0

  /** 参数一旦变了，旧的 preview 结果就不再可信 → 强制清空 */
  function invalidatePreview() {
    previewToken++
    preview.value = null
    previewError.value = ''
  }

  watch([capabilityOverrides, conflictPolicy], () => {
    invalidatePreview()
    schedulePreview()
  }, { deep: true })

  // 防抖句柄：能力是"点一下变一次"的交互，不做防抖就会每点一下发一次预检
  let previewTimer: ReturnType<typeof setTimeout> | null = null
  function schedulePreview() {
    if (previewTimer) clearTimeout(previewTimer)
    previewTimer = setTimeout(() => { void runPreview() }, 400)
  }

  async function runPreview() {
    const sid = selectedId.value
    if (!sid) {
      preview.value = null
      return
    }
    const token = ++previewToken
    previewLoading.value = true
    previewError.value = ''
    try {
      const sum = capabilitySummary.value
      const res = await previewSolution({
        solutionId: sid,
        ...STEP1_SCOPE,
        // 🔴 预检也要带上能力清单：第①步唯一的"变化"就是能力，
        //    不带的话后端算出的 capabilityDiff 恒为空，预演与真实应用对不上。
        enableCapabilities: sum.enable.map((r) => r.key),
        disableCapabilities: sum.disable.map((r) => r.key),
        conflictPolicy: conflictPolicy.value,
      })
      // 过期回包：直接丢，不写 state
      if (token !== previewToken) return
      preview.value = res
    } catch (e: unknown) {
      if (token !== previewToken) return
      previewError.value = e instanceof Error ? e.message : '影响范围预览失败'
    } finally {
      // 过期请求也不能改 loading —— 否则会把还在飞的那次请求的 loading 关掉
      if (token === previewToken) previewLoading.value = false
    }
  }

  /* ── 统计 ─────────────────────────────────────────────────────────── */

  const planStats = computed(() => {
    const p = preview.value
    return {
      create: p?.willCreate?.length || 0,
      replace: p?.willReplace?.length || 0,
      keep: p?.willKeep?.length || 0,
      skip: p?.willSkip?.length || 0,
      blockers: p?.blockers?.length || 0,
      warnings: p?.warnings?.length || 0,
    }
  })

  /**
   * 能否点「应用方案并继续」。
   *
   * 🔴 按需求六「不要让用户必须点击一个独立的『查看影响范围』才能知道后果」，
   *    这里**不再要求** preview 先行 —— 变化摘要由前端用真实数据算（能力差异），
   *    页面/导航根本不在本步范围内。
   *    但阻断项仍必须由后端说了算：拿不到 preview 时不放行（避免带着阻断项写库）。
   */
  const canApply = computed(() => {
    if (!selectedId.value || applying.value) return false
    // 能力读取失败时不许应用：否则会基于"空的能力集合"算出错误的开启/关闭列表
    if (!capabilitiesLoaded.value || capabilitiesError.value) return false
    // 预检未完成 / 有阻断 → 不放行
    if (!preview.value) return false
    return preview.value.applicable === true
  })

  /* ── 应用 ─────────────────────────────────────────────────────────── */

  const applying = ref(false)
  const result = ref<ApplyResult | null>(null)
  const applyError = ref('')

  async function apply(): Promise<ApplyResult | null> {
    const sid = selectedId.value
    if (!sid || !canApply.value) return null
    applying.value = true
    applyError.value = ''
    try {
      const sum = capabilitySummary.value
      const res = await applySolution({
        solutionId: sid,
        ...STEP1_SCOPE,
        enableCapabilities: sum.enable.map((r) => r.key),
        disableCapabilities: sum.disable.map((r) => r.key),
        conflictPolicy: conflictPolicy.value,
        clientRequestId: newClientRequestId(),
      })
      result.value = res
      // 应用后本地改动已经落库 → 清掉，避免"已应用的还标成本次将开启"
      capabilityOverrides.value = {}
      // 重新读一次真实能力，让摘要回到"无变化"
      await loadCurrentCapabilities()
      // 套用后 preview 已不代表当前状态
      invalidatePreview()
      return res
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '套用失败'
      applyError.value = msg
      return null
    } finally {
      applying.value = false
    }
  }

  /* ── 切换方案 ─────────────────────────────────────────────────────── */

  /**
   * 🔴 切换方案时**保留**用户已做的能力调整，不重置。
   *
   * 规则与理由（需求六要求"明确、一致的保留或重置规则，并向用户说明"）：
   *   · 调整是「用户对某项能力的意图」，与选哪个方案无关 → 保留更符合直觉
   *   · 重置会静默丢掉用户刚勾的东西，属于"静默修改用户输入"
   *   · 保留的后果是可见的：变化摘要会立刻显示「本次将关闭 X」
   * 组件会在切换后给出「已保留你调整的 N 项能力」的提示（见 takeoverNotice）。
   */
  const lastOverrideCountOnSwitch = ref(0)

  async function select(id: number) {
    if (selectedId.value === id) return
    lastOverrideCountOnSwitch.value = overrideCount.value
    selectedId.value = id
    result.value = null
    applyError.value = ''
    // 参数没变，但方案变了 → 旧 preview 是另一个方案的，必须清
    invalidatePreview()
    detailLoading.value = true
    try {
      detail.value = await getSolution(id)
    } catch {
      // 详情失败**不阻断**：列表项已有名称/描述，仍可预览与套用
      detail.value = null
    } finally {
      detailLoading.value = false
    }
  }

  function reset() {
    selectedId.value = null
    detail.value = null
    result.value = null
    applyError.value = ''
    resetCapabilityOverrides()
    invalidatePreview()
  }

  return {
    // 列表
    solutions,
    listLoading,
    listError,
    noSolutionAvailable,
    loadSolutions,
    // 选中
    selectedId,
    current,
    detailLoading,
    recommendedPages,
    recommendedSystemPages,
    recommendedBusinessPages,
    select,
    reset,
    // 能力
    currentCapabilityKeys,
    capabilitiesLoaded,
    capabilitiesError,
    loadCurrentCapabilities,
    capabilityOverrides,
    overrideCount,
    setCapability,
    resetCapabilityOverrides,
    capabilityRows,
    capabilityGroups,
    capabilitySummary,
    ignoredPlanKeys: computed(() => capabilityModel.value.ignoredPlanKeys),
    unresolvedPlanKeys: computed(() => capabilityModel.value.unresolvedPlanKeys),
    lastOverrideCountOnSwitch,
    // 参数
    conflictPolicy,
    // 预览
    preview,
    previewLoading,
    previewError,
    runPreview,
    planStats,
    canApply,
    // 应用
    applying,
    result,
    applyError,
    apply,
  }
}
