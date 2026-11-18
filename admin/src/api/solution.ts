/**
 * 业务方案 API（工作台「基础方案」环节）
 *
 * 🔴 三个必须记住的契约（写错会出事，不是风格问题）：
 *
 * 1. **`preview` 无副作用，`apply` 只写草稿。**
 *    两者必须分开调，UI 也要分开按钮。合成一个「确定就套用」是最容易出事的写法：
 *    用户还没看清影响范围就已经写库了。
 *
 * 2. **`conflictPolicy` 不能省。**
 *    后端默认 `keep`（保留用户改动），传 `overwrite` 才会覆盖。
 *    前端**不能**在用户没明确选择时就传 overwrite —— 后端不会替你判断意图。
 *
 * 3. **`applied` 在 pageId 为空时恒返回 null。**
 *    这是后端 `getCurrentApplied(Long pageId)` 的实现（血缘表按 pageId 查）。
 *    所以首次进入工作台（还没建页）拿不到方案是**正常的**，
 *    不能在前端把它当成「加载失败」去弹错误。
 *
 * 后端对应 `SolutionController`（/api/v1/admin/solutions）。
 */
import { get, post } from './request'

const BASE = '/api/v1/admin/solutions'

/** 方案里的一个推荐页面 */
export type SolutionPage = {
  key: string
  name: string
  pageType?: string
  /** 🔴 有些槽位是系统页（mine/login），有值时前端不要展示「新建」按钮 */
  systemSlot?: boolean
}

/** 方案里的一个业务功能开关 */
export type SolutionFeature = {
  key: string
  label?: string
  required?: boolean
  enabled?: boolean
}

export type Solution = {
  id: number
  code: string
  name: string
  description?: string
  /** 营销场景（文案，不参与逻辑） */
  scene?: string
  industryCode?: string
  thumbnail?: string
  /** screenshot=真实截图 / skeleton=骨架图 —— 前端要区分，不能都当图片渲染 */
  coverKind?: string
  /** 代表色，逗号分隔 */
  colors?: string
  tags?: string[]
  version?: number
  systemPreset?: boolean
  available?: boolean
  appliedCount?: number

  recommendedPages?: SolutionPage[]
  recommendedNav?: Array<{ key?: string; text?: string; pagePath?: string; pageId?: number | string }>
  recommendedThemeCode?: string
  recommendedThemeName?: string
  recommendedFeatures?: SolutionFeature[]
  pendingItems?: Array<{ key: string; label?: string; required?: boolean }>
  /** 身份展示规则：{guest:[],user:[],member:[]}，用于预览时提示「游客看不到什么」 */
  identityRules?: Record<string, string[]>
}

/** 主题预设 */
export type GlobalTheme = {
  id?: number
  code: string
  name: string
  /** 主题变量 JSON 字符串或对象 */
  tokens?: string | Record<string, unknown>
  description?: string
  colors?: string
}

/** 页面计划动作 */
export type PlanAction = 'create' | 'replace' | 'keep' | 'skip'

export type PlanItem = {
  slot: string
  name: string
  path?: string
  pageType?: string
  action: PlanAction
  pageId?: number
  /** replace 时为 true = 页面在套用后被用户改过，覆盖会丢改动 */
  hasUserEdits?: boolean
  reason?: string
}

export type SolutionIssue = {
  code: string
  level?: string
  message: string
  /** 修复入口：路由或一句操作说明 */
  fix?: string
}

/** dry-run 结果 */
export type SolutionPreview = {
  solutionId: number
  solutionName: string
  firstApply: boolean
  willCreate: PlanItem[]
  willReplace: PlanItem[]
  willKeep: PlanItem[]
  willSkip: PlanItem[]
  blockers: SolutionIssue[]
  warnings: SolutionIssue[]
  navDiff?: { before?: unknown[]; after?: unknown[] }
  themeDiff?: { before?: Record<string, unknown>; after?: Record<string, unknown> }
  featureDiff?: Record<string, { label?: string; before?: unknown; after?: unknown }>
  affectedWithIndependentEdits?: Array<{ pageId?: number; name?: string; independentKeys?: string[] }>
  /** blockers 为空才为 true */
  applicable: boolean
  /** 本次预演覆盖的范围（后端回显；第①步固定 withPages/withNav/withTheme 全 false） */
  withPages?: boolean
  withNav?: boolean
  withTheme?: boolean
  /** 能力变化预演：将要开启 / 将要关闭 / 保持不变 */
  capabilityDiff?: CapabilityDiff
}

/** 能力变化预演（后端按本次请求的 enable/disable 算出） */
export type CapabilityDiff = {
  enable?: Array<{ key: string; label?: string }>
  disable?: Array<{ key: string; label?: string }>
  keep?: Array<{ key: string; label?: string }>
}

export type SolutionFailure = {
  slot?: string
  name?: string
  message: string
  recovery?: string
}

export type ApplyResult = {
  success: boolean
  created: PlanItem[]
  replaced: PlanItem[]
  kept: PlanItem[]
  failed: SolutionFailure[]
  recoveryHint?: string
  /** 恒 true：套用只进草稿 */
  draftOnly?: boolean
}

export type ApplyRequest = {
  solutionId: number
  /**
   * 是否应用**页面计划**（建页/替换页）。
   * 🔴 默认 true（老调用方行为不变）。第①步「业务方案与能力」固定传 false：
   *    那一步只保存方案标识与业务能力，建页属于后续步骤。
   */
  withPages?: boolean
  withNav?: boolean
  /** 默认 false —— 推荐主题不该悄悄覆盖运营自己的品牌色 */
  withTheme?: boolean
  /**
   * 本次要**开启**的能力 key（后台 `plugins` 的能力键，如 member / product）。
   * 只写列出的 key，其余条目原样保留 —— 已有能力默认保留。
   */
  enableCapabilities?: string[]
  /** 本次要**关闭**的能力 key。必须由用户明确选择才会出现在这里 */
  disableCapabilities?: string[]
  /** 空 = 全部槽位 */
  slots?: string[]
  /** keep=保留用户改动 / overwrite=覆盖。🔴 未经用户明确选择不许传 overwrite */
  conflictPolicy?: 'keep' | 'overwrite'
  clientRequestId?: string
}

/** 后端统一 R 包装：data 可能被包一层，也可能直接是对象 */
function unwrap<T>(res: any): T {
  if (res == null) return res as T
  // 已被拦截器解包过（res 就是 data），再取一次会拿到 undefined
  if (Object.prototype.hasOwnProperty.call(res, 'data') && Object.keys(res).length <= 3) {
    return (res.data ?? res) as T
  }
  return res as T
}

function isMissingEndpoint(err: any): boolean {
  const status = err?.response?.status ?? err?.status
  const msg = String(err?.message || err?.response?.data?.message || '')
  return status === 404 || /not found|不存在|No static resource|NoResourceFound/i.test(msg)
}

/** GET 可用方案列表 */
export async function listSolutions(): Promise<Solution[]> {
  const res = await get<Solution[]>(BASE, undefined, { showError: false })
  const data = unwrap<Solution[] | { records?: Solution[] }>(res)
  if (Array.isArray(data)) return data
  return (data as any)?.records || []
}

/** GET 方案详情 */
export async function getSolution(id: number): Promise<Solution> {
  const res = await get<Solution>(`${BASE}/${id}`, undefined, { showError: false })
  return unwrap<Solution>(res) || ({} as Solution)
}

/**
 * GET 当前已采用的方案
 *
 * ⚠️ pageId 为空时后端恒返回 null（血缘表按 pageId 查），这是**正常**语义：
 * 表示「还没有任何页面来自方案」。调用方不要当错误处理。
 */
export async function getAppliedSolution(pageId?: number | null): Promise<Solution | null> {
  const res = await get<Solution | null>(
    `${BASE}/applied`,
    pageId ? { pageId } : undefined,
    { showError: false },
  )
  return unwrap<Solution | null>(res) ?? null
}

/**
 * POST 套用影响范围预览（dry-run，无副作用）
 *
 * 🔴 这是 UI 上「确认套用」按钮前置的唯一数据来源。
 * 不要在前端自己算差异 —— 后端已经算好，且与 apply 走同一套判断。
 */
export async function previewSolution(req: ApplyRequest): Promise<SolutionPreview> {
  const res = await post<SolutionPreview>(
    `${BASE}/preview`,
    { withNav: true, withTheme: false, conflictPolicy: 'keep', ...req } as Record<string, unknown>,
    { showError: false },
  )
  return (
    unwrap<SolutionPreview>(res) || {
      solutionId: req.solutionId,
      solutionName: '',
      firstApply: true,
      willCreate: [],
      willReplace: [],
      willKeep: [],
      willSkip: [],
      blockers: [],
      warnings: [],
      applicable: false,
    }
  )
}

/**
 * POST 应用方案到草稿
 *
 * 🔴 只写草稿，不发布线上。要上线必须走既有发布链路。
 * 幂等：同一 clientRequestId 重复提交只生效一次（后端有幂等表）。
 */
export async function applySolution(req: ApplyRequest): Promise<ApplyResult> {
  const res = await post<ApplyResult>(
    `${BASE}/apply`,
    { withNav: true, withTheme: false, conflictPolicy: 'keep', ...req } as Record<string, unknown>,
    { showError: false },
  )
  return (
    unwrap<ApplyResult>(res) || {
      success: false,
      created: [],
      replaced: [],
      kept: [],
      failed: [],
      draftOnly: true,
    }
  )
}

/** GET 主题预设列表 */
export async function listSolutionThemes(): Promise<GlobalTheme[]> {
  const res = await get<GlobalTheme[]>(`${BASE}/themes`, undefined, { showError: false })
  const data = unwrap<GlobalTheme[] | { records?: GlobalTheme[] }>(res)
  if (Array.isArray(data)) return data
  return (data as any)?.records || []
}

/**
 * 生成幂等键。
 * 🔴 用一次 apply 生成一次，不放 localStorage —— 换了方案就该是新的请求。
 */
export function newClientRequestId(): string {
  const rand = Math.random().toString(36).slice(2, 10)
  return `sol-${Date.now().toString(36)}-${rand}`
}

export { isMissingEndpoint }
