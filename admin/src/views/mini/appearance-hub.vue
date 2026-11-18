<script setup lang="ts">
/**
 * ============================================================================
 * 品牌与导航（Split-View 工作台）
 * ============================================================================
 *
 * 整合了原「品牌信息」+「导航配置」+「全局功能开关」三个入口。
 * 收敛 rationale：这四件事改的都是**小程序的全局外壳**（用户第一眼看到的东西），
 * 却散在三个页面，来回跳才能看到"改完整体长什么样"。
 * 现在左边改、右边实时看 —— 这才是这类配置该有的工作方式。
 *
 * ⚠️ 保存语义（**按「生效时机」分三类**，2026-10-11 校正过，不可混淆）：
 *   · 品牌 / 主题 / 系统页（我的页、登录页）→ 写 `system_config` 的
 *     `miniappBrandConfig` / `miniappThemeConfig` / `minePageConfig`，
 *     这几个键后端登记为 **RUNTIME_PUBLIC_CONFIG_KEYS**，
 *     `/api/v1/mp/system/config` 的 online 视图由 `overlayRuntimePublicConfigs()`
 *     取**表值**覆盖发布快照 → **保存后小程序端下次拉取即生效，不需要发布**
 *     （端上另有 10 分钟本地缓存）。
 *   · 底部导航 / 首页绑定等 → 写 `site_builder_draft`（站点草稿），
 *     **需要「发布」** 才会提升为线上；未发布的量就是「N 项待发布改动」。
 *   · 页面上下线 → 独立接口，**立即生效**（在「页面管理」里，不在这里）。
 *   · 微信代码包 → 另一条完全独立的流程（「版本管理」里单独一块）。
 *
 * 🔴 原先这里把「品牌」和「导航」并成一类写「静默存入草稿、发布才生效」——
 *    与后端行为不符，会让运营把「有未发布改动」误读成「颜色还没生效」。
 */
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import draggable from 'vuedraggable'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import LiveSimulator from '@/components/mini/LiveSimulator.vue'
import SolutionStepPanel from '@/components/mini/SolutionStepPanel.vue'
import PreviewContextSwitch from '@/components/mini/PreviewContextSwitch.vue'
import {
  loadAllPages,
  pageKey,
  pagePathKey,
  isBuiltinShellPath,
} from '@/composables/usePageCatalog'
import { getMiniSite, updateMiniSite, publishMiniSite, type MiniSiteVO } from '@/api/miniSite'
import { getConfigsSilent, updateConfigs, normalizeUploadUrl, type SystemConfigUpdateItem } from '@/api/system'
// 配置摊平（含 JSON 字符串解析）与「业务方案与能力」composable 共用同一实现
import { flattenConfigs } from '@/utils/system-config'
import { refreshMiniPending } from '@/composables/useMiniPending'
import { normalizeBrandConfig, buildBrandConfigUpdateItems } from '@/utils/brand-config'
import { normalizeTabBarItems, TABBAR_MIN, TABBAR_MAX } from '@/utils/tabbar'
import { partitionNavTargets, describeBoundTargetProblem } from '@/utils/navTargets'
import { parseFeatureFlags } from '@/constants/featureMeta'
// 能力 → 受影响的系统页模块 / 菜单 / 导航（只登记有代码证据的映射）
import { impactOf, menuAffectedBy } from '@/constants/capabilityDeps'
// 能力分组与业务命名的单一出处（第①步面板与本页共用）
import { capabilityGroupOf } from '@/utils/solutionCapabilities'
import { resolveMineModules, MINE_MODULE_LABELS } from '@/types/miniapp'
import { DEFAULT_MINIAPP_BRAND_CONFIG, type MiniappBrandConfig, type NavTab } from '@/types/miniapp'
// 🔴 品牌默认色一律取 `@/utils/theme` 的 DEFAULT_THEME：
//    它是与端上 `miniapp/utils/theme-core.js` 对锁的「规范值」（暖橙 #C2410C / #EA580C），
//    且被 `theme.spec.ts` 锁住两端一致。
// ⚠️ `@/types/miniapp` 里另有一个同名 DEFAULT_THEME（克莱因蓝 #002FA7）——
//    那是历史遗留的另一套，**不要**用它当品牌兜底（会导致「后台蓝、真机橙」）。
// ⚠️ `@/types/miniapp` 里另有一个同名 DEFAULT_THEME（克莱因蓝 #002FA7）——
//    那是历史遗留的另一套，**不要**用它当品牌兜底（会导致「后台蓝、真机橙」）。
import { BRAND_FALLBACK_THEME } from '@/utils/theme'
import type { PageRecord } from '@/types/page'
import DevicePreview from '@/components/mini/DevicePreview.vue'
/*
 * 🔴 2026-10-09 品牌 Logo 重做：复用装修器早已在用的公共图片能力，
 * 不再新造上传逻辑（见 docs/image-config-audit-20261009.md 的公共能力表）。
 *   · useImageUpload —— 含格式/大小校验、uploading 状态、失败提示
 *   · AssetPickerDialog —— 素材库（**弹窗内自带上传**，可上传也可选已有素材）
 *   · normalizeUploadUrl —— 相对路径转绝对地址，避免存量相对路径不显示
 */
import { useImageUpload } from '@/components/page-builder/composables/useImageUpload'
import AssetPickerDialog from '@/components/AssetPickerDialog.vue'
import MiniH5QrDialog from '@/components/mini/MiniH5QrDialog.vue'
// 系统页配置复用（2026-10-07）：与 /page-builder/mine、/page-builder/login 同一批组件
import MinePageConfig from '@/components/miniapp-builder/MinePageConfig.vue'
import LoginPageConfig from '@/components/miniapp-builder/LoginPageConfig.vue'
// 预览组件（右侧随步骤切换用）
import MinePagePreview from '@/components/miniapp-builder/MinePagePreview.vue'
import LoginPagePreview from '@/components/miniapp-builder/LoginPagePreview.vue'
// 系统页「页面样式 + 视觉主题」（2026-10-07 补充需求：不能只提供颜色编辑器）
import MineStyleCards from '@/components/miniapp-builder/MineStyleCards.vue'
import MineThemePicker from '@/components/miniapp-builder/MineThemePicker.vue'
import {
  applyMinePageStyle,
  describeMineStyleApply,
  resolveMinePageStyleSelection,
} from '@/components/miniapp-builder/minePageStyles'
import type { MinePageStyleKey } from '@/components/miniapp-builder/minePageStyles'
import { applyThemeToMine, fetchThemes } from '@/utils/themeCatalog'
import type { ThemeRecord } from '@/utils/themeCatalog'
import { useMiniappConfig } from '@/components/miniapp-builder/composables/useMiniappConfig'
import { usePreviewCheck, PREVIEW_MODES } from '@/composables/usePreviewCheck'
import { lightToast } from '@/utils/lightToast'
// 后端业务 message 优先（避免只显示 "Request failed with status code 4xx"）
import { apiErrorMessage } from '@/utils/apiError'

defineOptions({ name: 'MiniWorkbench' })

const router = useRouter()

/**
 * 搭建工作台的环节键。
 *
 * 🔴 2026-10-07 改造：**六步全部留在工作台内**（原来 ② 跳页面管理、⑥ 跳版本管理）。
 *
 * 改造前 ②「搭页面」跳 `/mini/pages` —— 但用户在"搭建"这个心智里要配的是
 * **系统页**（我的页/登录页），却被丢进页面管理列表，回来还得重新找位置。
 * ⑥「检查发布」跳 `/mini/versions` 同理。
 *
 * 现在：① 选业务方案与能力 → ② 配品牌 → ③ 配系统页 → ④ 配导航 → ⑤ 预览检查 → ⑥ 检查与发布
 * 每一步都在本页切面板，URL 始终是 `/mini/workbench`。
 * 页面管理 / 模板管理 / 版本管理降为**辅助入口**（仍是独立路由，但不在主流程里）。
 *
 * ── 🔴 三个配置层级必须独立（2026-10-07 第二轮改造的核心）─────────────────
 *
 * | 层级 | 在哪一步 | 决定什么 |
 * |--|--|--|
 * | **业务能力** | 第①步「调整业务能力」 | 小程序提供哪些能力（内容/社区/商城/会员/预约…） |
 * | **系统页**   | 第③步「配系统页」     | 已有能力如何在系统页里展示（模块、菜单、样式、主题） |
 * | **导航**     | 第④步「配导航」       | 主要访问入口（名称、图标、顺序、目标） |
 *
 * 三条不可违反的独立性（需求第二/六节）：
 *   1. 开启业务能力 **不**自动添加导航入口、**不**自动开系统页模块
 *   2. 隐藏系统页模块 **不**关闭业务能力
 *   3. 移除导航入口 **不**关闭业务能力
 * 之前的「配功能与系统页」把能力与系统页合成一步，正是这三条被混淆的温床。
 *
 * ⚠️ 深链兼容：老的 `?tab=pages` / `?tab=flags` 仍能进来（见 initTab 的映射），
 *    不做 404，避免已发出去的链接失效。
 *    🔴 2026-10-07 映射修正：`flags`（原「系统功能」）里的功能开关现在属于**第①步**，
 *       所以 `flags → solution`；`pages`（原「搭页面」）现在对应**第③步** `system`。
 */
type TabKey = 'solution' | 'brand' | 'system' | 'nav' | 'preview' | 'publish'

const WORKBENCH_TABS: Array<{ k: TabKey; t: string }> = [
  { k: 'solution', t: '业务方案与能力' },
  { k: 'brand', t: '品牌信息' },
  { k: 'system', t: '系统页' },
  { k: 'nav', t: '导航配置' },
  { k: 'preview', t: '预览检查' },
  { k: 'publish', t: '检查与发布' },
]

/**
 * 六步流程。
 *
 * `need` 返回「这一步为什么没做完」，返回空串 = 已完成。
 * 🔴 步骤条的禁用**必须**由 need 驱动，不能另写一套判断 ——
 *    两套判断必然漂移，典型症状是"步骤条说可以点，点进去预览检查说有阻断"。
 */
const STEPS = [
  { n: 1, k: 'solution', t: '选业务方案与能力' },
  { n: 2, k: 'brand', t: '配品牌' },
  { n: 3, k: 'system', t: '配系统页' },
  { n: 4, k: 'nav', t: '配导航' },
  { n: 5, k: 'preview', t: '预览检查' },
  { n: 6, k: 'publish', t: '检查与发布' },
] as const

type StepKey = (typeof STEPS)[number]['k']

const tab = ref<TabKey>('solution')

/**
 * 每一步的状态。
 *
 * 需求（第九节）要求统一为三档：
 *   todo      未配置 —— 还没做
 *   done      已配置 —— 有效可用
 *   attention 需处理 —— 有未保存改动 / 有阻断问题
 *
 * 🔴 判据一律用**已经存在的状态**，不新增"是否访问过/是否改过"的标记位。
 *    标记位会立刻产生第二个真相源（用户套了方案又把页删了，标记位还在 →
 *    步骤条说"已完成"但其实没页）。
 */
type StepState = 'todo' | 'done' | 'attention'

/** 状态文案（用于 tooltip 与图例，不要散落在模板里写死） */
const STEP_STATE_LABEL: Record<StepState, string> = {
  todo: '未配置',
  done: '已配置',
  attention: '需处理',
}

/**
 * 品牌是否「已配置到有效可用」。
 *
 * 🔴 2026-10-07 修：原来的判据是
 *      `brand.appName !== DEFAULT_MINIAPP_BRAND_CONFIG.appName`
 *    —— 等价于"必须改过默认名才算完成"。
 *    生产实测的后果：用户**已经配好 Logo**，步骤条仍显示
 *    「还没改过默认小程序名」，读起来像在命令用户改名。
 *
 * 现在的判据（与需求第九节一致）：
 *   · 有 Logo，或名称已非默认值 → 已配置（有效可用，允许继续）
 *   · 全默认（默认名 + 无 Logo）→ 未配置
 *   即：不再以"是否改过默认名"为唯一依据，而是看**字段是否有效**。
 *   默认名本身是有效的（能正常显示），所以"只改了名"也算过 ——
 *   不强迫做无意义修改。
 */
const hasValidBrand = computed(() => {
  const logo = String(brand.value?.logoUrl || '').trim()
  const name = String(brand.value?.appName || '').trim()
  if (logo) return true
  return !!name && name !== DEFAULT_MINIAPP_BRAND_CONFIG.appName
})

function stepState(k: StepKey): StepState {
  switch (k) {
    case 'solution':
      return solutionApplied.value ? 'done' : 'todo'
    case 'brand':
      if (brandDirty.value) return 'attention'
      return hasValidBrand.value ? 'done' : 'todo'
    case 'system':
      /*
       * 🔴 2026-10-07 第二轮：第③步（配系统页）**不再由功能开关决定完成状态**。
       *    改造前这里写的是 `features.some((f) => f.on)` —— 那是把「有没有开业务能力」
       *    当成「系统页配好没」，正是能力层与系统页层被混为一谈的典型。
       *    现在用系统页自身的事实：我的页 / 登录页配置是否已存在于系统配置里。
       *    有未保存改动 → 需处理。
       */
      if (sysDirty.value) return 'attention'
      return hasSystemPageConfig.value ? 'done' : 'todo'
    case 'nav':
      if (tabDirty.value) return 'attention'
      if (navIssues.value > 0) return 'attention'
      return tabs.value.length >= TABBAR_MIN ? 'done' : 'todo'
    case 'preview':
      if (!preview.preflightKnown.value) return 'attention'
      if (preview.blockers.value.length) return 'attention'
      return 'done'
    case 'publish':
      return preview.canPublish.value ? 'done' : 'attention'
    default:
      return 'todo'
  }
}

/**
 * 每一步「为什么还没好」（空串 = 没有需要说明的）。
 *
 * 与 stepState 配对：state 决定颜色与图标，reason 决定文字。
 * ⚠️ 两者必须来自同一套判据，不要在模板里另写 v-if 判断状态。
 */
function stepReason(k: StepKey): string {
  switch (k) {
    case 'solution':
      return solutionApplied.value || adoptedExisting.value
        ? ''
        : '还没确定业务方案与能力（已有配置可沿用）'
    case 'brand':
      if (brandDirty.value) return '品牌有未保存的改动'
      return hasValidBrand.value ? '' : '品牌仍是默认名称且没有 Logo'
    case 'system':
      if (sysDirty.value) return '系统页有未保存的改动'
      return hasSystemPageConfig.value ? '' : '还没有配置过系统页（我的页 / 登录页）'
    case 'nav':
      if (tabDirty.value) return '导航有未保存的改动'
      if (navIssues.value > 0) return `底部导航有 ${navIssues.value} 个问题`
      if (tabs.value.length < TABBAR_MIN) return `底部导航少于 ${TABBAR_MIN} 个入口`
      return ''
    case 'preview':
      if (preview.blockers.value.length) return `有 ${preview.blockers.value.length} 个阻断项`
      if (!preview.preflightKnown.value) return '发布预检结果未知'
      return ''
    case 'publish':
      return preview.canPublish.value ? '' : '还不能发布'
    default:
      return ''
  }
}

/**
 * 第①步「基础方案」是否已确定。
 *
 * 🔴 2026-10-07 修正：原来它单纯由 `pages.length > 0` 推断，
 *    于是**方案卡片上没有任何选中标记，步骤条却显示"已完成"** ——
 *    卡片和步骤条各说各话。用户看到的直接后果就是
 *    "到底应用了没有？"。
 *
 * 现在拆成两个真实事实：
 *   · `solutionApplied`  —— 已应用某个方案（应用成功时置 true）
 *   · `adoptedExisting`  —— 已有配置的用户选择「沿用当前配置」
 * 二者任一成立才算这一步完成；**卡片上也会显示对应状态**，
 * 保证"卡片选中态"与"步骤完成态"永远一致（同一个来源）。
 *
 * ⚠️ 「选中卡片」不等于「已应用」：选中只是本地高亮，
 *    必须点「应用方案」或「沿用当前配置」才置位。
 *    这正是需求里「选中但未应用时，不能显示该步骤已完成」。
 */
const solutionApplied = ref(false)
/** 沿用当前配置（已有小程序的用户不想套预设时选它） */
const adoptedExisting = ref(false)
/** 已应用的方案 code（用于卡片高亮）。null = 没应用过任何方案 */
const appliedSolutionKey = ref<string | null>(null)

/**
 * 首次进入时决定落在哪一步。
 *
 * 🔴 深链优先：`?tab=xxx` 是用户的**明确意图**，不能被默认落点覆盖。
 * 这里必须自己查一次 query，而不能指望"深链处理那个 onMounted 先跑"——
 * 它注册在后面、且 load() 是异步的，两个 onMounted 的先后在这里不可靠。
 *
 * 🔴 2026-10-07：**不再跳路由**。老的 `?tab=pages` / `?tab=flags` / `?tab=releases`
 *    映射到新的面板键，而不是 302 到别的模块 —— 已发出去的链接不能失效。
 */
async function initTab() {
  // 已有页面 = 这个租户已经有在跑的小程序 → 视作「已沿用当前配置」，
  // 第①步不再要求他重新套方案（需求：不强迫已有配置的用户走引导）。
  adoptedExisting.value = pages.value.length > 0
  if (pages.value.length > 0) solutionApplied.value = true

  const q = String(router.currentRoute.value.query.tab || '')

  /**
   * 老键 → 新键。
   * · pages    —— 原来跳页面管理；现在「搭页面」即第③步「配系统页」→ `system`。
   * · flags    —— 原名「系统功能」，其中的**功能开关已移入第①步** → `solution`。
   * · releases —— 原来跳版本管理；现在「检查与发布」留在本页。
   */
  const LEGACY: Record<string, TabKey> = {
    pages: 'system',
    flags: 'solution',
    releases: 'publish',
  }
  const normalized = (LEGACY[q] || q) as TabKey

  const hit = WORKBENCH_TABS.find((x) => x.k === normalized)
  if (hit) {
    tab.value = hit.k
    return
  }

  tab.value = adoptedExisting.value ? 'brand' : 'solution'
}

/** 各步骤状态（三档），模板靠它上色与显示图标 */
const stepStates = computed<Record<string, StepState>>(() => {
  const out: Record<string, StepState> = {}
  for (const s of STEPS) out[s.k] = stepState(s.k)
  return out
})

/** 兼容旧命名（模板与子组件可能引用） */
const stepDone = computed<Record<string, boolean>>(() => {
  const out: Record<string, boolean> = {}
  for (const s of STEPS) out[s.k] = stepState(s.k) === 'done'
  return out
})

/**
 * 点击步骤条。
 *
 * 🔴 未完成**不拦点击**。
 * 早先想的是"阻断就禁用"，实测是坏体验：用户想去看看到底缺什么，
 * 按钮却是灰的，只能猜。正确做法是让用户能进去，进去后顶上有原因。
 *
 * 🔴 2026-10-07：六步**全部留在本页**切面板，不再 `router.push`。
 *    跳出去会让"搭建"这条线断掉，回来还得重新找回位置。
 */
function goStep(k: StepKey) {
  if (!STEPS.some((x) => x.k === k)) return
  tab.value = k as TabKey
}

/** 上一步 / 下一步（底部操作条用） */
const stepIndex = computed(() => STEPS.findIndex((s) => s.k === tab.value))
const prevStep = computed(() => (stepIndex.value > 0 ? STEPS[stepIndex.value - 1] : null))
const nextStep = computed(() =>
  stepIndex.value >= 0 && stepIndex.value < STEPS.length - 1 ? STEPS[stepIndex.value + 1] : null,
)
function goPrev() {
  if (prevStep.value) goStep(prevStep.value.k)
}
function goNext() {
  if (nextStep.value) goStep(nextStep.value.k)
}

/**
 * 检查项的「去处理」。
 *
 * 🔴 2026-10-07：需求要求「点击问题的『去处理』，在工作台内定位对应步骤和字段，
 *    不跳到模块首页」。原来这里直接 `router.push(action.to)` ——
 *    而 `useBuildWorkbench` 里给的 action.to 形如 `/mini/workbench?tab=brand`，
 *    跳出去会重新加载整个页面（丢当前面板与滚动位置），体验上是"被踢出去"。
 *
 * 现在：只要目标还是本工作台（`/mini/workbench?tab=xxx`），
 * 就地切面板；指向别的模块时才真跳。
 */
function goIssueTarget(to?: string) {
  const raw = String(to || '')
  if (!raw) return
  // 本工作台的深链：就地切步骤
  if (raw.startsWith('/mini/workbench')) {
    const q = raw.includes('?') ? raw.slice(raw.indexOf('?') + 1) : ''
    const tabKey = new URLSearchParams(q).get('tab') || ''
    const LEGACY: Record<string, TabKey> = { pages: 'system', flags: 'solution', releases: 'publish' }
    const normalized = (LEGACY[tabKey] || tabKey) as TabKey
    if (WORKBENCH_TABS.some((x) => x.k === normalized)) {
      goStep(normalized as never)
      return
    }
  }
  void router.push(raw)
}

/**
 * 方案套用成功。
 *
 * 🔴 2026-10-07：这里才把 `solutionApplied` 置位（**不是**打开页面就置位）。
 *    需求明确「选中但未应用时，不能显示该步骤已完成」——
 *    所以"已应用"必须由「应用成功」这个动作驱动。
 */
/**
 * 方案套用成功。
 *
 * 🔴 2026-10-07（第一步重构）：
 *    · 第①步的应用范围**只有「方案标识 + 业务能力」**（withPages/withNav/withTheme 全 false），
 *      所以这里不再有"新建了 N 个页面"的说法 —— `created` 恒为 0。
 *    · 无论有没有页面，应用成功都**直接进入品牌步骤**（需求六：保存成功后进入品牌步骤）。
 *      以前是 `if (created > 0) tab.value = 'brand'`，在新范围下那条件永远不成立，
 *      用户会停在原地以为没成功。
 *    · 应用会写 `plugins`，所以必须**重新读一次配置** —— 否则第③步的能力依赖提示
 *      与步骤状态还停留在旧数据上（"显示与真实不一致"是最难查的一类 bug）。
 */
async function onSolutionApplied(payload: {
  solutionKey?: string
  /** 本次开启 / 关闭 / 保留的能力项数（能力摘要，用于结果反馈） */
  enabled?: number
  disabled?: number
  kept?: number
}) {
  solutionApplied.value = true
  adoptedExisting.value = false
  if (payload.solutionKey) appliedSolutionKey.value = payload.solutionKey

  try {
    const cat = await loadAllPages()
    if (cat.status === 'ready') pages.value = cat.pages
  } catch {
    /* 刷新失败不阻断：已写库的事实不变，只是状态点要晚一点才更新 */
  }
  // 能力已写进 plugins → 重新读配置，让系统页提示与步骤状态跟上
  await reloadFeatures()
  void refreshMiniPending(true)

  const bits: string[] = []
  if (payload.enabled) bits.push(`开启 ${payload.enabled} 项能力`)
  if (payload.disabled) bits.push(`关闭 ${payload.disabled} 项能力`)
  if (payload.kept) bits.push(`保留 ${payload.kept} 项已开启`)
  ElMessage.success(
    `已保存业务方案与能力${bits.length ? `（${bits.join('、')}）` : ''} · 到「版本管理」发布后线上生效`,
  )
  // 下一步：配品牌
  tab.value = 'brand'
}

/**
 * 「沿用当前配置」：已有配置的用户不套预设，直接往下走。
 *
 * 需求要求提供这个出口 —— 否则已有小程序的运营每次进来都被
 * 第①步"你还没选方案"拦着，只能被迫套一个不合适的预设。
 */
function adoptExisting() {
  adoptedExisting.value = true
  solutionApplied.value = true
  appliedSolutionKey.value = null
  ElMessage.success('已沿用当前配置，可直接跳到需要修改的步骤')
  tab.value = 'brand'
}

/**
 * 预览检查。与旧 preview-check 页共用同一个 composable ——
 * 🔴 必须同源：2026-10-06 出现过「工作台显示有阻断、预览页显示已完成」，
 *    根因就是两处各算一套。这里不再重写任何判定逻辑。
 */
const preview = usePreviewCheck()
const qrVisible = ref(false)
/**
 * 预览框当前展示的是草稿还是线上。
 * 🔴 由 DevicePreview 的 `mode-change` 同步上来 —— 复制链接与二维码
 *    必须以它为准，否则会出现「看的是线上、复制出来是草稿链接」。
 */
const previewShownMode = ref<'draft' | 'live'>('draft')

/**
 * 当前预览口径的**绝对**链接。
 * 复制按钮与二维码弹窗共用这一份：三者同源，才谈得上"同步更新"。
 */
const previewLinkAbs = computed(() => {
  const href =
    previewShownMode.value === 'live'
      ? preview.previewUrlLive.value
      : preview.previewUrl.value
  return `${window.location.origin}${href}`
})

/**
 * 只负责复制 —— 扫码是另一个按钮的事，两个动作不再互相隐式触发。
 * 失败时给可执行的下一步（弹窗里的链接可整段选中），而不是只说一句失败。
 */
async function copyPreviewLink() {
  try {
    await navigator.clipboard.writeText(previewLinkAbs.value)
    lightToast('预览链接已复制')
  } catch {
    lightToast('复制失败，请手动复制预览链接', 'warning')
  }
}

/**
 * 操作行下方的口径说明：**只讲「现在看的是哪一份、有多少改动」**。
 *
 * 🔴 刻意不复用 `previewHint`：它在有阻断项时返回「有 N 个问题会阻止发布，预览仅供参考」，
 *    会把「草稿/线上 + 改动数」这条基本信息整条挤掉 —— 而这正是操作行下方要回答的问题。
 *    阻断项在左侧「发布前检查」面板里已有完整列表，不必在这里重复。
 */
const previewScopeText = computed(() => {
  const bits: string[] = [previewShownMode.value === 'draft' ? '草稿预览' : '线上预览']
  const pending = Number(preview.wb.facts.value.pendingCount || 0)
  if (previewShownMode.value === 'draft' && pending) {
    bits.push(`含 ${pending} 项未发布改动`)
  }
  return bits.join(' · ')
})

/** 提醒默认折叠：它不影响"能不能发"，不该抢阻断项的注意力 */
const warnOpen = ref(false)

/**
 * 草稿里动了、但**不会随本次发布上线**的条数（未绑定导航的页面有未发布版本）。
 *
 * 🔴 2026-10-12：生产现场 `pendingCount=2`、点发布却被后端拒（「没有可发布的改动」）——
 *    因为这 2 项是页面 1 / 21（历史首页，已不被导航绑定）的未发布版本，
 *    而发布只发**绑定页**（后端 `buildPreflight()` 只遍历 boundIds）。
 *    这里把差额如实显示出来，避免"说有待发布、实际发不出去"。
 */
const unboundedPendingCount = computed(() =>
  Math.max(
    0,
    Number(preview.wb.facts.value.pendingCount || 0)
      - Number(preview.wb.facts.value.publishableCount || 0),
  ),
)

const loading = ref(true)
const loadError = ref('')
/** 🔴 页面清单是否读取失败（与"真的没有页面"区分开） */
const catFailed = ref(false)
const saving = ref(false)

const site = ref<MiniSiteVO>({})
const pages = ref<PageRecord[]>([])
const configMap = ref<Record<string, unknown>>({})

/* ── 导航 ──────────────────────────────────────────────────────────────── */

const tabs = ref<NavTab[]>([])
const tabDirty = ref(false)
const tabSaving = ref(false)
const simActiveIdx = ref(0)
/** 模拟器缩放 */
const zoom = ref<'75' | '100'>('100')

/** 拖拽用的可写副本；带 __key 供 draggable 稳定追踪 */
const sortableTabs = ref<Array<NavTab & { __key: string }>>([])

/**
 * 🔴 脏状态的正确判据是「与打开时的快照有差异」，不是「watch 触发过」。
 *
 * 踩过的坑（2026-10-06）：原来写的是
 *   watch(sortableTabs, () => { if (len) tabDirty = true }, { deep: true })
 *   syncTabsFromSite() 里先 tabDirty = false 再赋值 sortableTabs
 * —— watch 是异步 flush（默认 pre 阶段，走微任务），所以那次 false 刚设完
 * 就被随后排队的 watch 回调改成 true。结果：**刚打开页面就显示"待保存"、
 * 主按钮可点**，用户以为有东西没存。这是任务书点名的"误报脏状态"。
 */
const tabBaseline = ref('')
function tabsFingerprint(list: Array<NavTab & { __key: string }>): string {
  return JSON.stringify(
    list.map((t) => [
      String(t.text || ''),
      String(t.pageId || ''),
      String(t.pagePath || ''),
      (t as any).enabled === false ? '0' : '1',
    ]),
  )
}

function syncTabsFromSite() {
  const raw = (site.value.tabBar || []) as unknown as NavTab[]
  const norm = normalizeTabBarItems(raw)
  tabs.value = norm
  sortableTabs.value = norm.map((t, i) => ({ ...t, __key: `${t.id || 'tab'}-${i}` }))
  // 基线要在赋值之后立刻取：赋值已排入 watch 队列，但此时同步取快照仍拿到新值
  tabBaseline.value = tabsFingerprint(sortableTabs.value)
  tabDirty.value = false
}

watch(
  sortableTabs,
  () => {
    if (!tabBaseline.value) return
    tabDirty.value = tabsFingerprint(sortableTabs.value) !== tabBaseline.value
  },
  { deep: true },
)

/**
 * 「我的」固定末位 —— 微信要求首页与「我的」在两端。
 * 🔴 拖拽与按钮移动必须共用同一条规则，否则会出现两套互相矛盾的约束
 *    （2026-10-06 之前的 navigation.vue 就是只在 onTabDragEnd 里写，遗漏按钮路径）。
 */
function normalizeMineLast(list: Array<NavTab & { __key: string }>) {
  const idx = list.findIndex((t) => pagePathKey(t.pagePath) === 'pages/mine/mine')
  if (idx > 0 && idx !== list.length - 1) {
    const [mine] = list.splice(idx, 1)
    list.push(mine)
    return true
  }
  return false
}

/**
 * 绑定值的兜底展示。
 *
 * 🔴 2026-10-06 踩到：绑定的页面 id 不在当前列表里时（已归档 / 分页没取到），
 *    `<select :value>` 匹配不到任何 option → 浏览器把选中项置为第 0 项，
 *    用户看到的是"未绑定"。**这是个会诱导误操作的假象** ——
 *    他会以为绑定丢了，于是重新绑一个，覆盖掉原本的配置。
 *    正解：给"当前值但不在列表中"补一个占位 option，把真实路径显示出来。
 */
function orphanBindLabel(tabItem: NavTab): string | null {
  const pid = String(tabItem.pageId || '')
  const path = pagePathKey(tabItem.pagePath)
  if (!pid) return null
  if (bindablePages.value.some((p) => pageKey(p.id) === pid)) return null
  return `${tabItem.pageName || '已绑定页面'}（${path || `ID ${pid}`}）· 当前列表中不可见`
}

async function persistTabs(list?: Array<NavTab & { __key: string }>) {
  const src = list ?? sortableTabs.value
  const moved = normalizeMineLast([...src])
  if (moved) {
    sortableTabs.value = [...src]
    ElMessage.info('「我的」固定在最后一个入口，已自动放回末位')
  }
  const clean = sortableTabs.value.map(({ __key: _k, ...rest }) => rest)
  tabs.value = normalizeTabBarItems(clean as NavTab[])
  tabSaving.value = true
  try {
    await updateMiniSite({ tabBar: tabs.value as any })
    // 保存成功后重取基线：否则保存完仍显示"待保存"，用户会以为没存上
    sortableTabs.value = tabs.value.map((t, i) => ({ ...t, __key: `${t.id || 'tab'}-${i}` }))
    tabBaseline.value = tabsFingerprint(sortableTabs.value)
    tabDirty.value = false
    void refreshMiniPending(true)
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '导航保存失败')
  } finally {
    tabSaving.value = false
  }
}

function moveTab(i: number, dir: -1 | 1) {
  const j = i + dir
  if (j < 0 || j >= sortableTabs.value.length) return
  const list = [...sortableTabs.value]
  ;[list[i], list[j]] = [list[j], list[i]]
  sortableTabs.value = list
  void persistTabs(list)
}

function addTab() {
  if (tabs.value.length >= TABBAR_MAX) {
    ElMessage.info(`微信最多支持 ${TABBAR_MAX} 个入口`)
    return
  }
  sortableTabs.value = [
    ...sortableTabs.value,
    { __key: `new-${Date.now()}`, id: `t${Date.now()}`, text: '新入口', icon: '', pagePath: '', pageId: '' } as any,
  ]
}

async function removeTab(i: number) {
  const list = [...sortableTabs.value]
  list.splice(i, 1)
  sortableTabs.value = list
  await persistTabs(list)
}

/** 绑定页面：值用 p<id> 前缀，避免 number/string 混用导致选中态失效 */
function bindValue(tabItem: NavTab): string {
  const pid = String(tabItem.pageId || '')
  if (pid) return `p${pid}`
  // 🔴 必须去掉前导斜杠：normalizeTabBarItems 会把 pagePath 规范成 `/pages/x/x`，
  //    而 option 的 value 是 `sys:pages/x/x`（不带斜杠）。
  //    2026-10-06 实测：带斜杠导致内置页（首页/我的/星球…）的绑定全部显示成"未绑定"。
  const path = pagePathKey(tabItem.pagePath)
  if (path && isBuiltinShellPath(path)) return `sys:${path}`
  return ''
}

function onBind(tabItem: NavTab, value: string) {
  if (!value) {
    tabItem.pageId = ''
    tabItem.pagePath = ''
    tabItem.pageName = ''
    return
  }
  if (value.startsWith('sys:')) {
    // 内置页只写路径、不写 id：写了 id 会被当装修页去拉内容，拉不到
    tabItem.pagePath = value.slice(4)
    tabItem.pageId = ''
    tabItem.pageName = ''
    return
  }
  const hit = pages.value.find((p) => pageKey(p.id) === value.slice(1))
  if (!hit) return
  tabItem.pageId = hit.id as any
  tabItem.pagePath = String(hit.path || '').replace(/^\//, '')
  tabItem.pageName = hit.name
}

/**
 * 导航绑定目标筛选。
 *
 * 🔴 2026-10-07 修：原来这里是**零过滤**的裸 filter：
 *     `pages.value.filter(p => !isBuiltinShellPath(p.path) && p.path)`
 *   生产实测 40 页里有 **19 页是 AI 流水线候选页**（`pageGroup === 'ai'`，
 *   名字形如「针对装修页「墨太白-内容」（当前编辑」），全部混进了导航目标下拉。
 *   运营在下拉里根本分不清哪个是"真的页面"。
 *
 *   过滤规则与理由集中在 `utils/navTargets.ts`（含测试），这里只消费结果 ——
 *   不要在组件里另写一套 filter，发布前检查也要用同一份判据。
 */
const navTargets = computed(() => partitionNavTargets(pages.value, isBuiltinShellPath))

/** 可绑定的装修页（已剔除内置壳页与 AI 候选/归档/测试页） */
const bindablePages = computed(() => navTargets.value.candidates.map((c) => c.page))

/** 绑定体检：区分「确实缺失」与「数据读不到」 */
const navChecks = computed(() => {
  const out: Array<{ level: 'ok' | 'warn' | 'danger'; text: string }> = []
  const list = tabs.value
  if (!list.length) {
    return [{ level: 'danger' as const, text: '还没有任何底部导航入口，用户打开小程序看不到 Tab 栏' }]
  }
  if (list.length < TABBAR_MIN) {
    out.push({ level: 'danger', text: `当前只有 ${list.length} 个入口，至少需要 ${TABBAR_MIN} 个` })
  }
  if (list.length > TABBAR_MAX) {
    out.push({ level: 'warn', text: `有 ${list.length} 个入口，超过上限 ${TABBAR_MAX} 个，多余的不会显示` })
  }
  for (const t of list) {
    const label = t.text || '未命名入口'
    if (!String(t.text || '').trim()) {
      out.push({ level: 'danger', text: `有入口没有名称，Tab 会显示空文字` })
      continue
    }
    const pid = String(t.pageId || '')
    if (!pid) {
      const path = String(t.pagePath || '')
      if (!path) out.push({ level: 'danger', text: `「${label}」还没绑定页面，点进去会跳空` })
      continue
    }
    const hit = pages.value.find((p) => pageKey(p.id) === pid)
    if (!hit) {
      // 🔴 页面列表读不到时不能断言"不存在" —— 那是指数据不可信，不是事实。
      //    而且要区分两种「空」：接口失败 vs 真的一个页面都没有，
      //    否则用户会把「接口挂了」当成「配置错了」去排查错方向。
      if (!pages.value.length) {
        out.push({
          level: 'warn',
          text: catFailed.value
            ? `「${label}」的绑定目标无法核对：页面清单读取失败`
            : `「${label}」的绑定目标暂时无法核对`,
        })
      } else {
        out.push({ level: 'danger', text: `「${label}」绑定的页面已不存在，请重新选择` })
      }
      continue
    }
    // 🔴 2026-10-07：绑到 AI 候选页 / 归档页 / 测试页的**历史配置**要报出来。
    //    这些页现在已从下拉里移除，但用户之前可能绑过 —— 需求要求
    //    「保留原值并显示异常原因，允许重新绑定，不静默清空」，所以只报不动。
    const boundProblem = describeBoundTargetProblem(hit)
    if (boundProblem) {
      out.push({ level: 'danger', text: `「${label}」${boundProblem}` })
      continue
    }
    out.push({ level: 'ok', text: `「${label}」→ ${hit.name}` })
  }
  const hidden = list.filter((t) => (t as any).enabled === false).length
  if (hidden) out.push({ level: 'warn', text: `${hidden} 个入口已隐藏，用户在小程序里看不到` })
  return out
})

/* ── 品牌 ──────────────────────────────────────────────────────────────── */

const brand = ref<MiniappBrandConfig>({ ...DEFAULT_MINIAPP_BRAND_CONFIG, intro: '' } as any)
const brandDirty = ref(false)
const brandSaving = ref(false)

/**
 * 品牌保存状态（2026-10-06）。
 *
 * 🔴 为什么不用 `brandSaving` 一个布尔就够了：
 *   「保存失败」是个**必须留在界面上的状态**，不是弹一下就完的事。
 *   原来失败只弹 toast，用户关掉提示后界面上还是"已保存"的样子 ——
 *   **看起来成功了，其实没存上**，这是最坏的一种反馈。
 *   现在失败态常驻显示 + 提供重试。
 */
type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'
const brandSaveState = ref<SaveState>('idle')
const brandSaveError = ref('')

/** 失败后是否还留着要保存的内容（有的话重试才有意义） */
const canRetrySave = computed(() => brandSaveState.value === 'error' && brandDirty.value)
const hexInput = ref('')
const brokenLogo = ref(false)

/* ── 品牌 Logo（2026-10-09 重做）────────────────────────────────────────
 * 原来这里只有两个裸输入框（图片地址 / 文字标），没有标签、没有上传入口，
 * 运营得自己去别处传图再回来粘地址。现在复用装修器那套公共能力。
 *
 * 规则（需求 5）：**图片优先，文字标兜底**。
 *   有图且能加载 → 显示图；没图 / 加载失败 / 地址非法 → 显示文字标 + 品牌色。
 *   ⚠️ 文字标为空时由渲染侧回落 appName 首字，所以永远不会出现空白 Logo。
 */
const { uploading: logoUploading, uploadImage: uploadLogoImage } = useImageUpload()
/** 素材库弹窗（弹窗内自带上传，所以"从素材库选择"也能当上传用） */
const logoAssetVisible = ref(false)
/** 「使用图片链接」是次要入口，默认收起 */
const logoLinkExpanded = ref(false)
/**
 * 地址是否被"碰过"。🔴 只在校验失败且用户已经离开输入框时才提示，
 * **不在输入每个字符时报错**（需求 7）——输入途中必然有半截 URL。
 */
const logoUrlTouched = ref(false)

/** 图片优先展示用的绝对地址（存量配置里可能是相对路径） */
const logoPreviewUrl = computed(() => normalizeUploadUrl(String(brand.value?.logoUrl || '')))

/** 地址合法性：空串合法（走文字标兜底）；否则必须是 http(s) 或以 / 开头的站内路径 */
const logoUrlValid = computed(() => {
  const u = String(brand.value?.logoUrl || '').trim()
  if (!u) return true
  return /^(https?:\/\/|\/)/i.test(u)
})

/** 与后端 FileUploadServiceImpl 的白名单对齐（含 bmp），避免"前端放过后端拒" */
const LOGO_ACCEPT = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp']

/**
 * Logo 的一次**完整动作**（上传完成 / 选完素材 / 移除）：标脏并**立刻落库**。
 *
 * 🔴 2026-10-12 修「设了 Logo 刷新就丢」：
 *    原实现只写 `brandDirty = true`，保存必须手点「保存品牌配置」——
 *    生产实测 `miniappBrandConfig.updated_at` 停在 **2026-09-27**（15 天没动过），
 *    即运营在工作台设过 Logo 却**从没落过库**；而页头写着「改动存入草稿」，
 *    用户自然以为已经存了，刷新即丢。
 *    这三个入口都是"一次完整动作"，没有"还在输入"的中间态 → 不等防抖，直接存。
 */
function persistLogoChange() {
  brandDirty.value = true
  saveBrandNow()
}

/** 上传/更换：成功后写值；**失败时 composable 已提示，这里不动原值**（需求 8） */
async function onLogoFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  // 先清空，否则连续选同一个文件不会触发 change
  input.value = ''
  if (!file) return
  await uploadLogoImage(file, {
    maxSizeMB: 5,
    accept: LOGO_ACCEPT,
    onSuccess: (url) => {
      brand.value.logoUrl = url
      brokenLogo.value = false
      logoUrlTouched.value = false
      persistLogoChange()
    },
  })
}

/** 从素材库引用（素材已入库，这里只引用 URL，不重复上传） */
function onPickLogoAsset(url: string) {
  if (!url) return
  brand.value.logoUrl = url
  brokenLogo.value = false
  logoUrlTouched.value = false
  persistLogoChange()
}

/** 移除图片 → 立即回退到文字标（需求 8） */
function removeLogo() {
  brand.value.logoUrl = ''
  brokenLogo.value = false
  logoUrlTouched.value = false
  persistLogoChange()
}

/** 图片加载失败：保留原值不破坏，但预览切回文字标并给出说明 */
function onLogoImgError() {
  brokenLogo.value = true
}

const PRESET_COLORS = [
  '#C2410C', '#B45309', '#1D4ED8', '#15803D',
  '#7C3AED', '#B91C1C', '#0F766E', '#1E293B',
]

function readBrand(src: Record<string, unknown>) {
  const raw = src.miniappBrandConfig ?? src.brandConfig
  let parsed: any = raw
  if (typeof raw === 'string') {
    try { parsed = JSON.parse(raw) } catch { parsed = {} }
  }
  brand.value = { ...normalizeBrandConfig(parsed ?? {}), intro: String(parsed?.intro ?? '') } as any
  hexInput.value = currentAccent().replace('#', '')
  brandDirty.value = false
}

/** 6 位 hex 归一（统一大写、带 #）；非法返回空串 */
function hex6(raw: unknown): string {
  const s = String(raw ?? '').trim()
  return /^#?[0-9a-fA-F]{6}$/.test(s) ? `#${s.replace('#', '').toUpperCase()}` : ''
}

/**
 * 品牌主题（主色 / 辅色）**真源** = `system_config.miniappThemeConfig`。
 *
 * 🔴 为什么必须是它而不是 `site.theme`：
 *    小程序端 `/api/v1/mp/system/config` 的 online 视图里，`miniappThemeConfig`
 *    属于 `RUNTIME_PUBLIC_CONFIG_KEYS`，后端在 `getPublicConfigsFromLatestRelease()`
 *    末尾用 `overlayRuntimePublicConfigs()` 拿**表值覆盖**发布快照 ——
 *    也就是说端上真正读到的主色就是这张表里的值（生产实测核对过）。
 *    而 `getMiniSite('draft').theme` 是**派生态** = live 配置 + site_builder_draft 覆盖层，
 *    覆盖层可能是过期副本（历史事故：覆盖层 `logoUrl=""` 盖掉真实 Logo）。
 *    所以读数、预览、继承值三者都应当以 `miniappThemeConfig` 为准。
 */
const themeConfig = computed<{ primary: string; secondary: string }>(() => {
  const raw = (configMap.value.miniappThemeConfig ?? null) as Record<string, unknown> | null
  return {
    primary: hex6(raw?.primaryColor) || hex6(raw?.color),
    secondary: hex6(raw?.secondaryColor),
  }
})

/**
 * 主色读数。
 * 🔴 2026-10-11 改为**真源优先**（原来 `site.theme` 排在真源前面）：
 *    派生值一旦带旧值就会在这里显示旧值，而面板上根本看不出区别。
 *    回落顺序：`miniappThemeConfig`（真源）→ `site.theme`（兼容派生态）
 *    → 主题默认色。
 */
function currentAccent(): string {
  const fromConfig = themeConfig.value.primary
  if (fromConfig) return fromConfig
  const theme = (site.value.theme || {}) as Record<string, unknown>
  const fromSite = hex6(theme.primaryColor || theme.theme || theme.color)
  if (fromSite) return fromSite
  return BRAND_FALLBACK_THEME.primaryColor
}

const accent = ref('#C2410C')
watch(currentAccent, (v) => { accent.value = v }, { immediate: true })

function normalizeHex(raw: string): string {
  const s = String(raw || '').trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s.split('').map((c) => c + c).join('').toUpperCase()}`
  }
  if (/^[0-9a-fA-F]{6}$/.test(s)) return `#${s.toUpperCase()}`
  return ''
}

function onHexInput(v: string) {
  hexInput.value = v.replace(/[^0-9a-fA-F]/g, '').slice(0, 6)
  const norm = normalizeHex(hexInput.value)
  if (norm) {
    accent.value = norm
    brandDirty.value = true
  }
}

function pickColor(c: string) {
  accent.value = c
  hexInput.value = c.replace('#', '')
  brandDirty.value = true
}

function commitHex() {
  const norm = normalizeHex(hexInput.value)
  if (!norm) {
    // 非法值：回填当前生效色，并说明正确格式，不静默吞掉输入
    hexInput.value = accent.value.replace('#', '')
    ElMessage.warning('色值格式不正确，请输入 6 位，例如 C2410C')
    return
  }
  accent.value = norm
  hexInput.value = norm.replace('#', '')
  brandDirty.value = true
}

/* ── 功能开关 ──────────────────────────────────────────────────────────── */

const features = ref<
  Array<{
    key: string
    label: string
    desc: string
    effect: string
    /** 入口在哪里配（与"能力"分开，避免用户在这里找导航入口） */
    entryHint?: string
    on: boolean
    group: string
  }>
>([])

/**
 * 分组定义已收敛到 `utils/solutionCapabilities.ts` 的 `CAPABILITY_GROUP`。
 *
 * 🔴 原因：第①步的「调整业务能力」（在 `SolutionStepPanel` 里）与本页的
 *    系统页能力提示都要按同一套业务分组展示，留两份迟早出现
 *    「这里叫内容互动、那里叫内容」。
 * ⚠️ 仍然不放进 `featureMeta.ts`（那是解析与默认值的单一真相源）。
 */
function readFeatures() {
  const raw = configMap.value.plugins ?? configMap.value.featureFlags
  const parsed = parseFeatureFlags(raw)
  if (!parsed) {
    features.value = []
    return
  }
  features.value = parsed.map((f) => ({
    key: f.key,
    label: f.label,
    desc: f.desc,
    effect: f.effect,
    entryHint: f.entryHint,
    on: f.on,
    group: capabilityGroupOf(f.key),
  }))
}

/* ── 第①步：「调整业务能力」（2026-10-07 第二轮，从第③步移入）──────────────
 *
 * 需求三：第一步**先选方案，再按需调整能力**，不能一屏全是开关。
 *   · 收起态只显示摘要（已开启 / 已关闭 / 受影响配置）
 *   · 展开才显示分组开关
 * 需求二：能力层独立 —— 开关**不**自动增删系统页模块与导航入口。
 */
const disabledFeatures = computed(() => features.value.filter((f) => !f.on))

/* ── 系统页配置（我的页 / 登录页）────────────────────────────────────────
 * 🔴 复用 `useMiniappConfig()` —— 它**就是**独立配置页
 *    （/page-builder/mine、/page-builder/login）用的同一份状态模型，
 *    读写同一批 `system_config` 键（minePageConfig / loginPageConfig）。
 *    这样"从工作台改"和"从独立页改"落的是同一份数据，不存在两套模型。
 *    ⛔ 没有用"把入口链接改成 /page-builder/mine"来实现（需求明确禁止）。
 *
 * ⚠️ 只用它的 **form**，**不用它的 handleSave()**：
 *    那个方法会一次性写入 12 个键（含 tabbarItems / miniappThemeConfig /
 *    templateKey…），会把本页第④步（导航）与品牌主色**一起覆盖掉** ——
 *    而本页的导航/品牌是从另一条链路加载的，两者可能不同步。
 *    所以保存走 `saveSystemPages()` 的**窄存**（只写我负责的两个键）。
 */
const sys = useMiniappConfig()
const sysForm = sys.form

/** 系统页清单。只放**已有真实可配置能力**的页（需求：不临时扩大范围） */
const SYSTEM_PAGES = [
  {
    key: 'mine',
    label: '我的页',
    hint: '小程序「我的」页：头部、统计、会员卡、订单入口、功能菜单与排序。',
  },
  {
    key: 'login',
    label: '登录页',
    hint: '登录弹层：品牌展示、文案、皮肤与模块显隐。',
  },
] as const
type SystemPageKey = (typeof SYSTEM_PAGES)[number]['key']
const systemPage = ref<SystemPageKey>('mine')
const activeSystemPage = computed(
  () => SYSTEM_PAGES.find((s) => s.key === systemPage.value) || SYSTEM_PAGES[0],
)

/**
 * 右侧预览的说明文案（随步骤变）。
 * 🔴 必须说明"在看什么"：预览切了但说明没切，用户会以为预览坏了。
 */
const previewHintText = computed(() => {
  switch (tab.value) {
    case 'system':
      return `正在预览「${activeSystemPage.value.label}」的当前配置（草稿）`
    case 'brand':
      return '正在预览品牌（名称 / Logo / 主色）在小程序里的效果'
    case 'nav':
      return '正在预览底部导航与入口顺序'
    case 'preview':
      return '完整预览（草稿口径），可切换身份与数据状态'
    default:
      return '实时预览品牌与底部导航'
  }
})

/**
 * 传给系统页组件与两处预览的全局主题（「继承全局」时显示实际生效值）。
 *
 * 🔴 2026-10-11 修：辅色原来被写成 `accent.value`（= 主色）。
 *    生产真值里主色 `#C2410C`、辅色 `#EA580C` 是**两个不同的色**，
 *    于是「继承全局」的辅色被当成主色，任何用 `secondary` 的地方
 *    （预览的 `--mine-brand-2` / `--mine-accent-2`）都是错的。
 *    辅色真源同样是 `miniappThemeConfig.secondaryColor`。
 *
 * 主色刻意用 `accent.value` 而不是真源：它跟随**本地（可能还没保存）**的编辑，
 * 这样在第②步改主色时右侧预览能立刻变；保存后真源自然跟上。
 */
const sysGlobalTheme = computed(() => ({
  primaryColor: accent.value,
  secondaryColor: themeConfig.value.secondary || BRAND_FALLBACK_THEME.secondaryColor,
}))

/**
 * 版式缩略图调色板：字段名与 `MineThumbPalette` 对齐（primary / secondary）。
 * 🔴 用同一个 `sysGlobalTheme` 派生，不做第二套取值 ——
 *    缩略图里凡是用到辅色的地方，也必须拿到真正的辅色（而不是主色）。
 */
const thumbPalette = computed(() => ({
  primary: sysGlobalTheme.value.primaryColor,
  secondary: sysGlobalTheme.value.secondaryColor,
}))

/**
 * 「前往配品牌修改」——系统页「继承全局」时的逃生口。
 *
 * 🔴 切步骤**不会丢**未保存的品牌改动：`accent` / `brand` 都存在本页 ref 上，
 *    `goStep` 只换面板、不重置它们；保存仍走第②步的「保存品牌配置」。
 *    但用户点这个按钮时往往已经有未保存改动，所以要**明说一句**，
 *    避免他以为"已经存过了"就离开页面。
 */
function onGotoBrand() {
  if (brandDirty.value) {
    ElMessage.info('品牌配置有未保存改动，切到「配品牌」后请点「保存品牌配置」')
  }
  goStep('brand')
}


/**
 * 系统页脏态。
 *
 * 🔴 不用 `sys.isDirty`：那个比对的是**整个 form**（含它自己加载的
 *    导航/主题/模板键），本页根本不编辑那些，会把无关差异报成"未保存"。
 *    这里只比对本页负责的两个键。
 */
const sysBaseline = ref('')
function sysFingerprint(): string {
  return JSON.stringify([sysForm.mineConfig, sysForm.loginPageConfig])
}
const sysDirty = computed(() => sysBaseline.value !== '' && sysFingerprint() !== sysBaseline.value)
const sysSaving = ref(false)

/**
 * 系统页是否「已配置到有效可用」。
 *
 * 🔴 判据是**系统配置里真的存在** `minePageConfig` / `loginPageConfig`，
 *    而不是"用户来过这一步"或"开过某个业务能力"。
 *    `sysForm` 永远带着一份默认值，所以不能拿它当依据 —— 那样恒为真。
 */
const hasSystemPageConfig = computed(() => {
  const raw = configMap.value as Record<string, unknown>
  const nonEmpty = (v: unknown): boolean => {
    if (v === null || v === undefined) return false
    if (typeof v === 'string') return v.trim() !== '' && v.trim() !== '{}'
    if (typeof v === 'object') return Object.keys(v as Record<string, unknown>).length > 0
    return true
  }
  return nonEmpty(raw.minePageConfig) || nonEmpty(raw.loginPageConfig)
})

/**
 * 当前系统页里「依赖了未开启能力」的模块与菜单（需求五）。
 *
 * 🔴 只**提示**，绝不替用户做决定：
 *    · 不自动关掉模块开关（那等于替用户改配置）
 *    · 不因为用户点开关就暗中开启全局能力（那是跨层越权）
 *    给出原因 + 一个「返回业务能力配置」的入口，让用户自己选。
 */
const sysCapabilityWarnings = computed(() => {
  if (systemPage.value !== 'mine') return [] as Array<{ capability: string; label: string; kind: string }>
  const mods = resolveMineModules(sysForm.mineConfig.modules)
  const out: Array<{ capability: string; label: string; kind: string }> = []
  for (const f of disabledFeatures.value) {
    const impact = impactOf(f.key)
    for (const m of impact.modules) {
      if (mods[m] === false) continue
      out.push({ capability: f.label, label: MINE_MODULE_LABELS[m], kind: '模块' })
    }
    for (const item of sysForm.mineConfig.menuItems || []) {
      if (item.enabled === false) continue
      if (menuAffectedBy(item, f.key)) {
        out.push({ capability: f.label, label: item.title, kind: '菜单' })
      }
    }
  }
  return out
})

/**
 * 保存系统页配置（窄存）。
 *
 * @param quiet 静默模式：不弹成功提示（由调用方统一给结果文案），失败**仍然**提示。
 * @returns 是否已确实保存成功。调用方据此决定能不能说「已保存」——
 *          需求七：保存失败时不得把状态显示为已保存。
 *
 * ⚠️ 调用点必须写成 `saveSystemPages()`：直接写 `@click="saveSystemPages"`
 *    会把 MouseEvent 当成 `quiet` 传进来（真值）→ 静默保存，提示凭空消失。
 */
async function saveSystemPages(quiet = false): Promise<boolean> {
  if (!sysDirty.value) return true
  sysSaving.value = true
  try {
    // 🔴 窄存：只写本页负责的两个键，绝不碰导航/主题/模板
    await updateConfigs([
      {
        configKey: 'minePageConfig',
        configValue: JSON.stringify(sysForm.mineConfig),
        configGroup: 'basic',
        description: '我的页配置',
      },
      {
        configKey: 'loginPageConfig',
        configValue: JSON.stringify(sysForm.loginPageConfig),
        configGroup: 'basic',
        description: '登录页配置',
      },
    ] as SystemConfigUpdateItem[])
    // 保存成功后重取基线：否则保存完仍显示"待保存"
    sysBaseline.value = sysFingerprint()
    void refreshMiniPending(true)
    /*
     * 🔴 2026-10-11 改文案：原来写「存入草稿 · 到「版本管理」发布后生效」，
     *    与后端实际行为不符 —— 品牌/主题/系统页这三个键
     *    （`miniappBrandConfig` / `miniappThemeConfig` / `minePageConfig`）
     *    都在 `RUNTIME_PUBLIC_CONFIG_KEYS` 里，`/mp/system/config` 的 online 视图
     *    由 `overlayRuntimePublicConfigs()` 取**表值**覆盖发布快照，
     *    即保存后小程序端下次拉取就能读到，**不依赖「发布」**。
     *    「发布」真正负责的是：页面 DSL、非运行期键，以及生成版本快照（回滚点）。
     *    再叠上端上 `system_config` 有 10 分钟本地缓存，所以要写明"下次拉取"。
     */
    if (!quiet) ElMessage.success('系统页配置已保存 · 小程序端下次拉取配置后生效（端上缓存最长 10 分钟）')
    return true
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '系统页配置保存失败')
    return false
  } finally {
    sysSaving.value = false
  }
}

/* ───────────────────────────────────────────────────────────────────────────
 * 系统页「页面样式 + 视觉主题」（2026-10-07 补充需求）
 *
 * 需求把系统页的配置层级定为：
 *   选系统页 → **选页面样式** → **筛选并选主题** → 调整模块和内容
 * 所以这两块挂在「我的页」配置区**顶部**（模板里排在 `MinePageConfig` 之前）。
 *
 * 🔴 两个 pending 态都只是**本地预览**，一律不写配置：
 *     · pendingMineStyle —— 点了版式卡、还没点「应用此版式」
 *     · pendingMineTheme —— 点了主题卡、还没点「应用主题」
 *   只有 `onMine*Apply` 才会动 `sysForm.mineConfig`（进而进草稿、走同一套窄存）。
 * ─────────────────────────────────────────────────────────────────────────── */

/** 真实主题列表（来源 `mp_global_theme`；接口为空就是空，不内置假主题） */
const mineThemes = ref<ThemeRecord[]>([])
const mineThemesLoading = ref(false)

/** 本地预览态：正在看、还没应用的版式 */
const pendingMineStyle = ref<MinePageStyleKey | null>(null)
/** 本地预览态：正在看、还没应用的主题 */
const pendingMineTheme = ref<ThemeRecord | null>(null)

async function loadMineThemes() {
  if (mineThemesLoading.value || mineThemes.value.length) return
  mineThemesLoading.value = true
  try {
    mineThemes.value = await fetchThemes()
  } finally {
    mineThemesLoading.value = false
  }
}

/** 主题缩略图用的版式基准：优先正在预览的版式，否则用已生效的 */
const mineEffectiveStyle = computed<MinePageStyleKey>(() => {
  const sel = resolveMinePageStyleSelection(sysForm.mineConfig)
  return pendingMineStyle.value || sel.effective
})

/**
 * 右栏预览用的「我的页」配置。
 *
 * 🔴 预览 = 已保存配置 + 本地 pending 覆盖，**不写回** sysForm ——
 *    这正是需求那条「筛选和预览不会修改已保存配置」。
 *    身份（游客/已登录/会员）切换在预览组件内部，同样不进配置。
 */
const minePreviewConfig = computed(() => {
  let cfg = sysForm.mineConfig
  if (pendingMineStyle.value) cfg = applyMinePageStyle(cfg, pendingMineStyle.value).next
  if (pendingMineTheme.value) cfg = applyThemeToMine(cfg, pendingMineTheme.value).next
  return cfg
})

function onMineStylePreview(key: MinePageStyleKey | null) {
  pendingMineStyle.value = key
}

/** 应用版式：写配置 → **等真实保存结果** → 才给成功文案 */
async function onMineStyleApply(key: MinePageStyleKey) {
  const result = applyMinePageStyle(sysForm.mineConfig, key)
  sysForm.mineConfig = result.next
  pendingMineStyle.value = null
  // 静默保存的意义：这一步是按钮触发的单次写，不是每次键入，不会产生请求风暴
  const saved = await saveSystemPages(true)
  if (saved) ElMessage.success(describeMineStyleApply(key, result))
  // 保存失败时 saveSystemPages 已提示错误，且配置仍是脏态 → 用户可直接重试
}

function onMineThemePreview(theme: ThemeRecord | null) {
  pendingMineTheme.value = theme
}

async function onMineThemeApply(theme: ThemeRecord) {
  const result = applyThemeToMine(sysForm.mineConfig, theme)
  sysForm.mineConfig = result.next
  pendingMineTheme.value = null
  const saved = await saveSystemPages(true)
  if (!saved) return
  ElMessage.success(
    result.colorsSkipped
      ? `已应用「${theme.name}」的装饰样式并存草稿 · 颜色仍继承品牌色（要用主题配色请到下方「配色来源」切换）`
      : `已应用主题「${theme.name}」并存草稿 · 菜单、文案与模块配置均未改动`,
  )
}

/** 进入「我的页」时才拉主题 —— 不打扰其它步骤的首屏 */
watch(
  () => tab.value === 'system' && systemPage.value === 'mine',
  (on) => {
    if (on) void loadMineThemes()
  },
  { immediate: true },
)

/* ── 保存 ──────────────────────────────────────────────────────────────── */

/*
 * 自动保存（2026-10-12）。
 *
 * 🔴 为什么必须加：品牌表单（含 Logo 三个入口）原来**只有手动保存**，
 *    而页头文案写着「改动存入草稿」，用户设完 Logo 直接刷新 → 改动从未落库。
 *    生产实证：`miniappBrandConfig.updated_at` 停在 2026-09-27（15 天没动过）。
 *
 * 两条通道：
 *   · 完整动作（上传完成 / 选完素材 / 移除）→ `saveBrandNow()` 立即存，不等防抖
 *   · 连续输入（名称 / 标语 / 文字标 / 手填链接）→ 防抖 800ms 合并后存
 * 手动「保存品牌配置」按钮与 ⌘S 保留不变。
 */
const AUTO_SAVE_DEBOUNCE = 800
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null
/** 保存进行中又来了新改动 → 结束后补存一次（否则最后一次改动会被吞） */
let pendingAutoSave = false
/** 自动保存失败只提示一次，避免连挂刷屏；一旦成功就复位 */
let autoSaveFailNotified = false

function scheduleAutoSave(delay = AUTO_SAVE_DEBOUNCE) {
  if (autoSaveTimer) clearTimeout(autoSaveTimer)
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null
    void saveBrand({ auto: true })
  }, delay)
}

/** 立即保存：给"一次完整动作"用（上传完成 / 选完素材 / 移除） */
function saveBrandNow() {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer)
    autoSaveTimer = null
  }
  void saveBrand({ auto: true })
}

/**
 * 把还在防抖里的改动落库（离开页面前兜底）。
 * 返回 Promise —— 路由守卫要 `await` 它，否则"改完立刻切走"仍会丢。
 */
async function flushAutoSave() {
  if (!autoSaveTimer) return
  clearTimeout(autoSaveTimer)
  autoSaveTimer = null
  if (brandDirty.value) await saveBrand({ auto: true })
}

/**
 * 保存品牌配置。
 *
 * @param opts.auto 自动保存：成功不弹 toast（否则每次上传都打扰一次），
 *                  但失败**仍然明确提示**（界面常驻错误条 + 首次 toast）。
 */
async function saveBrand(opts: { auto?: boolean } = {}) {
  const isAuto = opts.auto === true
  if (brandSaving.value) {
    // 保存中又来一次：排队，等这次结束后补存
    pendingAutoSave = true
    return
  }
  brandSaving.value = true
  brandSaveState.value = 'saving'
  brandSaveError.value = ''
  try {
    const items = buildBrandConfigUpdateItems(brand.value) as SystemConfigUpdateItem[]
    // 主色与品牌信息落在两处配置：品牌走 miniappBrandConfig，主题走 miniappThemeConfig。
    // 🔴 两处必须一起写，否则会出现"名称改了颜色没改"这种半生效状态。
    const themeRaw = (configMap.value.miniappThemeConfig ?? null) as any
    const theme = { ...(themeRaw || {}), primaryColor: accent.value }
    items.push({
      configKey: 'miniappThemeConfig',
      configValue: JSON.stringify(theme),
      configGroup: 'basic',
      description: '小程序主题配色',
    } as SystemConfigUpdateItem)
    await updateConfigs(items)
    brandDirty.value = false
    brandSaveState.value = 'saved'
    autoSaveFailNotified = false
    void refreshMiniPending(true)
    /*
     * 🔴 文案同 `saveSystemPages()`：品牌/主题键属于运行期配置键，
     *    端上 online 视图读的是 `mp_system_config` 表值，
     *    **保存即对端上生效**（端上另有 10 分钟本地缓存）。
     *    不能再写「发布后线上生效」—— 那会让运营白等一次发布，
     *    也会让「有未发布改动」的提示被误解成"品牌还没生效"。
     */
    // 自动保存不弹成功提示：上传一次弹一次会把界面刷满（顶部状态机已显示「已保存」）
    if (!isAuto) {
      ElMessage.success('品牌配置已保存 · 小程序端下次拉取配置后生效（端上缓存最长 10 分钟）')
    }
  } catch (e: unknown) {
    // 失败态**留在界面上**，不只弹一次 toast
    brandSaveState.value = 'error'
    brandSaveError.value = e instanceof Error ? e.message : '保存失败，请重试'
    // 手动保存每次失败都提示；自动保存只在**首次**失败时提示，避免连挂刷屏
    if (!isAuto || !autoSaveFailNotified) {
      ElMessage.error(brandSaveError.value)
      autoSaveFailNotified = true
    }
  } finally {
    brandSaving.value = false
    if (pendingAutoSave) {
      pendingAutoSave = false
      scheduleAutoSave(0)
    }
  }
}

/** 失败后重试：与再点一次「保存品牌配置」完全同路径 */
function retrySaveBrand() {
  if (!canRetrySave.value) return
  void saveBrand()
}

/**
 * 切到第③步并选中某个系统页（我的页 / 登录页）。
 * 用于「固定页版式」入口 —— 就地定位，不再跳到独立配置页。
 */
function goSystemPage(key: SystemPageKey) {
  systemPage.value = key
  goStep('system')
}

/**
 * 发布本次配置（第⑥步）。
 *
 * 🔴 需求要求「不再通过『检查发布』步骤直接跳 /mini/versions」，
 *    所以发布动作**留在工作台内**完成（版本管理只作查看历史与高级管理）。
 *
 * ⚠️ 这是**真实的生产发布**（把草稿写入线上、用户下次打开即生效）。
 *    所以：
 *    · 先弹确认，把影响范围列清楚再让用户点确定（不静默直发）
 *    · 带 clientRequestId 做幂等，避免连点刷出多个版本
 */
const publishing = ref(false)
async function goPublish() {
  if (!preview.canPublish.value) return
  // 用"会随发布上线"的条数：确认框说的是**这次要发什么**，
  // 而不是"草稿里总共动了多少"（后者含未绑定页，发了也不上线）
  const pending = preview.wb.facts.value.publishableCount
  try {
    await ElMessageBox.confirm(
      `将把当前草稿发布到线上：\n\n` +
        `· 品牌信息、系统页（我的页/登录页）、功能开关、底部导航\n` +
        `· 共 ${pending} 项未发布的改动\n\n` +
        `发布后用户下次打开小程序即生效。历史版本可在「版本管理」查看与回滚。`,
      '确认发布本次配置？',
      { confirmButtonText: '确认发布', cancelButtonText: '再看看', type: 'warning' },
    )
  } catch {
    return
  }
  publishing.value = true
  try {
    const res = await publishMiniSite({
      includeSite: true,
      // 幂等键：连点不会刷出多个版本
      clientRequestId: `workbench-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    })
    const ok = (res as unknown as { success?: boolean })?.success !== false
    if (!ok) {
      ElMessage.error('发布未成功，请到「版本管理」查看详情')
      return
    }
    ElMessage.success('已发布，用户下次打开小程序即生效')
    void refreshMiniPending(true)
    await preview.load()
  } catch (e: unknown) {
    /*
     * 🔴 2026-10-12：必须优先展示**后端业务 message**。
     *    现场：后端返回 100101「没有可发布的改动：请先改页面或站点配置，再发布」，
     *    但被错误地映射成 HTTP 401，而这里直接 toast `e.message` →
     *    用户只看到 "Request failed with status code 401"，真实原因被完全盖住。
     *    `apiErrorMessage` 会优先取 `response.data.message`（后端人话），再退回兜底文案。
     */
    ElMessage.error(apiErrorMessage(e, '发布失败，请稍后重试'))
  } finally {
    publishing.value = false
  }
}

/* ── 加载 ──────────────────────────────────────────────────────────────── */
/* `flattenConfigs` 已抽到 `utils/system-config.ts`（与「业务方案与能力」composable 共用）。
   🔴 不要再在本页定义一个同名的局部版本 —— 两套读法必然出现
      "面板说关闭、真机说开启"这种对不上的情况。 */

/**
 * 恢复「当前已应用的业务方案」。
 *
 * 🔴 后端把方案标识记在 `system_config.miniappAppliedSolution`
 *    （后台元数据，**不在** PUBLIC 白名单里，不下发小程序端），值为 `{"code","name","appliedAt"}`。
 *    不读它的话，刷新一次工作台，「已应用方案」的卡片高亮与第①步完成态就全丢了 ——
 *    用户会以为方案没应用上，然后再应用一次。
 *
 * ⚠️ 兼容旧数据：键不存在时保持 null（**不猜**成某个默认方案）。
 */
function restoreAppliedSolution(cfg: Record<string, unknown>) {
  const raw = cfg.miniappAppliedSolution
  let code = ''
  if (typeof raw === 'string' && raw.trim()) {
    try {
      code = String((JSON.parse(raw) as Record<string, unknown>)?.code || '')
    } catch {
      code = ''
    }
  } else if (raw && typeof raw === 'object') {
    code = String((raw as Record<string, unknown>).code || '')
  }
  appliedSolutionKey.value = code || null
  // 有记录 = 这一步确实已经做过 → 步骤条显示已完成（与卡片高亮同源）
  if (code) solutionApplied.value = true
}

/**
 * 只重读系统配置里的能力开关（应用方案后调用）。
 *
 * 🔴 不能直接调 `load()`：那会连带重跑 `initTab()`，把用户刚切到的步骤
 *    又改回默认落点（应用完刚跳到品牌，又被拽回去）——属于"刷新覆盖用户位置"。
 */
async function reloadFeatures() {
  try {
    const res = await getConfigsSilent()
    configMap.value = flattenConfigs((res as any)?.data ?? res)
    readFeatures()
    restoreAppliedSolution(configMap.value)
  } catch {
    /* 读失败不阻断：能力已写库，下次进入工作台会自然刷新 */
  }
}

async function load() {
  loading.value = true
  loadError.value = ''
  catFailed.value = false
  try {
    site.value = (await getMiniSite('draft')) || {}
  } catch (e: unknown) {
    loadError.value = e instanceof Error ? e.message : '站点配置读取失败'
  }
  const cat = await loadAllPages()
  pages.value = cat.status === 'ready' ? cat.pages : []
  // 🔴 页面清单读不到必须让用户知道：它直接影响「绑定检查」的结论。
  //   原来只把 pages 清空（`cat.status === 'ready' ? ... : []`），
  //   结果错误被静默吞掉，绑定检查只能软化成「暂时无法核对」——
  //   用户看不出「配置有问题」和「接口挂了」的区别。
  //   这是2026-10-06「页面配置显示 0 条」同一个病根。
  if (cat.status === 'error' && !loadError.value) {
    catFailed.value = true
    loadError.value = cat.error || '页面清单读取失败'
  }

  try {
    const res = await getConfigsSilent()
    configMap.value = flattenConfigs((res as any)?.data ?? res)
  } catch {
    configMap.value = {}
  }

  syncTabsFromSite()
  readBrand(configMap.value)
  readFeatures()
  // 已应用方案（后台元数据）：刷新后恢复卡片高亮与第①步完成态
  restoreAppliedSolution(configMap.value)
  // 系统页配置：复用 useMiniappConfig 的加载（它内部走同一批 system_config 键）。
  // 🔴 必须 await 完再取基线 —— 基线取早了会把"默认值 → 真实值"误判成用户改动。
  try {
    await sys.loadConfig()
  } catch {
    /* 读取失败不阻断工作台其余步骤 */
  }
  sysBaseline.value = sysFingerprint()
  // 预览检查的数据与品牌/导航同源（都用站点草稿 + 页面清单），
  // 一并加载，切到该 Tab 时不用再等一次接口
  await preview.load()
  // 🔴 首次落点要在 pages 拿到**之后**判断 —— 判据就是 pages.length。
  //    放在 await preview.load() 之前会永远看到空的 pages，
  //    于是所有已有小程序的运营都被摁回「你还没选方案」的第①步。
  await initTab()
  loading.value = false
}

/* ── 各环节的状态点（未完成时在 Tab 上显示）──────────────────────────────
   用户不用逐个切进去才发现有事 —— 这是"工作台"相对"平铺菜单"的核心价值。
   ⚠️ 放在 load() 之前声明：下面 tabBadge() 会引用 navIssues，
      而它在 load() 之后定义 —— const 有TDZ，声明顺序不能颠倒。 */
const navIssues = computed(() => navChecks.value.filter((c) => c.level === 'danger').length)

function tabBadge(k: TabKey): string {
  if (k === 'brand' && brandDirty.value) return 'var(--saas-warn)'
  if (k === 'nav' && navIssues.value > 0) return 'var(--saas-danger)'
  /*
   * 🔴 2026-10-07 第二轮：这个「一个功能都没开」的黄点原来挂在第③步
   *    （那时它叫「功能与系统页」）。业务能力已经挪回第①步 ——
   *    黄点留在第③步就成了**指向不存在的东西**：点进去找不到开关。
   *    纯内容站可能靠页面搭建、不需要业务能力，所以仍只提示、不阻断。
   */
  if (k === 'solution' && features.value.length && !features.value.some((f) => f.on)) {
    return 'var(--saas-warn)'
  }
  // 第③步自己的提示改为「系统页有未保存改动」
  if (k === 'system' && sysDirty.value) return 'var(--saas-warn)'
  if (k === 'preview' || k === 'publish') {
    if (!preview.preflightKnown.value) return 'var(--saas-warn)'
    if (preview.blockers.value.length) return 'var(--saas-danger)'
  }
  return ''
}

/* ── 快捷键 ────────────────────────────────────────────────────────────── */

function onKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault()
    if (tab.value === 'brand' && brandDirty.value) void saveBrand()
    else if (tab.value === 'nav' && tabDirty.value) void persistTabs()
  }
}

onMounted(async () => {
  await load()
  window.addEventListener('keydown', onKeydown)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  /*
   * ⚠️ 2026-10-12 补：原来只移除了 keydown，`beforeunload` 一直挂在 window 上 ——
   *    离开工作台后它仍在拦刷新（别的页面按 F5 会被误弹确认框）。
   */
  window.removeEventListener('beforeunload', onBeforeUnload)
  // 兜底：把还在防抖里的品牌改动落库
  void flushAutoSave()
})
// 工作台在 <keep-alive> 里：切走时 onUnmounted 不触发，必须补一层
onDeactivated(() => {
  void flushAutoSave()
})

/*
 * 🔴 工作台壳会让本页所有 position:sticky 失效，先摘掉它的滚动职责。
 *
 *    壳里 `.app-main.is-mini` 写的是 `overflow-x: hidden; overflow-y: visible`，
 *    而 CSS 规范规定「一轴非 visible 时，另一轴的 visible 会被计算成 auto」——
 *    实测 computed 值就是 `hidden/auto`。于是 .app-main 成了**滚动容器**，
 *    但它自身高度=内容高度（并不滚动），真正滚动的是 .main-container；
 *    sticky 以 .app-main 为包含块 → 没有滚动量 → 表现为「跟着页面一起滚走」。
 *
 *    典型症状：第①步左侧方案列表滚下去就不见了，下方留一大片空白；
 *    第③步右侧预览同样钉不住。修法是把两轴都置为 visible，滚动交回
 *    .main-container。同款修法见 views/product/edit.vue 的 .product-editor-host。
 *
 * ⚠️ 必须用 onActivated/onDeactivated：工作台在 <keep-alive> 里，切走时
 *    onUnmounted **不会**触发；只清 onUnmounted 会把标记残留到别的页面，
 *    让那些页面横向溢出时整页横滚。
 */
function markWorkbenchHost(on: boolean) {
  const el = document.querySelector('.app-main')
  if (el) el.classList.toggle('sol-wb-host', on)
}
onMounted(() => markWorkbenchHost(true))
onActivated(() => markWorkbenchHost(true))
onDeactivated(() => markWorkbenchHost(false))
onUnmounted(() => markWorkbenchHost(false))

/**
 * 离开页面时提醒未保存改动。
 *
 * 🔴 2026-10-06 新增。原来**没有任何离开提醒**：改了品牌名/主色直接点别的菜单，
 *    改动静默丢失，用户回到页面才发现白改一场 —— 而且不会有任何提示。
 *
 * 两个层面都要拦：
 *   · 路由内跳转（onBeforeRouteLeave）—— 侧栏/面包屑/浏览器后退
 *   · 关闭/刷新标签页（beforeunload）—— 浏览器原生确认框
 *
 * ⚠️ 只在**真的有未保存改动**时拦（brandDirty || tabDirty）；
 *    无改动时静默放行，否则会给用户养成"这个页面老弹窗"的习惯。
 */
const hasUnsaved = computed(() => brandDirty.value || tabDirty.value)

onBeforeRouteLeave(async () => {
  /*
   * 🔴 2026-10-12：先 `await flushAutoSave()` —— 把"还在防抖里"的改动落库。
   *    不加这一句会出现：用户改完最后一个字 0.2 秒内点了别的菜单，
   *    防抖还没到点就被路由卸载，改动照样丢（只是丢得更隐蔽）。
   *    存成功后 `brandDirty` 归 false，下面这段确认框自然跳过。
   */
  await flushAutoSave()
  if (!hasUnsaved.value) return true
  try {
    await ElMessageBox.confirm(
      brandDirty.value
        ? '品牌信息有未保存的改动，离开将丢失。'
        : '底部导航有未保存的改动，离开将丢失。',
      '离开「搭建工作台」？',
      { confirmButtonText: '放弃改动并离开', cancelButtonText: '继续编辑', type: 'warning' },
    )
    return true
  } catch {
    return false
  }
})

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (!hasUnsaved.value) return
  // 浏览器原生提示文案不可定制，只能靠 preventDefault 触发
  e.preventDefault()
  e.returnValue = ''
}

// ⚠️ 路由内跳转已经拦过，这里只补"关标签页/刷新"
window.addEventListener('beforeunload', onBeforeUnload)

/* 深链落点（?tab=xxx）与默认落点统一在 initTab() 里处理：
   只有它能拿到 pages —— 而"有没有页面"正是决定落点的判据。
   🔴 不要再加第二个读 query 的 onMounted：onMounted(async load) 是异步的，
      后注册的 handler 与 await 点的先后不可靠，曾出现过深链被默认落点覆盖。 */
</script>

<template>
  <div class="ap-hub">
    <!-- 左：配置面板 -->
    <section class="ap-main">
      <header class="ap-bar">
        <div>
          <h1 class="saas-title">搭建工作台</h1>
          <p class="saas-cap">
            配置品牌、系统功能与底部导航，并在这里预览与检查。
            改动存入草稿，到「版本管理」发布后生效。
          </p>
        </div>
        <!--
          🔴 2026-10-06 保存区改为「状态机 + 按需主按钮」。
          原来无论有没有改动都渲染一个**主按钮**，没改动时显示「已保存」但
          样式仍是 primary（只是禁用）—— 视觉上"保存"永远是本页主操作，
          而且「已保存」这个**状态**被画成了**按钮**，语义混淆。
          现在：
            有未保存改动 → 主按钮「保存品牌配置」（含 ⌘S 提示）
            保存中        → 主按钮禁用 +「保存中…」
            已保存        → 轻量文字状态（不是按钮）
            保存失败      → 红色提示 + 「重试」（状态常驻，不只弹一次 toast）
        -->
        <div v-if="tab === 'brand'" class="ap-save">
          <template v-if="brandSaveState === 'error'">
            <span class="ap-save__err">
              <MiniIcon name="warn" :size="13" />
              {{ brandSaveError || '保存失败' }}
            </span>
            <button
              v-if="canRetrySave"
              type="button"
              class="saas-btn saas-btn--sm"
              @click="retrySaveBrand"
            >
              重试
            </button>
          </template>

          <button
            v-else-if="brandDirty || brandSaving"
            type="button"
            class="saas-btn saas-btn--primary"
            :disabled="!brandDirty || brandSaving"
            @click="saveBrand()"
          >
            {{ brandSaving ? '保存中…' : '保存品牌配置' }}
            <kbd v-if="brandDirty" class="saas-kbd">⌘S</kbd>
          </button>

          <span v-else-if="brandSaveState === 'saved'" class="ap-save__ok">
            <MiniIcon name="check" :size="13" />
            草稿已保存
          </span>

          <span v-else class="ap-save__hint">改动会存入草稿</span>
        </div>
        <button
          v-else-if="tab === 'nav'"
          type="button"
          class="saas-btn saas-btn--primary"
          :disabled="!tabDirty || tabSaving"
          @click="persistTabs()"
        >
          {{ tabSaving ? '保存中…' : tabDirty ? '保存导航' : '已保存' }}
          <kbd v-if="tabDirty" class="saas-kbd">⌘S</kbd>
        </button>
      </header>

      <!--
        🔴 六步流程条。
        改造前：① 选基础方案 →② 搭页面（跳页面管理）→③ 配品牌
                →④ 导航与功能 →⑤ 预览检查 →⑥ 检查发布（跳版本管理）
        第一轮：① 选基础业务方案 →② 配品牌 →③ 配功能与系统页
                →④ 配导航 →⑤ 预览检查 →⑥ 检查与发布
        第二轮（2026-10-07）：把「业务能力」与「系统页展示」拆开 ——
                ① 选业务方案与能力 →② 配品牌 →③ 配系统页
                →④ 配导航 →⑤ 预览检查 →⑥ 检查与发布

        🔴 六步**全部留在本页切面板**，不再跳路由。
        原来 ②/⑥ 是 `router.push` 到别的模块 —— "搭建"这条线会断掉，
        用户配一半被丢到页面列表，回来还得重新找位置。

        每一步显示：序号 / 状态（未配置·已配置·需处理）/ 需要处理时的原因。
        原因**常驻一行**，不靠 tooltip —— 触屏上没有悬停。
      -->
      <nav class="ap-steps" aria-label="搭建流程">
        <button
          v-for="s in STEPS"
          :key="s.k"
          type="button"
          class="ap-step"
          :class="[`is-${stepStates[s.k]}`, { 'is-on': tab === s.k }]"
          :title="stepReason(s.k) || STEP_STATE_LABEL[stepStates[s.k]]"
          @click="goStep(s.k)"
        >
          <span class="ap-step__n">
            <MiniIcon v-if="stepStates[s.k] === 'done'" name="check" :size="11" />
            <MiniIcon v-else-if="stepStates[s.k] === 'attention'" name="warn" :size="11" />
            <template v-else>{{ s.n }}</template>
          </span>
          <span class="ap-step__t">{{ s.t }}</span>
          <!-- 未完成原因常驻一行，不用悬停：悬停在触屏上不存在 -->
          <span v-if="stepReason(s.k)" class="ap-step__why">{{ stepReason(s.k) }}</span>
        </button>
      </nav>

      <!--
        ⚠️ 2026-10-07：删掉了原来「导航与功能」下的二级页签。
        因为「功能」与「导航」现在是**两个独立的步骤**（③ 与 ④），
        并排放在同一页反而不符合"有先后"的要求。
      -->

      <!--
        步骤①：业务方案与能力
        ============================================================
        需求三的结构：方案卡片 → 推荐能力摘要（在方案面板内）→ **可展开的「调整业务能力」**
        → 配置影响说明 → 「应用方案并继续」（在方案面板内）。
        先选方案、再按需调整，不把一整屏开关糊在首屏。
      -->
      <div v-if="!loading && tab === 'solution'" class="ap-panel">
        <!--
          🔴 2026-10-07：第①步的「调整业务能力」由 `SolutionStepPanel` 自己负责
          （它跟方案推荐、当前状态、本次变化是同一份模型，拆成两处必然对不上）。
          本组件**不再**在这里渲染能力开关 —— 之前那版是"即时保存"，
          与需求六「点『应用方案并继续』才保存方案和能力」语义冲突，
          同一步两套开关会让用户不知道哪个才算数。
        -->
        <SolutionStepPanel
          :applied-key="appliedSolutionKey"
          :adopted-existing="adoptedExisting"
          @applied="onSolutionApplied"
          @adopt-existing="adoptExisting"
          @goto-systems="goStep('system')"
        />
      </div>

      <!-- 🔴 加载态 / 错误条 / 四个面板是**并列**关系，不在同一条 if 链上。
        之前它们是 v-if / v-if / v-else-if×4：
        "有错误"时错误条渲染、面板被 v-else-if 跳过；
        "加载完成"时骨架屏 v-if 变false、面板的 v-else-if 又挂到了错误条上——
        结果两种情况下面板都不渲染（用户看到「只剩 Tab 头、内容全空」）。
        现在三者各自独立判断：骨架屏看 loading，面板看 !loading && tab，错误条独立。 -->
      <div v-if="loadError" class="saas-note saas-note--danger">
        <MiniIcon name="warn" :size="15" />
        <span>
          <b>{{ loadError }}</b>
          <template v-if="catFailed">
            。这会影响「导航配置」的绑定检查——在数据恢复前，无法判断导航指向的页面是否还存在。
          </template>
          <template v-else>。请稍后重试。</template>
        </span>
      </div>

      <div v-if="loading && tab !== 'solution'" class="saas-panel ap-pad">
        <div v-for="i in 4" :key="i" class="saas-skel" style="height: 56px; margin-bottom: 10px" />
      </div>

      <!-- ── Tab 1：底部导航 ──────────────────────────────────────────── -->
      <div v-if="!loading && tab === 'nav'" class="ap-panel">
        <!-- 绑定体检 -->
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">绑定检查</div>
              <div class="saas-panel__hint">{{ tabs.length }} / {{ TABBAR_MAX }} 个入口</div>
            </div>
          </div>
          <ul class="ap-checks">
            <li v-for="(c, i) in navChecks" :key="i" class="ap-check" :class="`is-${c.level}`">
              <MiniIcon :name="c.level === 'ok' ? 'check' : c.level === 'warn' ? 'warn' : 'x'" :size="13" />
              <span>{{ c.text }}</span>
            </li>
          </ul>
        </div>

        <!-- 导航列表 -->
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">底部导航</div>
              <div class="saas-panel__hint">拖动手柄排序，或用上移/下移按钮。首个是首页，末位固定为「我的」。</div>
            </div>
            <button
              type="button"
              class="saas-btn saas-btn--sm"
              :disabled="tabs.length >= TABBAR_MAX"
              @click="addTab"
            >
              <MiniIcon name="plus" :size="13" />添加入口
            </button>
          </div>

          <!--
            🔴 2026-10-07：说明"下拉里为什么少了一批页"。
            不说清的话用户会以为页面丢了（生产环境有 19 个 AI 候选页会被隐藏）。
          -->
          <p v-if="navTargets.counts.excludedAi" class="ap-hidden-note">
            <MiniIcon name="info" :size="13" />
            <span>
              已从绑定目标中隐藏 <b>{{ navTargets.counts.excludedAi }}</b> 个 AI 生成的候选页
              （尚未采用，可在「页面管理」里查看）。
            </span>
          </p>

          <draggable
            v-model="sortableTabs"
            item-key="__key"
            handle=".ap-grip"
            class="ap-list"
            :animation="180"
            @end="persistTabs()"
          >
            <template #item="{ element: t, index: i }">
              <div class="ap-item" :class="{ 'is-off': (t as any).enabled === false }">
                <span class="ap-grip" title="拖动排序">
                  <MiniIcon name="drag" :size="14" />
                </span>
                <span class="ap-idx">{{ i + 1 }}</span>

                <img
                  v-if="t.icon"
                  :src="t.icon"
                  alt=""
                  class="ap-icon"
                  @error="($event.target as HTMLElement).style.visibility = 'hidden'"
                />
                <span v-else class="ap-icon ap-icon--ph"><MiniIcon name="grid" :size="14" /></span>

                <div class="ap-fields">
                  <input
                    v-model="t.text"
                    class="saas-input"
                    placeholder="入口名称"
                    aria-label="入口名称"
                    @change="persistTabs()"
                  />
                  <select
                    class="saas-select"
                    :value="bindValue(t)"
                    aria-label="绑定页面"
                    @change="onBind(t, ($event.target as HTMLSelectElement).value); persistTabs()"
                  >
                    <option value="">未绑定</option>
                    <!-- 🔴 绑定目标不在列表里时补占位项，避免 select 静默回落到"未绑定" -->
                    <option v-if="orphanBindLabel(t)" :value="bindValue(t)" disabled>
                      {{ orphanBindLabel(t) }}
                    </option>
                    <optgroup label="系统原生页">
                      <option
                        v-for="s in [
                          { p: 'pages/index/index', n: '首页' },
                          { p: 'pages/discover/discover', n: '发现' },
                          { p: 'pages/planet/planet', n: '星球' },
                          { p: 'pages/shop/shop', n: '商城' },
                          { p: 'pages/mine/mine', n: '我的' },
                        ]"
                        :key="s.p"
                        :value="`sys:${s.p}`"
                      >
                        {{ s.n }}
                      </option>
                    </optgroup>
                    <optgroup label="装修页">
                      <!--
                        🔴 2026-10-07：改走 navTargets.candidates。
                        未发布页仍然可选（需求要求），但名字后面带「未发布」标记 ——
                        不标注的话用户绑完发现线上点不动，会以为功能坏了。
                      -->
                      <option
                        v-for="c in navTargets.candidates"
                        :key="pageKey(c.page.id)"
                        :value="`p${pageKey(c.page.id)}`"
                      >
                        {{ c.page.name || '（未命名）' }}{{ c.kind === 'draft' ? '（未发布）' : '' }}
                      </option>
                    </optgroup>
                  </select>
                </div>

                <div class="ap-ops">
                  <button
                    type="button"
                    class="saas-btn saas-btn--sm saas-btn--icon saas-btn--ghost"
                    title="在小程序里预览这个入口"
                    @click="simActiveIdx = i"
                  >
                    <MiniIcon name="eye" :size="13" />
                  </button>
                  <button
                    type="button"
                    class="saas-btn saas-btn--sm saas-btn--icon saas-btn--ghost"
                    title="上移"
                    :disabled="i === 0"
                    @click="moveTab(i, -1)"
                  >
                    <MiniIcon name="up" :size="13" />
                  </button>
                  <button
                    type="button"
                    class="saas-btn saas-btn--sm saas-btn--icon saas-btn--ghost"
                    title="下移"
                    :disabled="i === sortableTabs.length - 1"
                    @click="moveTab(i, 1)"
                  >
                    <MiniIcon name="down" :size="13" />
                  </button>
                  <button
                    type="button"
                    class="saas-btn saas-btn--sm saas-btn--icon saas-btn--ghost"
                    title="删除入口"
                    @click="removeTab(i)"
                  >
                    <MiniIcon name="trash" :size="13" />
                  </button>
                </div>
              </div>
            </template>
          </draggable>

          <p v-if="!sortableTabs.length" class="saas-cap ap-empty">
            还没有底部导航入口，点「添加入口」开始。
          </p>
        </div>
      </div>

      <!-- ── Tab 2：品牌资产 ──────────────────────────────────────────── -->
      <div v-if="!loading && tab === 'brand'" class="ap-panel">
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">品牌资产</div>
              <div class="saas-panel__hint">这里改的是全局默认值，单个页面可覆盖品牌色与文案。</div>
            </div>
          </div>
          <div class="saas-panel__bd ap-form">
            <!--
              🔴 2026-10-12：补一句**准确**的生效口径。
              页头那句「改动存入草稿，到「版本管理」发布后生效」对品牌键并不成立 ——
              `miniappBrandConfig` / `miniappThemeConfig` / `site_name` / `site_logo`
              都在后端 `RUNTIME_PUBLIC_CONFIG_KEYS` 里，**保存即对端上生效**。
              原来没有这句、加上"上传完就以为存好了"，是「设了 Logo 刷新就丢」的一半原因。
            -->
            <p class="saas-hint ap-brand-note">
              品牌的改动（含 Logo、配色）<b>保存后立即对小程序端生效</b>，不需要等发布；
              端上另有最长 10 分钟本地缓存。上传图片 / 选素材 / 移除后会自动保存，
              文字类输入在停止输入约 1 秒后自动保存。
            </p>
            <div class="saas-grouptitle">标识</div>
            <div class="ap-2col">
              <div class="saas-field">
                <span class="saas-label">小程序名称</span>
                <input v-model="brand.appName" class="saas-input" @input="brandDirty = true; scheduleAutoSave()" />
              </div>
              <div class="saas-field">
                <span class="saas-label">英文眉题</span>
                <input v-model="brand.brandEyebrow" class="saas-input" placeholder="选填" @input="brandDirty = true; scheduleAutoSave()" />
              </div>
            </div>
            <div class="saas-field" style="margin-top: 12px">
              <span class="saas-label">品牌介绍</span>
              <textarea
                v-model="(brand as any).intro"
                class="saas-input ap-textarea"
                rows="2"
                maxlength="80"
                placeholder="一句话说明这个小程序是做什么的"
                @input="brandDirty = true; scheduleAutoSave()"
              />
              <span class="saas-hint">用于个人中心与关于页，{{ String((brand as any).intro || '').length }}/80</span>
            </div>

            <!-- ══ 品牌 Logo（2026-10-09 重做）══════════════════════════════
                 原来只有两个裸输入框：没有标签、没有上传入口，运营得先去别处传图再回来粘地址。 -->
            <div class="saas-grouptitle">品牌 Logo</div>
            <div class="ap-logo-field">
              <!-- 预览：正方形、object-fit: contain（不拉伸，需求 6） -->
              <div class="ap-logo-preview" :class="{ 'is-empty': !logoPreviewUrl || brokenLogo }">
                <img
                  v-if="logoPreviewUrl && !brokenLogo"
                  :src="logoPreviewUrl"
                  alt="品牌 Logo 预览"
                  @error="onLogoImgError"
                />
                <span v-else class="ap-logo-preview__mark" :style="{ background: accent }">
                  {{ brand.logoMark || brand.appName.slice(0, 1) || '·' }}
                </span>
              </div>

              <div class="ap-logo-body">
                <!-- 主操作：上传 / 更换 + 素材库 + 移除 -->
                <div class="ap-logo-ops">
                  <label class="ap-logo-upload" :class="{ 'is-busy': logoUploading }">
                    <MiniIcon name="upload" :size="14" />
                    {{
                      logoUploading
                        ? '上传中…'
                        : logoPreviewUrl && !brokenLogo
                          ? '更换图片'
                          : '上传图片'
                    }}
                    <input
                      type="file"
                      class="ap-logo-upload__input"
                      :accept="LOGO_ACCEPT.join(',')"
                      :disabled="logoUploading"
                      aria-label="上传品牌 Logo 图片"
                      @change="onLogoFileChange"
                    />
                  </label>

                  <button
                    type="button"
                    class="saas-btn saas-btn--sm"
                    :disabled="logoUploading"
                    @click="logoAssetVisible = true"
                  >
                    从素材库选择
                  </button>

                  <button
                    v-if="logoPreviewUrl"
                    type="button"
                    class="saas-btn saas-btn--sm ap-logo-remove"
                    :disabled="logoUploading"
                    @click="removeLogo"
                  >
                    移除
                  </button>
                </div>

                <!-- 状态：上传中 / 加载失败 / 地址非法 / 默认说明（需求 6、7）-->
                <p v-if="logoUploading" class="ap-logo-state ap-logo-state--busy">
                  正在上传，请勿关闭页面…
                </p>
                <!--
                  🔴 顺序要紧：**格式错误排在加载失败之前**。
                  任何非法地址都会被浏览器判为加载失败（brokenLogo 也会置真），
                  若把 brokenLogo 放前面，「地址格式不正确」永远显示不出来 ——
                  用户看到的是"图片加载失败，请确认地址可公开访问"，
                  而真正的问题是地址压根不合法，指引方向就错了。
                -->
                <p v-else-if="!logoUrlValid && logoUrlTouched" class="ap-logo-state ap-logo-state--err">
                  图片地址格式不正确：需以 http(s):// 开头，或使用以 / 开头的站内路径。
                </p>
                <p v-else-if="brokenLogo" class="ap-logo-state ap-logo-state--warn">
                  图片加载失败，当前显示文字标。请确认地址可公开访问，或直接重新上传。
                </p>
                <p v-else class="ap-logo-state">
                  支持 JPG / PNG / GIF / WEBP / BMP，单张不超过 5MB。建议使用正方形图片，系统按原比例完整显示，不会拉伸变形。
                </p>

                <!-- 次要入口：URL 降级，默认收起（需求 3）-->
                <div class="ap-logo-link">
                  <button
                    type="button"
                    class="ap-logo-link__toggle"
                    aria-controls="brand-logo-url-panel"
                    :aria-expanded="logoLinkExpanded ? 'true' : 'false'"
                    @click="logoLinkExpanded = !logoLinkExpanded"
                  >
                    {{ logoLinkExpanded ? '收起图片链接' : '使用图片链接' }}
                    <span class="ap-logo-link__caret" :class="{ 'is-open': logoLinkExpanded }">▾</span>
                  </button>

                  <div v-show="logoLinkExpanded" id="brand-logo-url-panel" class="ap-logo-link__body">
                    <label class="ap-logo-link__label" for="brand-logo-url">图片地址</label>
                    <input
                      id="brand-logo-url"
                      v-model="brand.logoUrl"
                      class="saas-input"
                      type="url"
                      inputmode="url"
                      placeholder="https://example.com/logo.png"
                      :aria-invalid="!logoUrlValid && logoUrlTouched ? 'true' : 'false'"
                      aria-describedby="brand-logo-url-hint"
                      @input="brandDirty = true; brokenLogo = false; scheduleAutoSave()"
                      @blur="logoUrlTouched = true"
                    />
                    <span id="brand-logo-url-hint" class="saas-hint">
                      如 https://cdn.example.com/logo.png；也支持 /uploads/xxx.png 这类站内路径。
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- ══ 备用文字标（需求 4、5）═══════════════════════════════════ -->
            <div class="saas-grouptitle">备用文字标</div>
            <div class="saas-field ap-mark-field">
              <label class="saas-label" for="brand-logo-mark">文字标</label>
              <div class="ap-mark-row">
                <input
                  id="brand-logo-mark"
                  v-model="brand.logoMark"
                  class="saas-input ap-mark-input"
                  maxlength="4"
                  placeholder="如：墨"
                  aria-describedby="brand-logo-mark-hint"
                  @input="brandDirty = true; scheduleAutoSave()"
                />
                <span class="ap-mark-chip" :style="{ background: accent }" aria-hidden="true">
                  {{ brand.logoMark || brand.appName.slice(0, 1) || '·' }}
                </span>
                <span class="ap-mark-rule">图片优先 · 文字标兜底</span>
              </div>
              <span id="brand-logo-mark-hint" class="saas-hint">
                未设置图片或图片加载失败时，使用文字标和品牌色展示。留空则自动取小程序名称首字，不会出现空白 Logo。
              </span>
            </div>

            <AssetPickerDialog v-model="logoAssetVisible" @select="onPickLogoAsset" />

            <div class="saas-grouptitle">主色调</div>
            <div class="saas-row saas-gap-8" style="flex-wrap: wrap">
              <button
                v-for="c in PRESET_COLORS"
                :key="c"
                type="button"
                class="ap-swatch"
                :class="{ 'is-on': accent === c }"
                :style="{ background: c }"
                :title="c"
                :aria-label="`使用颜色 ${c}`"
                :aria-pressed="accent === c"
                @click="pickColor(c)"
              >
                <!--
                  🔴 2026-10-06 选中态不能只靠颜色区分（WCAG 1.4.1）。
                  色板是"一堆彩色方块"，只改边框或亮度的话，
                  色觉障碍用户与低对比屏都分不出选中了哪个。
                  现在叠三重非颜色信号：白色勾 + 深色外环 + 轻微放大。
                -->
                <MiniIcon v-if="accent === c" name="check" :size="12" class="ap-swatch__tick" />
              </button>
              <label class="ap-hex">
                <span>#</span>
                <input
                  v-model="hexInput"
                  maxlength="6"
                  aria-label="自定义主色"
                  @input="onHexInput(hexInput)"
                  @blur="commitHex"
                  @keyup.enter="commitHex"
                />
              </label>
            </div>
            <div class="saas-note" style="margin-top: 10px">
              <MiniIcon name="info" :size="13" />
              <span>
                当前草稿主色 <b class="saas-mono">{{ accent }}</b>
                · 主色/辅色真源是 <b class="saas-mono">miniappThemeConfig</b>，
                右侧预览与小程序端读的是同一个值
              </span>
            </div>
          </div>
        </div>
      </div>

      <!--
        ── 步骤③：配系统页 ─────────────────────────────────────────────
        🔴 2026-10-07 第二轮：这一步**只管系统页**。
        原来它叫「功能与系统页」，把「业务能力」和「系统页展示」合成一步 ——
        于是"关掉一个开关"到底是关能力还是关展示，用户永远分不清。
        现在能力在**第①步**，这一步只回答「已有能力怎么展示」。

        本步保留的全部是**系统页自身**的配置：
          系统页选择 → 页面样式 → 主题筛选 → 品牌继承/独立配色
          → 模块显示与排序 → 文案 → 功能菜单及目标 → 登录/会员可见性 → 实时预览
        ⛔ 这里**没有**全局业务能力开关（需求五明令移除）。

        🔴 复用方式：直接内嵌 `MinePageConfig.vue` / `LoginPageConfig.vue`，
        它们都是 `v-model` + `globalTheme` 的可复用组件；
        读写的是**同一批** `system_config` 键（minePageConfig / loginPageConfig），
        所以从工作台改和从独立配置页改，落库是同一份 —— 不会出现两套模型。
        ⛔ 刻意**没有**用"把链接改成 /page-builder/mine"的方式实现（需求明确禁止）。
      -->
      <div v-if="!loading && tab === 'system'" class="ap-panel">
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">系统页</div>
              <!--
                🔴 2026-10-11 修正口径：原来写「改动存入草稿，发布后生效」。
                `minePageConfig` / `loginPageConfig` / `miniappThemeConfig` / `miniappBrandConfig`
                都是后端的**运行期配置键**（RUNTIME_PUBLIC_CONFIG_KEYS），
                `/mp/system/config` 的 online 视图取表值覆盖发布快照 →
                **保存后小程序端下次拉取就生效，不等发布**。
                「发布」管的是页面 DSL、非运行期键与版本快照。
                不把这层说清楚，运营会把「有未发布改动」误读成「颜色还没生效」。
              -->
              <div class="saas-panel__hint">
                内置页面（小程序里必须有、但不进装修器）。
                保存后小程序端下次拉取配置即生效（端上缓存最长 10 分钟）；
                右侧是<strong>本页草稿预览</strong>，未保存也会跟着变。
              </div>
            </div>
          </div>

          <div class="saas-panel__bd">
            <div class="ap-seg" role="tablist" aria-label="选择要配置的系统页">
              <button
                v-for="s in SYSTEM_PAGES"
                :key="s.key"
                type="button"
                role="tab"
                class="ap-seg__item"
                :aria-selected="systemPage === s.key"
                :class="{ 'is-on': systemPage === s.key }"
                @click="systemPage = s.key"
              >
                {{ s.label }}
              </button>
            </div>

            <p class="ap-seg__hint">{{ activeSystemPage.hint }}</p>

            <!--
              需求五：能力未开启时，对**依赖它的模块/菜单**说明原因，
              并提供「返回业务能力配置」在工作台内定位第①步。
              这里只说事实，不改任何配置（不自动关模块、不暗中开能力）。
            -->
            <div v-if="sysCapabilityWarnings.length" class="saas-note saas-note--warn ap-capwarn" data-test="sys-capability-warn">
              <MiniIcon name="warn" :size="15" />
              <div>
                <b>{{ sysCapabilityWarnings.length }} 项配置依赖尚未开启的能力</b>，当前可能不生效：
                <ul class="ap-capwarn__list">
                  <li v-for="(w, i) in sysCapabilityWarnings" :key="i">
                    {{ w.kind }}「{{ w.label }}」依赖能力「{{ w.capability }}」（未开启）
                  </li>
                </ul>
                <span class="ap-capwarn__foot">
                  配置已保留，不会自动删除；开启对应能力后即可恢复生效。
                </span>
                <button type="button" class="ap-link" data-test="back-to-caps" @click="goStep('solution')">
                  返回业务能力配置
                </button>
              </div>
            </div>

            <!--
              🔴 2026-10-07 补充需求：我的页的配置层级 =
                 选系统页 → **选页面样式** → **筛选并选主题** → 调整模块和内容。
              这两块排在 `MinePageConfig`（模块 / 文案 / 菜单）之前，顺序即认知顺序。

              ⚠️ 「整页方案」（`mineTemplates` 那 6 套菜单组合预置）刻意**不放在这里** ——
              它会整块覆盖菜单与文案，属于另一类操作；需求要求单独命名、不能藏在主题里。
            -->
            <template v-if="systemPage === 'mine'">
              <div class="ap-sub">
                <MineStyleCards
                  :mine-config="sysForm.mineConfig"
                  :palette="thumbPalette"
                  @preview="onMineStylePreview"
                  @apply="onMineStyleApply"
                />
              </div>
              <div class="ap-sub">
                <MineThemePicker
                  :mine-config="sysForm.mineConfig"
                  :themes="mineThemes"
                  :style-key="mineEffectiveStyle"
                  :loading="mineThemesLoading"
                  @preview="onMineThemePreview"
                  @apply="onMineThemeApply"
                />
              </div>
            </template>

            <!-- 我的页：复用 MinePageConfig -->
            <MinePageConfig
              v-if="systemPage === 'mine'"
              v-model="sysForm.mineConfig"
              :global-theme="sysGlobalTheme"
              @goto-brand="onGotoBrand"
            />

            <!-- 登录页：复用 LoginPageConfig -->
            <LoginPageConfig
              v-else-if="systemPage === 'login'"
              v-model="sysForm.loginPageConfig"
              :global-theme="sysGlobalTheme"
              @goto-brand="onGotoBrand"
            />
          </div>
        </div>

        <!--
          🔴 2026-10-07 第二轮：原来这里的「业务功能」面板已**移入第①步**
             （包在默认收起的「调整业务能力」里）。
          理由（需求第二/五节）：第③步只负责「已有能力如何展示」，
          不负责「有哪些能力」。把能力开关放在这一步，会让用户以为
          「关掉这个开关就等于关掉了整个能力」—— 实际它只是系统页上的显隐。

          能力依赖提示在系统页面板**内部**（见上方 SysCapabilityNotice），
          因为它要挨着被影响的模块/菜单说。
        -->

        <!-- 系统页保存（我的页/登录页）——与品牌一样有明确的保存状态 -->
        <div v-if="sysDirty" class="saas-panel">
          <div class="saas-panel__bd ap-syssave">
            <span class="ap-syssave__t">
              <MiniIcon name="warn" :size="14" />
              系统页配置有未保存的改动
            </span>
            <button
              type="button"
              class="saas-btn saas-btn--primary"
              :disabled="sysSaving"
              @click="saveSystemPages()"
            >
              {{ sysSaving ? '保存中…' : '保存系统页配置' }}
            </button>
          </div>
        </div>
      </div>

      <!-- ── Tab 4：预览检查 ──────────────────────────────────────────────
           配置完直接在这里验证与放行，不再跳去另一个页面。 -->
      <div v-if="!loading && tab === 'preview'" class="ap-panel">
        <!-- 发布资格 -->
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <!-- 静态标题给"这是什么"，动态结论给"现在怎样"。
                   只有动态结论的话，用户扫一眼不知道这块是干什么的。 -->
              <div class="saas-panel__title">发布前检查</div>
              <div class="ap-verdict">{{ preview.verdictTitle.value }}</div>
              <div class="saas-panel__hint">{{ preview.verdictDesc.value }}</div>
            </div>
            <!--
              🔴 CTA 闭环（2026-10-06）+ 去重（2026-10-12）：
              2026-10-06 把「去版本管理发布」提到这里，解决的是「看完检查要往下滚才能发布」。
              但那让第⑤步与第⑥步「检查与发布」各有一个发布入口，且这里**直接跳版本管理、
              绕过第⑥步的发布前确认**。现在这一步只负责「检查 → 去下一步」，
              真正的发布决策（含确认弹窗与阻断项复核）统一在第⑥步。
            -->
            <div class="ap-check__cta">
              <button
                type="button"
                class="saas-btn saas-btn--primary saas-btn--sm"
                :disabled="!preview.canPublish.value || !preview.wb.facts.value.publishableCount"
                :title="
                  !preview.canPublish.value
                    ? '有阻断项或检查服务不可用，先处理左侧问题'
                    : !preview.wb.facts.value.publishableCount
                      ? '当前没有待发布改动'
                      : '进入第 6 步「检查与发布」确认后再发布'
                "
                @click="goStep('publish')"
              >
                <MiniIcon name="chev" :size="13" />
                {{ preview.wb.facts.value.publishableCount ? '去检查与发布' : '无待发布改动' }}
              </button>
              <button
                type="button"
                class="saas-btn saas-btn--sm"
                :disabled="preview.loading.value"
                @click="preview.load()"
              >
                重新检查
              </button>
            </div>
          </div>

          <div class="saas-panel__bd ap-check">
            <!-- 检查服务不可用：不能显示「0 阻断」 -->
            <div v-if="!preview.preflightKnown.value" class="saas-note saas-note--warn">
              <MiniIcon name="warn" :size="15" />
              <span>发布前检查服务暂时不可用，<b>无法确认</b>是否可以发布。请稍后重试。</span>
            </div>

            <!-- 体检与发布资格矛盾时必须点破，不能装作没事 -->
            <div v-if="preview.scanConflict.value" class="saas-note saas-note--warn">
              <MiniIcon name="warn" :size="15" />
              <span>{{ preview.scanConflict.value }}</span>
            </div>

            <!-- 阻断项 -->
            <div v-if="preview.blockers.value.length" class="ap-issues">
              <div class="ap-issues__hd">
                <span class="ap-issues__n">{{ preview.blockers.value.length }}</span> 个阻断项
                <span class="saas-cap">处理完才能发布</span>
              </div>
              <div v-for="(b, i) in preview.blockers.value" :key="`b${i}`" class="ap-issue is-danger">
                <MiniIcon name="x" :size="13" />
                <span class="saas-grow">{{ b.text }}</span>
                <button
                  v-if="b.action?.to"
                  type="button"
                  class="saas-btn saas-btn--sm"
                  @click="goIssueTarget(b.action.to)"
                >
                  修复
                </button>
              </div>
            </div>

            <div v-else-if="preview.preflightKnown.value" class="saas-note saas-note--success">
              <MiniIcon name="check" :size="15" />
              <span>没有阻断发布的问题。</span>
            </div>

            <!-- 提醒：折叠时露出前 2 条。
                 🔴 2026-10-06 修正：原来默认全折叠，标题只写「7 条提醒」，
                    下方内容体检却四项都是 0 —— 运营看到的是「要发 7 个问题，但检查说没问题」，
                    完全不知道该不该发。现在收起时也把前 2 条亮出来，
                    让人知道提醒是关于什么的。 -->
            <div v-if="preview.warnings.value.length" class="ap-issues">
              <button type="button" class="ap-issues__toggle" @click="warnOpen = !warnOpen">
                <span class="ap-issues__n ap-issues__n--warn">{{ preview.warnings.value.length }}</span>
                条提醒
                <span class="saas-cap">{{ warnOpen ? '收起' : '展开全部' }}</span>
                <MiniIcon :name="warnOpen ? 'chev' : 'down'" :size="13" />
              </button>
              <!-- 收起时也展示前 2 条（高危优先），不逼用户点开才知道内容 -->
              <div v-for="(w, i) in (warnOpen
                ? preview.warnings.value
                : preview.warnings.value.slice(0, 2))" :key="`w${i}`" class="ap-issue is-warn">
                <MiniIcon name="warn" :size="13" />
                <span class="saas-grow">{{ w.text }}</span>
                <button
                  v-if="w.action?.to"
                  type="button"
                  class="saas-btn saas-btn--sm"
                  @click="goIssueTarget(w.action.to)"
                >
                  {{ w.action.label || '立即修复' }}
                </button>
              </div>
              <p v-if="!warnOpen && preview.warnings.value.length > 2" class="ap-issues__more">
                还有 {{ preview.warnings.value.length - 2 }} 条，点击展开
              </p>
            </div>
          </div>
        </div>

        <!-- 内容体检 -->
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">内容体检</div>
              <div class="saas-panel__hint">扫描导航失效、缺名称与已下线页面</div>
            </div>
          </div>

          <div class="saas-panel__bd">
            <!-- 🔴 读取失败时不能显示 0，那会被误读成"没有问题" -->
            <div v-if="preview.scanError.value" class="saas-note saas-note--danger">
              <MiniIcon name="warn" :size="15" />
              <span>
                页面清单读取失败：{{ preview.scanError.value }}
                <b>体检结果不可用</b>，这不是"没有问题"。
              </span>
            </div>

            <template v-else>
              <div class="ap-scan">
                <div class="ap-scan__cell">
                  <span class="saas-cap">失效导航</span>
                  <strong :class="preview.scan.value.brokenLink ? 'bad' : 'good'">
                    {{ preview.scan.value.brokenLink }}
                  </strong>
                </div>
                <div class="ap-scan__cell">
                  <span class="saas-cap">缺名称</span>
                  <strong :class="preview.scan.value.noname ? 'warn' : 'good'">
                    {{ preview.scan.value.noname }}
                  </strong>
                </div>
                <div class="ap-scan__cell">
                  <span class="saas-cap">可疑空页</span>
                  <strong :class="preview.scan.value.emptyPage ? 'warn' : 'good'">
                    {{ preview.scan.value.emptyPage }}
                  </strong>
                </div>
                <div class="ap-scan__cell">
                  <span class="saas-cap">已下线</span>
                  <strong :class="preview.scan.value.offline ? 'warn' : 'good'">
                    {{ preview.scan.value.offline }}
                  </strong>
                </div>
                <!-- 🔴 占位内容单独一格（2026-10-06 新增）。
                     前四格是"结构问题"（链接/命名/上下线），这一格是"内容问题"：
                     研发演示数据漏到用户可见页面。性质不同，不能混在同一组里。 -->
                <div class="ap-scan__cell" :class="{ 'ap-scan__cell--alert': preview.mockLeaks.value.length }">
                  <span class="saas-cap">占位内容</span>
                  <strong :class="preview.mockLeaks.value.length ? 'bad' : 'good'">
                    {{ preview.mockLeaks.value.length }}
                  </strong>
                </div>
              </div>

              <!-- 占位内容明细：必须列出具体是哪几页，光给数字等于让人猜 -->
              <div v-if="preview.mockLeaks.value.length" class="ap-scan__leak">
                <div class="ap-scan__leak-hd">
                  <MiniIcon name="warn" :size="13" />
                  检测到未清理的示例/占位内容，发布后用户会看到
                </div>
                <ul>
                  <li v-for="(d, i) in preview.mockLeaks.value" :key="i">{{ d }}</li>
                </ul>
              </div>

              <ul v-if="preview.scan.value.details.length" class="ap-scan__list">
                <li v-for="(d, i) in preview.scan.value.details" :key="i">{{ d }}</li>
              </ul>
            </template>
          </div>
        </div>

        <!-- 预览 -->
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">草稿 / 线上预览</div>
              <div class="saas-panel__hint">草稿含未发布改动；线上是用户当前看到的样子</div>
            </div>
            <!--
              🔴 2026-10-12：原来这里还有一个「手机预览」按钮，与预览框底部的
              「扫码在手机上看」是两个入口做同一件事。现在统一收到预览下方的
              紧凑操作行里，头部不再放动作。
            -->
          </div>
          <div class="saas-panel__bd">
            <!--
              🔴 身份 / 数据状态切换器放在预览框**上方**而不是塞进 DevicePreview：
              它改的是 iframe 的 URL（靠 previewKey 强制重建），
              放进手机壳里会造成"控件在手机画面里"的错觉 ——
              用户会以为那是小程序的一部分。
            -->
            <div class="ap-ctx">
              <PreviewContextSwitch
                :identity="preview.previewIdentity.value"
                :data-state="preview.previewDataState.value"
                @update:identity="preview.previewIdentity.value = $event"
                @update:data-state="preview.previewDataState.value = $event"
              />
            </div>
            <!-- 🔴 DevicePreview 自己管草稿/线上切换（内部状态），
                 所以这里传两个 URL 由它内部决定，不在外面再做一个 seg 假装联动。
                 外面那个 seg 会和它的内部状态不一致 —— 那是假的联动。
                 🔴 2026-10-12：新增 `mode-change` 把内部口径同步出来，
                 否则「复制预览链接 / 二维码」只能猜一个口径，
                 会出现「看着线上、复制出来却是草稿链接」。 -->
            <div class="ap-preview">
              <DevicePreview
                :preview-url="preview.previewUrl.value"
                :preview-url-live="preview.previewUrlLive.value"
                :iframe-key="preview.previewKey.value"
                :show-mode-switch="true"
                :show-qr="false"
                @scan="qrVisible = true"
                @mode-change="previewShownMode = $event"
              />
            </div>

            <!--
              🔴 2026-10-12：紧凑操作行。
              改前的「扫码在手机上看」是 DevicePreview 里一个 `width:100%` 的按钮，
              在 320px 卡片里横跨整张卡、像一条横幅；扫码与复制还绑在同一个动作链上
              （复制只在二维码弹窗里，用户以为扫码＝复制）。现在拆成两个并列按钮：
              扫码只开弹窗、复制只复制。
            -->
            <div class="ap-actions">
              <button
                type="button"
                class="saas-btn ap-actions__btn"
                @click="qrVisible = true"
              >
                <MiniIcon name="qr" :size="15" />手机扫码预览
              </button>
              <button
                type="button"
                class="saas-btn ap-actions__btn"
                @click="copyPreviewLink"
              >
                <MiniIcon name="copy" :size="15" />复制预览链接
              </button>
            </div>
            <!-- 当前预览版本 + 未发布改动数量（口径跟随预览框实际显示的那一份） -->
            <p class="ap-actions__hint">{{ previewScopeText }}</p>
          </div>
        </div>

        <!-- 待发布改动 -->
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">待发布改动</div>
              <div class="saas-panel__hint">改动已存草稿，发布后才会影响线上</div>
            </div>
          </div>
          <!--
            🔴 2026-10-12：这里原来有一个 primary 的「去版本管理发布」，
            与第⑥步「检查与发布」里的「去发布」是同一个动作的两个入口 ——
            而且第⑤步这个入口**绕过了发布前检查**（直接跳版本管理）。
            现在只留改动摘要，发布统一走第⑥步。
          -->
          <div class="saas-panel__bd">
            <div class="ap-summary">
              <div
                class="ap-summary__num"
                :class="preview.wb.facts.value.pendingCount ? 'is-pending' : 'is-clean'"
              >
                {{ preview.wb.facts.value.pendingCount || 0 }}
              </div>
              <div class="ap-summary__txt">
                <b>
                  {{ preview.wb.facts.value.pendingCount
                    ? '项改动待发布'
                    : '暂无待发布改动' }}
                </b>
                <span>
                  发布入口在第 6 步「检查与发布」—— 那里会先过一遍阻断项与风险项。
                </span>
              </div>
            </div>
            <div class="ap-links">
              <button type="button" class="saas-btn" @click="router.push('/mini/pages')">
                <MiniIcon name="page" :size="14" />去页面管理
              </button>
            </div>
          </div>

          <!--
            固定页入口。
            🔴 2026-10-07 调整：我的页 / 登录页**不再跳出去**了 ——
               它们现在内嵌在第③步「配系统页」里（复用同一批配置组件）。
               从这里点会就地切到第③步并选中对应系统页。
               搜索页 / 内容详情页仍是独立配置页（不在本次改造范围），保持外链。
            内容列表页**故意不给入口**：它走装修器 DSL，在「页面管理」里改，
            这里再给一个入口就是让运营在两个地方配同一件事。
          -->
          <div class="saas-panel__bd ap-links">
            <span class="saas-grouptitle">固定页版式</span>
            <button type="button" class="saas-btn" @click="goSystemPage('mine')">
              <MiniIcon name="home" :size="14" />我的页
            </button>
            <button type="button" class="saas-btn" @click="goSystemPage('login')">
              <MiniIcon name="lock" :size="14" />登录页
            </button>
            <button type="button" class="saas-btn" @click="router.push('/page-builder/search-config')">
              <MiniIcon name="search" :size="14" />搜索页
            </button>
            <button type="button" class="saas-btn" @click="router.push('/page-builder/detail-config')">
              <MiniIcon name="doc" :size="14" />内容详情页
            </button>
          </div>
        </div>
      </div>

      <!--
        ── 步骤⑥：检查与发布 ─────────────────────────────────────────────
        🔴 2026-10-07：取代原来的「检查发布」——那一步是 `router.push('/mini/versions')`。
        现在**留在工作台内**：先看阻断/风险清单，再决定发布。
        版本管理仍然是独立路由（查看历史与高级操作），但不再是主流程的一步。
      -->
      <div v-if="!loading && tab === 'publish'" class="ap-panel">
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">发布检查</div>
              <div class="saas-panel__hint">
                发布前把该确认的都确认掉。阻断项必须处理，风险项可以先发但要知道影响。
              </div>
            </div>
          </div>

          <div class="saas-panel__bd">
            <!-- 预检未知：不能显示"0 个问题"，那会被误读成检查通过 -->
            <div v-if="!preview.preflightKnown.value" class="saas-note saas-note--warn">
              <MiniIcon name="warn" :size="15" />
              <span>
                发布预检结果未知（接口未返回）。<b>这不等于没有问题</b>，
                请稍后重试或联系管理员。
              </span>
            </div>

            <div v-else class="ap-pub">
              <div class="ap-pub__row">
                <span class="ap-pub__k">阻断问题</span>
                <span class="ap-pub__v" :class="{ 'is-bad': preview.blockers.value.length }">
                  {{ preview.blockers.value.length }} 项
                </span>
              </div>
              <div class="ap-pub__row">
                <span class="ap-pub__k">风险提醒</span>
                <span class="ap-pub__v" :class="{ 'is-warn': preview.risks.value.length }">
                  {{ preview.risks.value.length }} 项
                </span>
              </div>
              <div class="ap-pub__row">
                <span class="ap-pub__k">未发布改动</span>
                <span class="ap-pub__v">
                  {{ preview.wb.facts.value.publishableCount }} 项
                  <!--
                    🔴 2026-10-12：把两件事分开说 ——
                    「会随本次发布上线」vs「未绑定页的未发布版本（发了也不上线）」。
                    改前只报一个总数，用户看到"2 项待发布"、点发布却被拒（没有可发布的改动）。
                  -->
                  <span v-if="unboundedPendingCount > 0" class="ap-pub__extra">
                    （另有 {{ unboundedPendingCount }} 项来自未绑定导航的页面，不会随本次发布上线）
                  </span>
                </span>
              </div>
            </div>

            <!-- 阻断项就地处理 -->
            <div v-if="preview.blockers.value.length" class="ap-issues" style="margin-top: 12px">
              <div v-for="(b, i) in preview.blockers.value" :key="`pb${i}`" class="ap-issue is-danger">
                <MiniIcon name="x" :size="13" />
                <span class="saas-grow">{{ b.text }}</span>
                <button
                  v-if="b.action?.to"
                  type="button"
                  class="saas-btn saas-btn--sm"
                  @click="goIssueTarget(b.action.to)"
                >
                  {{ b.action.label || '去处理' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 发布操作 -->
        <div class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">发布本次配置</div>
              <div class="saas-panel__hint">
                把草稿（品牌、系统页、功能开关、导航）一次性写入线上。发布后用户下次打开即生效。
              </div>
            </div>
          </div>
          <div class="saas-panel__bd ap-pub__act">
            <span class="ap-pub__note">
              <MiniIcon name="info" :size="14" />
              <span>
                详细的发布记录与回滚在
                <button type="button" class="linkbtn" @click="router.push('/mini/versions')">版本管理</button>
                里。
              </span>
            </span>
            <button
              type="button"
              class="saas-btn saas-btn--primary"
              :disabled="!preview.canPublish.value || !preview.wb.facts.value.publishableCount"
              @click="goPublish"
            >
              <MiniIcon name="upload" :size="14" />去发布
            </button>
          </div>
          <p v-if="!preview.canPublish.value" class="ap-pub__blocked">
            还有阻断项没处理，处理完才能发布。
          </p>
          <p v-else-if="!preview.wb.facts.value.publishableCount" class="ap-pub__blocked">
            没有未发布的改动，无需发布。
          </p>
        </div>
      </div>

      <!--
        底部操作条（2026-10-07）。
        需求要求「底部：上一步 / 下一步 / 必要的当前步骤操作」。
        放在左栏底部而不是浮层：浮层会压住表单与滚动条。
      -->
      <footer v-if="!loading" class="ap-foot">
        <button
          type="button"
          class="saas-btn"
          :disabled="!prevStep"
          @click="goPrev"
        >
          <MiniIcon name="back" :size="14" />
          {{ prevStep ? `上一步：${prevStep.t}` : '已是第一步' }}
        </button>
        <span style="flex: 1" />
        <button
          type="button"
          class="saas-btn saas-btn--primary"
          :disabled="!nextStep"
          @click="goNext"
        >
          {{ nextStep ? `下一步：${nextStep.t}` : '已是最后一步' }}
          <MiniIcon v-if="nextStep" name="chev" :size="14" />
        </button>
      </footer>
    </section>

    <!--
      右：实时预览。
      🔴 2026-10-07：预览**随当前步骤切换** —— 原来无论在哪一步都只显示
      "品牌 + 底部导航外壳"，所以在配系统页时右侧完全看不出改了没有
      （需求点名的第 9 条）。

      · 第③步「配系统页」→ 显示**当前编辑的那个系统页**（我的页/登录页）
      · 其余步骤 → 显示站点外壳（品牌 + 导航），这正是那些步骤改的东西
    -->
    <!--
      🔴 2026-10-07：第一步**不显示常驻预览**（需求八）。
      理由：那是个「不随方案变化」的品牌+导航外壳，在这一步毫无信息量 ——
      用户会把它当成"应用这个方案后的效果"，而它其实跟选哪个方案无关。
      腾出的宽度给第①步自己的两栏布局（左方案列表 / 右方案详情）。

      ⚠️ 只是**这一步**不渲染。品牌、系统页、导航、预览检查四步的预览能力原样保留，
         不要因为"隐藏第一步预览"顺手把这段删了。
    -->
    <aside v-if="tab !== 'solution'" class="ap-aside">
      <div class="saas-panel">
        <div class="saas-panel__hd">
          <div>
            <div class="saas-panel__title">实时预览</div>
            <div class="saas-panel__hint">{{ previewHintText }}</div>
          </div>
          <div class="saas-seg" role="group" aria-label="预览缩放">
            <button
              v-for="z in ['75', '100']"
              :key="z"
              type="button"
              class="saas-seg__item"
              :aria-selected="String(zoom) === z"
              @click="zoom = z as '75' | '100'"
            >
              {{ z }}%
            </button>
          </div>
        </div>

        <!-- 系统页预览：与左栏正在编辑的系统页一致 -->
        <template v-if="tab === 'system'">
          <MinePagePreview
            v-if="systemPage === 'mine'"
            :mine-config="minePreviewConfig"
            :theme="sysGlobalTheme"
          />
          <LoginPagePreview
            v-else
            :login-config="sysForm.loginPageConfig"
            :theme="sysGlobalTheme"
          />
        </template>

        <!-- 其余步骤：站点外壳（品牌 + 导航） -->
        <LiveSimulator
          v-else
          :tabs="tabs"
          :accent="accent"
          :app-name="brand.appName"
          :eyebrow="brand.brandEyebrow"
          :logo-url="brand.logoUrl"
          :logo-mark="brand.logoMark"
          :intro="(brand as any).intro"
          :zoom="zoom"
          :active-idx="simActiveIdx"
        />
      </div>
    </aside>

    <!-- 真机预览：扫码在手机上打开草稿口径的 H5 模拟 -->
    <!--
      🔴 2026-10-12：`link` 传的是与「复制预览链接」**同一个**绝对地址，
      二维码由它生成 → 复制到的和扫出来的是同一个页面；
      `source` 让弹窗写明这是草稿还是线上（原来弹窗里没有这个信息）。
    -->
    <MiniH5QrDialog
      v-model="qrVisible"
      mode="miniapp-draft"
      :source="previewShownMode"
      :link="previewLinkAbs"
      :screen-path="preview.targetPath.value"
      :title="previewShownMode === 'live' ? '扫码预览线上' : '扫码预览草稿'"
    />
  </div>
</template>

<style scoped lang="scss">

/*
 * 🔴 见 script 里 markWorkbenchHost 的完整说明：工作台壳的 `.app-main.is-mini`
 *    把 overflow 写成 `hidden visible`，计算值是 `hidden/auto`，于是 .app-main
 *    成了「自身并不滚动的滚动容器」，本页所有 sticky（方案列表、步骤预览）都钉不住。
 *    这里强制两轴 visible，把滚动交回真正的滚动容器 .main-container。
 *
 *    为什么带 .is-mini 的那条也要写：壳里的选择器是 `.app-main.is-mini`（0,2,0），
 *    只写 `.app-main.sol-wb-host` 同为 (0,2,0)，谁能赢取决于样式注入顺序（不可靠）；
 *    带上 .is-mini 变成 (0,3,0)，才能稳定压过。同款写法见 product/edit.vue。
 */
:global(.app-main.sol-wb-host),
:global(.app-main.is-mini.sol-wb-host) {
  overflow: visible !important;
  min-height: 0;
}
/* 我的页配置区的子面板（页面样式 / 视觉主题）。
   两块与下方 MinePageConfig 之间需要喘息，否则读起来像一整坨表单。 */
.ap-sub {
  margin-bottom: 18px;
}
.ap-sub + .ap-sub {
  margin-top: 0;
}

/* ── 第①步「调整业务能力」（2026-10-07 第二轮从第③步移入）─────────────
   收起态只显示摘要，展开才出开关列表 —— 第一步不能一屏全是开关。 */
.ap-caps {
  margin-top: 14px;
}
.ap-caps__summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.ap-caps__chip {
  font-size: 12px;
  line-height: 1;
  padding: 5px 10px;
  border-radius: var(--saas-r-full);
  border: 1px solid var(--saas-border);
  background: var(--saas-surface);
  color: var(--saas-ink-2);
}
.ap-caps__chip--on {
  border-color: var(--saas-success-line);
  background: var(--saas-success-bg);
  color: var(--saas-success);
}
.ap-caps__chip--warn {
  border-color: var(--saas-warn-line);
  background: var(--saas-warn-bg);
  color: var(--saas-warn);
}
.ap-caps__impact {
  margin-top: 4px;
}
.ap-caps__affected {
  margin: 6px 0 0;
  padding-left: 18px;
  line-height: 1.8;
}

/* 第③步的能力依赖提示 */
.ap-capwarn__list {
  margin: 6px 0;
  padding-left: 18px;
  line-height: 1.8;
}
.ap-capwarn__foot {
  display: block;
  margin-top: 4px;
}

/* 工作台内的文字型动作（不抢按钮的视觉权重） */
.ap-link {
  border: none;
  background: none;
  padding: 0;
  margin-left: 6px;
  font-size: 12px;
  color: var(--saas-accent);
  text-decoration: underline;
  cursor: pointer;
}
.ap-hub {
  display: grid;
  /*
   * 双栏：配置区自适应 + 预览区固定 340。
   * `minmax(0, 1fr)` 而不是 `1fr` —— 没有 minmax(0,..) 时，
   * 表格/长内容会撑破 grid 轨道，把右侧预览挤出视口（横向滚动的元凶）。
   */
  grid-template-columns: minmax(0, 1fr) 340px;
  /* 2026-10-06：16px → 24px。16px 在 340px 预览旁边显得挤，
     两栏之间需要能明显看出"这是两块内容"，不是同一块的左右两半。 */
  gap: 24px;
  /* start：两栏各自顶对齐，避免右侧 sticky 因内容高度不同而错位 */
  align-items: start;
  min-width: 0;
}

/* ── 窄屏：预览改为可收起区（2026-10-06）──────────────────────────────
   原来没有断点，窄屏下 340px 的预览会把配置表单压到不足 300px，
   输入框开始折行/裁切。
   现在 ≤1080px 时预览移到配置区下方并可折叠 —— 表单始终可用。 */
@media (max-width: 1080px) {
  .ap-hub {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }
  .ap-aside {
    position: static;
    /* 窄屏下预览区不再吸顶 —— 它已经在正文末尾，吸顶反而挡内容 */
    top: auto;
  }
}

/* 极窄屏（平板竖屏/手机）：表单也要能用 */
@media (max-width: 720px) {
  .ap-main { gap: 12px; }
}
.ap-main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.ap-aside { position: sticky; top: 72px; }

.ap-bar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  p { margin: 4px 0 0; max-width: 62ch; }
}
.ap-panel { display: flex; flex-direction: column; gap: 14px; }
.ap-pad { padding: 16px; }
.ap-empty { padding: 24px; text-align: center; }
.ap-form { display: flex; flex-direction: column; }

/* ── 六步流程条（2026-10-07）──────────────────────────────────────────
   横向 grid + 每格 min-width:0：
   步骤格里的「未完成原因」文字长度不可控（"底部导航有 3 个问题" vs "还没选方案"），
   不给 min-width:0 的话 grid item 会被内容撑破，整条流程条横向溢出。 */
.ap-steps {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 10px;

  /* 🔴 窄栏（右侧属性面板/小屏）必须降列，否则六格每格 <80px，
     中文步骤名（"选基础方案" 5 字）会逐字换行 —— 表现为"每格竖着排四个字" */
  @media (max-width: 1080px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  @media (max-width: 620px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.ap-step {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  min-width: 0;
  padding: 9px 10px;
  text-align: left;
  cursor: pointer;
  background: var(--saas-surface);
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-lg);
  transition: border-color 0.15s, background 0.15s;

  &:hover { border-color: var(--saas-border-strong); }
}

.ap-step.is-on {
  border-color: var(--saas-border-accent);
  background: var(--saas-accent-subtle);
}

.ap-step__n {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  font-size: 11px;
  font-weight: 600;
  color: var(--saas-ink-2);
  background: var(--saas-neutral-bg);
  border-radius: var(--saas-r-full);
}

/* 完成态：序号变成勾 */
.ap-step.is-done .ap-step__n {
  color: var(--saas-ink-inv);
  background: var(--saas-success);
}

/* 需处理态：序号变成警告图标（2026-10-07 三档状态新增） */
.ap-step.is-attention .ap-step__n {
  color: var(--saas-ink-inv);
  background: var(--saas-warn);
}

/* 未配置态：数字用中性底，与"已完成"的绿、与"需处理"的橙都能区分 */
.ap-step.is-todo .ap-step__n {
  color: var(--saas-ink-3);
  background: var(--saas-neutral-bg);
}

.ap-step__t {
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 未完成原因常驻一行。
   🔴 不用 title 悬停：触屏没有悬停，且这是"为什么不能发"的关键信息，
   藏在 tooltip 里等于对一半用户不存在。 */
.ap-step__why {
  font-size: 11px;
  line-height: 1.35;
  color: var(--saas-ink-3);
  /* 两行封顶，超出省略 —— 六格等高，否则完成/未完成混排时行高参差 */
  display: -webkit-box;
  line-clamp: 2;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.ap-step.is-attention .ap-step__why { color: var(--saas-warn); }

/* ── 步骤③：系统页内嵌（2026-10-07）─────────────────────────────── */
.ap-seg {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  margin-bottom: 10px;
  background: var(--saas-neutral-bg);
  border-radius: var(--saas-r-sm);
}
.ap-seg__item {
  padding: 5px 14px;
  font-size: 13px;
  color: var(--saas-ink-2);
  background: transparent;
  border: none;
  border-radius: var(--saas-r-xs);
  cursor: pointer;
}
.ap-seg__item.is-on {
  color: var(--saas-ink);
  background: var(--saas-surface);
  box-shadow: 0 1px 2px rgb(0 0 0 / 6%);
}
.ap-seg__hint {
  margin: 0 0 14px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-3);
}
.ap-syssave {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.ap-syssave__t {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--saas-warn);
}

/* ── 步骤⑥：检查与发布 ─────────────────────────────────────────── */
.ap-pub {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ap-pub__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 11px;
  font-size: 13px;
  background: var(--saas-neutral-bg);
  border-radius: var(--saas-r-xs);
}
.ap-pub__k {
  color: var(--saas-ink-2);
}
.ap-pub__v {
  font-weight: 600;
  color: var(--saas-ink);
}
.ap-pub__v.is-bad {
  color: var(--saas-danger);
}
.ap-pub__v.is-warn {
  color: var(--saas-warn);
}
.ap-pub__act {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.ap-pub__note {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--saas-ink-3);
}
.ap-pub__blocked {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--saas-warn);
}
.linkbtn {
  font-size: inherit;
  color: var(--saas-accent);
  background: none;
  border: none;
  cursor: pointer;
  text-decoration: underline;
}

/* ── 底部操作条 ───────────────────────────────────────────────── */
.ap-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--saas-border);
}

/* 2026-10-07 导航目标说明：告诉用户"下拉里少了一批页"是为什么 */
.ap-hidden-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0 0 10px;
  padding: 8px 11px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-2);
  background: var(--saas-neutral-bg);
  border-radius: var(--saas-r-xs);
}

/* 身份/数据状态切换器与手机预览之间的间距 */
.ap-ctx { margin-bottom: 10px; }

/* ── 绑定检查 ──────────────────────────────────────────────────────────── */
.ap-checks { list-style: none; margin: 0; padding: 8px 0; }
.ap-check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 16px;
  font-size: var(--saas-fs-cap);
  line-height: 1.5;
  &.is-ok { color: var(--saas-success); }
  &.is-warn { color: var(--saas-warn); }
  &.is-danger { color: var(--saas-danger); }
}

/* ── 保存区（2026-10-06）───────────────────────────────────────────────
   「已保存」是状态不是操作，所以用轻量文字；只有真要保存时才出现主按钮。 */
.ap-save {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.ap-save__ok {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--saas-fs-cap);
  color: var(--saas-success);
  white-space: nowrap;
}
.ap-save__err {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 260px;
  font-size: var(--saas-fs-cap);
  color: var(--saas-danger);
  line-height: 1.4;
}
.ap-save__hint {
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-3);
  white-space: nowrap;
}

.ap-check { display: flex; flex-direction: column; gap: 10px; }

/* 检查结论：比标题重一档、但比正文轻，用颜色表达"能不能发" */
.ap-verdict {
  margin-top: 4px;
  font-size: var(--saas-fs-body);
  font-weight: 600;
  color: var(--saas-ink);
}

/* 阻断 / 提醒列表 */
.ap-issues { display: flex; flex-direction: column; gap: 6px; }
.ap-issues__hd {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--saas-fs-cap);
  font-weight: 500;
  color: var(--saas-ink-2);
}
.ap-issues__toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  font-family: inherit;
  font-size: var(--saas-fs-cap);
  font-weight: 500;
  color: var(--saas-ink-2);
  cursor: pointer;
}
.ap-issues__n {
  display: grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: var(--saas-r-full);
  background: var(--saas-danger-bg);
  color: var(--saas-danger);
  font-family: var(--saas-mono);
  font-size: var(--saas-fs-mono);
  &--warn { background: var(--saas-warn-bg); color: var(--saas-warn); }
}
.ap-issue {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--saas-r-md);
  font-size: var(--saas-fs-cap);
  line-height: 1.5;
  &.is-danger { background: var(--saas-danger-bg); color: var(--saas-danger); }
  &.is-warn { background: var(--saas-warn-bg); color: var(--saas-warn); }
}

/* 内容体检四宫格 */
.ap-scan {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  gap: 8px;
}
.ap-scan__cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  strong { font-family: var(--saas-mono); font-size: 18px; line-height: 1.2; }
  strong.good { color: var(--saas-success); }
  strong.warn { color: var(--saas-warn); }
  strong.bad { color: var(--saas-danger); }
}
.ap-scan__list {
  margin: 10px 0 0;
  padding-left: 18px;
  font-size: var(--saas-fs-cap);
  line-height: 1.8;
  color: var(--saas-ink-2);
}

/* DevicePreview 自带 sticky 定位，工作台里改为静态流式排布 */
.ap-preview {
  display: flex;
  justify-content: center;
  :deep(.device-preview) { position: static; max-width: none; }
}

/* CTA 闭环：主按钮 + 次按钮并排 */
.ap-check__cta { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }

/* 占位内容告警格：唯一用 danger 底色的体检格，视觉上要能一眼看到 */
.ap-scan__cell--alert {
  border-color: var(--saas-danger);
  background: var(--saas-danger-bg);
}

.ap-scan__leak {
  margin-top: 10px;
  padding: 9px 11px;
  border: 1px solid var(--saas-danger);
  border-radius: var(--saas-r-md);
  background: var(--saas-danger-bg);
  font-size: var(--saas-fs-cap);
  line-height: 1.7;
  color: var(--saas-danger);
}
.ap-scan__leak-hd {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
  margin-bottom: 4px;
}
.ap-scan__leak ul { margin: 0; padding-left: 20px; }

.ap-issues__more {
  margin: 2px 0 0;
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-3);
}

/* ── 预览操作行（2026-10-12）────────────────────────────────────────────
   原来「扫码在手机上看」是预览框内一个 `width:100%` 的按钮 —— 横跨整张卡、
   图标与文字各在一头，看着像横幅。现在拆成两个等高、宽度由内容决定的按钮。 */
.ap-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 14px;
}
.ap-actions__btn {
  height: 40px;
  padding: 0 14px;
  flex: 0 0 auto;
}
/* 辅助说明：当前预览版本 + 未发布改动数量 */
.ap-actions__hint {
  margin: 8px 0 0;
  text-align: center;
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-3);
  line-height: 1.5;
}

/* ── 待发布改动摘要 ───────────────────────────────────────────────────── */
.ap-summary {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  margin-bottom: 12px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  background: var(--saas-subtle);
}
.ap-summary__num {
  min-width: 44px;
  font-size: 24px;
  font-weight: 600;
  line-height: 1;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.ap-summary__num.is-pending { color: var(--saas-accent); }
.ap-summary__num.is-clean { color: var(--saas-success); }
.ap-summary__txt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-3);
  line-height: 1.5;
}
.ap-summary__txt b { font-size: var(--saas-fs-body); color: var(--saas-ink); }

/* 品牌区「保存即生效」口径说明（2026-10-12） */
.ap-brand-note {
  margin: 0 0 6px;
  line-height: 1.6;
}

/* 「未发布改动」里"不会随发布上线"的那部分说明（2026-10-12） */
.ap-pub__extra {
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-3);
  font-weight: 400;
}

.ap-links { display: flex; gap: 8px; flex-wrap: wrap; }

/* ── 导航列表 ──────────────────────────────────────────────────────────── */
.ap-list { padding: 8px; display: flex; flex-direction: column; gap: 8px; }
.ap-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  background: var(--saas-surface);
  transition: border-color var(--saas-t) var(--saas-ease), box-shadow var(--saas-t) var(--saas-ease);
  &:hover { border-color: var(--saas-border-strong); box-shadow: var(--saas-shadow-xs); }
  &.is-off { opacity: 0.55; }
}
.ap-grip {
  display: grid;
  place-items: center;
  width: 20px;
  color: var(--saas-ink-3);
  cursor: grab;
  &:active { cursor: grabbing; }
}
.ap-idx {
  width: 18px;
  font-family: var(--saas-mono);
  font-size: var(--saas-fs-mono);
  color: var(--saas-ink-3);
  text-align: center;
  flex: none;
}
.ap-icon {
  width: 24px;
  height: 24px;
  border-radius: var(--saas-r-xs);
  object-fit: cover;
  flex: none;
  background: var(--saas-subtle);
}
.ap-icon--ph { display: grid; place-items: center; color: var(--saas-ink-3); }
.ap-fields {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.ap-ops { display: flex; gap: 2px; flex: none; }

/* ── 品牌 ──────────────────────────────────────────────────────────────── */
.ap-2col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.ap-textarea { height: auto; padding: 8px 10px; line-height: 1.6; resize: vertical; font-family: inherit; }

/* ── 品牌 Logo 字段（2026-10-09 重做）────────────────────────────────── */
.ap-logo-field {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
/* 窄屏改成上下排列：预览一行、操作一行，避免输入框和按钮挤在一起（需求 10） */
@media (max-width: 720px) {
  .ap-logo-field {
    grid-template-columns: minmax(0, 1fr);
  }
}

.ap-logo-preview {
  display: grid;
  place-items: center;
  width: 96px;
  height: 96px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  overflow: hidden;
  /* 透明背景棋盘格：让「Logo 有没有透明底」一眼可见 */
  background-image:
    linear-gradient(45deg, #f1f5f9 25%, transparent 25%),
    linear-gradient(-45deg, #f1f5f9 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #f1f5f9 75%),
    linear-gradient(-45deg, transparent 75%, #f1f5f9 75%);
  background-size: 12px 12px;
  background-position: 0 0, 0 6px, 6px -6px, -6px 0;
  img {
    width: 100%;
    height: 100%;
    /* 🔴 contain：完整显示、**不拉伸**（需求 6）。正方形框 + contain
       同时满足「建议正方形」与「保持比例」两件事。 */
    object-fit: contain;
    display: block;
  }
  &.is-empty {
    background-color: var(--saas-subtle);
  }
}
.ap-logo-preview__mark {
  color: #fff;
  font-size: 34px;
  font-weight: 700;
}

.ap-logo-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

/* 操作区：窄屏自动换行（需求 10） */
.ap-logo-ops {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}

/*
 * 上传/更换：用 <label> 包住隐藏的 file input。
 * 语义上就是一个按钮，原生可聚焦、回车/空格可触发 —— 不需要额外加 tabindex（需求 11）。
 */
.ap-logo-upload {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: var(--saas-r-sm);
  background: var(--saas-accent);
  color: #fff;
  font-size: var(--saas-fs-cap);
  line-height: 1.5;
  cursor: pointer;
  flex: none;
  user-select: none;
  transition: filter var(--saas-t-fast) var(--saas-ease);
  &:hover {
    filter: brightness(0.94);
  }
  &:focus-within {
    outline: 2px solid var(--saas-accent);
    outline-offset: 2px;
  }
  &.is-busy {
    opacity: 0.62;
    cursor: progress;
  }
}
/* 视觉隐藏但保留在无障碍树里（不要用 display:none，否则 label 点不开） */
.ap-logo-upload__input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.ap-logo-remove {
  color: var(--saas-danger) !important;
  border-color: var(--saas-danger-line) !important;
}

.ap-logo-state {
  margin: 0;
  font-size: var(--saas-fs-cap);
  line-height: 1.65;
  color: var(--saas-ink-3);
  &--busy {
    color: var(--saas-info);
  }
  &--warn {
    color: var(--saas-warn);
  }
  &--err {
    color: var(--saas-danger);
  }
}

/* 「使用图片链接」——次要入口，默认收起 */
.ap-logo-link__toggle {
  border: 0;
  background: none;
  padding: 0;
  color: var(--saas-accent);
  font-size: var(--saas-fs-cap);
  font-family: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  &:hover {
    text-decoration: underline;
  }
}
.ap-logo-link__caret {
  transition: transform var(--saas-t-fast) var(--saas-ease);
  &.is-open {
    transform: rotate(180deg);
  }
}
.ap-logo-link__body {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ap-logo-link__label {
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-2);
}

/* ── 备用文字标 ────────────────────────────────────────────────────── */
.ap-mark-field {
  margin-top: 12px;
}
.ap-mark-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ap-mark-input {
  max-width: 120px;
}
.ap-mark-chip {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--saas-r-sm);
  color: #fff;
  font-weight: 700;
  font-size: 16px;
  flex: none;
}
.ap-mark-rule {
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-3);
}

.ap-swatch {
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: var(--saas-r-sm);
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.08);
  transition: transform var(--saas-t) var(--saas-spring), box-shadow var(--saas-t) var(--saas-ease);
  &:hover { transform: scale(1.08); }
  /*
   * 选中态：三重非颜色信号（2026-10-06 补勾）。
   * 原来只有「白色内环 + 深色外环」，两者都依赖与背景的对比度；
   * 叠加一个白色勾后，即使在低对比屏/色觉障碍下也能确认选中的是哪个。
   * 勾用白色 + 轻微投影，保证在浅色（如 #FBBF24 黄）块上也看得清。
   */
  &.is-on {
    box-shadow:
      inset 0 0 0 2px #fff,
      0 0 0 2px var(--saas-ink);
    transform: scale(1.06);
  }
  position: relative;
}

/* 勾标*/
.ap-swatch__tick {
  color: #fff;
  /* 浅色块上白勾看不清 → 加一圈深色投影 */
  filter: drop-shadow(0 0 1.5px rgb(15 23 42 / 0.85));
  pointer-events: none;
}
.ap-hex {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding-left: 8px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-surface);
  color: var(--saas-ink-3);
  font-family: var(--saas-mono);
  font-size: var(--saas-fs-mono);
  input {
    width: 66px;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--saas-ink);
    font-family: inherit;
    font-size: inherit;
    text-transform: uppercase;
    &::placeholder { color: var(--saas-ink-3); }
  }
  &:focus-within { border-color: var(--saas-border-accent); box-shadow: var(--saas-ring); }
}

/* ── 功能开关 ──────────────────────────────────────────────────────────── */
.ap-flag {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid var(--saas-border);
  cursor: pointer;
  &:last-child { border-bottom: 0; }
}
.ap-flag__t { display: block; font-size: var(--saas-fs-body); color: var(--saas-ink); font-weight: 500; }
.ap-flag__d { display: block; font-size: var(--saas-fs-cap); color: var(--saas-ink-3); margin-top: 1px; }
.ap-flag__hint {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  color: var(--saas-ink-3);
}

.ap-switch {
  position: relative;
  display: inline-flex;
  cursor: pointer;
  flex: none;
  input { position: absolute; opacity: 0; width: 0; height: 0; }
  &__track {
    display: block;
    width: 36px;
    height: 20px;
    border-radius: var(--saas-r-full);
    background: var(--saas-neutral-line);
    position: relative;
    transition: background-color var(--saas-t) var(--saas-ease);
  }
  &__dot {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #fff;
    box-shadow: var(--saas-shadow-xs);
    transition: transform var(--saas-t) var(--saas-spring);
  }
  input:checked + &__track { background: var(--saas-accent); }
  input:checked + &__track &__dot { transform: translateX(16px); }
  input:focus-visible + &__track { box-shadow: var(--saas-ring); }
}

@media (max-width: 1180px) {
  .ap-hub { grid-template-columns: minmax(0, 1fr); }
  .ap-aside { position: static; }
}
@media (max-width: 720px) {
  .ap-fields { grid-template-columns: minmax(0, 1fr); }
  .ap-2col { grid-template-columns: 1fr; }
}
</style>