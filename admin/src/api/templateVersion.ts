/**
 * 模板版本 API（升版 / 差异 / 逐页升级）
 *
 * 🔴 三个必须记住的契约（写错会出事，不是风格问题）：
 *
 * 1. **没有批量升级接口，只有逐页 `upgradePage`。**
 *    批量 = 用户没逐页看过差异就把内容改了，正是「升版信息必须可见」要禁止的。
 *    前端**不要**加「一键全部升级」按钮 —— 那等于绕过这个约束。
 *
 * 2. **`conflictPolicy` 不能省，也不该由前端默认决定。**
 *    `keep` 只改版本号、保留用户改动；`overwrite` 会写 DSL 覆盖用户改动。
 *    UI 必须让用户显式选，且默认 `keep`（更安全的一侧）。
 *
 * 3. **`diff` 有 `truncated` 标记，超过 300 条会被截断。**
 *    前端看到 `truncated: true` 必须显示「还有 N 条未显示」，
 *    不能只渲染前 300 条当作全部 —— 那会让用户误判影响范围。
 *
 * 后端对应 `TemplateVersionController`（/api/v1/admin/page-templates）。
 */
import { get, post } from './request'

const BASE = '/api/v1/admin/page-templates'

/** 一个模板版本 */
export type TemplateVersion = {
  id: number
  templateId: number
  version: number
  changeSummary: string
  /** major | minor | patch */
  changeKind: string
  status: number
  publishedAt?: string
  /** 🔴 列表接口会带上（用于「查看快照」），diff 不需要 */
  dslContent?: string
  dslSize?: number
  changeCount?: number
}

/** 新建版本 */
export type CreateVersionPayload = {
  dslContent: string
  moduleConfig?: string
  themeSnapshot?: string
  /** 🔴 必填（后端会校验），空字符串直接 400 */
  changeSummary: string
  changeKind?: 'major' | 'minor' | 'patch'
  /** 默认 true：模板升版后，引用它的页面标为「已过期」 */
  markStale?: boolean
}

/** 单条差异 */
export type DiffItem = {
  /** 精确到字段，如 `components[1].props.title` */
  path: string
  kind: 'added' | 'removed' | 'modified'
  before?: unknown
  after?: unknown
}

/** 两个版本的差异 */
export type TemplateDiff = {
  hasChanges: boolean
  fromVersion: number
  toVersion: number
  fromLabel?: string
  toLabel?: string
  added: DiffItem[]
  removed: DiffItem[]
  modified: DiffItem[]
  /** 🔴 true = 差异超过 300 条被截断，必须提示用户 */
  truncated: boolean
  totalCount: number
}

/** 引用该模板且已过期的页面 */
export type StalePage = {
  pageId: number
  pageName: string
  pagePath: string
  templateVersion: number
  latestVersion: number
  behindBy: number
  /** 🔴 true = 用户改过。keep 与 overwrite 的差别就在这里 */
  hasUserEdits: boolean
  status: string
}

export type UpgradePagePayload = {
  targetVersion?: number
  conflictPolicy?: 'keep' | 'overwrite'
}

export type UpgradePageResult = {
  success: boolean
  pageId: number
  fromVersion: number
  toVersion: number
  /** 🔴 true = 用户改动被覆盖了。必须显式告知，不能静默 */
  overwroteEdits: boolean
  message: string
  /** 出错时的恢复建议（回滚到哪一版） */
  recovery?: string
}

/* ── 请求 ────────────────────────────────────────────── */

/* ── 列表返回：兜住「数组 / 分页对象」两种形态 ──────────────
   🔴 后端返回 IPage（{records,total,...}），但同类接口在别处
   有直接返数组的先例。这里不兜底的话，模板一进页面就是空白，
   而且控制台不报错（空数组不是错误）。 */
export function toList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[]
  const rec = (data as { records?: unknown })?.records
  return Array.isArray(rec) ? (rec as T[]) : []
}

/** 版本列表 */
export async function listTemplateVersions(
  templateId: number,
  page = 1,
  size = 20,
): Promise<TemplateVersion[]> {
  const res = await get<TemplateVersion[]>(`${BASE}/${templateId}/versions`, { page, size })
  return toList<TemplateVersion>(res?.data)
}

/** 单个版本的完整快照 */
export function getTemplateVersion(templateId: number, version: number) {
  return get<TemplateVersion>(`${BASE}/${templateId}/versions/${version}`)
}

/** 🔴 新建版本。changeSummary 为空后端会 400，前端不要传空串 */
export function createTemplateVersion(templateId: number, payload: CreateVersionPayload) {
  return post<TemplateVersion>(`${BASE}/${templateId}/versions`, payload)
}

/**
 * 两版差异。
 *
 * 🔴 `truncated` 为 true 时只返回前 300 条 —— UI 必须显示未显示的条数。
 */
export function diffTemplateVersions(
  templateId: number,
  from: number,
  to: number,
) {
  return get<TemplateDiff>(`${BASE}/${templateId}/diff`, { from, to })
}

/** 手动把页面标为过期（模板没改，但页面该重新审视时用） */
export function markPageStale(templateId: number, pageIds: number[]) {
  return post<void>(`${BASE}/${templateId}/mark-stale`, { pageIds })
}

/** 过期页面清单 */
export async function listStalePages(
  templateId: number,
  page = 1,
  size = 50,
): Promise<StalePage[]> {
  const res = await get<StalePage[]>(`${BASE}/${templateId}/stale-pages`, { page, size })
  return toList<StalePage>(res?.data)
}

/**
 * 🔴 逐页升级。**刻意不提供批量版本** ——
 * 批量升级 = 用户没看差异就改了内容，与本功能的目的一致。
 *
 * @param pageId  页面 ID
 * @param policy  `keep` 只更新版本号（保留用户改动）；
 *                `overwrite` 用模板 DSL 覆盖（会丢用户改动）
 */
export function upgradePage(pageId: number, policy: 'keep' | 'overwrite', targetVersion?: number) {
  return post<UpgradePageResult>(`${BASE}/pages/${pageId}/upgrade`, {
    targetVersion,
    conflictPolicy: policy,
  })
}

/** 页面的模板来源（血缘），用于「这页是从哪个模板来的」 */
export function getPageTemplateSource(pageId: number) {
  return get<{ templateId?: number; templateName?: string; version?: number }>(
    `${BASE}/pages/${pageId}/source`,
  )
}