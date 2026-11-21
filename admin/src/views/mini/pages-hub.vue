<script setup lang="ts">
/**
 * ============================================================================
 * 页面管理（Master-Detail 工作台）
 * ============================================================================
 *
 * 整合了原「页面列表」+「页面配置」+「模板库」+「我的页」+「登录页」五个入口。
 * 收敛 rationale：
 *   这五件事操作的是**同一个对象**（一个小程序页面），
 *   拆成 5 个菜单项导致用户要来回跳、且"改标题"和"装修"看起来像两件事。
 *   现在：列表点行 → 右侧抽屉原地改元数据；点「装修」→ 进画布。
 *
 * 数据读取统一走 usePageCatalog（见该文件顶部注释：2026-10-06 的
 * size>100 事故就是绕过它直接 getPageList 造成的）。
 *
 * 🔴 三条不妥协的约束（来自 2026-10-06 事故复盘）：
 *   1. 读取失败与「没有页面」严格区分 —— 不显示 "共 0 个"；
 *   2. 上线/下线是**立即生效**的独立接口，不进草稿 —— 文案必须说清；
 *   3. 页面状态口径与发布中心完全一致（复用 resolvePageStatus）。
 */
import { formatDateTimeShort } from '@/utils/datetime'
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import DevicePreview from '@/components/mini/DevicePreview.vue'
import { loadAllPages, pageKey } from '@/composables/usePageCatalog'
import { getMiniSite, type MiniSiteVO } from '@/api/miniSite'
import { refreshMiniPending } from '@/composables/useMiniPending'
import { updatePage, publishPage, unpublishPage, duplicatePage, createPage, deletePage } from '@/api/page'
import {
  resolvePageStatus,
  pageDirtyBasis,
  inferPageGroup,
  resolveGroupLabel,
  ALL_STANDARD_GROUPS,
  PAGE_GROUP_LABELS,
  type MiniPageStatus,
} from '@/utils/pageStatus'
import type { PageRecord } from '@/types/page'

defineOptions({ name: 'MiniPagesHub' })

const router = useRouter()

/* ─────────────────────────── 状态 ─────────────────────────── */

/**
 * 主视图分类（2026-10-06 重整）。
 *
 * 🔴 原来 5 个 Tab 混了三种不同维度：
 *   · 页面类型：装修页 / 系统原生页
 *   · 草稿状态：草稿候选
 *   · 创建来源：AI 试验页
 *   结果互相包含（「草稿候选」里也有装修页），计数对不上，
 *   用户也说不清"切到这个 Tab 会看到什么"。
 *
 * 现在按**这个页是什么**分主视图（互斥）：
 *   业务页面 = 库表里的真实装修页（含已上线的，也含已下线/待发布的）
 *   系统页面 = 小程序内置配置页（我的 / 登录，不在库表里）
 *   AI 候选  = AI 生成但**尚未被采用**的临时页
 *   已归档  = 显式归档的页面
 * 「全部」保留为辅助视图（= 表格实际行数，与计数永远相等）。
 *
 * ⚠️ 「AI 来源」≠「AI 候选」：被采用并正式发布的 AI 页，
 *    属于业务页面，不会出现在 AI 候选里。创建来源用「创建来源」筛选看。
 */
type ScopeKey = 'all' | 'decorate' | 'system' | 'ai' | 'archived'
const SCOPE_KEYS: ScopeKey[] = ['all', 'decorate', 'system', 'ai', 'archived']

const loading = ref(true)
const loadError = ref('')
const pages = ref<PageRecord[]>([])
const site = ref<MiniSiteVO>({})
const scope = ref<ScopeKey>('all')
const keyword = ref('')
const searchRef = ref<HTMLInputElement | null>(null)

/** 抽屉 */
const drawerOpen = ref(false)
const editing = ref<PageRecord | null>(null)
const saving = ref(false)
const form = ref({
  name: '',
  shareTitle: '',
  description: '',
  entryExpireAt: '',
  pageGroup: 'decorate',
  online: true,
})
const advancedOpen = ref(false)

/* ─────────────────────── 批量选择（2026-10-06 新增）───────────────────────
 * 为什么加：AI 搭页会在库里堆出大量未发布的临时页（线上已 21 条），
 * 逐条点「···」再确认太慢，清理成本高到没人愿意做→ 垃圾永远留着。
 * 后端只有 `DELETE /pages/{id}` 单条接口、没有批量端点，
 * 所以这里前端循环调用；**必须串行**，并发会打爆连接池且部分失败难追踪。
 */
const selectedIds = ref<Set<string>>(new Set())
const batchBusy = ref(false)

/**
 * 主视图 Tab 定义。
 * 用子标题说明每个分类**到底包含什么** —— 原来只有两个字（"装修页"），
 * 用户点进去才发现里面混了什么。
 */
const SCOPES: { k: ScopeKey; t: string; hint: string }[] = [
  { k: 'decorate', t: '业务页面', hint: '库表里的正式页面 · 含已上线与待发布' },
  { k: 'system', t: '系统页面', hint: '小程序内置页（我的 / 登录）· 不参与版本发布' },
  { k: 'ai', t: 'AI 候选', hint: 'AI 生成、尚未采用的临时页 · 可预览与采用' },
  { k: 'archived', t: '已归档', hint: '显式归档的页面 · 已自动下线' },
]

/** 只有真实页面能被删；系统原生页是合成的，删了会坏导航 */
const selectableRows = computed(() => visibleRows.value.filter((p) => !p.isSystem))
const selectableIdSet = computed(() => new Set(selectableRows.value.map((p) => String(p.id))))

/**
 * 🔴 2026-10-06 三个选择态缺陷的修复基础。
 *
 * 缺陷 1：**计数与实际删除不符**
 *   原来 `batchDelete` 只在 `visibleRows` 里找被选中的，
 *   而 `selectedIds` 是**累积**的 —— 筛选前选过、筛选后看不见的那些
 *   仍留在 Set 里。结果：批量栏显示「已选 7 个」，点删除只删 2 个，
 *   剩下 5 个隐形对象既没删也没提示。用户完全无法解释这个行为。
 *   → 现在 `hiddenSelected` 显式算出来并在批量栏提示，删除只按可见集走。
 *
 * 缺陷 2：**筛选后隐形对象静默留存**
 *   → `pruneSelection()` 在筛选/分类变化时把不可见的选择**明确清掉**。
 *
 * 缺陷 3：全选判定用 size 比较，会在含隐形项时算错
 *   （size 恰好相等 → 误判为全选；或永远不等 → 全选按钮点了没反应）。
 *   → 改为逐项检查。
 */

/** 已选但当前视图里不可见（被筛选/分类隐藏，或已不存在）的数量 */
const hiddenSelected = computed(() => {
  let n = 0
  for (const id of selectedIds.value) if (!selectableIdSet.value.has(id)) n += 1
  return n
})

/** 本次删除实际会作用的对象（只算当前可见且可选的） */
const selectedVisibleRows = computed(() =>
  visibleRows.value.filter((p) => !p.isSystem && selectedIds.value.has(String(p.id))),
)

function isSelected(p: any): boolean {
  return selectedIds.value.has(String(p.id))
}
function toggleSelect(p: any) {
  // 系统原生页不可选：既不进选择集也不静默失败 —— 给出明确原因
  if (p?.isSystem) {
    ElMessage.info('系统页面不可删除，请在「搭建工作台 › 系统功能」调整其行为')
    return
  }
  const id = String(p.id)
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

const allSelected = computed(
  () => selectableRows.value.length > 0 && selectableRows.value.every((p) => isSelected(p)),
)

function selectAllVisible() {
  // 🔴 判定基准是「是否已全选当前可见项」，不是 size 比较。
  if (allSelected.value) {
    clearSelection()
    return
  }
  const next = new Set(selectedIds.value)
  for (const p of selectableRows.value) next.add(String(p.id))
  selectedIds.value = next
}
function clearSelection() {
  selectedIds.value = new Set()
}

/**
 * 切换筛选/分类时清掉不可见的选择。
 *
 * 为什么不「保留」：保留会让「已选 N 个」与实际可操作对象不一致，
 * 而用户无法知道被隐藏的是哪些 —— 那是比"丢失选择"更糟的体验。
 * 直接清空 + 在批量栏提示"已清除 N 项不可见选择"，行为可预期。
 */
function pruneSelection() {
  const gone = hiddenSelected.value
  if (!gone) return
  const next = new Set<string>()
  for (const id of selectedIds.value) if (selectableIdSet.value.has(id)) next.add(id)
  selectedIds.value = next
  ElMessage.info(`已清除 ${gone} 项不可见的选择`)
}

/**
 * 批量删除。
 *
 * 🔴 三重保护，缺一不可：
 *   1. 二次确认，且**默认把页面名列出来**（避免手滑删错一批）；
 *   2. 逐条串行 + 逐条捕获错误 —— 失败的那几条要单独报出来，
 *      不能因为一条失败就中断后面（否则用户不知道到底删了哪些）；
 *   3. 成功才从选择集里移除，失败的留在列表里等用户重试。
 */
async function batchDelete() {
  // 🔴 只按**当前可见且可选**的对象执行 —— 不可见的绝不会被静默删除
  const rows = selectedVisibleRows.value
  if (!rows.length) {
    ElMessage.warning('没有可删除的对象（系统页面不可删除）')
    return
  }
  const skipped = hiddenSelected.value
  const preview = rows.slice(0, 8).map((p) => p.name || p.path)
  const more = rows.length > 8 ? `\n…等共 ${rows.length} 个页面` : ''
  try {
    await ElMessageBox.confirm(
      `将删除以下页面（不可恢复）：\n${preview.join('\n')}${more}` +
        (skipped ? `\n\n另有 ${skipped} 项已选内容在当前视图不可见，本次不会被删除。` : ''),
      `确认删除 ${rows.length} 个页面？`,
      { confirmButtonText: `删除 ${rows.length} 个`, cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }

  batchBusy.value = true
  const failed: string[] = []
  const okIds: string[] = []
  for (const p of rows) {
    try {
      await deletePage(Number(p.id))
      okIds.push(String(p.id))
    } catch (e: unknown) {
      failed.push(`${p.name || p.path}：${e instanceof Error ? e.message : '删除失败'}`)
    }
  }
  batchBusy.value = false

  if (okIds.length) {
    const next = new Set(selectedIds.value)
    for (const id of okIds) next.delete(id)
    selectedIds.value = next
    ElMessage.success(`已删除 ${okIds.length} 个页面`)
  }
  if (failed.length) {
    // 失败的单独报，且**保留在选择集里**，方便用户直接重试
    ElMessageBox.alert(
      `以下 ${failed.length} 个页面删除失败：\n${failed.slice(0, 6).join('\n')}`,
      '部分删除失败',
      { type: 'error' },
    )
  }
  await load()
}

/** 键盘导航 */
const activeIdx = ref(-1)

/* ─────────────────────────── 系统原生页 ─────────────────────────── */

/**
 * 系统原生页 = 由小程序内置模板渲染、不在页面库里的两个页。
 * 🔴 它们不在 mp_page 表中，所以不能用页面列表去查（查不到≠不存在）——
 *    2026-10-06「导航误报首页/内容/星球/商城页面不存在」就是这个成因。
 */
const SYSTEM_PAGES = [
  {
    key: 'mine',
    path: 'pages/mine/mine',
    label: '我的',
    desc: '个人中心：会员卡、我的菜单、设置入口',
    to: '/page-builder/mine',
  },
  {
    key: 'login',
    path: 'pages/login/login',
    label: '登录',
    desc: '登录页：品牌区、登录方式、协议勾选',
    to: '/page-builder/login',
  },
] as const

/* ─────────────────────────── 数据 ─────────────────────────── */

async function load() {
  loading.value = true
  loadError.value = ''
  const cat = await loadAllPages()
  if (cat.status === 'error') {
    // 🔴 不退回空列表：保留错误，让界面显示「读不到」而不是「没有」
    loadError.value = cat.error || '页面列表读取失败'
    pages.value = []
  } else {
    pages.value = cat.pages
  }
  try {
    site.value = (await getMiniSite('draft')) || {}
  } catch {
    // 站点配置读不到不影响页面列表本身，只影响导航引用列
    site.value = {}
  }
  loading.value = false
}

/* ─────────────────────────── 派生 ─────────────────────────── */

const allPages = computed(() => pages.value)

function isSystemPath(p: PageRecord): boolean {
  const path = '/' + String(p?.path || '').replace(/^\//, '')
  return SYSTEM_PAGES.some((s) => s.path === path)
}

/**
 * AI 搭页产生的临时草稿页。
 *
 * 🔴 2026-10-06：这些页由后端 `AiPagePipelineServiceImpl` 每次调用都新建一条
 *   （path 形如 `/pages/custom/ai-xxxxxxxxxx`），线上已堆到 **21 条**，
 *   全部 status=0 / current_version=0，集中在 10-05 16:11~16:18 几分钟内。
 *
 * 为什么要单独识别（而不是当成普通装修页）：
 *   · 它们**不是用户建的页面**，是模型的中间产物；
 *   · 全部未发布（version=0），且名称是后端截断的「针对装修页「X」（当前编辑」；
 *   · 混在「装修页」里会让Tab 计数与表格「类型」列**口径矛盾**
 *     （Tab 说 42=40+2，但表里类型写着「AI 页面」）。
 *
 * 判据用**路径前缀**而不是名称：名称被后端截断过、还可能再变；
 * `ai-` 这段是后端生成的固定前缀，稳定可靠。
 */
/** 该页是否由 AI 生成（依据 path 前缀 —— 后端 AI 管线的固定前缀，不看名字） */
function isAiOrigin(p: PageRecord): boolean {
  return /(^|\/)pages\/custom\/ai-/.test(String(p?.path || ''))
}

/**
 * AI **候选** = AI 生成 **且尚未被采用**。
 *
 * 🔴 2026-10-06 修正口径。原来 `isAiDraftPage` 只看 path 前缀，
 *   于是「已经被采用、正式发布的 AI 页面」也留在 AI 试验页 Tab 里 ——
 *   运营把上线页面当成"AI 垃圾"删掉，就是线上事故。
 *
 * 「已被采用」的判定（三条任一成立即视为已采用）：
 *   1. 有当前发布版本（currentVersion > 0）
 *   2. 状态是已发布 / 已下线（说明走过发布流程）
 *   3. 被底部导航或站点默认入口引用
 * 三条都不成立的才是"候选" —— 可以预览、采用，或清理。
 */
function isAiCandidate(p: any): boolean {
  if (!isAiOrigin(p as PageRecord)) return false
  if (Number(p.currentVersion ?? 0) > 0) return false
  const st = resolvePageStatus(p as PageRecord)
  if (st === 'live' || st === 'pending' || st === 'offline') return false
  if (navRefs(p).length > 0) return false
  const path = String(p?.path || '').replace(/^\/+/, '')
  const home = (site.value as any)?.homePath || (site.value as any)?.defaultPage
  if (home && String(home).replace(/^\/+/, '') === path) return false
  return true
}

/** AI 候选：未采用的AI 页 */
const aiPages = computed(() => decoratePages.value.filter((p) => isAiCandidate(p)))

/**
 * 业务页面 = 用户建的页 + **已被采用的 AI 页**。
 * 🔴 不再无条件扣掉所有 ai- 前缀页 —— 被采用的就是正式页面。
 */
const userDecoratePages = computed(
  () => decoratePages.value.filter((p) => !isAiCandidate(p)),
)

const decoratePages = computed(() =>
  allPages.value.filter((p) => !isSystemPath(p) && resolvePageStatus(p) !== 'archived'),
)
// 注：原来还有一个 draftPages（「草稿候选」Tab 的数据源），
// 2026-10-06 删掉了 —— 草稿/待发布已由「发布状态」筛选承担，
// 混成Tab 维度正是原口径矛盾的来源。留一个用不到的 computed 反而误导后来人。

/** 系统原生页行（合成对象，与真实页面行同构以便统一渲染） */
const systemRows = computed(() =>
  SYSTEM_PAGES.map((s) => {
    const tab = ((site.value.tabBar || []) as any[]).find(
      (t) => '/' + String(t.pagePath || '').replace(/^\//, '') === '/' + s.path,
    )
    return {
      id: `sys-${s.key}`,
      name: s.label,
      path: s.path,
      desc: s.desc,
      isSystem: true,
      navText: tab?.text || '',
      status: 'live' as MiniPageStatus,
      to: s.to,
    }
  }),
)

function matchKeyword(p: any): boolean {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return true
  return `${p.name || ''} ${p.path || ''} ${p.desc || ''}`.toLowerCase().includes(kw)
}

/** 分类 + 搜索（不含三维筛选）—— 也是筛选选项计数的基准 */
const visibleRowsBase = computed<any[]>(() => {
  switch (scope.value) {
    case 'decorate':
      return userDecoratePages.value.filter(matchKeyword)
    case 'archived':
      return archivedPages.value.filter(matchKeyword)
    case 'system':
      return systemRows.value.filter(matchKeyword)
    // 🔴 2026-10-06：AI 页独立成Tab。原来它们混在「装修页」里，
    //   导致 Tab 计数与表格「类型」列口径矛盾。
    case 'ai':
      return aiPages.value.filter(matchKeyword)
    default:
      return [
        ...decoratePages.value.filter(matchKeyword),
        ...systemRows.value.filter(matchKeyword),
      ]
  }
})

/** 最终列表 = 分类 + 搜索 + 三维筛选 */
const visibleRows = computed<any[]>(() =>
  visibleRowsBase.value.filter((p) => matchPubFilter(p) && matchSourceFilter(p) && matchGroupFilter(p)),
)

/* ─────────────────────── 独立筛选（2026-10-06）─────────────────────────
 * 🔴 为什么分类与筛选要分开：
 *   原来 Tab 混着三件事 —— 页面类型（装修/系统）、草稿状态（草稿候选）、
 *   创建来源（AI 页）。结果「草稿候选」和「装修页」互相包含，
 *   计数对不上，用户也说不清"我筛出来的到底是什么"。
 *
 *   现在：Tab = 主视图（业务页面 / 系统页面 / AI 候选 / 全部）
 *   三个筛选 = 正交维度（发布状态 / 创建来源 / 业务分组），
 *   可任意组合，结果数实时显示。
 *
 * 依据全部取自**真实字段**（status/version/archived/pageGroup/path），
 * 绝不按名称含"暖阁""测试""模板"就自动归类 —— 那会把合法页面误伤。
 */

/** 发布状态筛选。key 与 resolvePageStatus 的返回值一致 */
type PubFilterKey = 'all' | 'live' | 'pending' | 'draft' | 'offline'
const PUB_FILTERS: { k: PubFilterKey; t: string }[] = [
  { k: 'all', t: '全部' },
  { k: 'live', t: '已上线' },
  { k: 'pending', t: '有未发布修改' },
  { k: 'draft', t: '未发布' },
  { k: 'offline', t: '已下线' },
]
const pubFilter = ref<PubFilterKey>('all')

/** 创建来源筛选 */
type SourceFilterKey = 'all' | 'blank' | 'template' | 'ai'
const SOURCE_FILTERS: { k: SourceFilterKey; t: string }[] = [
  { k: 'all', t: '全部' },
  { k: 'blank', t: '空白新建' },
  { k: 'template', t: '模板' },
  { k: 'ai', t: 'AI' },
]
const sourceFilter = ref<SourceFilterKey>('all')

/** 业务分组筛选（空串 = 全部分组） */
const groupFilter = ref('')

/**
 * 创建来源判定。
 *
 * 🔴 依据是**结构化事实**，不是名字：
 *   · AI    → path 在 `pages/custom/ai-` 前缀下（后端 AI 管线生成时固定）
 *   · 模板  → 后端 create 时会写 pageGroup='template' 或标记为 fromTemplate
 *   · 空白  → 其余（含手工新建）
 * **不从名称判断** —— 页面随时可重命名，按名字分类必然错。
 */
function pageSource(p: any): SourceFilterKey {
  if (p?.isSystem) return 'blank'
  const path = String(p?.path || '').replace(/^\/+/, '')
  if (path.startsWith('pages/custom/ai-')) return 'ai'
  const src = String(p?.source || p?.createSource || p?.fromSource || '').toLowerCase()
  if (src === 'template' || String(p?.pageGroup || '') === 'template') return 'template'
  return 'blank'
}

/** 发布状态判定（系统页不参与版本发布，归为 draft） */
function pagePubState(p: any): PubFilterKey {
  if (p?.isSystem) return 'draft'
  return resolvePageStatus(p as PageRecord) as PubFilterKey
}

const matchPubFilter = (p: any) => pubFilter.value === 'all' || pagePubState(p) === pubFilter.value
const matchSourceFilter = (p: any) => sourceFilter.value === 'all' || pageSource(p) === sourceFilter.value
const matchGroupFilter = (p: any) => {
  if (!groupFilter.value) return true
  return resolveGroupLabel(inferPageGroup(p)) === groupFilter.value
}

/** 有任一筛选生效（用于「清除条件」按钮的显示与结果数说明） */
const activeFilterCount = computed(
  () => (pubFilter.value !== 'all' ? 1 : 0) + (sourceFilter.value !== 'all' ? 1 : 0) + (groupFilter.value ? 1 : 0),
)

function clearFilters() {
  pubFilter.value = 'all'
  sourceFilter.value = 'all'
  groupFilter.value = ''
  keyword.value = ''
}

/** 各筛选值在**当前分类**下的可选数量（从实际数据生成，不写死） */
const filterOptions = computed(() => {
  const pool = visibleRowsBase.value
  const pubCount: Record<string, number> = { live: 0, pending: 0, draft: 0, offline: 0 }
  const srcCount: Record<string, number> = { blank: 0, template: 0, ai: 0 }
  const grpCount: Record<string, number> = {}
  for (const p of pool) {
    const pub = pagePubState(p)
    if (pub !== 'all') pubCount[pub] = (pubCount[pub] || 0) + 1
    const src = pageSource(p)
    if (src !== 'all') srcCount[src] = (srcCount[src] || 0) + 1
    const g = resolveGroupLabel(inferPageGroup(p))
    grpCount[g] = (grpCount[g] || 0) + 1
  }
  return { pubCount, srcCount, grpCount }
})

/**
 * 已归档页面。
 *
 * 🔴 数据源必须是 allPages，**不能是 decoratePages** ——
 *   decoratePages 里已经写了 `resolvePageStatus(p) !== 'archived'`，
 *   从它里面再筛归档，结果永远是 0（归档 Tab 永远是空的）。
 *   这个 bug 是验证脚本用「有 archived 页但 Tab 显示 0」抓到的。
 */
const archivedPages = computed<any[]>(() =>
  allPages.value.filter(
    (p: any) => !isSystemPath(p) && resolvePageStatus(p as PageRecord) === 'archived',
  ),
)

/** 分组下拉的可选项（从当前分类的实际数据里去重得到） */
const groupOptions = computed(() => {
  const set = new Set<string>()
  for (const p of visibleRowsBase.value) set.add(resolveGroupLabel(inferPageGroup(p)))
  return [...set].sort()
})

// 🔴 筛选/分类/搜索变化后，把「已选但不可见」的对象显式清掉。
//    不这样做就会复现"显示已选 7 个、实际只删 2 个"的静默不一致。
watch([scope, keyword, pubFilter, sourceFilter, groupFilter], () => pruneSelection())

const counts = computed(() => ({
  // ⚠️ all =「业务页面 + 系统页面」= 表格实际行数，
  //    保持 `全部` 与列表永远相等（否则又会是一种新的口径矛盾）。
  all: decoratePages.value.length + systemRows.value.length,
  decorate: userDecoratePages.value.length,
  system: systemRows.value.length,
  ai: aiPages.value.length,
  archived: archivedPages.value.length,
}))

/**
 * 待发布数量的口径拆分（2026-10-06）。
 *
 * 🔴 原来顶部只写「7 项待发布」，但这7 项里**6 个是页面、1 项是站点配置**
 *   （导航/品牌色/功能开关）。混成一个数字会让人以为"改7 个页面"，
 *   点进去发现只有 6 个页面 —— 数对不上就不敢信这个数字了。
 *
 * 现在：
 *   pendingPages   = 页面级待发布数（按列表里的真实状态算，不读站点字段）
 *   pendingSiteChanges = 站点配置级（导航/品牌/功能开关）是否也有未发布改动
 *   展示成「N 个页面 + 站点配置」或「N 个页面」
 *
 * ⚠️ `site.pendingCount` 是**全站配置改动总数**（页面 + 站点），
 *    直接用它当页面数就是口径错误 —— 这是本页一直以来的问题。
 */
const pendingRows = computed(() =>
  decoratePages.value.filter((p) => resolvePageStatus(p) === 'pending'),
)

const pendingPageCount = computed(() => pendingRows.value.length)

/**
 * 站点配置（导航/品牌/开关）是否有未发布改动。
 *
 * 依据：`site.pendingCount` 是全站计数，
 * 若它大于页面级待发布数，差值就是站点配置那一部分。
 * 拿不到站点字段时返回 null → UI 显示「—」而不是谎报 0。
 */
const pendingSiteDelta = computed(() => {
  const total = Number(site.value.pendingCount)
  if (!Number.isFinite(total) || total <= 0) return 0
  return Math.max(0, total - pendingPageCount.value)
})

/** 顶部展示文案：明确区分页面与站点配置 */
const pendingLabel = computed(() => {
  const pages = pendingPageCount.value
  const extra = pendingSiteDelta.value
  if (!pages && !extra) return '没有待发布改动'
  if (pages && extra) return `${pages} 个页面 + 站点配置待发布`
  if (pages) return `${pages} 个页面待发布`
  return '站点配置待发布'
})

/** 旧字段保留但改语义：只用于兼容别处引用，不再当"页面数"用 */
const pendingCount = computed(() => pendingPageCount.value)

/* ─────────────────────────── 展示辅助 ─────────────────────────── */

/**
 * 主状态表达（2026-10-06 重写）。
 *
 * 🔴 原来 pending 的文案是「待同步 · 草稿 v264 / 线上 v111」——
 *   把**版本号**放进主状态里，两个问题：
 *   ① 运营看不懂 v264/v111 是什么，只知道"不一样了"；
 *   ② 状态和"草稿 vs 线上"两件事挤在一个词里，无法分别筛选。
 *
 * 现在按任务书口径分四档主状态 + 版本号进 title/详情：
 *   未发布 · 已上线 · 已上线 · 有未发布修改 · 已下线 · 已归档
 *
 * 「区分线上可用与草稿是否有修改」这一点：
 *   pending（线上已有 + 草稿有改动）才显示「有未发布修改」，
 *   draft（线上从没有过）显示「未发布」—— 两者语义完全不同，
 *   不能都叫"待同步"。
 */
function statusPill(p: any) {
  if (p.isSystem) {
    return { tone: 'neutral', text: '内置配置页', title: `固定路径 ${p.path} · 不参与版本发布` }
  }
  const st = resolvePageStatus(p as PageRecord)
  // 紧跟 resolvePageStatus 读取依据（模块级变量，见 pageStatus.ts 注释）
  const basis = pageDirtyBasis()
  const vh = versionHint(p)
  const hint = vh
    ? `${vh}${basis === 'inferred' ? '（后端未提供改动标记，此处按版本号推断）' : ''}`
    : ''

  switch (st) {
    case 'live':
      return { tone: 'success', text: '已上线', title: hint }
    case 'pending':
      return { tone: 'warn', text: '已上线 · 有未发布修改', title: hint }
    case 'draft':
      return { tone: 'neutral', text: '未发布', title: hint || '从未发布，发布后才对用户可见' }
    case 'offline':
      return { tone: 'offline', text: '已下线', title: hint || '已下线，用户端不可访问' }
    case 'archived':
      return { tone: 'neutral', text: '已归档', title: hint || '已归档，可恢复' }
    default:
      return { tone: 'neutral', text: '未发布', title: hint }
  }
}

/** 草稿版本 vs 线上版本 —— 这两个数天然不同，必须写清含义 */
function versionHint(p: any): string {
  const draft = toInt(p?.latestVersion)
  const live = toInt(p?.currentVersion ?? p?.version)
  if (!draft || !live || draft === live) return ''
  return `草稿 v${draft} / 线上 v${live}`
}

function toInt(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** 创建来源的展示文案（与筛选口径一致） */
function sourceLabel(p: any): string {
  const s = pageSource(p)
  if (s === 'ai') return 'AI 生成'
  if (s === 'template') return '来自模板'
  return ''
}

function groupLabel(p: any): string {
  return resolveGroupLabel(inferPageGroup(p))
}

/**
 * 入口与引用（2026-10-06 重写）。
 *
 * 🔴 原来这一列叫「导航引用」，只查底部导航，显示「—」或直接标"未使用"。
 *   问题是**页面被别的地方引用也一样显示"无"**：
 *     · 被其它页面的跳转配置引用（如首页跳到活动页）
 *     · 被自定义菜单 / 组件里的页面选择器引用
 *   后者我们**没有全量数据**，所以原来那个「—」是"我们没查"而不是"确实没人用"。
 *   按"未使用"去删页面，结果删掉一个正在被引用的入口 —— 线上点不开。
 *
 * 现在分三档表达，**不伪造**：
 *   1. 底部导航引用（真实可查）→ 列出具体入口名
 *   2. 系统内置路径引用（真实可查）→ 标「内置入口」
 *   3. 都没有 → 显示「未发现底部导航引用」，并在 title 里
 *      **明确说明"未检测页面内跳转引用"** —— 宁可说不完整，也不谎称无引用。
 */
function navRefs(p: any): string[] {
  const id = pageKey(p.id)
  const path = String(p?.path || '').replace(/^\/+/, '')
  const refs: string[] = []

  // ① 底部导航（真实数据）
  for (const t of (site.value.tabBar || []) as any[]) {
    if (t.pageId && pageKey(t.pageId) === id) {
      refs.push(`底部导航 · ${String(t.text || '未命名')}`)
    } else if (!t.pageId && String(t.pagePath || '').replace(/^\/+/, '') === path && path) {
      // 导航也可能只存路径不存 id
      refs.push(`底部导航 · ${String(t.text || '未命名')}`)
    }
  }

  // ② 被哪个 tab 当首页/入口（站点配置里的默认入口）
  if (path) {
    const def = (site.value as any)?.homePath || (site.value as any)?.defaultPage
    if (def && String(def).replace(/^\/+/, '') === path) refs.push('站点默认入口')
  }

  return refs
}

/**
 * 引用列的展示模型：状态 + 文案 + 说明。
 * 三种状态分开表达，避免把"没查到"说成"没有"。
 */
function refCell(p: any): { text: string; tone: 'ok' | 'none' | 'partial'; title: string } {
  const refs = navRefs(p)
  if (p?.isSystem) {
    return {
      text: '内置入口',
      tone: 'ok',
      title: '小程序内置页面，由 app.json 注册，不通过底部导航绑定',
    }
  }
  if (refs.length) {
    return { text: refs.join('、'), tone: 'ok', title: refs.join('\n') }
  }
  return {
    text: '未发现底部导航引用',
    tone: 'partial',
    // 🔴 如实说明检测范围：只查了底部导航与站点默认入口，
    //    **没有**扫描页面 DSL 内部的跳转/组件引用。
    title:
      '未在底部导航与站点默认入口中发现这个页面。\n' +
      '注意：本列表尚未检测页面内容内部的跳转引用与组件引用，' +
      '不能据此判断它完全没被使用；删除前建议先确认。',
  }
}

/* ─────────────────────────── 页面预览 ─────────────────────────── */

/**
 * 单页预览（2026-10-06 新增）。
 *
 * 复用 `usePreviewCheck` 里那套 `/h5/miniapp-preview?view=config&source=...&screen=...`
 * URL 构造 —— 与工作台「预览检查」、装修器预览**同一套**，
 * 不在这里另写一份（另写就会出现"这个页面预览是 A、那个是 B"的分裂）。
 *
 * 🔴 两条不能省的规则：
 *  1. **未上线的页面不给「线上预览」** —— 线上根本没有这一版，
 *     硬给就是伪造。用户会以为线上就是这样。
 *  2. 标题必须带上**页面自己的名字**，不能写死"首页预览" ——
 *     否则在「墨太白商城」里打开登录页，标题却显示别的页的名字。
 */
const previewOpen = ref(false)
const previewRow = ref<any>(null)

/** 当前页能不能给线上预览：必须真的有已发布的版本 */
const canPreviewLive = computed(() => {
  const p = previewRow.value
  if (!p || p.isSystem) return false
  return resolvePageStatus(p as PageRecord) === 'live' || resolvePageStatus(p as PageRecord) === 'pending'
})

/**
 * 预览标题：页面名 + 环境说明。
 * 🔴 不含任何硬编码页面名；系统页用它自己的 name（"我的" / "登录"）。
 */
/**
 * 预览标题 = **页面自己的名字** + 环境说明。
 *
 * 🔴 2026-10-06 修「预览标题张冠李戴」：
 *   原来部分预览入口写死了「首页预览」这类字样，
 *   于是打开「登录页」预览，标题却写着别的页的名字 ——
 *   运营据此判断"这个页面没问题"就会出错。
 *   现在标题一律取当前行的 name，不含任何硬编码页面名。
 */
const previewTitle = computed(() => {
  const p = previewRow.value
  if (!p) return '页面预览'
  return p.isSystem ? String(p.name || '系统页面') : String(p.name || '未命名页面')
})

/** 副标题：说明当前环境与可见性，避免"存了草稿就以为线上生效" */
const previewSubtitle = computed(() => {
  const p = previewRow.value
  if (!p) return ''
  if (p.isSystem) return '内置配置页 · 不参与版本发布，显示的是当前草稿配置'
  const st = resolvePageStatus(p as PageRecord)
  if (st === 'live') return '已上线 · 草稿与线上一致'
  if (st === 'pending') return '有未发布修改 · 草稿含改动、线上还是上一版'
  if (st === 'offline') return '已下线 · 用户端不可访问，仅管理员可见'
  if (st === 'archived') return '已归档 · 不参与列表与发布'
  return '未发布 · 发布后才对用户可见'
})

function previewUrl(source: 'draft' | 'live'): string {
  const p = previewRow.value
  const screen = String(p?.path || '').replace(/^\//, '')
  const query: Record<string, string> = { view: 'config', source, embed: '1' }
  if (screen) query.screen = screen
  return router.resolve({ path: '/h5/miniapp-preview', query }).href
}

/** 打开预览。系统页只给草稿态预览（它不参与版本发布，没有"线上版本"概念） */
function openPreview(p: any) {
  previewRow.value = p
  previewOpen.value = true
}

function closePreview() {
  previewOpen.value = false
  previewRow.value = null
}

/**
 * 线上预览 URL：**没有已发布版本时返回空串**。
 *
 * 🔴 不返回空串的话，`DevicePreview` 会把它当有效 URL 塞进 iframe，
 *    渲染出"线上"其实指向草稿 —— 那就是伪造。
 *    返回空串 + `showModeSwitch=false`，切换器根本不出现。
 */
const previewUrlLive = computed(() => (canPreviewLive.value ? previewUrl('live') : ''))

/** iframe key：换页或可用环境变化时强制重建，避免看到上一个页面的画面 */
const previewIframeKey = computed(
  () => 'pgpv-' + String(previewRow.value?.id || 0) + '-' + (canPreviewLive.value ? 'both' : 'draft'),
)

/** 没有线上版本时给出说明，让用户知道去哪发布 */
const previewBlockedHint = computed(() =>
  previewRow.value && !canPreviewLive.value
    ? '这个页面还没有已发布的线上版本 —— 到「版本管理」发布后才能看线上效果'
    : '',
)

const formatTime = formatDateTimeShort

/* ─────────────────────────── 抽屉 ─────────────────────────── */

function openDrawer(p: PageRecord) {
  editing.value = p
  const st = resolvePageStatus(p)
  form.value = {
    name: String(p.name || ''),
    shareTitle: String((p as any).shareTitle || ''),
    description: String((p as any).description || ''),
    entryExpireAt: String((p as any).entryExpireAt || ''),
    pageGroup: String((p as any).pageGroup || inferPageGroup(p as any) || 'decorate'),
    online: st !== 'offline' && st !== 'archived',
  }
  advancedOpen.value = false
  drawerOpen.value = true
}

/** 系统原生页：走它自己的沉浸式编辑面板，不进抽屉 */
function openSystem(row: any) {
  router.push(row.to)
}

async function saveDrawer() {
  if (!editing.value) return
  saving.value = true
  const wasOffline = resolvePageStatus(editing.value) === 'offline'
  try {
    // 1) 元数据 → 草稿（不影响线上）
    await updatePage(editing.value.id, {
      name: form.value.name.trim(),
      shareTitle: form.value.shareTitle.trim(),
      description: form.value.description.trim(),
      pageGroup: form.value.pageGroup,
      ...(form.value.entryExpireAt.trim()
        ? { entryExpireAt: form.value.entryExpireAt.trim() }
        : {}),
    } as any)

    // 2) 上下线 → 独立接口，**立即生效**（必须如实告知用户）
    let onlineChanged = false
    if (wasOffline && form.value.online) {
      await publishPage(editing.value.id)
      onlineChanged = true
    } else if (!wasOffline && !form.value.online) {
      await unpublishPage(editing.value.id)
      onlineChanged = true
    }

    void refreshMiniPending(true)
    await load()
    drawerOpen.value = false

    ElMessage.success(
      onlineChanged
        ? '已保存，上线状态已立即更新'
        : '已保存为草稿 · 到「发版中心」发布后生效',
    )
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '保存失败')
  } finally {
    saving.value = false
  }
}

/* ─────────────────────────── 行操作 ─────────────────────────── */

/**
 * 进入编辑器，并**带上当前视图状态**。
 *
 * 🔴 2026-10-06 修「返回列表丢失查询状态」。
 * 原来直接 `push('/page-builder/editor/:id')`，不带任何上下文：
 * 于是从编辑器点返回（或浏览器后退）时，搜索词没了、分类回到「全部」、
 * 筛选清空、滚动回到顶部。在 40+ 页面里找刚才那一屏只能重筛一遍。
 *
 * 做法：把视图状态序列化进 query。
 *   · 浏览器后退 → Vue Router 自动恢复（本来就在 history 里）
 *   · 编辑器的「返回列表」→ 读 query 回填（见 editor.vue 的 backToList）
 *   · 不依赖 Pinia / sessionStorage → 不同页面之间不串状态
 *
 * ⚠️ 只带**纯值**，不把对象塞进 query（URL 会长到不可读）。
 */
function currentViewQuery(): Record<string, string> {
  const q: Record<string, string> = {}
  if (scope.value !== 'all') q.scope = scope.value
  if (keyword.value.trim()) q.kw = keyword.value.trim()
  if (pubFilter.value !== 'all') q.pub = pubFilter.value
  if (sourceFilter.value !== 'all') q.src = sourceFilter.value
  if (groupFilter.value) q.grp = groupFilter.value
  // 滚动位置记在 sessionStorage（纯数字，不进 URL）
  try {
    sessionStorage.setItem('pg:listScroll', String(window.scrollY || 0))
  } catch {
    /* 隐私模式下可能不可用，忽略 */
  }
  return q
}

function goEditor(p: any) {
  if (p.isSystem) return openSystem(p)
  router.push({ path: `/page-builder/editor/${p.id}`, query: currentViewQuery() })
}

async function copyPath(p: any) {
  const path = '/' + String(p.path || '').replace(/^\//, '')
  try {
    await navigator.clipboard.writeText(path)
    ElMessage.success(`已复制路径 ${path}`)
  } catch {
    // 剪贴板在非 https / 无权限下会失败，给出可手动复制的提示
    ElMessage.info(`页面路径：${path}`)
  }
}

/**
 * 行内「···」菜单。
 *
 * 🔴 2026-10-06 重写：原来这个按钮直接= "复制页面"（一个按钮干一件事，
 *   图标是 `more` 却没有任何菜单），所以"复制/重命名/删除"里
 *   只有复制能通过 UI 走到。
 *   现在改成真正的下拉菜单，且**只用已存在的接口**：
 *   复制 duplicatePage / 删除 deletePage / 上下线 publishPage·unpublishPage
 *   —— 不做任何"看起来能用但没接口"的操作。
 */
const moreMenuFor = ref<string>('')

async function onMore(p: any) {
  moreMenuFor.value = moreMenuFor.value === String(p.id) ? '' : String(p.id)
}

function closeMore() {
  moreMenuFor.value = ''
}

/** 重命名：复用抽屉的保存接口（updatePage），不额外造轮子 */
async function renamePage(p: any) {
  closeMore()
  const current = String(p.name || '')
  let next = current
  try {
    const r = await ElMessageBox.prompt('请输入新的页面名称', '重命名页面', {
      inputValue: current,
      confirmButtonText: '保存',
      cancelButtonText: '取消',
      inputValidator: (v: string) => (String(v || '').trim() ? true : '名称不能为空'),
    })
    next = String(r?.value ?? '').trim()
  } catch {
    return
  }
  if (!next || next === current) return
  try {
    await updatePage(Number(p.id), { name: next } as any)
    ElMessage.success('已重命名')
    await load()
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '重命名失败')
  }
}

/**
 * 归档 / 恢复。
 *
 * 复用 `updatePage({ archived })` —— 后端已支持（archived=1 时
 * 自动把 pageGroup 置为 archived 并把已上线的页面下线），**不需要新端点**。
 *
 * 🔴 归档 ≠ 删除：归档后页面仍在库里、可恢复，只是不参与列表与发布。
 *    所以给两个独立按钮，不把归档藏在删除菜单里当"轻量删除"用。
 */
async function setArchived(p: any, archived: boolean) {
  const name = p.name || p.path
  const refs = navRefs(p)
  try {
    if (archived) {
      await ElMessageBox.confirm(
        `将归档「${name}」：\n` +
          `· 页面仍保留在库里，可以随时恢复\n` +
          `· 已上线的会自动下线，用户端不再可见\n` +
          `· 不再出现在常规列表与待发布范围里` +
          (refs.length ? `\n\n⚠️它当前被引用：${refs.join('、')} —— 归档后这些入口会失效。` : ''),
        '归档页面',
        { confirmButtonText: '归档', cancelButtonText: '取消', type: 'warning' },
      )
    } else {
      await ElMessageBox.confirm(
        `将恢复「${name}」。\n\n` +
          `恢复后它回到业务页面列表，但**仍需重新发布**才对用户可见。`,
        '恢复页面',
        { confirmButtonText: '恢复', cancelButtonText: '取消', type: 'info' },
      )
    }
  } catch {
    return
  }
  try {
    await updatePage(p.id, { archived: archived ? 1 : 0 } as any)
    ElMessage.success(archived ? '已归档' : '已恢复到业务页面（需重新发布才对用户可见）')
    await load()
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : archived ? '归档失败' : '恢复失败')
  }
}

/**
 * 采用AI 候选。
 *
 * 🔴「采用」有两个不同动作，**必须让用户选**，不能默认：
 *   · 作为正式页面：只是把它移出「AI 候选」（改分组为 decorate），
 *     内容不变，之后正常编辑发布。
 *   · 更新来源页面：AI 候选是从某个页面生成的（名字里带「针对装修页xxx」），
 *     用它覆盖来源页会**直接改掉线上内容** —— 必须先展示差异并二次确认。
 *
 * 后端没有"更新来源页面"的专门端点，所以这一项**不做**：
 * 与其做个半成品，不如明确告诉用户缺什么。
 */
async function adoptAiCandidate(p: any) {
  try {
    await ElMessageBox.confirm(
      `将「${p.name || p.path}」转为正式业务页面：\n` +
        `· 从「AI 候选」移到「业务页面」\n` +
        `· 内容保持不变，仍是未发布状态\n` +
        `· 之后可正常编辑，并在「版本管理」发布`,
      '采用这个 AI 页面',
      { confirmButtonText: '采用', cancelButtonText: '取消', type: 'info' },
    )
  } catch {
    return
  }
  try {
    await updatePage(p.id, { pageGroup: 'decorate' } as any)
    ElMessage.success('已转为业务页面，可继续编辑并发布')
    await load()
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '采用失败')
  }
}

/** 单条删除：与批量同一套删除逻辑，单独走一次确认 */
async function deleteOne(p: any) {
  closeMore()
  const name = p.name || p.path
  try {
    await ElMessageBox.confirm(
      `将删除「${name}」。\n该操作不可恢复，只删未发布的页面相对安全。`,
      '删除页面',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    await deletePage(Number(p.id))
    ElMessage.success('已删除')
    await load()
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '删除失败')
  }
}

async function copyPage(p: any) {
  closeMore()
  try {
    await duplicatePage(p.id)
    ElMessage.success('已复制，请为新页面修改名称')
    await load()
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '复制失败')
  }
}

/* ─────────────────────────── 新建 ─────────────────────────── */

/**
 * 原地新建空白页。
 *
 * 为什么不用 `push('/mini/pages?create=blank')`：
 *   那只是给本页加了个自己并不处理的 query，点了什么都不会发生。
 *   这里直接调真实接口创建，成功后刷新列表并打开配置抽屉——
 *   用户建完立刻能填标题，不用再找一次「新建」的入口。
 */
async function createBlank() {
  // 🔴 type 与 path 是后端必填（CreatePageParams），只传 name 会被拒。
  //    type=3 = 自定义装修页；path 必须唯一，用时间戳后缀避免撞名。
  //    口径对齐 pages.vue 的 createBlank，避免两个入口造出不同类型的页。
  const suffix = Date.now().toString(36).slice(-5)
  try {
    const res = await createPage({
      name: `未命名页面-${suffix}`,
      type: 3,
      path: `pages/custom/p-${suffix}`,
    })
    const id = Number((res as any)?.data?.id || 0)
    if (!id) throw new Error('未返回页面 id')
    ElMessage.success('已创建空白页，请补全标题')
    router.push(`/page-builder/editor/${id}`)
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : '创建页面失败')
  }
}

const createOpen = ref(false)
const createKind = ref<'blank' | 'template' | 'ai'>('blank')

function openCreate(kind: 'blank' | 'template' | 'ai') {
  createKind.value = kind
  createOpen.value = true
}

/**
 * 三种新建方式。
 *
 * 🔴 2026-10-06 修正：原来三种都 `router.push('/mini/pages?create=...')` ——
 *    **推回了自己**，而本页根本没有处理 `create` 参数（no-op）。
 *    结果点「从模板开始」什么都不会发生，是最典型的"按钮看着能用其实死的"。
 *    现在各走各的真实入口：
 *      模板 → 模板管理的页面模板 Tab（同一套选择与创建逻辑）
 *      AI   → AI 建页（真实页面）
 *      空白 → 直接在当前列表调 createBlank()，原地创建
 */
function goCreate() {
  createOpen.value = false
  if (createKind.value === 'template') {
    // 只传已实现的 tab 参数：templates.vue 认tab，不认 apply
    router.push({ path: '/mini/templates', query: { tab: 'page' } })
  } else if (createKind.value === 'ai') {
    router.push('/mini/pages/new-ai')
  } else {
    void createBlank()
  }
}

/* ─────────────────────────── 键盘 ─────────────────────────── */

function onKeydown(e: KeyboardEvent) {
  // ⌘K / Ctrl+K 聚焦搜索
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    searchRef.value?.focus()
    searchRef.value?.select()
    return
  }
  // Esc 关闭抽屉
  if (e.key === 'Escape' && drawerOpen.value) {
    drawerOpen.value = false
    return
  }
  // ↑↓ 移动行焦点，Enter 打开
  if (!visibleRows.value.length) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIdx.value = Math.min(activeIdx.value + 1, visibleRows.value.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIdx.value = Math.max(activeIdx.value - 1, 0)
  } else if (e.key === 'Enter') {
    const row = visibleRows.value[activeIdx.value]
    if (!row) return
    e.preventDefault()
    if (row.isSystem) openSystem(row)
    else openDrawer(row)
  }
}

watch(drawerOpen, (v) => {
  if (!v) activeIdx.value = -1
})

onMounted(async () => {
  await load()
  window.addEventListener('keydown', onKeydown)
  await nextTick()
  // 🔴 恢复滚动位置：从编辑器返回列表时应落回原来那一屏，
  //    而不是回到顶部（40+ 页面时等于重新找一遍）。
  //    位置在 goEditor 时写进 sessionStorage，这里异步还原（要等数据渲染完）。
  const restoreY = Number(sessionStorage.getItem('pg:listScroll') || 0)
  if (restoreY > 0) {
    sessionStorage.removeItem('pg:listScroll')
    setTimeout(() => window.scrollTo({ top: restoreY, behavior: 'auto' }), 120)
  }

  // 🔴 2026-10-06 从 query 回填视图状态（浏览器后退 / 编辑器返回时）
  const q = router.currentRoute.value.query
  if (typeof q.scope === 'string' && SCOPE_KEYS.includes(q.scope as ScopeKey)) {
    scope.value = q.scope as ScopeKey
  }
  if (typeof q.kw === 'string') keyword.value = q.kw
  if (typeof q.pub === 'string') pubFilter.value = q.pub as PubFilterKey
  if (typeof q.src === 'string') sourceFilter.value = q.src as SourceFilterKey
  if (typeof q.grp === 'string') groupFilter.value = q.grp

  // 深链 ?open=<id> 直接打开抽屉（从别处跳回来时的上下文延续）
  const openId = String(router.currentRoute.value.query.open || '')
  if (openId) {
    const hit = pages.value.find((p) => pageKey(p.id) === openId)
    if (hit) openDrawer(hit)
  }
})

// 本页在 keep-alive 中：切走时 onUnmounted 不触发，全局键盘监听会残留到订单/客服页
// （方向键+回车被强制跳走）。active 时挂、deactivated 时摘，最终卸载再兜一次。
onActivated(() => window.addEventListener('keydown', onKeydown))
onDeactivated(() => window.removeEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="pg-hub">
    <!-- ── 工具栏 ──────────────────────────────────────────────────────── -->
    <header class="pg-bar">
      <div class="pg-bar__l">
        <h1 class="saas-title">页面管理</h1>
        <span class="saas-cap">
          <template v-if="loadError">数据未加载</template>
          <template v-else>共 {{ counts.all }} 个页面</template>
        </span>
      </div>

      <div class="pg-bar__r">
        <label class="pg-search">
          <MiniIcon name="search" :size="14" />
          <input
            ref="searchRef"
            v-model="keyword"
            type="search"
            placeholder="搜索名称或路径"
            aria-label="搜索页面"
          />
          <kbd class="saas-kbd">⌘K</kbd>
        </label>
        <!--
          待发布徽标：数字与口径必须一致。
          原来写死「N 项待发布」，但那个 N 来自 site.pendingCount（含站点配置），
          与列表里数出来的页面数对不上。现在按页面/站点配置分别表达。
        -->
        <button
          v-if="pendingPageCount > 0 || pendingSiteDelta > 0"
          type="button"
          class="saas-pill saas-pill--warn pg-pending"
          :title="
            pendingSiteDelta > 0
              ? '含页面内容改动与站点配置（导航/品牌/功能开关）改动，到版本管理可查看完整清单'
              : '页面内容有改动，到版本管理发布后生效'
          "
          @click="router.push('/mini/versions')"
        >
          <span class="saas-dot saas-dot--pulse" />{{ pendingLabel }}
        </button>
        <!-- Primary CTA：整个页面只此一个 -->
        <button type="button" class="saas-btn saas-btn--primary" @click="openCreate('blank')">
          <MiniIcon name="plus" :size="14" />新建页面
        </button>
      </div>
    </header>

    <!-- ── 分段筛选 ────────────────────────────────────────────────────── -->
    <nav class="saas-seg pg-seg" role="tablist" aria-label="页面分类">
      <!-- 「全部」：辅助视图，计数恒等于表格实际行数 -->
      <button
        type="button"
        role="tab"
        class="saas-seg__item"
        :aria-selected="scope === 'all'"
        title="所有页面 · 含业务页面与系统页面"
        @click="scope = 'all'"
      >
        全部<span class="saas-seg__n">{{ counts.all }}</span>
      </button>
      <!--
        🔴 2026-10-06 四个主视图，每个都带 title 说明「切进去会看到什么」。
        原来只有"装修页/系统原生页/草稿候选/AI 试验页"四个词，
        且互相包含（「草稿候选」里也有装修页），点进去才发现差别。
      -->
      <button
        v-for="s in SCOPES"
        :key="s.k"
        type="button"
        role="tab"
        class="saas-seg__item"
        :aria-selected="scope === s.k"
        :title="s.hint"
        @click="scope = s.k"
      >
        {{ s.t }}<span class="saas-seg__n">{{ counts[s.k] }}</span>
      </button>
      <span class="saas-spacer" />
      <button
        type="button"
        class="saas-btn saas-btn--ghost saas-btn--sm"
        @click="router.push({ path: '/mini/templates', query: { tab: 'page' } })"
      >
        <MiniIcon name="grid" :size="14" />模板管理
      </button>
    </nav>

    <!-- ── 读取失败：明确告知，绝不显示「共 0 个」 ────────────────────────── -->
    <div v-if="loadError" class="saas-note saas-note--danger pg-err">
      <MiniIcon name="warn" :size="15" />
      <div class="saas-grow">
        <b>页面列表读取失败：{{ loadError }}</b>
        <div>这是接口异常，不是「没有页面」。恢复后请重试，避免据此误判页面缺失。</div>
      </div>
      <button type="button" class="saas-btn saas-btn--sm" @click="load">重试</button>
    </div>

    <!-- ── 骨架屏 ──────────────────────────────────────────────────────── -->
    <div v-else-if="loading" class="saas-panel pg-skel">
      <div v-for="i in 8" :key="i" class="pg-skel__row">
        <div class="saas-skel" style="width: 32%; height: 12px" />
        <div class="saas-skel" style="width: 18%; height: 12px" />
        <div class="saas-skel" style="width: 14%; height: 12px" />
      </div>
    </div>

    <!-- ── 独立筛选工具栏（2026-10-06）──────────────────────────────────
         分类 Tab 回答"这是什么页"，这三项回答"现在这个页处于什么状态"。
         正交可组合，右侧实时显示**实际命中数量**与「清除条件」。 -->
    <div class="pg-filters">
      <div class="pg-filters__grp" role="group" aria-label="发布状态筛选">
        <span class="pg-filters__lbl">发布状态</span>
        <button
          v-for="o in PUB_FILTERS"
          :key="o.k"
          type="button"
          class="pg-chip"
          :class="{ 'is-on': pubFilter === o.k }"
          :aria-pressed="pubFilter === o.k"
          @click="pubFilter = o.k"
        >
          {{ o.t }}
          <span v-if="o.k !== 'all'" class="pg-chip__n">{{ filterOptions.pubCount[o.k] ?? 0 }}</span>
        </button>
      </div>

      <div class="pg-filters__grp" role="group" aria-label="创建来源筛选">
        <span class="pg-filters__lbl">创建来源</span>
        <button
          v-for="o in SOURCE_FILTERS"
          :key="o.k"
          type="button"
          class="pg-chip"
          :class="{ 'is-on': sourceFilter === o.k }"
          :aria-pressed="sourceFilter === o.k"
          @click="sourceFilter = o.k"
        >
          {{ o.t }}
          <span v-if="o.k !== 'all'" class="pg-chip__n">{{ filterOptions.srcCount[o.k] ?? 0 }}</span>
        </button>
      </div>

      <div class="pg-filters__grp" role="group" aria-label="业务分组筛选">
        <span class="pg-filters__lbl">业务分组</span>
        <select v-model="groupFilter" class="saas-select pg-filters__sel" aria-label="按业务分组筛选">
          <option value="">全部分组</option>
          <option v-for="g in groupOptions" :key="g" :value="g">
            {{ g }}（{{ filterOptions.grpCount[g] ?? 0 }}）
          </option>
        </select>
      </div>

      <div class="pg-filters__tail">
        <span class="saas-cap">
          <template v-if="activeFilterCount > 0 || keyword.trim()">
            命中 {{ visibleRows.length }} / {{ visibleRowsBase.length }}
          </template>
          <template v-else>共 {{ visibleRows.length }} 条</template>
        </span>
        <button
          v-if="activeFilterCount > 0 || keyword.trim()"
          type="button"
          class="saas-btn saas-btn--sm saas-btn--ghost"
          title="清空搜索与全部筛选条件"
          @click="clearFilters"
        >
          清除条件
        </button>
      </div>
    </div>

    <!-- ── 批量操作栏（选中 > 0 时才出现）─────────────────────────────── -->
    <div v-if="selectedIds.size > 0" class="pg-batchbar">
      <span class="saas-cap">已选 {{ selectedIds.size }} 个</span>
      <button type="button" class="saas-btn saas-btn--sm" @click="clearSelection()">
        取消选择
      </button>
      <button
        type="button"
        class="saas-btn saas-btn--sm saas-btn--danger"
        :disabled="batchBusy"
        @click="batchDelete()"
      >
        {{ batchBusy ? '删除中…' : `删除 ${selectedIds.size} 个页面` }}
      </button>
    </div>

    <!--
      🔴 2026-10-06 修「勾选后整张表格消失」。
      原来这里是 `v-else-if="visibleRows.length"` —— 它**挂在上面批量栏的
      `v-if="selectedIds.size > 0"` 后面**，构成一条 if 链：
        选中 ≥1 → 渲染批量栏 →表格被 v-else-if 跳过
        未选中   → 批量栏不渲染 → 表格也不渲染（因为前一个分支"占位"了）
      于是勾选任何一条，列表整块消失，只剩「已选 1 个 / 取消选择 / 删除 1 个页面」。
      与 appearance-hub 昨天那个「错误条 + 骨架屏 + 面板共用一条 if 链」是同一类错误。
      修法：批量栏与表格是**并列**关系，各自独立判断。
    -->
    <div v-if="visibleRows.length" class="saas-panel pg-tablewrap">
      <table class="saas-table">
        <thead>
          <tr>
            <th class="pg-checkcell">
              <input
                type="checkbox"
                :checked="allSelected"
                :indeterminate="selectedIds.size > 0 && !allSelected"
                title="全选当前列表"
                @change="selectAllVisible()"
              />
            </th>
            <th style="min-width: 240px">页面</th>
            <th style="width: 130px">业务分组</th>
            <th style="width: 200px">发布状态</th>
            <th style="width: 150px">入口与引用</th>
            <th style="width: 116px">最近修改</th>
            <!-- 🔴 2026-10-06 补操作列表头：原来没有表头，读表的人不知道最后一列能做什么，
                 读表的人不知道最后一列能做什么。 -->
            <th style="width: 236px">操作</th>
            <th style="width: 1%" />
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(p, i) in visibleRows"
            :key="pageKey(p.id)"
            :tabindex="activeIdx === i ? 0 : -1"
            :style="activeIdx === i ? 'outline:2px solid var(--saas-accent);outline-offset:-2px' : ''"
            @click="p.isSystem ? openSystem(p) : openDrawer(p)"
            @mouseenter="activeIdx = i"
          >
            <td class="pg-checkcell">
              <!--
                🔴 系统原生页**禁用而不是隐藏**：隐藏会让用户以为
                「系统页没有删除入口」，禁用 + title 才能说明「有，但不能删」。
                禁用态用 aria-disabled 表达，键盘也不会触发。
              -->
              <input
                type="checkbox"
                :checked="isSelected(p)"
                :disabled="p.isSystem"
                :title="
                  p.isSystem
                    ? '系统页面不可删除（它是内置配置页，删除会破坏导航）'
                    : `选择 ${p.name || p.path}`
                "
                :aria-label="`选择 ${p.name || p.path}`"
                @click.stop
                @change="toggleSelect(p)"
              />
            </td>
            <td class="is-main">
              <div class="pg-name">
                <span class="saas-trunc" :title="String(p.name || '')">{{
                  p.name || '（未命名页面）'
                }}</span>
                <span class="saas-mono pg-path saas-trunc" :title="String(p.path || '')">{{
                  p.path
                }}</span>
              </div>
            </td>
            <td>
              <!-- 业务分组：主列；类型说明作为副标题放在下面 -->
              <div class="pg-cell">
                <span class="saas-cap">{{ p.isSystem ? '系统页面' : groupLabel(p) }}</span>
                <span v-if="!p.isSystem" class="saas-cap pg-cell__sub">{{ sourceLabel(p) }}</span>
              </div>
            </td>
            <td>
              <span
                class="saas-pill"
                :class="{
                  'saas-pill--success': statusPill(p).tone === 'success',
                  'saas-pill--warn': statusPill(p).tone === 'warn',
                }"
              >
                <span v-if="statusPill(p).tone === 'live'" class="saas-dot" />
                <span v-else-if="statusPill(p).tone === 'pending'" class="saas-dot saas-dot--pulse" />
                {{ statusPill(p).text }}
              </span>
            </td>
            <td>
              <!--
                🔴 「入口与引用」如实表达检测范围：
                查到 → 列出来；没查到 → 说"未发现底部导航引用"并说明未检测范围。
                绝不用「—」或「未使用」暗示"确实没人引用"。
              -->
              <span
                class="saas-cap saas-trunc"
                :class="{ 'is-weak': refCell(p).tone === 'partial' }"
                :title="refCell(p).title"
              >
                {{ p.navText && refCell(p).tone !== 'ok' ? p.navText : refCell(p).text }}
              </span>
            </td>
            <td class="saas-mono">{{ formatTime(p.updateTime || p.update_time) }}</td>
            <td class="is-shrink">
              <!--
                🔴 2026-10-06 操作列改为**常驻**。
                原来 `saas-rowact` 是 `visibility:hidden` + `tr:hover` 才显示 ——
                意味着：
                  · 触屏（无 hover）完全点不到；
                  · 键盘 Tab 聚焦时按钮也不出现（visibility 隐藏的元素不可聚焦，
                    焦点会跳过整列 → 键盘用户无法进入操作列）；
                  · 用户必须先"发现"要悬停才知道这一列能干什么。
                现在改为始终可见，且把高频操作（编辑/预览/设置）放外面，
                低频的（复制路径等）收进「更多」。

                触屏验证：`@click` 而非 hover，且按钮命中区≥28px。
              -->
              <div class="pg-act">
                <button
                  type="button"
                  class="saas-btn saas-btn--sm"
                  :title="p.isSystem ? '打开系统页配置面板' : '编辑页面内容（进入画布装修）'"
                  @click.stop="goEditor(p)"
                >
                  {{ p.isSystem ? '配置页面' : '编辑页面' }}
                </button>
                <button
                  type="button"
                  class="saas-btn saas-btn--sm saas-btn--ghost"
                  title="预览这个页面（草稿 / 线上）"
                  @click.stop="openPreview(p)"
                >
                  预览
                </button>
                <!-- AI 候选：主操作是「采用」，其余操作降级 -->
                <button
                  v-if="!p.isSystem && isAiCandidate(p)"
                  type="button"
                  class="saas-btn saas-btn--sm saas-btn--primary"
                  title="转为正式业务页面（内容不变，之后可编辑并发布）"
                  @click.stop="adoptAiCandidate(p)"
                >
                  采用
                </button>
                <button
                  v-else-if="!p.isSystem"
                  type="button"
                  class="saas-btn saas-btn--sm saas-btn--ghost"
                  title="页面设置：名称、路径、分享信息、分组、定时上下线"
                  @click.stop="openDrawer(p)"
                >
                  页面设置
                </button>
                <button
                  v-if="!p.isSystem"
                  type="button"
                  class="saas-btn saas-btn--sm saas-btn--icon saas-btn--ghost"
                  :title="moreMenuFor === String(p.id) ? '收起菜单' : '更多操作'"
                  :aria-expanded="moreMenuFor === String(p.id)"
                  aria-haspopup="menu"
                  @click.stop="onMore(p)"
                >
                  <MiniIcon name="more" :size="13" />
                </button>
                <!-- 🔴 真正的下拉菜单：此前「···」直接触发复制，没有任何菜单 -->
                <div
                  v-if="moreMenuFor === String(p.id)"
                  class="pg-menu"
                  @click.stop
                >
                  <button type="button" class="pg-menu__item" @click="renamePage(p)">
                    <MiniIcon name="pen" :size="13" />重命名
                  </button>
                  <button type="button" class="pg-menu__item" @click="copyPath(p)">
                    <MiniIcon name="copy" :size="13" />复制页面路径
                  </button>
                  <!-- 归档与删除是两个动作，不混在一起：归档可恢复，删除不可 -->
                  <button
                    v-if="resolvePageStatus(p) !== 'archived'"
                    type="button"
                    class="pg-menu__item"
                    @click="setArchived(p, true)"
                  >
                    <MiniIcon name="box" :size="13" />归档（可恢复）
                  </button>
                  <button
                    v-else
                    type="button"
                    class="pg-menu__item"
                    @click="setArchived(p, false)"
                  >
                    <MiniIcon name="undo" :size="13" />恢复为业务页面
                  </button>
                  <button type="button" class="pg-menu__item" @click="copyPage(p)">
                    <MiniIcon name="copy" :size="13" />复制为新页面
                  </button>
                  <button
                    type="button"
                    class="pg-menu__item"
                    @click="closeMore(); router.push('/mini/versions')"
                  >
                    <MiniIcon name="clock" :size="13" />查看版本历史
                  </button>
                  <div class="pg-menu__sep" />
                  <button type="button" class="pg-menu__item is-danger" @click="deleteOne(p)">
                    <MiniIcon name="trash" :size="13" />删除页面
                  </button>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- ── 空状态 ──────────────────────────────────────────────────────── -->
    <div v-else class="saas-panel">
      <div class="saas-empty">
        <span class="saas-empty__icon"><MiniIcon name="page" :size="22" /></span>
        <span class="saas-empty__title">
          {{ keyword ? '没有匹配的页面' : '还没有页面' }}
        </span>
        <span class="saas-empty__desc">
          {{
            keyword
              ? '换个关键词试试，或清空搜索看全部页面。'
              : '从空白页、模板或 AI 生成开始。创建后可在列表里装修、配置与发布。'
          }}
        </span>
        <button
          v-if="!keyword"
          type="button"
          class="saas-btn saas-btn--primary"
          @click="openCreate('blank')"
        >
          新建第一个页面
        </button>
      </div>
    </div>

    <!-- ── 预览抽屉（2026-10-06 新增）──────────────────────────────────────
         标题取当前页面自己的名字；未上线时不给「线上预览」入口，
         因为线上不存在这一版，硬给就是伪造。 -->
    <template v-if="previewOpen && previewRow">
      <div class="saas-scrim" @click="closePreview" />
      <aside class="saas-drawer pg-pv" role="dialog" aria-label="页面预览">
        <header class="saas-drawer__hd">
          <div>
            <div class="saas-section">{{ previewTitle }}</div>
            <div class="saas-cap">{{ previewSubtitle }}</div>
          </div>
          <button
            type="button"
            class="saas-btn saas-btn--sm saas-btn--icon saas-btn--ghost"
            title="关闭预览"
            @click="closePreview"
          >
            <MiniIcon name="x" :size="15" />
          </button>
        </header>

        <div class="saas-drawer__bd pg-pv__bd">
          <!--
            showModeSwitch 只在**真的有线上版本**时开。
            previewUrlLive 为空串时 DevicePreview 不显示切换器，
            这样用户不会看到一个点了只会看到草稿的「线上预览」。
          -->
          <DevicePreview
            :preview-url="previewUrl('draft')"
            :preview-url-live="previewUrlLive"
            :show-mode-switch="Boolean(previewUrlLive)"
            :initial-mode="canPreviewLive ? 'live' : 'draft'"
            :iframe-key="previewIframeKey"
            frame-only
          />

          <p v-if="previewBlockedHint" class="saas-note saas-note--warn pg-pv__note">
            <MiniIcon name="warn" :size="14" />
            <span>{{ previewBlockedHint }}</span>
          </p>

          <div class="pg-pv__meta">
            <div><span class="saas-cap">页面路径</span><code>{{ previewRow.path }}</code></div>
            <div>
              <span class="saas-cap">业务分组</span>
              <span>{{ previewRow.isSystem ? '内置配置页' : groupLabel(previewRow) }}</span>
            </div>
            <div>
              <span class="saas-cap">入口与引用</span>
              <span>{{ refCell(previewRow).text }}</span>
            </div>
          </div>
        </div>
      </aside>
    </template>

    <!-- ── 抽屉 ────────────────────────────────────────────────────────── -->
    <template v-if="drawerOpen && editing">
      <div class="saas-scrim" @click="drawerOpen = false" />
      <aside class="saas-drawer" role="dialog" aria-label="页面配置">
        <header class="saas-drawer__hd">
          <div>
            <div class="saas-section">{{ editing.name || '（未命名页面）' }}</div>
            <div class="saas-mono">{{ editing.path }}</div>
          </div>
          <button
            type="button"
            class="saas-btn saas-btn--icon saas-btn--ghost"
            aria-label="关闭"
            @click="drawerOpen = false"
          >
            <MiniIcon name="x" :size="15" />
          </button>
        </header>

        <div class="saas-drawer__bd">
          <!-- 基础信息 -->
          <div class="saas-grouptitle">基础信息</div>
          <div class="saas-field">
            <label class="saas-label" for="pgf-name">页面标题</label>
            <input id="pgf-name" v-model="form.name" class="saas-input" placeholder="用户看到的名字" />
          </div>

          <div class="saas-field" style="margin-top: 12px">
            <label class="saas-label" for="pgf-group">页面分组</label>
            <select id="pgf-group" v-model="form.pageGroup" class="saas-select">
              <option v-for="g in ALL_STANDARD_GROUPS" :key="g" :value="g">
                {{ PAGE_GROUP_LABELS[g] || g }}
              </option>
            </select>
            <span class="saas-hint">分组只影响后台归类，不影响用户看到的路径。</span>
          </div>

          <div class="saas-field" style="margin-top: 12px">
            <div class="saas-row saas-between">
              <label class="saas-label">上线状态</label>
              <label class="saas-switch">
                <input v-model="form.online" type="checkbox" />
                <span class="saas-switch__track"><span class="saas-switch__dot" /></span>
              </label>
            </div>
            <!-- 🔴 上下线是立即生效的独立接口，不能说成"草稿" -->
            <div class="saas-note" :class="form.online ? '' : 'saas-note--warn'">
              <MiniIcon name="info" :size="13" />
              <span v-if="form.online">已上线，用户可访问。切换会<strong>立即生效</strong>，不需要发版。</span>
              <span v-else>下线后用户立即无法访问，页面内容保留。</span>
            </div>
          </div>

          <!-- 分享设置 -->
          <div class="saas-grouptitle">分享设置</div>
          <div class="saas-field">
            <label class="saas-label" for="pgf-st">分享标题</label>
            <input
              id="pgf-st"
              v-model="form.shareTitle"
              class="saas-input"
              placeholder="留空则用页面标题"
            />
          </div>
          <div class="saas-field" style="margin-top: 12px">
            <label class="saas-label" for="pgf-desc">分享描述</label>
            <textarea
              id="pgf-desc"
              v-model="form.description"
              class="saas-input pg-textarea"
              rows="3"
              placeholder="转发到微信时显示的摘要"
            />
          </div>

          <!-- 高级设置 -->
          <div class="saas-advanced">
            <button type="button" class="saas-advanced__hd" @click="advancedOpen = !advancedOpen">
              <MiniIcon :name="advancedOpen ? 'chev' : 'down'" :size="13" />
              高级设置
            </button>
            <div v-if="advancedOpen" class="saas-advanced__bd">
              <div class="saas-field">
                <label class="saas-label" for="pgf-exp">入口到期时间</label>
                <input
                  id="pgf-exp"
                  v-model="form.entryExpireAt"
                  class="saas-input"
                  placeholder="留空表示长期有效，如 2026-12-31 23:59:59"
                />
                <span class="saas-hint">到期后该页面的入口自动隐藏，页面数据保留。</span>
              </div>
              <div class="saas-field" style="margin-top: 12px">
                <span class="saas-label">页面路径</span>
                <div class="saas-mono pg-pathbox">{{ editing.path }}</div>
                <span class="saas-hint">
                  路径决定小程序内的访问地址，修改可能影响已有分享链接，暂不支持在此改动。
                </span>
              </div>
            </div>
          </div>
        </div>

        <footer class="saas-drawer__ft">
          <button type="button" class="saas-btn" @click="drawerOpen = false">取消</button>
          <button type="button" class="saas-btn" @click="goEditor(editing)">
            进入画布装修
          </button>
          <button type="button" class="saas-btn saas-btn--primary" :disabled="saving" @click="saveDrawer">
            {{ saving ? '保存中…' : '保存配置' }}
          </button>
        </footer>
      </aside>
    </template>

    <!-- ── 新建方式选择 ────────────────────────────────────────────────── -->
    <template v-if="createOpen">
      <div class="saas-scrim" @click="createOpen = false" />
      <div class="pg-modal" role="dialog" aria-label="新建页面">
        <div class="saas-section">新建页面</div>
        <div class="saas-cap" style="margin-top: 2px">选一种起点，之后随时能改。</div>
        <button type="button" class="pg-mode" @click="goCreate">
          <span class="pg-mode__t">空白页面</span>
          <span class="pg-mode__d">从零开始拖组件</span>
        </button>
        <button type="button" class="pg-mode" @click="createKind = 'template'; goCreate()">
          <span class="pg-mode__t">从模板开始</span>
          <span class="pg-mode__d">挑一套现成结构再改</span>
        </button>
        <button type="button" class="pg-mode" @click="createKind = 'ai'; goCreate()">
          <span class="pg-mode__t">AI 生成</span>
          <span class="pg-mode__d">描述需求，自动搭出初稿</span>
        </button>
        <button type="button" class="saas-btn saas-btn--block" @click="createOpen = false">
          取消
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.pg-hub {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

/* ── 工具栏 ────────────────────────────────────────────────────────────── */
.pg-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.pg-bar__l { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.pg-bar__r { display: flex; align-items: center; gap: 8px; }

.pg-search {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 8px 0 10px;
  min-width: 240px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-surface);
  color: var(--saas-ink-3);
  transition: border-color var(--saas-t) var(--saas-ease), box-shadow var(--saas-t) var(--saas-ease);

  &:focus-within {
    border-color: var(--saas-border-accent);
    box-shadow: var(--saas-ring);
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--saas-ink);
    font-size: var(--saas-fs-body);
    font-family: inherit;
    &::placeholder { color: var(--saas-ink-3); }
    /* 去掉 Safari/Chrome 原生 search 清除按钮，避免与自研样式打架 */
    &::-webkit-search-cancel-button { -webkit-appearance: none; }
  }
}

.pg-pending { cursor: pointer; border-style: solid; }
.pg-seg { align-self: flex-start; }
.pg-err { align-items: center; }

/* ── 表格 ──────────────────────────────────────────────────────────────── */
.pg-tablewrap { overflow-x: auto; }
.pg-name {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.pg-path { color: var(--saas-ink-3); font-size: var(--saas-fs-mono); }
.pg-act { justify-content: flex-end; min-width: 132px; }

/* ── 独立筛选工具栏 ────────────────────────────────────────────────────── */
.pg-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 18px;
  padding: 10px 14px;
  border: 1px solid var(--saas-border);
  border-radius: 10px;
  background: var(--saas-surface);
}
.pg-filters__grp {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.pg-filters__lbl {
  font-size: 12px;
  color: var(--saas-ink-3);
  margin-right: 2px;
  white-space: nowrap;
}
.pg-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  min-height: 26px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--saas-ink-2);
  background: transparent;
  border: 1px solid var(--saas-border);
  border-radius: 999px;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}
/* 选中态不只靠颜色：底色 + 主色边框 + 加粗 */
.pg-chip.is-on {
  background: var(--saas-accent-subtle);
  border-color: var(--saas-accent);
  font-weight: 600;
}
.pg-chip__n {
  font-size: 11px;
  color: var(--saas-ink-3);
  font-variant-numeric: tabular-nums;
}
.pg-chip.is-on .pg-chip__n {
  color: var(--saas-accent);
}
.pg-filters__sel {
  height: 28px;
  padding: 0 8px;
  font-size: 12px;
  border: 1px solid var(--saas-border);
  border-radius: 6px;
  background: var(--saas-surface);
  color: inherit;
}
.pg-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.pg-cell__sub {
  color: var(--saas-ink-3);
  font-size: 11px;
}

.is-weak {
  color: var(--saas-ink-3);
}

.pg-filters__tail {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

@media (max-width: 900px) {
  .pg-filters {
    gap: 8px 10px;
  }
  .pg-filters__tail {
    margin-left: 0;
    width: 100%;
  }
}

/* ── 批量操作栏（2026-10-06）────────────────────────────────────────────
   选中 > 0 时才占位。position: sticky 贴在表格上方，
   滚动长列表时也能一直看到「删掉了几个 / 还能取消」。 */
.pg-batchbar {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  margin-bottom: 8px;
  border: 1px solid var(--saas-accent);
  border-radius: var(--saas-r-md);
  background: var(--saas-accent-subtle);
}

/* ── 行内「···」下拉菜单 ────────────────────────────────────────────────
   绝对定位挂在行内按钮旁；行有 overflow:hidden 时会被裁掉，
   所以菜单放在 .pg-act 之外由 .pg-tablewrap 提供定位上下文。 */
.pg-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 4px);
  z-index: 20;
  min-width: 172px;
  padding: 4px;
  border: 1px solid var(--saas-border-strong);
  border-radius: var(--saas-r-md);
  background: var(--saas-surface);
  box-shadow: var(--saas-shadow-md);
}
.pg-menu__item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 9px;
  border: 0;
  border-radius: var(--saas-r-sm);
  background: transparent;
  font-family: inherit;
  font-size: var(--saas-fs-cap);
  color: var(--saas-ink);
  text-align: left;
  cursor: pointer;
  &:hover { background: var(--saas-sunken); }
  &.is-danger { color: var(--saas-danger); }
}
.pg-menu__sep { height: 1px; margin: 4px 0; background: var(--saas-border); }

/* 让行成为菜单的定位上下文 */
.saas-table tbody tr { position: relative; }

/* ── 多选列（2026-10-06）────────────────────────────────────────────────
   🔴 不能复用 `is-shrink`（它是 width:1%）：系统原生页没有 checkbox，
   该列会塌缩到最窄，导致那一行的文字整体左移一格、看起来"错位"。
   这里给固定宽度，且空单元格用 <span> 占位，保证所有行对齐。 */
.pg-checkcell {
  width: 38px;
  padding: 0 0 0 14px !important;
  vertical-align: middle;
}
.pg-checkcell input[type='checkbox'] {
  width: 14px;
  height: 14px;
  margin: 0;
  cursor: pointer;
  vertical-align: middle;
}

/* ── 骨架屏 ────────────────────────────────────────────────────────────── */
.pg-skel { padding: 8px; }
.pg-skel__row {
  display: flex;
  align-items: center;
  gap: 24px;
  height: 48px;
  padding: 0 12px;
  border-bottom: 1px solid var(--saas-border);
  &:last-child { border-bottom: 0; }
}

/* ── 预览抽屉 ────────────────────────────────────────────────────────────── */
.pg-pv__bd {
  display: flex;
  flex-direction: column;
  gap: 14px;
  align-items: stretch;
}
.pg-pv__note {
  margin: 0;
}
.pg-pv__meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--saas-border);
  border-radius: 10px;
  font-size: 13px;
}
.pg-pv__meta > div {
  display: flex;
  gap: 10px;
  align-items: baseline;
}
.pg-pv__meta > div > span:first-child {
  min-width: 68px;
  flex-shrink: 0;
}
.pg-pv__meta code {
  font-family: var(--saas-mono);
  font-size: 12px;
  word-break: break-all;
}

/* ── 抽屉内 ────────────────────────────────────────────────────────────── */
.pg-textarea {
  height: auto;
  padding: 8px 10px;
  line-height: 1.6;
  resize: vertical;
  font-family: inherit;
}
.pg-pathbox {
  padding: 8px 10px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-sunken);
  word-break: break-all;
}

/* 开关：自绘，避免为了一个 toggle 拉 Element 组件的整包样式 */
.saas-switch {
  position: relative;
  display: inline-flex;
  cursor: pointer;
  input {
    position: absolute;
    opacity: 0;
    width: 0;
    height: 0;
  }
  &__track {
    display: block;
    width: 36px;
    height: 20px;
    border-radius: var(--saas-r-full);
    background: var(--saas-neutral-line);
    transition: background-color var(--saas-t) var(--saas-ease);
    position: relative;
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

/* ── 新建方式弹层 ──────────────────────────────────────────────────────── */
.pg-modal {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 380px;
  max-width: calc(100vw - 32px);
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 20px;
  background: var(--saas-surface);
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-lg);
  box-shadow: var(--saas-shadow-xl);
  z-index: 41;
  animation: pg-pop var(--saas-t-slow) var(--saas-spring);
}
@keyframes pg-pop {
  from { transform: translate(-50%, -48%) scale(0.98); opacity: 0; }
  to { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}
.pg-mode {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  padding: 11px 13px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  background: var(--saas-surface);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  transition: border-color var(--saas-t) var(--saas-ease), background-color var(--saas-t) var(--saas-ease);
  &:hover { border-color: var(--saas-border-accent); background: var(--saas-subtle); }
}
.pg-mode__t { font-size: var(--saas-fs-body); font-weight: 600; color: var(--saas-ink); }
.pg-mode__d { font-size: var(--saas-fs-cap); color: var(--saas-ink-3); }

@media (max-width: 900px) {
  .pg-search { min-width: 160px; }
  .pg-act { min-width: 0; }
}
</style>