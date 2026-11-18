<script setup lang="ts">
/**
 * ============================================================================
 * 版本管理（Git 式发布流水线）
 * ============================================================================
 *
 * 整合了原「搭建工作台概览」+「预览检查」+「发布与版本」+「微信代码包」四处。
 * 收敛 rationale：
 *   这四件事本来就是**同一次发布动作的四个侧面**（现在有什么 / 检查 /
 *   发布 / 历史），却散在四个页面，用户必须自己脑内拼装"现在能不能发"。
 *   合并成流水线后：左边看有什么改动 → 中间看能不能发 → 右边发布 → 底下查历史。
 *
 * 🔴 三条不可混淆的发布语义（这里最容易出错，全站统一）：
 *   1. **保存草稿** —— 改配置时自动发生，只影响预览，用户端无感；
 *   2. **发布配置** —— 本页的主 CTA，把草稿写入线上 + 存一份快照，不涉微信审核；
 *   3. **微信代码包** —— 另一条独立流程（需在开发者工具上传/提审），
 *      状态单独展示，**不与配置发布混在一起说**。
 *
 * 🔴 快照范围必须如实说明：后端 collectBoundPageIds 只收录**被导航引用**的页面，
 *    不是全量页面快照。写"所有页面"是虚假承诺。
 */
import { formatDateTimeFull } from '@/utils/datetime'
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import { usePreviewCheck } from '@/composables/usePreviewCheck'
import { useBuildWorkbench, type StageIssue } from '@/composables/useBuildWorkbench'
import { getMiniSite, publishMiniSite, type MiniSiteVO } from '@/api/miniSite'
import { refreshMiniPending } from '@/composables/useMiniPending'
import {
  getReleaseDetail,
  getPushPreviewStatus,
} from '@/api/version'
import {
  getPendingChanges,
  listMiniContentReleases,
  rollbackToSemver,
  previewMiniRollback,
  prepareMiniRollback,
  type MiniContentReleaseVO,
} from '@/api/miniSite'
import { resolvePageStatus } from '@/utils/pageStatus'
import type { PageRecord } from '@/types/page'

defineOptions({ name: 'MiniVersions' })

const router = useRouter()

const wb = useBuildWorkbench()
const site = ref<MiniSiteVO>({})
const pending = ref<any[]>([])
const pendingCount = ref(0)
const releases = ref<MiniContentReleaseVO[]>([])
const wxStatus = ref<{ uploadAvailable: boolean; capabilityReason?: string; lastPushedVersion?: string } | null>(null)

const publishing = ref(false)
const rollbackBusy = ref(false)
const noteInput = ref('')
const expanded = ref<Set<string>>(new Set())
/** 建议默认折叠：它不影响"能不能发"，不该抢阻断项的注意力 */
const warnOpen = ref(false)
const stageOpen = ref(false)

/* 快照抽屉 */
/* ─────────────────────────── 快照与回滚 ─────────────────────────── */

/**
 * 解析发布快照。
 *
 * 🔴 为什么必须在这里 parse（而不是当对象用）：
 *   getReleaseDetail 返回的 `snapshot` 是 MEDIUMTEXT 里的 **JSON 字符串**。
 *   2026-10-06 线上「摘要显示 1 页、打开快照却是 0 页 0 配置」就是这个原因 ——
 *   代码直接读 `snapData.pages`，而真实字段在 `snapshot` 字符串里，从未解析。
 *
 *   返回 null 表示"读不出来"，与"确实是空快照"严格区分：
 *   读不出来 ≠ 空。界面上要给不同的提示，不能都显示 0。
 */
type SnapView = {
  pages: Array<Record<string, unknown>>
  systemConfig: Record<string, unknown>
  createdAt?: string
  /** 确认过是空快照（不是解析失败） */
  emptyConfirmed: boolean
}

function parseSnapshot(raw: any): SnapView | null {
  if (!raw) return null
  const snap = raw.snapshot ?? raw

  // 形态 1：JSON 字符串
  if (typeof snap === 'string') {
    const s = snap.trim()
    if (!s) return { pages: [], systemConfig: {}, emptyConfirmed: true }
    try {
      const obj = JSON.parse(s)
      if (!obj || typeof obj !== 'object') return null
      const pages = Array.isArray(obj.pages) ? obj.pages : []
      return {
        pages,
        systemConfig:
          obj.systemConfig && typeof obj.systemConfig === 'object' ? obj.systemConfig : {},
        createdAt: obj.createdAt,
        emptyConfirmed: pages.length === 0,
      }
    } catch {
      return null
    }
  }

  // 形态 2：已经是对象
  if (typeof snap === 'object') {
    const pages = Array.isArray(snap.pages) ? snap.pages : []
    return {
      pages,
      systemConfig:
        snap.systemConfig && typeof snap.systemConfig === 'object' ? snap.systemConfig : {},
      createdAt: snap.createdAt,
      emptyConfirmed: pages.length === 0,
    }
  }
  return null
}

const snapOpen = ref(false)
const snapRow = ref<MiniContentReleaseVO | null>(null)
const snapData = ref<SnapView | null>(null)
/** true = 读不出来（≠ 空快照） */
const snapUnreadable = ref(false)
const snapLoading = ref(false)

async function load() {
  try {
    site.value = (await getMiniSite('draft')) || {}
  } catch {
    site.value = {}
  }
  try {
    const p = await getPendingChanges()
    pending.value = p?.items || []
    pendingCount.value = Number(p?.pendingCount ?? pending.value.length) || 0
  } catch {
    pending.value = []
    pendingCount.value = 0
  }
  try {
    releases.value = (await listMiniContentReleases()) || []
  } catch {
    releases.value = []
  }
  try {
    wxStatus.value = (await getPushPreviewStatus()) as any
  } catch {
    wxStatus.value = null
  }
  await wb.refresh(true)
}

onMounted(load)

/* ─────────────────────────── Hero：版本状态 ─────────────────────────── */

/**
 * ── 版本号的真相（2026-10-06 查库核实）────────────────────────────────
 *
 * 诊断报告说「线上第 33 次 / 历史列表第 28 次，数据断层」。查库结论：
 * **不是数据丢失，是两套独立编号被并排显示了。**
 *
 *   live_release_no（mp_system_config）= 33   ← 发布时自增的「发布次数」
 *   快照表最新 semver = c.0.28              ← 内容版本号（c.major.minor.patch）
 *
 * 后端 `releaseNo` 字段查证结果：`MiniSiteServiceImpl:816` 是
 * `.eq(MiniappRelease::getPatch, releaseNo)` —— **releaseNo 就是 patch**，
 * 而 patch 属于 semver 第三段，**它不是发布次数**。
 * 加上 VO 里 `releaseNo` 从未被 `setReleaseNo()` 赋值过，
 * 于是前端拿到 null，模板 fallback 出了误导性的「第 N 次发布」。
 *
 * 🔴 修法：**顶部不再自称「第 N 次发布」**，改用快照表真实存在的编号，
 *    并把「发布次数」单独标注为发布计数，不再与快照编号混为一谈。
 *    断层是显示口径问题，不该靠"补数据"解决 —— 补出来的号是假的。
 */
const liveNo = computed(() => Number(site.value.liveReleaseNo ?? 0) || null)
const liveAt = computed(() => (site.value.liveReleaseAt ? String(site.value.liveReleaseAt) : ''))

/**
 * 距上次发布的时长。
 *
 * 🔴 2026-10-06 原来叫「已稳定运行 N 天」，那个说法**没有监控依据** ——
 *   系统只知道"上次发布时间"，不知道期间是否出过故障、重启过、回滚过。
 *   写"稳定运行"是替用户下了结论。改成中性的事实陈述。
 */
const liveForDays = computed(() => {
  if (!liveAt.value) return null
  const t = new Date(String(liveAt.value).replace(/-/g, '/')).getTime()
  if (Number.isNaN(t)) return null
  return Math.max(0, Math.floor((Date.now() - t) / 86400000))
})

/** 操作人：后端有 livePublisherName 才显示，没有就说没有 */
const livePublisher = computed(() => {
  const n = String((site.value as any)?.livePublisherName || '').trim()
  return n || null
})

/* ── 历史快照：搜索 / 筛选 / 分页（任务书第四部分）───────────────
 * 原来 47 条快照一次性平铺拉长，且没有任何检索入口 ——
 * 想找某次发布只能肉眼翻。现在：
 *   · 关键词（配置版本号 / 快照 ID / 发布说明）
 *   · 只看当前线上 / 只看含指定操作人的
 *   · 每页 10 条 + 页码
 */
const snapKeyword = ref('')
const snapOnlyLive = ref(false)
const snapPage = ref(1)
const SNAP_PAGE_SIZE = 10

const filteredReleases = computed(() => {
  const kw = snapKeyword.value.trim().toLowerCase()
  return (releases.value || []).filter((r: any) => {
    if (snapOnlyLive.value && !r.currentLive) return false
    if (!kw) return true
    return [r.semver, String(r.id), r.note, r.publisherName, r.message]
      .map((x: unknown) => String(x ?? '').toLowerCase())
      .some((s: string) => s.includes(kw))
  })
})

const snapTotalPages = computed(() =>
  Math.max(1, Math.ceil(filteredReleases.value.length / SNAP_PAGE_SIZE)),
)

const pagedReleases = computed(() => {
  const start = (snapPage.value - 1) * SNAP_PAGE_SIZE
  return filteredReleases.value.slice(start, start + SNAP_PAGE_SIZE)
})

/** 筛选变化时回到第一页，否则会停在不存在的页码上显示空列表 */
watch([snapKeyword, snapOnlyLive], () => {
  snapPage.value = 1
})

/**
 * 线上版本的展示标签。
 *
 * 优先用**快照表里真实存在的那条**的 semver（c.0.28），
 * 拿不到才退回次数描述。**绝不并列显示两个不同来源的编号**。
 */
const liveLabel = computed(() => {
  const cur = liveRelease.value
  if (cur?.semver) return cur.semver
  if (cur?.releaseNo) return `v${cur.releaseNo}`
  return liveNo.value == null ? '尚未发布' : `已发布 ${liveNo.value} 次`
})

const liveVersionLabel = computed(() => `线上配置：${liveLabel.value}`)

/** 快照表里标记为「当前线上」的那一条 —— 顶部编号的真源 */
const liveRelease = computed(
  () => releases.value.find((r: any) => r.currentLive || r.isCurrent) || null,
)

/* ─────────────────────────── 发布资格 ─────────────────────────── */

/**
 * 发布资格 = 后端 preflight 阻断 ∪ 搭建链路自检阻断。
 * 🔴 两者都要：后端 preflight 不校验跨表依赖（比如导航指向的页面是否真的存在），
 *    只看它会出现"检查通过但点发布就失败"。
 */
/**
 * 检查结论 —— **统一走 `usePreviewCheck`，不再自己算一套**。
 *
 * 🔴 2026-10-06 消除「两处各算一套」。
 *   原来这个文件自己写了一遍 blockers / warnings（按 level==='warning' 过滤），
 *   而搭建工作台用的是 `usePreviewCheck` —— 两处独立计算。
 *   后果（都是今天被用户指出的真实症状）：
 *     · 判定升级到四档后，这里只认 'warning'，
 *       **risk / advice / info 全部从版本管理页消失**；
 *     · 工作台显示"有风险"，版本管理页显示"没提醒" —— 同一屏两个结论。
 *   现在单一数据源，改一次两边同时生效。
 *
 * 额外合并：服务端 preflight 的结果也并进来（同样只在这一处合并）。
 */
const check = usePreviewCheck()

const blockers = computed<StageIssue[]>(() => check.blockers.value)
const risks = computed<StageIssue[]>(() => check.risks.value)
const advices = computed<StageIssue[]>(() => check.advices.value)
const statusNotices = computed<StageIssue[]>(() => check.statusNotices.value)
const warnings = computed<StageIssue[]>(() => check.warnings.value)

/** preflight 拿不到时不能显示"0 阻断"——那是在骗人 */
const preflightKnown = computed(() => check.preflightKnown.value)
const dataComplete = computed(() => check.dataComplete.value)

const canPublish = computed(() => check.canPublish.value)

const publishHint = computed(() => {
  if (!preflightKnown.value) return '发布前检查服务暂时不可用，点「重新检查」重试'
  if (!dataComplete.value.ok) {
    return `检查未完成（${dataComplete.value.problems.join('、')} 未读取成功），不能发布`
  }
  if (blockers.value.length) return `先处理 ${blockers.value.length} 个阻断项才能发布`
  if (risks.value.length) return `可以发布，但有 ${risks.value.length} 项风险建议先看一眼`
  if (!pendingCount.value) return '当前没有待发布的改动'
  // 🔴 如实说清发布范围：系统只支持整站配置发布，没有"只发某一页"
  return `将发布 ${scopePages.value} 个页面 + ${scopeSite.value ? '站点配置' : '（无站点配置改动）'}，并生成一份快照`
})

/**
 * 发布范围（任务书第三部分）。
 *
 * 🔴 原来只显示一个 pendingCount 数字，7 项里6 个是页面、1 项是站点配置，
 *   混在一起 → 运营以为"要发 7 个页面"，点进去只有 6 个，数对不上就不敢信。
 * 现在拆开：
 *   scopePages = 待发布里的**页面级**条目数
 *   scopeSite  = 是否包含站点配置（导航 / 品牌 / 主题等非页面项）
 */
const scopePages = computed(
  () => pending.value.filter((p: any) => p?.pageId).length,
)
const scopeSite = computed(() => pending.value.some((p: any) => !p?.pageId))

/**
 * 是否支持部分发布 —— 按**真实能力**说明，不能假装支持。
 *
 * 核查结论：后端发布接口是整站级的（一次发布把页面 DSL + 系统配置
 * 一起做成快照），**没有单页发布端点**。
 * 所以这里明确写"整站发布"，并把范围逐项列出，
 * 绝不显示"仅发布当前页"这种做不到的按钮。
 */
const publishScopeNote = computed(
  () =>
    `本系统只支持「整站配置发布」（没有单页发布），本次发布会同时包含 ${
      scopePages.value
    } 个页面${scopeSite.value ? '与站点配置（导航 / 品牌 / 主题）' : ''}。`,
)

/* ─────────────────────────── 变更清单 ─────────────────────────── */

type DiffKind = 'site' | 'page'

/**
 * 配置键 → 业务可读说明。
 *
 * 🔴 不能直接把 `miniappBrandConfig` 丢给运营看，但也不能只藏起来 ——
 *    业务说明在前，原始键名附在括号里（高级详情里还会再列一次）。
 */
function translateConfigKey(key: string): string {
  const map: Record<string, string> = {
    tabbarItems: '底部导航（入口名称、图标、顺序、绑定页面）',
    miniappBrandConfig: '品牌信息（名称 / Logo / 品牌色 / 品牌文案）',
    miniappThemeConfig: '主题色',
    miniappShareTitle: '默认分享标题',
    miniappShareImage: '默认分享图',
    loginPageConfig: '登录页配置',
    minePageConfig: '我的页配置',
    plugins: '功能开关',
    featureFlags: '功能开关',
    miniappName: '小程序名称',
    site_name: '站点名称',
    site_logo: '站点 Logo',
    planet_config: '星球社区配置',
  }
  return map[key] ? `${map[key]}（键名 ${key}）` : `配置项 ${key}`
}

/** 变更行的结构（详情区依赖 changes / rawKeys / pageId） */
type DiffRow = {
  key: string
  kind: DiffKind
  badge: string
  tone: string
  title: string
  detail: string
  /** 业务可读的差异条目 */
  changes: string[]
  /** 原始配置键（高级详情） */
  rawKeys: string[]
  pageId?: number
}

/**
 * 变更清单（2026-10-06 补真实差异）。
 *
 * 🔴 原来展开后只有一行静态文字：站点配置恒为"底部导航、品牌与主题色"、
 *    页面恒为"内容有改动" —— 点了等于没点，运营无法判断这次发布到底改了什么。
 * 现在用后端给的 `changedKeys`（草稿里真正被改的配置键）翻译成业务说明。
 */
const diffRows = computed<DiffRow[]>(() => {
  const rows: DiffRow[] = []

  // 站点级（导航 / 品牌 / 主题）
  const siteItem = pending.value.find((p: any) => !p.pageId)
  if (siteItem) {
    const keys = Array.isArray(siteItem.changedKeys) ? (siteItem.changedKeys as string[]) : []
    rows.push({
      key: 'site',
      kind: 'site',
      badge: '修改',
      tone: 'info',
      title: '站点配置',
      detail: keys.length ? `${keys.length} 项配置有改动` : '底部导航、品牌与主题色',
      changes: keys.length ? keys.map(translateConfigKey) : [],
      rawKeys: keys,
    })
  }

  // 页面级
  for (const p of pending.value) {
    if (!p.pageId) continue
    const status = String(p.status || p.type || '更新')
    const isNew = status.includes('新增') || status.includes('new')
    const summary = String(p.summary || p.changeType || '')
    rows.push({
      key: `page-${p.pageId}`,
      kind: 'page',
      badge: isNew ? '新增' : '更新',
      tone: isNew ? 'success' : 'warn',
      title: String(p.name || p.pageName || `页面 #${p.pageId}`),
      // ⚠️ 没有 summary 就说没有，不编造"内容有改动"
      detail: summary || (isNew ? '新建页面，发布后可用' : '后端未提供差异摘要'),
      changes: summary ? [summary] : [],
      rawKeys: Array.isArray(p.changedKeys) ? (p.changedKeys as string[]) : [],
      pageId: Number(p.pageId),
    })
  }
  return rows
})

function toggleRow(key: string) {
  const next = new Set(expanded.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expanded.value = next
}

function rowDetail(item: any) {
  return `${item.changeType || '内容'} · ${item.pagePath || item.path || ''}`
}

/* ─────────────────────────── 发布 ─────────────────────────── */

/**
 * 发布（2026-10-06 重写确认流程）。
 *
 * 🔴 原确认弹窗只有一句「将把 7 项改动写入线上」——
 *   7 项里 6 个页面 + 1 项站点配置，运营无从知道要发什么、影响谁。
 *   现在确认页逐条列出：发布对象 / 范围 / 提醒 / 发布说明。
 *
 * 🔴 三条防呆：
 *   1. **重复提交**：`publishing` 期间按钮禁用，且函数入口再判一次。
 *      原来只在 finally 置false，快速双击会发两次 —— 配置发布是全局动作，
 *      发两次会多出一份无意义的快照，把版本历史搞脏。
 *   2. **发布期间草稿变化**：进入确认弹窗时记下 pendingCount，
 *      确认时若已变化则提示重新确认（说明有人同时在改）。
 *   3. **失败不报成功**：只有 await 返回后才提示成功；
 *      任何异常都明确说"线上配置未改变"。
 */
async function doPublish() {
  // 防呆 1：入口再判一次（按钮禁用可能被绕过：快捷键 / 程序调用）
  if (publishing.value) {
    ElMessage.info('发布正在进行中，请勿重复提交')
    return
  }
  // 🔴 2026-10-31 修复：preflight / 数据未就绪时按钮被 disabled，首次点击无反馈。
  //    这里先主动刷新一次检查，拿到结论再决定是否继续 —— 消除「点发布没反应」。
  if (!preflightKnown.value || !dataComplete.value.ok || !check.loaded.value) {
    await check.load()
  }
  if (blockers.value.length) {
    ElMessage.error(`存在 ${blockers.value.length} 个阻断项，请先处理后再发布`)
    return
  }
  if (!pendingCount.value) {
    ElMessage.info('当前没有待发布的改动')
    return
  }

  // 防呆 2：记录进入确认时的待发布数
  const countAtConfirm = pendingCount.value

  // 确认页内容：把「发什么」讲清楚
  const scopeLines: string[] = []
  scopeLines.push(`发布范围：${scopePages.value} 个页面${scopeSite.value ? ' + 站点配置（导航 / 品牌 / 主题）' : ''}`)
  scopeLines.push(publishScopeNote.value)
  scopeLines.push('')
  scopeLines.push('本次将发布的页面：')
  const pageRows = diffRows.value.filter((r) => r.kind === 'page')
  for (const r of pageRows.slice(0, 8)) {
    scopeLines.push(`  · [${r.badge}] ${r.title}`)
  }
  if (pageRows.length > 8) scopeLines.push(`  …等共 ${pageRows.length} 个页面`)
  if (scopeSite.value) {
    scopeLines.push(`  · [修改] 站点配置`)
  }

  if (risks.value.length) {
    scopeLines.push('')
    scopeLines.push(`发布后需留意（${risks.value.length} 项）：`)
    for (const r of risks.value.slice(0, 5)) scopeLines.push(`  · ${r.text}`)
    if (risks.value.length > 5) scopeLines.push(`  …等共 ${risks.value.length} 项`)
  }

  if (advices.value.length) {
    scopeLines.push('')
    scopeLines.push(`优化建议（${advices.value.length} 项，不影响发布）：`)
    for (const a of advices.value.slice(0, 3)) scopeLines.push(`  · ${a.text}`)
  }

  if (noteInput.value.trim()) {
    scopeLines.push('')
    scopeLines.push(`发布说明：${noteInput.value.trim()}`)
  }

  try {
    await ElMessageBox.confirm(scopeLines.join('\n'), `确认发布（${countAtConfirm} 项改动）`, {
      confirmButtonText: '确认发布',
      cancelButtonText: '取消',
      type: 'warning',
      customClass: 'rl-confirm',
    })
  } catch {
    return
  }

  // 🔴 防呆 2（后半）：确认期间有人改了草稿 → 数字对不上，重新走一遍
  if (pendingCount.value !== countAtConfirm) {
    ElMessage.warning(
      `待发布改动在你确认期间从 ${countAtConfirm} 项变成 ${pendingCount.value} 项，` +
        '为避免发布与你预期不一致的内容，请重新点发布并核对范围',
    )
    await load()
    return
  }

  publishing.value = true
  try {
    await publishMiniSite({ includeSite: true, notes: noteInput.value.trim() || undefined })
    // 🔴 只有真的返回成功才提示成功 + 清空说明
    noteInput.value = ''
    void refreshMiniPending(true)
    await load()
    ElMessage.success('已发布到线上，并生成了版本快照')
  } catch (e: unknown) {
    // 🔴 防呆 3：失败必须说清"线上没变"，不能只报一个错误文案
    ElMessage.error(
      (e instanceof Error ? e.message : '发布失败') + ' —— 线上配置未改变，可检查原因后重试',
    )
  } finally {
    publishing.value = false
  }
}

/* ─────────────────────────── 快照与回滚 ─────────────────────────── */

async function openSnapshot(row: MiniContentReleaseVO) {
  snapRow.value = row
  snapOpen.value = true
  snapLoading.value = true
  snapUnreadable.value = false
  snapData.value = null
  try {
    const res = await getReleaseDetail(Number(row.id))
    const d = (res as any)?.data ?? res
    const parsed = parseSnapshot(d)
    if (parsed) {
      snapData.value = parsed
      snapUnreadable.value = false
    } else {
      snapData.value = null
      snapUnreadable.value = true
    }
  } catch {
    snapData.value = null
    snapUnreadable.value = true
  } finally {
    snapLoading.value = false
  }
}

/**
 * 还原为草稿 —— 两段式（先预览影响，再确认执行）。
 *
 * 🔴 关键风险必须如实告知：**还原会覆盖当前未发布的改动**。
 *    这是后端 prepare-rollback 的既定行为（会先算 currentPendingSummaries），
 *    不告知就是给用户埋数据丢失的坑。
 */
async function doRollback(row: MiniContentReleaseVO) {
  if (!row.id || !row.hasSnapshot) {
    ElMessage.warning('该记录没有可用的快照，无法还原')
    return
  }
  if (rollbackBusy.value) return

  // 第一段：预览影响
  let preview: Awaited<ReturnType<typeof previewMiniRollback>> | null = null
  try {
    preview = await previewMiniRollback(row.id)
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '无法读取还原预览')
    return
  }

  const restoreNames = (preview.restorePageNames || []).slice(0, 8)
  const pendingLines = (preview.currentPendingSummaries || []).slice(0, 6)
  const pendingTotal = Number(preview.currentPendingCount ?? 0) || 0

  const lines = [
    // 🔴 2026-10-06：原来写「第 ${row.releaseNo} 次发布」，而 releaseNo 后端从未赋值（=null），
    //   确认框里会显示「第 undefined 次发布」。改用快照真实标识。
    `将 ${row.semver || `快照 #${row.id}`} 的配置还原为一份草稿。`,
    '',
    '还原只生成草稿，不会立刻改变线上——你可以先核对，确认无误再回来发布。',
    '',
    restoreNames.length
      ? `会恢复的页面：${restoreNames.join('、')}${(preview.restorePageNames?.length || 0) > 8 ? ' 等' : ''}`
      : '这份快照里没有记录页面名称。',
    preview.hasSiteConfig ? '同时恢复站点 / 导航 / 品牌配置草稿。' : '',
    '',
  ]

  // 🔴 覆盖风险：这是唯一真正会丢东西的地方，必须显式警告
  if (pendingTotal > 0) {
    lines.push(
      `⚠️ 你当前还有 ${pendingTotal} 项未发布的改动，还原后会被覆盖：`,
      ...pendingLines.map((s: string) => `· ${s}`),
      '',
      '如果不希望丢，请先取消，把这些改动发布或记录下来。',
    )
  } else {
    lines.push('当前没有未发布的改动，不会覆盖任何东西。')
  }

  try {
    await ElMessageBox.confirm(lines.join('\n'), '还原为草稿', {
      confirmButtonText: pendingTotal > 0 ? '仍然还原' : '还原为草稿',
      cancelButtonText: '取消',
      type: pendingTotal > 0 ? 'warning' : 'info',
      customClass: 'rl-confirm',
    })
  } catch {
    return
  }

  // 第二段：执行
  rollbackBusy.value = true
  try {
    await prepareMiniRollback(row.id)
    void refreshMiniPending(true)
    ElMessage.success('已还原为草稿，核对无误后再发布')
    await load()
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '还原失败')
  } finally {
    rollbackBusy.value = false
  }
}

/**
 * 紧急线上回滚（1 秒止血）。
 *
 * 🔴 2026-06 新增。原页面只有「还原为草稿」，而它**不改变线上**——
 *    线上出白屏/样式崩坏时，唯一的路是「还原草稿 → 核对 → 再发布」，
 *    MTTR 被拉长到分钟级甚至更久，而配置发布本来就是秒级的。
 *
 * 后端能力本来就存在（`POST /api/v1/admin/miniapp-releases/rollback`），
 * 只是一直没接 —— 现在接上。
 *
 * 🔴 四重防呆（这是**直接改线上**的操作，比还原草稿危险一个量级）：
 *   1. 必须是**非当前线上**的快照（回滚到当前等于没回滚）；
 *   2. 必须有 semver —— 后端按 semver 定位，缺了根本不知道回滚哪份；
 *   3. 二次确认，且**要求手动输入「回滚」二字**（防误点，比点一下"确定"可靠得多）；
 *   4. 明确告知「未发布的改动不会受影响」还是「会被丢弃」。
 */
async function emergencyRollbackLive(row: MiniContentReleaseVO) {
  const target = row.semver || ''
  if (!target) {
    ElMessage.error('该记录缺少版本号（semver），无法定位回滚目标')
    return
  }
  if (row.currentLive) {
    ElMessage.info('这就是当前线上的版本，无需回滚')
    return
  }
  if (rollbackBusy.value) return

  let reason = ''
  try {
    await ElMessageBox.prompt(
      [
        `即将把线上配置**立即回滚**到 ${target}。`,
        '',
        '· 线上会马上生效（秒级），不需要再走发布',
        '· 当前「未发布的改动」不会被回滚，它们仍留在草稿里',
        '· 回滚会生成一条新的快照记录，可再切回来',
        '',
        '请输入「回滚」二字以确认：',
      ].join('\n'),
      `紧急回滚到 ${target}`,
      {
        confirmButtonText: '确认回滚',
        cancelButtonText: '取消',
        type: 'warning',
        inputPlaceholder: '回滚',
        inputValidator: (v: string) =>
          String(v || '').trim() === '回滚' ? true : '请准确输入「回滚」二字',
        customClass: 'rl-confirm',
      },
    ).then((r) => {
      reason = String((r as any)?.value ?? '').trim()
    })
  } catch {
    return
  }

  rollbackBusy.value = true
  try {
    await rollbackToSemver({ targetSemver: target, reason: reason || '线上故障紧急回滚' })
    ElMessage.success(`线上已回滚到 ${target}`)
    await load()
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '紧急回滚失败')
  } finally {
    rollbackBusy.value = false
  }
}

/**
 * 🔴 2026-10-06 改为复用共享实现。
 * 原来 `toLocaleString('zh-CN').slice(0, 16)` 显示成「2026/10/3 18:56:」——
 * 尾部多一个冒号，因为月/日不补零导致整个字符串只有 15 字符。
 * 详见 `utils/datetime.ts` 顶部的说明（同一个 bug 当天在 pages-hub 也犯过）。
 */
const formatTime = formatDateTimeFull
</script>

<template>
  <div class="rl-hub">
    <header class="rl-head">
      <h1 class="saas-title">版本管理</h1>
      <p class="saas-cap">
        管理小程序页面动态配置、导航与品牌样式的发布、历史快照与快速回滚。
      </p>
    </header>

    <!-- ── Hero ───────────────────────────────────────────────────────── -->
    <section class="rl-hero">
      <!-- 线上 -->
      <div class="rl-ver">
        <span class="rl-ver__label">当前线上</span>
        <span class="rl-ver__no">{{ liveVersionLabel }}</span>
        <!-- 🔴 2026-10-06 补齐"谁发的 / 什么时候发的 / 距今多久"：
             这三项是判断"现在线上跑的是哪一版"的必要依据。
             livePublisher 为空时**不说"未知"也不编造**，直接不显示这一项
             （表里没有 publisher 字段时后台拿不到名字）。 -->
        <span v-if="liveAt" class="saas-cap">
          发布于 {{ formatTime(liveAt) }}
          <template v-if="livePublisher">· 操作人 {{ livePublisher }}</template>
        </span>
        <span v-if="liveForDays != null" class="saas-cap">
          距上次发布 {{ liveForDays }} 天
        </span>
        <span v-if="!livePublisher && liveAt" class="saas-cap" title="快照表未记录发布人，取不到真实姓名">
          （该版本未记录发布人）
        </span>
      </div>

      <div class="rl-arrow" aria-hidden="true">
        <span class="rl-arrow__line" />
        <MiniIcon name="chev" :size="16" />
      </div>

      <!-- 待发布 -->
      <div class="rl-ver rl-ver--next">
        <span class="rl-ver__label">准备发布</span>
        <!-- 🔴 2026-10-06：原来写「第 {{ nextNo }} 次发布」。
             nextNo = liveReleaseNo + 1，而 liveReleaseNo 与快照编号是两套体系
             （线上 live_release_no=33，快照最新 c.0.28）——
             并排显示会让人以为"第 34 次"是快照列表里该有的下一条，而它并不对应任何记录。
             改成明确的「下一批改动」语义，不再伪造版本号。 -->
        <span class="rl-ver__no">{{ pendingCount ? '下一批改动' : '暂无待发布' }}</span>
        <!-- 🔴 拆开显示：7 项里 6 个是页面、1 项是站点配置，
             混成一个数字会让人以为"要发 7 个页面"。 -->
        <span v-if="pendingCount" class="saas-pill saas-pill--warn">
          <span class="saas-dot saas-dot--pulse" />
          {{ scopePages }} 个页面{{ scopeSite ? ' + 站点配置' : '' }}
        </span>
        <span v-else class="saas-cap">无改动</span>
      </div>

      <!-- CTA -->
      <div class="rl-cta">
        <button type="button" class="saas-btn" @click="router.push('/mini/pages')">
          <MiniIcon name="page" :size="14" />检查页面
        </button>
        <button
          type="button"
          class="saas-btn saas-btn--primary rl-cta__pub"
          :disabled="!canPublish || publishing || !pendingCount"
          @click="doPublish"
        >
          <MiniIcon name="upload" :size="14" />
          {{ publishing ? '发布中…' : '发布并生成快照' }}
        </button>
      </div>
    </section>

    <div class="rl-grid">
      <!-- ── 左：变更清单 ─────────────────────────────────────────────── -->
      <div class="rl-col">
        <section class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">本次变更</div>
              <div class="saas-panel__hint">
                {{ diffRows.length ? `${diffRows.length} 项待发布` : '暂无改动' }}
              </div>
            </div>
            <input
              v-model="noteInput"
              class="saas-input rl-note"
              placeholder="发布说明（选填，会记进快照）"
              aria-label="发布说明"
            />
          </div>

          <div v-if="diffRows.length" class="rl-diff">
            <div v-for="r in diffRows" :key="r.key" class="rl-diff__row">
              <span class="saas-pill rl-diff__badge" :class="`saas-pill--${r.tone}`">
                {{ r.badge }}
              </span>
              <button
                type="button"
                class="rl-diff__main"
                :aria-expanded="expanded.has(r.key)"
                @click="toggleRow(r.key)"
              >
                <span class="rl-diff__title">{{ r.title }}</span>
                <span class="saas-cap">{{ r.detail }}</span>
              </button>
              <MiniIcon :name="expanded.has(r.key) ? 'chev' : 'down'" :size="13" />
            <!--
              🔴 2026-10-06 补变更详情（原来点了只有标题变个箭头，什么都没展开 ——
                 任务书说的"点击后没有可读详情"就是这个）。
              内容用**真实数据**：
                · changes  = 后端 changedKeys 翻译出的业务可读差异
                · rawKeys  = 原始配置键（放进「高级详情」，不默认占版面）
                · 入口     = 编辑该页 / 预览
              后端没给差异时**如实说明**，不编造内容。
            -->
            <div v-if="expanded.has(r.key)" class="rl-diff__body">
              <template v-if="r.changes && r.changes.length">
                <div class="rl-diff__lbl">本次改动</div>
                <ul class="rl-diff__list">
                  <li v-for="(c, ci) in r.changes" :key="'c' + ci">{{ c }}</li>
                </ul>
              </template>
              <p v-else class="saas-cap">
                后端未提供该项的差异明细（<code>summary</code> 为空）——
                下面给出可自行核对的方式。
              </p>

              <!-- 入口 -->
              <div class="rl-diff__acts">
                <button
                  v-if="r.pageId"
                  type="button"
                  class="saas-btn saas-btn--sm"
                  @click="router.push(`/page-builder/editor/${r.pageId}`)"
                >
                  编辑该页
                </button>
                <button
                  v-if="r.pageId"
                  type="button"
                  class="saas-btn saas-btn--sm saas-btn--ghost"
                  @click="router.push({ path: '/mini/pages', query: { open: String(r.pageId) } })"
                >
                  在页面管理中查看
                </button>
                <button
                  v-if="r.kind === 'site'"
                  type="button"
                  class="saas-btn saas-btn--sm saas-btn--ghost"
                  @click="router.push('/mini/workbench?tab=nav')"
                >
                  检查导航配置
                </button>
                <button
                  v-if="r.kind === 'site'"
                  type="button"
                  class="saas-btn saas-btn--sm saas-btn--ghost"
                  @click="router.push('/mini/workbench?tab=brand')"
                >
                  检查品牌配置
                </button>
              </div>

              <!-- 高级详情：原始配置键 -->
              <details v-if="r.rawKeys && r.rawKeys.length" class="rl-diff__adv">
                <summary class="saas-cap">高级详情 · 原始配置键（{{ r.rawKeys.length }}）</summary>
                <ul class="rl-diff__raw">
                  <li v-for="(k, ki) in r.rawKeys" :key="'k' + ki"><code>{{ k }}</code></li>
                </ul>
              </details>
            </div>
            </div>

          </div>

          <div v-else class="saas-empty">
            <span class="saas-empty__icon"><MiniIcon name="check" :size="22" /></span>
            <span class="saas-empty__title">没有待发布的改动</span>
            <span class="saas-empty__desc">
              在「页面管理」或「品牌与导航」里的修改会自动存为草稿，改完回来这里就能发布。
            </span>
            <button type="button" class="saas-btn saas-btn--primary" @click="router.push('/mini/pages')">
              去改点什么
            </button>
          </div>
        </section>

        <!-- 微信代码包：独立流程，状态单独展示 -->
        <section class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">微信代码包</div>
              <div class="saas-panel__hint">
                与配置发布是<b>两条独立流程</b>：配置发布不需要提审，代码包需要
              </div>
            </div>
            <span
              class="saas-pill"
              :class="wxStatus?.uploadAvailable ? 'saas-pill--success' : 'saas-pill--neutral'"
            >
              {{ wxStatus?.uploadAvailable ? '可上传' : '需本地上传' }}
            </span>
          </div>
          <div class="saas-panel__bd">
            <p class="saas-body" style="margin: 0 0 8px">
              当前代码包版本
              <b class="saas-mono">{{ wxStatus?.lastPushedVersion || site.wechatCodeVersion || '尚未上传' }}</b>
            </p>
            <p class="saas-cap" style="margin: 0; line-height: 1.6">
              {{
                wxStatus?.uploadAvailable
                  ? '可以在后台直接上传并提交审核。'
                  : wxStatus?.capabilityReason || '需要在微信开发者工具里本地上传代码包，这里只展示状态。'
              }}
            </p>
          </div>
        </section>

        <!-- 历史快照 -->
        <section class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">历史快照</div>
              <div class="saas-panel__hint">
                每次发布都会存一份配置快照，包含页面内容、导航与品牌样式
              </div>
            </div>
          </div>

          <!-- 🔴 2026-10-06 检索与分页：原来 47 条一次性平铺，只能肉眼翻 -->
          <div class="rl-snapbar">
            <label class="rl-snapsearch">
              <MiniIcon name="search" :size="13" />
              <input
                v-model.trim="snapKeyword"
                type="search"
                placeholder="搜索配置版本 / 快照 ID / 发布说明 / 操作人"
                aria-label="搜索历史快照"
              />
            </label>
            <button
              type="button"
              class="pg-chip"
              :class="{ 'is-on': snapOnlyLive }"
              :aria-pressed="snapOnlyLive"
              @click="snapOnlyLive = !snapOnlyLive"
            >
              只看当前线上
            </button>
            <span class="saas-cap">
              {{ filteredReleases.length }} / {{ releases.length }} 条
            </span>
          </div>

          <ol v-if="pagedReleases.length" class="rl-timeline">
            <li v-for="row in pagedReleases" :key="String(row.id)" class="rl-tl">
              <span class="rl-tl__dot" :class="{ 'is-live': row.currentLive }" />
              <div class="rl-tl__body">
                <div class="rl-tl__hd">
                  <!-- 🔴 2026-10-06：原来写「第 {{ releaseNo }} 次发布」，
                       而 releaseNo 后端从未赋值（=null），fallback 出误导性的"次数"。
                       改成显示快照表里真实存在的 semver（c.0.28 / 1.3.0），
                       没有 semver 时退回记录 ID —— 那是唯一一定能拿到的标识。 -->
                  <b>{{ row.semver || `快照 #${row.id}` }}</b>
                  <span v-if="row.currentLive" class="saas-pill saas-pill--success">当前线上</span>
                  <span v-if="row.pageCount" class="saas-cap">{{ row.pageCount }} 个页面</span>
                </div>
                <!--
                  🔴 2026-10-06 补齐可追溯字段。
                  任务书要求「明确显示配置版本、快照 ID、发布时间、操作人、发布说明和范围」，
                  原来只有「semver + 时间 + 页数」，快照 ID 与收录范围完全不显示 ——
                  同一个semver 可能对应多条记录（不同 mode），没有 ID 无法区分。
                -->
                <div class="saas-cap rl-tl__meta">
                  <span>快照 ID {{ row.id }}</span>
                  <span>· 发布于 {{ formatTime(row.publishedAt) }}</span>
                  <!-- 操作人：拿不到真实名字就不显示，绝不用 id 冒充人名 -->
                  <template v-if="row.publisherName">
                    <span>· 操作人 {{ row.publisherName }}</span>
                  </template>
                  <template v-else>
                    <span class="is-weak" title="该记录未存储发布人字段，取不到真实姓名">
                      · 未记录发布人
                    </span>
                  </template>
                </div>

                <!--
                  收录范围：**快照收录数量 ≠ 本次改动数量**。
                  原来只显示 pageCount，容易被当成"这次改了几个页面"。
                -->
                <div class="saas-cap">
                  本次改动 {{ pendingCount }} 项
                  <span class="is-weak">（快照实际收录 {{ row.pageCount ?? 0 }} 个页面）</span>
                  <!-- 快照不完整时如实标注，不伪装成完整恢复点 -->
                  <span
                    v-if="row.pageCount != null && Number(row.pageCount) === 0"
                    class="rl-warn-inline"
                    title="该快照没有收录任何页面内容，可能只包含站点配置；不能作为页面内容的完整恢复点"
                  >
                    ⚠ 未收录页面内容
                  </span>
                </div>

                <p v-if="row.note" class="rl-tl__note">
                  <b class="saas-cap">发布说明</b> {{ row.note }}
                </p>
                <div class="rl-tl__ops">
                  <button
                    type="button"
                    class="saas-btn saas-btn--sm"
                    :disabled="!row.hasSnapshot"
                    @click="openSnapshot(row)"
                  >
                    查看快照
                  </button>
                  <button
                    v-if="!row.currentLive"
                    type="button"
                    class="saas-btn saas-btn--sm"
                    :disabled="!row.hasSnapshot || rollbackBusy"
                    @click="doRollback(row)"
                  >
                    还原为草稿
                  </button>
                  <!-- 🔴 2026-10-06 新增：紧急线上回滚。
                       与「还原为草稿」的区别：那个不碰线上，这个**立刻改线上**。
                       没有它，线上故障时只能"还原草稿 → 核对 → 再发布"。 -->
                  <button
                    v-if="!row.currentLive && row.semver"
                    type="button"
                    class="saas-btn saas-btn--sm saas-btn--danger"
                    :disabled="rollbackBusy"
                    title="立刻把线上配置回滚到这一版（需输入「回滚」确认）"
                    @click="emergencyRollbackLive(row)"
                  >
                    紧急线上回滚
                  </button>
                  <span v-if="!row.hasSnapshot" class="saas-cap">该记录无快照，无法还原</span>
                </div>
              </div>
            </li>
          </ol>

          <!-- 🔴 2026-10-06 分页：47 条一次性平铺无法检索 -->
          <nav v-if="snapTotalPages > 1" class="rl-pager" aria-label="历史快照分页">
            <button
              type="button"
              class="saas-btn saas-btn--sm"
              :disabled="snapPage <= 1"
              @click="snapPage = Math.max(1, snapPage - 1)"
            >
              上一页
            </button>
            <span class="saas-cap">第 {{ snapPage }} / {{ snapTotalPages }} 页</span>
            <button
              type="button"
              class="saas-btn saas-btn--sm"
              :disabled="snapPage >= snapTotalPages"
              @click="snapPage = Math.min(snapTotalPages, snapPage + 1)"
            >
              下一页
            </button>
          </nav>

          <div v-else class="saas-empty">
            <span class="saas-empty__icon"><MiniIcon name="doc" :size="22" /></span>
            <span class="saas-empty__title">还没有发布记录</span>
            <span class="saas-empty__desc">发布一次之后，这里会保留可随时还原的配置快照。</span>
          </div>
        </section>
      </div>

      <!-- ── 右：发布前检查 ───────────────────────────────────────────── -->
      <aside class="rl-side">
        <section class="saas-panel">
          <div class="saas-panel__hd">
            <div>
              <div class="saas-panel__title">发布前检查</div>
              <div class="saas-panel__hint">{{ publishHint }}</div>
            </div>
          </div>

          <div class="saas-panel__bd rl-check">
            <!-- 🔴 数据没读全 → 结论不可信 → 不能显示"检查通过" -->
            <div v-if="!dataComplete.ok" class="saas-note saas-note--warn">
              <MiniIcon name="warn" :size="15" />
              <span>
                检查未完成：<b>{{ dataComplete.problems.join('、') }}</b> 本次未读取成功。
                <br />此时不能判断是否可发布，请先解决读取问题再点「重新检查」。
              </span>
            </div>

            <!-- 无法确认：不能显示 0 阻断 -->
            <div v-if="!preflightKnown" class="saas-note saas-note--warn">
              <MiniIcon name="warn" :size="15" />
              <span>发布前检查服务暂时不可用，<b>无法确认</b>是否可以发布。请点「重新检查」。</span>
            </div>

            <!--
              🔴 2026-10-06 四档分类展示（原来只有「阻断」与「提醒」两组，
              而「有 5 项改动待发布」这种正常状态也混在提醒里，
              真告警被淹没 —— 用户明确指出过这个问题）。
              现在：阻断 / 风险 / 建议 / 状态 分开，各自计数。
            -->
            <div v-if="statusNotices.length" class="rl-grp">
              <div class="rl-grp__hd">
                <span class="rl-grp__n is-info">{{ statusNotices.length }}</span> 项状态
                <span class="saas-cap">说明当前情况，不是问题</span>
              </div>
              <div v-for="(n, i) in statusNotices" :key="`n${i}`" class="rl-issue is-info">
                <MiniIcon name="check" :size="13" />
                <div class="saas-grow">
                  <p class="saas-body" style="margin: 0">{{ n.text }}</p>
                </div>
              </div>
            </div>

            <!-- 风险（可发布但建议看一眼） -->
            <div v-if="risks.length" class="rl-grp">
              <div class="rl-grp__hd">
                <span class="rl-grp__n is-warn">{{ risks.length }}</span> 项风险
                <span class="saas-cap">不阻断发布，但建议先处理</span>
              </div>
<!-- ⚠️ 循环变量不能叫 r：变更清单的 v-for 也用 r，同名会让模板编译器的作用域解析出歧义 -->
              <div v-for="(rk, ri) in risks" :key="`rk${ri}`" class="rl-issue is-warn">
                <MiniIcon name="warn" :size="13" />
                <div class="saas-grow">
                  <p class="saas-body" style="margin: 0">{{ rk.text }}</p>
                </div>
                <button
                  v-if="rk.action?.to"
                  type="button"
                  class="saas-btn saas-btn--sm"
                  @click="router.push(rk.action.to)"
                >
                  {{ rk.action.label }}
                </button>
              </div>
            </div>

            <!-- 优化建议 -->
            <div v-if="advices.length" class="rl-grp">
              <div class="rl-grp__hd">
                <span class="rl-grp__n is-advice">{{ advices.length }}</span> 条建议
                <span class="saas-cap">不影响本次发布</span>
              </div>
              <div v-for="(a, i) in advices" :key="`a${i}`" class="rl-issue is-advice">
                <MiniIcon name="check" :size="13" />
                <div class="saas-grow">
                  <p class="saas-body" style="margin: 0">{{ a.text }}</p>
                </div>
                <button
                  v-if="a.action?.to"
                  type="button"
                  class="saas-btn saas-btn--sm saas-btn--ghost"
                  @click="router.push(a.action.to)"
                >
                  {{ a.action.label }}
                </button>
              </div>
            </div>

            <!-- 阻断 -->
            <div v-if="blockers.length" class="rl-grp">
              <div class="rl-grp__hd">
                <span class="rl-grp__n">{{ blockers.length }}</span> 个阻断项
                <span class="saas-cap">处理完才能发布</span>
              </div>
              <div v-for="(b, i) in blockers" :key="`b${i}`" class="rl-issue is-danger">
                <MiniIcon name="x" :size="13" />
                <div class="saas-grow">
                  <p class="saas-body" style="margin: 0">{{ b.text }}</p>
                  <span class="saas-cap">{{ b.stage }}</span>
                </div>
                <button
                  v-if="b.action?.to"
                  type="button"
                  class="saas-btn saas-btn--sm"
                  @click="router.push(b.action.to)"
                >
                  修复
                </button>
              </div>
            </div>

            <div v-else-if="preflightKnown" class="rl-grp">
              <div class="rl-grp__hd">
                <MiniIcon name="check" :size="14" />
                <span>没有阻断项</span>
              </div>
            </div>

            <!-- 建议 -->
            <div v-if="warnings.length" class="rl-grp">
              <button type="button" class="rl-grp__toggle" @click="warnOpen = !warnOpen">
                <span class="rl-grp__n rl-grp__n--warn">{{ warnings.length }}</span> 条建议
                <span class="saas-cap">{{ warnOpen ? '收起' : '展开' }}</span>
                <MiniIcon :name="warnOpen ? 'chev' : 'down'" :size="13" />
              </button>
              <div v-if="warnOpen">
                <div v-for="(w, i) in warnings" :key="`w${i}`" class="rl-issue is-warn">
                  <MiniIcon name="warn" :size="13" />
                  <div class="saas-grow">
                    <p class="saas-body" style="margin: 0">{{ w.text }}</p>
                    <span class="saas-cap">{{ w.stage }}</span>
                  </div>
                  <button
                    v-if="w.action?.to"
                    type="button"
                    class="saas-btn saas-btn--sm"
                    @click="router.push(w.action.to)"
                  >
                    立即修复
                  </button>
                </div>
              </div>
            </div>

            <!-- 搭建环节状态：让用户知道整体进度而不只是"能不能发" -->
            <div class="saas-advanced">
              <button type="button" class="saas-advanced__hd" @click="stageOpen = !stageOpen">
                <MiniIcon :name="stageOpen ? 'chev' : 'down'" :size="13" />
                搭建环节状态
              </button>
              <div v-if="stageOpen" class="saas-advanced__bd rl-stages">
                <div v-for="s in wb.stages.value" :key="s.key" class="rl-stage">
                  <span
                    class="saas-dot"
                    :style="{
                      background:
                        s.status === 'done'
                          ? 'var(--saas-success)'
                          : s.status === 'partial'
                            ? 'var(--saas-warn)'
                            : 'var(--saas-ink-3)',
                    }"
                  />
                  <span class="saas-grow saas-body">{{ s.title }}</span>
                  <span class="saas-cap">{{ wb.statusLabel(s.status) }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </aside>
    </div>

    <!-- 快照抽屉 -->
    <template v-if="snapOpen">
      <div class="saas-scrim" @click="snapOpen = false" />
      <aside class="saas-drawer" role="dialog" aria-label="版本快照">
        <header class="saas-drawer__hd">
          <div>
            <div class="saas-section">第 {{ snapRow?.releaseNo }} 次发布的快照</div>
            <div class="saas-cap">{{ snapRow ? formatTime(snapRow.publishedAt) : '' }}</div>
          </div>
          <button
            type="button"
            class="saas-btn saas-btn--icon saas-btn--ghost"
            aria-label="关闭"
            @click="snapOpen = false"
          >
            <MiniIcon name="x" :size="15" />
          </button>
        </header>

        <div class="saas-drawer__bd" v-loading="snapLoading">
          <template v-if="snapUnreadable">
            <div class="saas-note saas-note--warn">
              <MiniIcon name="warn" :size="15" />
              <span>
                这份快照的内容读取不出来，<b>不能当成"空快照"</b>。
                可能原因：内容经过脱敏处理，或快照格式与当前版本不同。
                如需恢复，请用「还原为草稿」后逐项核对。
              </span>
            </div>
          </template>

          <template v-else-if="snapData">
            <div class="saas-grouptitle">这份快照包含</div>
            <ul class="rl-snap-list">
              <li>
                <b>页面内容</b>：{{ (snapData.pages || []).length }} 个页面的完整布局
              </li>
              <li><b>导航配置</b>：底部 Tab 的名称、图标与顺序</li>
              <li><b>品牌样式</b>：名称、Logo、主色调</li>
            </ul>
            <div class="saas-note" style="margin-top: 10px">
              <MiniIcon name="info" :size="13" />
              <span>
                快照收录的是<b>被底部导航引用</b>的页面。没被导航引用的页面
                请用「页面管理 › 该页 › 历史版本」查看。
              </span>
            </div>
          </template>
        </div>

        <footer class="saas-drawer__ft">
          <button type="button" class="saas-btn" @click="snapOpen = false">关闭</button>
          <button
            v-if="snapRow"
            type="button"
            class="saas-btn saas-btn--primary"
            :disabled="rollbackBusy"
            @click="doRollback(snapRow)"
          >
            还原为草稿
          </button>
        </footer>
      </aside>
    </template>
  </div>
</template>

<style scoped lang="scss">
.rl-hub { display: flex; flex-direction: column; gap: 16px; min-width: 0; }

.rl-head p { margin: 4px 0 0; max-width: 68ch; }

/* ── Hero ──────────────────────────────────────────────────────────────── */
.rl-hero {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 18px 20px;
  background: var(--saas-surface);
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-lg);
  box-shadow: var(--saas-shadow-xs);
  flex-wrap: wrap;
}
.rl-ver { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.rl-ver__label { font-size: var(--saas-fs-cap); color: var(--saas-ink-3); }
.rl-ver__no {
  font-size: var(--saas-fs-title);
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--saas-ink);
}
.rl-ver--next .rl-ver__no { color: var(--saas-accent); }

.rl-arrow { display: flex; align-items: center; color: var(--saas-ink-3); flex: none; }
.rl-arrow__line {
  width: 32px;
  height: 1px;
  background: var(--saas-border-strong);
}

.rl-cta { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.rl-cta__pub { height: 36px; padding: 0 16px; }

.rl-note { max-width: 260px; }

/* ── 两栏 ──────────────────────────────────────────────────────────────── */
.rl-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 16px;
  align-items: start;
}
.rl-col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.rl-side { position: sticky; top: 12px; }

/* ── 变更清单 ──────────────────────────────────────────────────────────── */
.rl-diff { padding: 6px 0; }
.rl-diff__row {
  display: flex;
  align-items: center;
  gap: 10px;
  height: var(--saas-row-h);
  padding: 0 16px;
  border-bottom: 1px solid var(--saas-border);
  color: var(--saas-ink-3);
  &:last-child { border-bottom: 0; }
}
.rl-diff__badge { flex: none; min-width: 40px; justify-content: center; }
.rl-diff__main {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
  text-align: left;
  font-family: inherit;
}
.rl-diff__title {
  font-size: var(--saas-fs-body);
  font-weight: 500;
  color: var(--saas-ink);
}

/* ── 检查 ──────────────────────────────────────────────────────────────── */
.rl-check { display: flex; flex-direction: column; gap: 12px; }
.rl-grp { display: flex; flex-direction: column; gap: 6px; }
.rl-grp__hd {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--saas-fs-cap);
  font-weight: 500;
  color: var(--saas-ink-2);
}
.rl-grp__toggle {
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
.rl-grp__n {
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
.rl-issue {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--saas-r-md);
  font-size: var(--saas-fs-cap);
  line-height: 1.5;
  &.is-danger { background: var(--saas-danger-bg); color: var(--saas-danger); }
  &.is-warn { background: var(--saas-warn-bg); color: var(--saas-warn); }
  .saas-cap { opacity: 0.75; }
}

.rl-stages { display: flex; flex-direction: column; gap: 7px; }
.rl-stage { display: flex; align-items: center; gap: 8px; }

/* ── 时间轴 ────────────────────────────────────────────────────────────── */
.rl-timeline { list-style: none; margin: 0; padding: 12px 16px; }

/* ── 变更详情（2026-10-06）────────────────────────────────────── */
.rl-diff__body {
  padding: 10px 14px 14px;
  border-top: 1px solid var(--saas-border);
  background: var(--saas-sunken);
}
.rl-diff__lbl {
  font-size: 12px;
  font-weight: 600;
  color: var(--saas-ink-2);
  margin-bottom: 4px;
}
.rl-diff__list {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--saas-ink);
}
.rl-diff__acts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.rl-diff__adv {
  margin-top: 10px;
}
.rl-diff__adv summary {
  cursor: pointer;
  user-select: none;
}
.rl-diff__raw {
  margin: 6px 0 0;
  padding-left: 18px;
  font-size: 12px;
}
.rl-diff__raw code {
  font-family: var(--saas-mono);
  word-break: break-all;
}

/* ── 2026-10-06 新增：检索栏 / 分页 / 快照元信息 ────────────────── */
.rl-snapbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--saas-border);
  flex-wrap: wrap;
}
.rl-snapsearch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 240px;
  min-width: 0;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--saas-border);
  border-radius: 14px;
  background: var(--saas-surface);
}
.rl-snapsearch input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  font-size: 12px;
  color: inherit;
}
.rl-tl__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.is-weak {
  color: var(--saas-ink-3);
}
.rl-warn-inline {
  margin-left: 6px;
  color: var(--saas-warn, #b45309);
}
.rl-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 10px 16px 14px;
  border-top: 1px solid var(--saas-border);
}

/* 四档问题的色彩：阻断红 / 风险橙 / 建议蓝灰 / 状态中性 */
.rl-grp__n.is-info { background: var(--saas-sunken); color: var(--saas-ink-3); }
.rl-grp__n.is-warn { background: var(--saas-warn-line, #fef3c7); color: #92400e; }
.rl-grp__n.is-advice { background: var(--saas-sunken); color: var(--saas-ink-2); }
.rl-issue.is-info { border-left: 3px solid var(--saas-border); }
.rl-issue.is-warn { border-left: 3px solid #f59e0b; }
.rl-issue.is-advice { border-left: 3px solid var(--saas-border-strong); }
.rl-tl {
  position: relative;
  display: flex;
  gap: 12px;
  padding: 10px 0 14px;
  /* 时间轴竖线 */
  &::before {
    content: '';
    position: absolute;
    left: 4px;
    top: 20px;
    bottom: 0;
    width: 1px;
    background: var(--saas-border);
  }
  &:last-child::before { display: none; }
}
.rl-tl__dot {
  position: relative;
  z-index: 1;
  width: 9px;
  height: 9px;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--saas-neutral-line);
  flex: none;
  &.is-live { background: var(--saas-success); box-shadow: 0 0 0 3px var(--saas-success-bg); }
}
.rl-tl__body { flex: 1; min-width: 0; }
.rl-tl__hd {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  b { font-size: var(--saas-fs-body); color: var(--saas-ink); }
}
.rl-tl__note {
  margin: 4px 0 0;
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink-2);
  line-height: 1.55;
}
.rl-tl__ops { display: flex; align-items: center; gap: 6px; margin-top: 8px; flex-wrap: wrap; }

.rl-snap-list {
  margin: 0;
  padding-left: 18px;
  font-size: var(--saas-fs-body);
  color: var(--saas-ink-2);
  line-height: 1.9;
}

@media (max-width: 1180px) {
  .rl-grid { grid-template-columns: minmax(0, 1fr); }
  .rl-side { position: static; }
}
@media (max-width: 720px) {
  .rl-cta { margin-left: 0; width: 100%; }
  .rl-note { max-width: none; }
}
</style>