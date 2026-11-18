import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getMiniSite, type MiniSiteVO } from '@/api/miniSite'
import { useBuildWorkbench, type StageIssue } from '@/composables/useBuildWorkbench'
import { loadAllPages, pageKey, pagePathKey, isBuiltinShellPath } from '@/composables/usePageCatalog'
import { resolvePageStatus } from '@/utils/pageStatus'
import { findMockLeak } from '@/components/page-builder/columnConfig'
import {
  PREVIEW_IDENTITIES,
  PREVIEW_DATA_STATES,
  DEFAULT_PREVIEW_IDENTITY,
  DEFAULT_PREVIEW_DATA_STATE,
  describeMapping,
  type PreviewIdentity,
  type PreviewDataState,
} from '@/utils/previewContext'
import type { PageRecord } from '@/types/page'

/**
 * ============================================================================
 * 发布前检查（Preview & Check）
 * ============================================================================
 *
 * 抽成 composable 而不是留在页面里，原因是**要同时被两处消费**：
 *   ·搭建工作台（新增的「预览检查」环节）
 *   · 旧 preview-check 独立页（保留作深链接，防止旧书签失效）
 * 两处必须**同源** —— 2026-10-06 出现过「工作台有阻断、预览页显示已完成」，
 * 根因就是两处各自算了一套。以后谁改这里，两边一起变。
 *
 * 🔴 三条不妥协的约束（都来自 2026-10-06 事故复盘）：
 *   1. 读取失败 ≠ 没有页面：scanError 非空时不能显示 0；
 *   2. preflight 拿不到 ≠ 0 阻断：要显示「无法确认」；
 *   3. 阻止发布 = 后端 preflight 阻断 ∪ 搭建链路自检阻断
 *      （只看 preflight 会漏跨表依赖，比如导航指向的页面是否真的存在）。
 */
export type PreviewMode = 'draft' | 'live'

export const PREVIEW_MODES: Array<{ key: PreviewMode; title: string; desc: string; icon: string }> = [
  { key: 'draft', title: '草稿预览', desc: '含未发布的改动，仅管理员可见', icon: 'pen' },
  { key: 'live', title: '线上预览', desc: '用户当前看到的样子', icon: 'eye' },
]

export type ContentScan = {
  /** 导航指向的路径在页面清单里找不到 */
  brokenLink: number
  /** 已上线但既无名称也无描述的可疑空页 */
  emptyPage: number
  /** 已上线但没有名称 */
  noname: number
  /** 已下线页面数 */
  offline: number
  details: string[]
}

export function usePreviewCheck() {
  const wb = useBuildWorkbench()
  const site = ref<MiniSiteVO>({})
  const pages = ref<PageRecord[]>([])
  /** 🔴 页面列表读取失败：非空时体检不可用，绝不能显示 0 */
  const scanError = ref('')

  const previewMode = ref<PreviewMode>('draft')
  const targetPath = ref('')

  const loaded = computed(() => wb.loaded.value)
  const loading = computed(() => wb.loading.value)

  async function load() {
    await wb.refresh(true)
    try {
      site.value = (await getMiniSite('draft')) || {}
    } catch {
      site.value = {}
    }
    const cat = await loadAllPages()
    if (cat.status === 'error') {
      scanError.value = cat.error || '页面清单读取失败'
      pages.value = []
    } else {
      scanError.value = ''
      pages.value = cat.pages
    }
    // 默认打开草稿；有未发布改动时才提示差异，否则直接看线上更真实
    previewMode.value = Number(wb.facts.value.pendingCount || 0) > 0 ? 'draft' : 'live'
  }

  /* ── 内容体检 ──────────────────────────────────────────────────────────
     刻意**不统计「需登录才能访问」**：mp_page 没有访问控制列
     （查过 V3/V72/V79 迁移），页面级登录要求当前无处可配，
     放个恒为 0 的指标等于骗人。要做这个能力得先加字段。 */
  const scan = computed<ContentScan>(() => {
    if (scanError.value) {
      return { brokenLink: 0, emptyPage: 0, noname: 0, offline: 0, details: [] }
    }
    const list = pages.value
    const known = new Set(list.map((p) => '/' + pagePathKey(p?.path)))
    const details: string[] = []

    // 失效链接：导航指向的页面不存在
    let brokenLink = 0
    for (const t of (site.value.tabBar || []) as any[]) {
      const path = '/' + pagePathKey(t.pagePath)
      if (!path) continue
      const pid = pageKey(t.pageId)
      if (pid) {
        if (!list.some((p) => pageKey(p.id) === pid)) {
          brokenLink += 1
          details.push(`导航「${t.text}」指向的页面已不存在（${path}）`)
        }
      } else if (!isBuiltinShellPath(path) && !known.has(path)) {
        // 🔴 内置壳页（首页/我的/星球…）本就不在 mp_page 里，
        //    "查不到"是正常的，不能报失效 —— 这正是「导航误报 4 个页面不存在」的成因。
        brokenLink += 1
        details.push(`导航「${t.text}」指向的路径没有对应页面（${path}）`)
      }
    }

    // 空内容 / 缺名称 / 下线
    let emptyPage = 0
    let noname = 0
    let offline = 0
    for (const p of list) {
      const st = resolvePageStatus(p)
      if (st === 'offline') {
        offline += 1
        continue
      }
      if (st !== 'live') continue
      if (!String(p.name || '').trim()) {
        noname += 1
        details.push(`已上线页面「${p.path}」没有名称`)
      }
      if (!String(p.name || '').trim() && !String((p as any).description || '').trim()) {
        emptyPage += 1
      }
    }

    return { brokenLink, emptyPage, noname, offline, details: details.slice(0, 8) }
  })

  /* ── 演示数据 / 占位文案漏出（2026-10-06 新增）────────────────────────
     诊断报告里「精品专栏显示『专栏名称示例一』」的根因：
     `previewMockEnabled` 缺省返回 true，没配专栏的页面也会冒出演示数据。
     已在 columnConfig.ts 修成缺省 false；
     这里再补一道**发布前体检** —— 靠人眼在长页面里找「示例/占位」不可靠。 */
  const mockLeaks = computed<string[]>(() => {
    if (scanError.value) return []
    const out: string[] = []
    for (const p of pages.value) {
      // 只看已上线页：草稿页的 mock 是编辑期的正常需要
      if (resolvePageStatus(p) !== 'live') continue
      const dsl = (p as any).dsl
      if (!dsl || typeof dsl !== 'object') continue
      try {
        const hits = findMockLeak(dsl as Record<string, any>)
        for (const h of hits) out.push(`「${p.name || p.path}」${h}`)
      } catch {
        // DSL 解析失败不是体检失败，跳过这一页
      }
    }
    return out.slice(0, 8)
  })

  /* ── 发布资格 ──────────────────────────────────────────────────────────
     = 后端 preflight 阻断 ∪ 搭建链路自检阻断 */
  const stageIssues = computed<StageIssue[]>(() =>
    wb.stages.value.flatMap((s) => s.issues),
  )

  /**
   * 四档分流（2026-10-06）。
   *
   * 🔴 原来只有 blockers / warnings 两个出口，判定依据是 level==='blocking' / ==='warning'。
   *   这次把 level 扩成四档后，如果只改判定不加分流，
   *   **risk / advice / info 会从 UI 上彻底消失** —— 检查"通过"了但一个问题都没显示，
   *   比报错更危险（运营会以为真的没问题）。
   *
   * 现在：
   *   blockers  = blocking → 真的不能发
   *   risks     = risk     → 有实际风险，建议处理，但不挡发布
   *   advices   = advice   → 优化建议
   *   notis     = info     → 普通状态陈述（"有 3 项待发布"属于这类）
   * `warnings` 保留为 risks + advices 的合集，兼容已有 UI。
   */
  const blockers = computed<StageIssue[]>(() =>
    stageIssues.value.filter((i) => i.level === 'blocking'),
  )
  const risks = computed<StageIssue[]>(() => stageIssues.value.filter((i) => i.level === 'risk'))
  const advices = computed<StageIssue[]>(() => stageIssues.value.filter((i) => i.level === 'advice'))

  /**
   * 普通状态陈述。
   * 🔴 这些**不是问题**，不该混进提醒列表 ——
   *    「有 5 项改动待发布」是正常工作状态，
   *    放在提醒里会让真告警被淹没（2026-10-06 用户明确指出过这点）。
   *    单独放一块"发布范围"展示。
   */
  const statusNotices = computed<StageIssue[]>(() => stageIssues.value.filter((i) => i.level === 'info'))

  /** 提醒 = 风险 + 建议（不含状态陈述，也不含阻断） */
  const warnings = computed<StageIssue[]>(() => {
    const base = [...risks.value, ...advices.value]
    // 演示数据漏出：刻意**不作为阻断**。
    // 存量 DSL 里可能还开着 preview_mock，阻断会让这些页面直接发不出去（更糟）。
    for (const text of mockLeaks.value) {
      base.push({
        level: 'advice',
        text,
        // label 是必填（按钮上的文案），不能只给 to
        action: { label: '去清理', to: '/mini/pages' },
      })
    }
    return base
  })

  /** preflight 拿不到时为 null —— 不能用空数组冒充「检查通过」 */
  const preflightKnown = computed(() => wb.facts.value.preflight != null)

  /**
   * 数据加载不完整时**不允许**说"可以发布"。
   *
   * 🔴 2026-10-06：原来只看 preflightKnown，
   *    但页面列表 / 站点配置读取失败时，结论同样不可信。
   *    现在任一关键数据源失败 → canPublish=false，并在结论里说清是哪一项没读到。
   */
  const dataComplete = computed(() => {
    const f = wb.facts.value
    const problems: string[] = []
    // 页面列表有独立状态字段
    if (f.pagesStatus === 'error') problems.push('页面列表')
    // ⚠️ 其余数据源（站点配置 / 系统配置 / 发布前置检查）统一走 loadErrors，
    //    不臆造 siteStatus / configStatus 字段 —— BuildFacts 里并没有它们。
    //    （写不存在的字段是静默失效：永远是 undefined，判定永远通过。）
    for (const err of f.loadErrors || []) {
      problems.push(err.replace(/[:：].*$/, '').slice(0, 20))
    }
    return { ok: problems.length === 0, problems: [...new Set(problems)] }
  })

  const canPublish = computed(
    () => blockers.value.length === 0 && preflightKnown.value && dataComplete.value.ok,
  )

  const verdictTitle = computed(() => {
    if (!preflightKnown.value) return '暂时无法确认是否可以发布'
    if (!dataComplete.value.ok) return '检查未完成，无法确认是否可以发布'
    if (blockers.value.length) return `有 ${blockers.value.length} 个问题会阻止发布`
    if (risks.value.length) return `可以发布，但有 ${risks.value.length} 项风险需要留意`
    if (warnings.value.length) return `可以发布，有 ${warnings.value.length} 条建议`
    return wb.facts.value.pendingCount > 0 ? '检查通过，可以发布' : '检查通过，当前没有待发布改动'
  })

  const verdictDesc = computed(() => {
    if (!preflightKnown.value) return '发布前检查服务本次未返回结果，请点「重新检查」'
    if (!dataComplete.value.ok) {
      // 🔴 如实说明哪一项没读到 —— 不能显示"检查通过"
      return `以下数据本次未读取成功，结论不可信：${dataComplete.value.problems.join('、')}`
    }
    if (blockers.value.length) return '处理完阻断项后，这里会变成可以发布'
    const notices = statusNotices.value
    if (notices.length) return notices.map((n) => n.text).join('；')
    if (wb.facts.value.pendingCount > 0) return `将发布 ${wb.facts.value.pendingCount} 项改动`
    return '线上已是最新状态'
  })

  /** 内容体检与发布资格的一致性提示：体检有失效链接但判定可发布 → 自相矛盾，必须说清 */
  const scanConflict = computed(() => {
    if (scanError.value) return ''
    if (scan.value.brokenLink > 0 && canPublish.value) {
      return `内容体检发现 ${scan.value.brokenLink} 个失效导航链接，但发布检查未把它们列为阻断项。请先修复导航绑定。`
    }
    return ''
  })

  watch(
    () => wb.facts.value.pendingCount,
    (n) => {
      if (Number(n || 0) === 0) previewMode.value = 'live'
    },
  )

  /* ── 预览地址 ──────────────────────────────────────────────────────────
     🔴 URL 构造必须只有这一份：它同时被 iframe 的 src 与「新窗口打开」用，
     两处各写一遍迟早会出现"iframe 里是草稿、新窗口里是线上"这种极难查的问题。 */
  const router = useRouter()

  /* ── 身份 / 数据状态（2026-10-07）───────────────────────────────────────
     ⚠️ 这两个状态放在 composable 而不是页面上，是因为**两处消费方
     （工作台预览环节 + 旧预览页）必须同源**，否则又是一次
     "工作台显示游客、预览页显示会员"的对不齐（与 2026-10-06 那次同源事故同类）。 */

  const previewIdentity = ref<PreviewIdentity>(DEFAULT_PREVIEW_IDENTITY)
  const previewDataState = ref<PreviewDataState>(DEFAULT_PREVIEW_DATA_STATE)

  const identityOptions = PREVIEW_IDENTITIES
  const dataStateOptions = PREVIEW_DATA_STATES

  /** 当前身份实际会写进两套枚举的值 —— 在切换器下方显示，避免"选了没反应"的困惑 */
  const identityMapping = computed(() => describeMapping(previewIdentity.value))

  const navTargets = computed(() =>
    ((site.value.tabBar || []) as any[])
      .filter((t) => (t as any).enabled !== false)
      .map((t) => ({ pagePath: t.pagePath, text: t.text })),
  )

  function buildUrl(source: 'draft' | 'live') {
    const query: Record<string, string> = { view: 'config', source, embed: '1' }
    const screen = targetPath.value || navTargets.value[0]?.pagePath
    if (screen) query.screen = String(screen).replace(/^\//, '')
    // 🔴 只有**非默认值**才写进 URL。
    //    全部默认值都带上会让所有既有深链 / 书签失效，
    //    也会让"预览链接"变成一串看不出含义的参数。
    if (previewIdentity.value !== DEFAULT_PREVIEW_IDENTITY) {
      query.identity = previewIdentity.value
    }
    if (previewDataState.value !== DEFAULT_PREVIEW_DATA_STATE) {
      query.dataState = previewDataState.value
    }
    return router.resolve({ path: '/h5/miniapp-preview', query }).href
  }

  const previewUrl = computed(() => buildUrl('draft'))
  const previewUrlLive = computed(() => buildUrl('live'))
  // 🔴 key 必须带上身份与数据状态，否则 Vue 会复用同一个 iframe 实例 ——
  //   表现是"切了游客/会员，屏幕内容不变"（src 变了但 iframe 没重建）。
  const previewKey = computed(
    () => `chk-${previewMode.value}-${targetPath.value}-${previewIdentity.value}-${previewDataState.value}`,
  )

  const previewHint = computed(() => {
    if (blockers.value.length) return `有 ${blockers.value.length} 个问题会阻止发布，预览仅供参考`
    const bits: string[] = []
    bits.push(previewMode.value === 'draft' ? '草稿预览' : '线上预览')
    const pending = Number(wb.facts.value.pendingCount || 0)
    if (previewMode.value === 'draft' && pending) bits.push(`含 ${pending} 项未发布改动`)
    // 非默认档位必须写进提示，否则用户切了身份却不知道自己在看什么
    if (previewIdentity.value !== DEFAULT_PREVIEW_IDENTITY) {
      bits.push(`以「${PREVIEW_IDENTITIES.find((i) => i.key === previewIdentity.value)?.label}」视角`)
    }
    if (previewDataState.value !== DEFAULT_PREVIEW_DATA_STATE) {
      bits.push(PREVIEW_DATA_STATES.find((s) => s.key === previewDataState.value)?.label || '')
    }
    return bits.filter(Boolean).join(' · ')
  })

  return {
    // 数据
    wb,
    site,
    pages,
    scanError,
    loaded,
    loading,
    // 四档（2026-10-06）：statusNotices 是"普通状态陈述"，不是问题
    blockers,
    risks,
    advices,
    statusNotices,
    dataComplete,
    // 预览
    previewMode,
    targetPath,
    previewUrl,
    previewUrlLive,
    previewKey,
    previewHint,
    navTargets,
    // 身份与数据状态（2026-10-07）
    previewIdentity,
    previewDataState,
    identityOptions,
    dataStateOptions,
    identityMapping,
    // 判定
    scan,
    mockLeaks,
    warnings,
    preflightKnown,
    canPublish,
    verdictTitle,
    verdictDesc,
    scanConflict,
    // 动作
    load,
    refresh: wb.refresh,
  }
}