/**
 * 导航绑定目标的筛选。
 *
 * 🔴 为什么必须抽成独立函数（而不是在组件里写个 filter）：
 *   这是**会被两边调用**的判据 —— 导航步骤的下拉要它，发布前检查要它。
 *   写两遍必然漂移：典型症状是"下拉里看不到某页，但检查说某入口指向异常"。
 *   （本项目已有同族事故：`preflight` 与页面各算一套，导致"工作台说有阻断、
 *    预览页说已完成"。）
 *
 * ## 背景（生产实测 2026-10-07，证据见 docs/workbench-rework-diagnosis.md）
 * 生产库 40 个页面里 **19 个是 AI 流水线候选页**：
 *   { name: "针对装修页「墨太白-内容」（当前编辑", path: "/pages/custom/ai-1a10b24ce5b",
 *     pageGroup: "ai", status: 0, description: "AI 流水线草稿，缺口见生成报告" }
 * 而原来的 `bindablePages` 只过滤了内置壳页 —— 19 个候选页全部混进了导航目标下拉。
 *
 * ## 判别依据（都有现成字段，不用猜路径前缀）
 * | 字段 | 含义 | 处理 |
 * |---|---|---|
 * | `pageGroup === 'ai'` | AI 流水线候选页 | 排除 |
 * | `archived === 1` | 已归档 | 排除 |
 * | `isTest === 1` | 测试页 | 排除 |
 * | 无 path | 无法绑定 | 排除 |
 * | `status === 0` | 草稿未发布 | **保留**，但标记，UI 必须提示需一起发布 |
 * | `status === 1` | 已发布 | 保留，正常目标 |
 *
 * ⚠️ 不按路径前缀 `ai-` 判断：前缀是实现细节，改了就会静默漏掉一批。
 *   用后端给的 `pageGroup` 语义字段。
 */

/** 可作为导航目标的最小页面形状（避免和完整 PageRecord 耦合） */
export interface NavTargetPageLike {
  id: number | string
  name?: string
  path?: string
  status?: number | string | null
  /** 业务分组；'ai' 表示 AI 候选页 */
  pageGroup?: string | null
  /** 1 = 已归档 */
  archived?: number | boolean | null
  /** 1 = 测试页 */
  isTest?: number | boolean | null
  is_test?: number | boolean | null
}

/** 被排除的原因（用于向用户解释"为什么某页不在列表里"） */
export type NavExclusionReason = 'ai_candidate' | 'archived' | 'test' | 'missing_path'

export interface NavTargetCandidate<T extends NavTargetPageLike> {
  page: T
  /** published = 已发布可直接绑；draft = 未发布，能绑但需一起发布 */
  kind: 'published' | 'draft'
  /** 供 UI 显示的说明（published 时为空串） */
  note: string
}

export interface NavTargetExclusion<T extends NavTargetPageLike> {
  page: T
  reason: NavExclusionReason
  note: string
}

export interface NavTargetPartition<T extends NavTargetPageLike> {
  candidates: NavTargetCandidate<T>[]
  excluded: NavTargetExclusion<T>[]
  /** 给步骤状态/检查用的汇总 */
  counts: {
    published: number
    draft: number
    excludedAi: number
    excludedArchived: number
    excludedTest: number
  }
}

const REASON_NOTE: Record<NavExclusionReason, string> = {
  ai_candidate: 'AI 生成的候选页，尚未采用',
  archived: '已归档',
  test: '测试页',
  missing_path: '缺少页面路径，无法作为跳转目标',
}

function isTruthyFlag(v: number | boolean | null | undefined): boolean {
  return v === 1 || v === true
}

function isPublished(status: number | string | null | undefined): boolean {
  // 后端 status: 1 = 已发布；其余（0 = 草稿）都算未发布
  return Number(status) === 1
}

/**
 * 把页面清单切成「可绑定目标」与「被排除项」。
 *
 * @param pages               页面清单（应已剔除内置壳页，或由本函数一并判断）
 * @param isBuiltinShellPath  判定内置壳页的函数（这类页由「系统原生页」分组提供，
 *                            不走这里，否则会出现两份"首页"选项）
 */
export function partitionNavTargets<T extends NavTargetPageLike>(
  pages: T[],
  isBuiltinShellPath: (path: unknown) => boolean = () => false,
): NavTargetPartition<T> {
  const candidates: NavTargetCandidate<T>[] = []
  const excluded: NavTargetExclusion<T>[] = []
  let excludedAi = 0
  let excludedArchived = 0
  let excludedTest = 0

  for (const p of pages) {
    const path = String(p.path || '').trim()

    // 内置壳页由「系统原生页」分组负责，这里剔除避免重复选项
    if (path && isBuiltinShellPath(path)) continue

    if (!path) {
      excluded.push({ page: p, reason: 'missing_path', note: REASON_NOTE.missing_path })
      continue
    }

    // 排除顺序有讲究：先说"AI 候选"，再说"已归档/测试" ——
    // 一个页可能同时是 AI 且未发布，用户最需要知道的是"它是 AI 候选"。
    if (String(p.pageGroup || '') === 'ai') {
      excluded.push({ page: p, reason: 'ai_candidate', note: REASON_NOTE.ai_candidate })
      excludedAi += 1
      continue
    }
    if (isTruthyFlag(p.archived)) {
      excluded.push({ page: p, reason: 'archived', note: REASON_NOTE.archived })
      excludedArchived += 1
      continue
    }
    if (isTruthyFlag(p.isTest) || isTruthyFlag(p.is_test)) {
      excluded.push({ page: p, reason: 'test', note: REASON_NOTE.test })
      excludedTest += 1
      continue
    }

    if (isPublished(p.status)) {
      candidates.push({ page: p, kind: 'published', note: '' })
    } else {
      // 🔴 未发布页**允许绑定**（需求明确），但必须能一眼看出来 ——
      // 否则用户绑完发现线上点不动，会以为功能坏了。
      candidates.push({
        page: p,
        kind: 'draft',
        note: '未发布：需与本次配置一起发布后，小程序里才点得开',
      })
    }
  }

  return {
    candidates,
    excluded,
    counts: {
      published: candidates.filter((c) => c.kind === 'published').length,
      draft: candidates.filter((c) => c.kind === 'draft').length,
      excludedAi,
      excludedArchived,
      excludedTest,
    },
  }
}

/**
 * 判断某个已绑定值是否指向「不该作为正常发布目标」的页面。
 *
 * 用于发布前检查：历史导航可能绑过 AI 候选页 / 归档页，那时校验还不存在。
 * 需求要求「保留原值并显示异常原因，允许重新绑定，不静默清空」——
 * 所以这里只**报**，不动数据。
 */
export function describeBoundTargetProblem<T extends NavTargetPageLike>(
  page: T | null | undefined,
): string {
  if (!page) return ''
  if (String(page.pageGroup || '') === 'ai') {
    return '绑定的目标是 AI 候选页，发布后会指向未采用的页面'
  }
  if (isTruthyFlag(page.archived)) return '绑定的目标页面已归档'
  if (isTruthyFlag(page.isTest) || isTruthyFlag(page.is_test)) return '绑定的目标是测试页'
  return ''
}
