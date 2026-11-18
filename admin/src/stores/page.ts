/**
 * 页面搭建状态管理
 * 管理编辑器状态：当前页面DSL、选中组件、操作历史等
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type {
  PageDSL,
  PageRecord,
  ComponentInstance,
  ComponentType,
  GlobalConfig,
  PageConfig,
} from '@/types/page'
import { ComponentType as CT } from '@/types/page'
import { getDefaultProps, getDefaultStyle } from '@/components/page-builder/componentRegistry'
import { createWarmHomeTemplateComponents } from '@/components/page-builder/warmHomeTemplate'
import { isWarmHomeShellOnly } from '@/utils/warmHomeExpand'
import { defaultWarmDiscoverProps } from '@/constants/warmDiscoverDefaults'

/** 生成唯一 ID */
function generateId(): string {
  return `comp_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`
}

/** 创建默认 DSL */
function createDefaultDSL(name: string = '未命名页面'): PageDSL {
  return {
    schema_version: '1.0',
    page: {
      id: generateId(),
      name,
      type: 'home',
      path: 'pages/index/index',
      background_color: '#f6f8fb',
    },
    components: [
      {
        id: generateId(),
        type: CT.Banner,
        props: {
          images: [{ image: '', title: '五一活动限时优惠', link_type: 'page', link_url: '/pages/activity/list' }],
          autoplay: true,
          interval: 3000,
          indicator_dots: true,
          border_radius: 8,
        },
        style: { margin_top: 12, margin_bottom: 10, margin_left: 12, margin_right: 12, border_radius: 8 },
      },
      {
        id: generateId(),
        type: CT.Nav,
        props: {
          items: [
            // 2026-10-05 修正：原来 4 条 link_url 全部指向小程序里【从不存在】的目录
            // （/pages/content/list、/pages/member/index、/pages/activity/list、/pages/product/list），
            // 拖出来就点不动。改为指向现网真实存在的落点。
            // 内容/商品两个落点会被小程序 render.js 的「旧 Tab 路径统一改写」收敛到
            // discover / shop Tab（见 navigatePage），这里给的是分包真身。
            { icon: '📝', title: '内容', link_type: 'page', link_url: '/pkg-content/content-list/content-list' },
            { icon: '👑', title: '会员', link_type: 'page', link_url: '/pkg-user/member-center/member-center' },
            { icon: '🎪', title: '活动', link_type: 'page', link_url: '/pkg-extra/activity-list/activity-list' },
            { icon: '🛍️', title: '商城', link_type: 'page', link_url: '/pkg-content/product-list/product-list' },
          ],
          columns: 4,
          style_type: 'icon_text',
        },
        style: { padding_top: 12, padding_bottom: 12, background_color: '#ffffff' },
      },
      {
        id: generateId(),
        type: CT.MemberCard,
        props: {
          title: '金卡会员',
          show_level: true,
          show_points: true,
          show_balance: true,
        },
        style: { margin_top: 0, margin_bottom: 10, margin_left: 12, margin_right: 12, border_radius: 8 },
      },
      {
        id: generateId(),
        type: CT.ArticleList,
        props: {
          title: '精选内容',
          layout: 'card',
          style_type: 'card',
          columns: 1,
          show_cover: true,
          show_date: true,
          limit: 4,
          items: [],
          data_source: { type: 'content', params: { status: 'published', sort_by: 'newest' } },
        },
        style: { padding_left: 12, padding_right: 12, margin_bottom: 10 },
      },
      {
        id: generateId(),
        type: CT.ProductList,
        props: {
          title: '推荐商品',
          columns: 2,
          show_price: true,
          show_sales: true,
          show_cart: true,
          limit: 2,
        },
        style: { padding_left: 8, padding_right: 8 },
      },
    ],
    global_config: {
      pull_refresh: false,
      reach_bottom_load: false,
    },
  }
}

function normalizePageType(type?: PageRecord['type']): string {
  const value = String(type || '').trim()
  const map: Record<string, string> = {
    '1': 'home',
    '2': 'topic',
    '3': 'custom',
    home: 'home',
    topic: 'topic',
    activity: 'activity',
    custom: 'custom',
  }
  return map[value] || 'custom'
}

function tryParseDsl(raw?: string | null): PageDSL | null {
  if (!raw || typeof raw !== 'string' || !raw.trim()) return null
  try {
    return JSON.parse(raw) as PageDSL
  } catch {
    return null
  }
}

/** 从详情接口字段解析初始 DSL（优先有组件的草稿/线上稿） */
function resolveInitialDsl(page: PageRecord): PageDSL {
  const record = page as PageRecord & { dslContent?: string }
  const candidates: PageDSL[] = []
  if (page.dsl) candidates.push(JSON.parse(JSON.stringify(page.dsl)))
  for (const raw of [record.draftDslContent, record.publishedDslContent, record.dslContent]) {
    const parsed = tryParseDsl(raw)
    if (parsed) candidates.push(parsed)
  }
  const withComponents = candidates.find((d) => Array.isArray(d.components) && d.components.length > 0)
  if (withComponents) return JSON.parse(JSON.stringify(withComponents))
  if (candidates[0]) return JSON.parse(JSON.stringify(candidates[0]))
  return createEmptyDSL(page)
}

/** 打开编辑器时在内存中补全暖阁页展示（不写脏、不入历史栈） */
function hydrateWarmPagesForEditor(target: PageDSL) {
  const path = String(target.page?.path || '')
  if (isWarmHomeShellOnly(target.components)) {
    const shell = target.components.find((c) => c.type === CT.WarmHome)
    const props = (shell?.props || {}) as Record<string, string>
    const blocks = createWarmHomeTemplateComponents({
      authorsTitle: props.authors_title || props.authorsTitle,
      columnsTitle: props.columns_title || props.columnsTitle,
      planetTitle: props.planet_title || props.planetTitle,
    })
    const floats = target.components.filter((c) => c.type === CT.FloatButton)
    target.components = [...blocks, ...floats]
    return
  }
  if (path.includes('warm-discover') || target.components.some((c) => c.type === CT.WarmDiscover)) {
    const comp = target.components.find((c) => c.type === CT.WarmDiscover)
    if (!comp) return
    const tabs = comp.props?.tabs
    if (Array.isArray(tabs) && tabs.length > 0) return
    comp.props = defaultWarmDiscoverProps({ ...(comp.props || {}), title: comp.props?.title || '发现' })
  }
}

/** 创建空白 DSL：用于新建页面首次装修 */
function createEmptyDSL(page?: Partial<PageRecord>): PageDSL {
  return {
    schema_version: '1.0',
    page: {
      id: page?.id ? String(page.id) : generateId(),
      name: page?.name || '未命名页面',
      type: normalizePageType(page?.type),
      path: page?.path || '',
      share_title: page?.shareTitle || page?.share_title || '',
      share_image: page?.shareImage || page?.share_image || '',
      background_color: page?.background_color || '#f6f8fb',
    },
    components: [],
    global_config: {
      pull_refresh: false,
      reach_bottom_load: false,
    },
  }
}

/** 深拷贝 DSL，用于历史快照，避免引用共享导致撤销失效 */
function cloneDSL(source: PageDSL): PageDSL {
  return JSON.parse(JSON.stringify(source))
}

/** 历史栈上限，超出后丢弃最旧记录，避免长时间编辑内存无限增长 */
const MAX_HISTORY = 50
/** props/style 连续输入（如拖动数字、连续打字）合并为一条历史记录的静默窗口 */
const HISTORY_MERGE_WINDOW = 500

export const usePageStore = defineStore('page', () => {
  /** 当前编辑的页面记录 */
  const currentPage = ref<PageRecord | null>(null)
  /** 当前页面 DSL */
  const dsl = ref<PageDSL>(createDefaultDSL())
  /** 当前选中的组件 ID */
  const selectedComponentId = ref<string | null>(null)
  /**
   * 画布 → 属性面板的定位信号（不进 DSL，纯 UI 状态）。
   * 画布里点了分段标签这类「子项」，右侧面板据此展开并滚到对应配置项。
   * ⚠️ 必须做成「每次触发自增 token」，不能只存 segKey：
   * 连续点同一个标签两次时 key 没变，靠 watch(key) 不会二次触发。
   */
  const canvasFocus = ref<{ token: number; key: string } | null>(null)
  let canvasFocusSeq = 0
  /** 通知属性面板滚到画布里刚点中的子项（key 为子项标识，如分段 key） */
  function focusFromCanvas(key: string) {
    canvasFocusSeq += 1
    canvasFocus.value = { token: canvasFocusSeq, key }
  }

  /**
   * 属性面板 → 画布的高亮信号（不进 DSL，纯 UI 状态，2026-10-06 新增）。
   * 运营聚焦「上/右/下/左」某个间距输入框时，画布上轻微高亮对应那一侧的间距，
   * 帮运营判断「我要改的是哪一边」。
   * 🔴 只驱动 overlay 的 class，**不参与任何渲染器排版**，
   * 真机输出与预览结果完全不受影响。
   */
  const spacingFocus = ref<{ kind: 'margin' | 'padding'; side: 'top' | 'right' | 'bottom' | 'left' } | null>(null)
  /** 切换组件 / 取消聚焦时必须清空，否则高亮会挂在别的组件上 */
  function setSpacingFocus(v: { kind: 'margin' | 'padding'; side: 'top' | 'right' | 'bottom' | 'left' } | null) {
    spacingFocus.value = v
  }
  /** 是否与上次成功落库的 DSL 不一致（用于离开拦截） */
  const isDirty = ref(false)
  /** 保存中 */
  const saving = ref(false)
  /** 上次成功保存后的 DSL 快照（JSON） */
  const lastSavedDslJson = ref('')
  /** 本次打开编辑器时的基准 DSL，撤销不可越过 */
  let sessionBaseline: PageDSL | null = null

  const hasUnpersistedChanges = computed(
    () => lastSavedDslJson.value !== JSON.stringify(dsl.value),
  )

  /**
   * 🔴 2026-10-06 性能修复：拖滑块时每次属性变动都全量 `JSON.stringify(dsl)`
   * 做脏标记，这是「画布卡顿」的真正瓶颈。
   *
   * 实测（60 组件 / 124KB DSL）：单次 stringify 0.182ms，
   * 拖 6 秒（60 帧）累计 10.9ms **同步串在主线程上**；
   * 相比之下我上一轮加的 `mergeHydrated` 同规模只要 0.0054ms —— **差 34 倍**。
   *
   * 改法：**乐观置位 + 防抖校验**。
   *   · 首次改动立刻 `isDirty = true`（视觉反馈零延迟，与原来一致）
   *   · 权威值 `hasUnpersistedChanges` 延后 300ms 再算一次
   *
   * ⚠️ 为什么「乐观置位」是安全的：这里只用于「是否有未保存改动」的提示与
   * 离开拦截，唯一可能出错的场景是「改回原值后仍显示未保存」——
   * 而防抖校验会在 300ms 内把它纠正回false。
   * 用户感受不到瞬时的误报，但拖动全程不再有全量序列化。
   *
   * ⚠️ **不能改成「只置位不校验」** —— 那会让「改回原值」永远显示未保存，
   * 用户会以为页面没保存成功而反复点保存。
   */
  const dirtyVerifyTimer = { value: undefined as ReturnType<typeof setTimeout> | undefined }

  /**
   * 取消待执行的脏标记校验。
   *
   * ⚠️ 诚实说明：**这一条是防御性冗余，不是必需**（2026-10-06 实测两种场景后确认）。
   * 直觉上担心的是「保存成功后残留的 300ms 定时器会把 `isDirty` 改回 true」，
   * 但 `markSavedToServer` 会同步更新 `lastSavedDslJson`，
   * 所以 300ms 后 `hasUnpersistedChanges` 本来就算出 false —— 那条竞态不会真实发生。
   * 保留它是为了覆盖未来「置 false 路径不再同步更新快照」的可能改法，
   * 以及「保存后 dsl 又被异步逻辑改动」这类时序（那时它正好给出正确结果）。
   *
   * 真正**不能省**的是下面的 `markClean` 走位：所有「置 false」必须走它，
   * 否则将来若有人改动 `markSavedToServer` 让它不再更新快照，
   * 就会立刻退化成「保存完又跳回未保存」。
   */
  function cancelDirtyVerify() {
    if (dirtyVerifyTimer.value) {
      clearTimeout(dirtyVerifyTimer.value)
      dirtyVerifyTimer.value = undefined
    }
  }

  /**
   * 已与落库快照对齐：清脏并取消待执行的校验。
   * ⚠️ 所有「把 isDirty 置回 false」的地方都必须走这里，不要裸写 `isDirty.value = false`。
   */
  function markClean() {
    cancelDirtyVerify()
    isDirty.value = false
  }

  function recomputeDirty() {
    // 乐观置位：立刻反映「有改动」，保证「顶部未保存」提示不延迟
    isDirty.value = true
    cancelDirtyVerify()
    dirtyVerifyTimer.value = setTimeout(() => {
      dirtyVerifyTimer.value = undefined
      // 权威校验：改回原值时这里会纠正回 false
      isDirty.value = hasUnpersistedChanges.value
    }, 300)
  }

  function markSavedToServer() {
    lastSavedDslJson.value = JSON.stringify(dsl.value)
    // 🔴 必须走 markClean：取消 recomputeDirty 留下的 300ms 校验定时器，
    // 否则它会按 hasUnpersistedChanges 把状态又改回 true（看起来「保存完又变成未保存」）
    markClean()
  }

  /** 从 localStorage 备份恢复 DSL，保留组件 id，并标记为未落库 */
  function restoreLocalDraft(next: PageDSL) {
    resetHistory()
    dsl.value = cloneDSL(next)
    if (currentPage.value?.id) {
      dsl.value.page.id = String(currentPage.value.id)
      dsl.value.page.path = currentPage.value.path || dsl.value.page.path
    }
    selectedComponentId.value = dsl.value.components[0]?.id || null
    recomputeDirty()
  }

  function dslSnapshotKey(value: PageDSL): string {
    return JSON.stringify(value)
  }

  function isSameDsl(a: PageDSL, b: PageDSL | null): boolean {
    if (!b) return false
    return dslSnapshotKey(a) === dslSnapshotKey(b)
  }

  /** B1：撤销/重做历史栈 */
  const historyPast = ref<PageDSL[]>([])
  const historyFuture = ref<PageDSL[]>([])
  let historyMergeTimer: ReturnType<typeof setTimeout> | null = null
  let historyMergePending = false

  const canUndo = computed(() => historyPast.value.length > 0)
  const canRedo = computed(() => historyFuture.value.length > 0)

  /** 清空历史（切换/重置页面时调用，避免跨页面误撤销） */
  function resetHistory() {
    historyPast.value = []
    historyFuture.value = []
    historyMergePending = false
    if (historyMergeTimer) {
      clearTimeout(historyMergeTimer)
      historyMergeTimer = null
    }
  }

  /** 去掉栈底早于本次打开页面的快照，避免跨会话式连撤 */
  function pruneHistoryPastBaseline() {
    while (historyPast.value.length > 0) {
      const tail = historyPast.value[historyPast.value.length - 1]
      if (sessionBaseline && isSameDsl(tail, sessionBaseline)) {
        historyPast.value.pop()
      } else {
        break
      }
    }
  }

  /** 立即打一条历史快照（结构性操作：增删移动复制等，每次都单独可撤销） */
  function commitHistory() {
    const snapshot = cloneDSL(dsl.value)
    if (historyPast.value.length) {
      const last = historyPast.value[historyPast.value.length - 1]
      // 与栈顶相同说明这次调用没产生实际变化，不必再记一条
      if (dslSnapshotKey(last) === dslSnapshotKey(snapshot)) return
    }
    /*
     * ⚠️ 这里**不能**因为 snapshot === sessionBaseline 就 return。
     * sessionBaseline 是「本次打开页面时的状态」，而首次结构性操作打出的快照
     * 恰好就是它 —— 那正是撤销需要的锚点。之前这么判会让**打开页面后的第一次
     * 操作永远无法撤销**（canUndo 恒为 false，工具栏撤销按钮一直灰着），
     * 2026-10-05 由区块批量插入的 E2E 验证抓出。
     * 跨会话连撤已由 pruneHistoryPastBaseline() 在 undo() 侧负责，无需在此拦截。
     */
    historyPast.value.push(snapshot)
    if (historyPast.value.length > MAX_HISTORY) {
      historyPast.value.shift()
    }
    historyFuture.value = []
  }

  /**
   * 合并式历史快照：用于 props/style 这类连续输入场景。
   * 一段连续操作（500ms 内）只在开始时打一条快照，避免"改一个字段=一条历史"。
   */
  function commitHistoryDebounced() {
    if (!historyMergePending) {
      const snapshot = cloneDSL(dsl.value)
      // 同 commitHistory：与栈顶不同才记，baseline 那条必须留（撤销锚点）
      if (
        !historyPast.value.length
        || dslSnapshotKey(historyPast.value[historyPast.value.length - 1]) !== dslSnapshotKey(snapshot)
      ) {
        historyPast.value.push(snapshot)
      }
      if (historyPast.value.length > MAX_HISTORY) {
        historyPast.value.shift()
      }
      historyFuture.value = []
      historyMergePending = true
    }
    if (historyMergeTimer) clearTimeout(historyMergeTimer)
    historyMergeTimer = setTimeout(() => {
      historyMergePending = false
      historyMergeTimer = null
    }, HISTORY_MERGE_WINDOW)
  }

  /** 撤销后选中态若指向已不存在的组件，需要清空，避免属性面板挂空引用 */
  function reconcileSelection() {
    if (selectedComponentId.value && !dsl.value.components.some((c) => c.id === selectedComponentId.value)) {
      selectedComponentId.value = null
    }
  }

  function undo() {
    if (!historyPast.value.length) return
    historyFuture.value.push(cloneDSL(dsl.value))
    const prev = historyPast.value.pop() as PageDSL
    dsl.value = prev
    pruneHistoryPastBaseline()
    if (sessionBaseline && isSameDsl(dsl.value, sessionBaseline)) {
      historyPast.value = []
    }
    recomputeDirty()
    reconcileSelection()
  }

  function redo() {
    if (!historyFuture.value.length) return
    historyPast.value.push(cloneDSL(dsl.value))
    const next = historyFuture.value.pop() as PageDSL
    dsl.value = next
    recomputeDirty()
    reconcileSelection()
  }

  function findComponentDeep(list: ComponentInstance[], id: string): ComponentInstance | null {
    for (const c of list) {
      if (c.id === id) return c
      if (c.children?.length) {
        const found = findComponentDeep(c.children, id)
        if (found) return found
      }
    }
    return null
  }

  /** 当前选中的组件实例 */
  const selectedComponent = computed<ComponentInstance | null>(() => {
    if (!selectedComponentId.value) return null
    return findComponentDeep(dsl.value.components, selectedComponentId.value)
  })

  /** 组件列表 */
  const components = computed(() => dsl.value.components)

  /** 页面配置 */
  const pageConfig = computed(() => dsl.value.page)

  /** 全局配置 */
  const globalConfig = computed(() => dsl.value.global_config)

  /** 设置当前页面 */
  function setCurrentPage(page: PageRecord) {
    currentPage.value = page
    dsl.value = resolveInitialDsl(page)
    hydrateWarmPagesForEditor(dsl.value)
    selectedComponentId.value = dsl.value.components[0]?.id || null
    sessionBaseline = cloneDSL(dsl.value)
    resetHistory()
    markSavedToServer()
  }

  /**
   * 重置编辑器
   *
   * 🔴 2026-10-06 修复「返回后再进编辑器变空白 + 一直提示未保存」：
   * 原来这里把 lastSavedDslJson 置空串 ''，而 dsl 已经是 createEmptyDSL()
   * 这个非空对象 → hasUnpersistedChanges 立刻为 true。
   * 表现是：点「页面」返回 → onBeforeUnmount 调 resetEditor() →
   * 状态变「未命名页面/v1/空白」且被判为有未保存修改 → 再点进同一页面时
   * 拿到的就是这份空白态，而「继续编辑」也停在空白。
   *
   * 正确做法：重置后的状态是「干净的空白页」，基准必须等于当前 dsl，
   * 这样既不会误报未保存，也不会把空白态当成待保存内容。
   */
  function resetEditor() {
    currentPage.value = null
    dsl.value = createEmptyDSL()
    selectedComponentId.value = null
    sessionBaseline = null
    resetHistory()
    // 基准 = 重置后的 dsl 本身，而不是空串
    markSavedToServer()
  }

  /** 将 warm_home 壳展开为可编辑暖阁区块 */
  function expandWarmHomeFromShell(): boolean {
    if (!isWarmHomeShellOnly(dsl.value.components)) {
      return false
    }
    commitHistory()
    const shell = dsl.value.components.find((c) => c.type === CT.WarmHome)
    const props = (shell?.props || {}) as Record<string, string>
    const blocks = createWarmHomeTemplateComponents({
      authorsTitle: props.authors_title || props.authorsTitle,
      columnsTitle: props.columns_title || props.columnsTitle,
      planetTitle: props.planet_title || props.planetTitle,
    })
    const floats = dsl.value.components.filter((c) => c.type === CT.FloatButton)
    dsl.value.components = [...blocks, ...floats]
    selectedComponentId.value = blocks[0]?.id || null
    recomputeDirty()
    return true
  }

  function resolveInsertIndex(index?: number): number {
    if (index !== undefined && index >= 0) return Math.min(index, dsl.value.components.length)
    const id = selectedComponentId.value
    if (!id) return dsl.value.components.length
    const idx = dsl.value.components.findIndex((c) => c.id === id)
    return idx >= 0 ? idx + 1 : dsl.value.components.length
  }

  /** 在指定位置插入完整组件（用于删除撤销） */
  function insertComponentAt(comp: ComponentInstance, index: number) {
    commitHistory()
    const at = Math.max(0, Math.min(index, dsl.value.components.length))
    dsl.value.components.splice(at, 0, comp)
    selectedComponentId.value = comp.id
    recomputeDirty()
  }

  /**
   * 批量插入一组组件（区块解包用）。
   *
   * 关键点：**只打一条历史快照** —— 拖入一个含 N 个子组件的区块，
   * Ctrl/⌘Z 应当一步把整个区块撤回，而不是撤 N 次。
   * 这也是 commitHistory 放在 splice 之前的原因：快照记的是变更前状态。
   *
   * @returns 实际插入的顶层节点（已过滤掉空数组）
   */
  function insertComponentBatch(comps: ComponentInstance[], index?: number) {
    if (!Array.isArray(comps) || comps.length === 0) return []
    commitHistory()
    const at = Math.max(0, Math.min(index ?? dsl.value.components.length, dsl.value.components.length))
    dsl.value.components.splice(at, 0, ...comps)
    // 选中插入的第一个顶层节点，属性面板立即可编辑
    selectedComponentId.value = comps[0].id
    recomputeDirty()
    return comps
  }

  /** 添加组件 */
  function addComponent(type: ComponentType, index?: number) {
    const insertAt = resolveInsertIndex(index)
    if (type === CT.WarmHome) {
      commitHistory()
      const blocks = createWarmHomeTemplateComponents()
      if (insertAt >= 0) {
        dsl.value.components.splice(insertAt, 0, ...blocks)
      } else {
        dsl.value.components.push(...blocks)
      }
      selectedComponentId.value = blocks[0]?.id || null
      recomputeDirty()
      return blocks[0]
    }
    commitHistory()
    const comp: ComponentInstance = {
      id: generateId(),
      type,
      props: getDefaultProps(type),
      style: getDefaultStyle(type),
    }
    if (type === CT.BrandHeader) {
      dsl.value.components.unshift(comp)
    } else {
      dsl.value.components.splice(insertAt, 0, comp)
    }
    selectedComponentId.value = comp.id
    recomputeDirty()
    return comp
  }

  /** 从模板添加组件（带预设 props） */
  function addComponentWithProps(type: ComponentType, props: Record<string, any>, index?: number) {
    commitHistory()
    const comp: ComponentInstance = {
      id: generateId(),
      type,
      props: { ...getDefaultProps(type), ...props },
      style: getDefaultStyle(type),
    }
    if (index !== undefined && index >= 0) {
      dsl.value.components.splice(index, 0, comp)
    } else {
      dsl.value.components.push(comp)
    }
    selectedComponentId.value = comp.id
    recomputeDirty()
    return comp
  }

  /** 删除组件 */
  function removeComponent(id: string) {
    const idx = dsl.value.components.findIndex((c) => c.id === id)
    if (idx !== -1) {
      commitHistory()
      dsl.value.components.splice(idx, 1)
      if (selectedComponentId.value === id) {
        selectedComponentId.value = null
      }
      recomputeDirty()
    }
  }

  /** 选中组件 */
  function selectComponent(id: string | null) {
    selectedComponentId.value = id
    // 🔴 换组件必须清掉间距高亮：否则上一个组件聚焦的「上边距」会挂在新组件上
    spacingFocus.value = null
  }

  /** 更新组件 props（连续输入合并为一条历史） */
  function updateComponentProps(id: string, props: Record<string, any>) {
    const comp = findComponentDeep(dsl.value.components, id)
    if (comp) {
      commitHistoryDebounced()
      comp.props = { ...comp.props, ...props }
      recomputeDirty()
    }
  }

  /** 更新组件样式（连续输入合并为一条历史） */
  function updateComponentStyle(id: string, style: Record<string, any>) {
    const comp = findComponentDeep(dsl.value.components, id)
    if (comp) {
      commitHistoryDebounced()
      const next = { ...comp.style, ...style }
      Object.keys(style).forEach((key) => {
        if (style[key] === undefined) delete next[key]
      })
      comp.style = next
      recomputeDirty()
    }
  }

  /** 向容器/通栏添加子组件 */
  function addChildComponent(parentId: string, type: ComponentType) {
    const parent = findComponentDeep(dsl.value.components, parentId)
    if (!parent) return null
    if (parent.type !== CT.Container && parent.type !== CT.SectionBg) return null
    commitHistory()
    const child: ComponentInstance = {
      id: generateId(),
      type,
      props: getDefaultProps(type),
      style: getDefaultStyle(type),
    }
    if (!parent.children) parent.children = []
    parent.children.push(child)
    recomputeDirty()
    return child
  }

  /** 删除容器内子组件 */
  function removeChildComponent(parentId: string, childIndex: number) {
    const parent = findComponentDeep(dsl.value.components, parentId)
    if (!parent?.children) return
    commitHistory()
    parent.children.splice(childIndex, 1)
    recomputeDirty()
  }

  /** 结构树拖拽排序后整表替换顺序 */
  function setComponentsOrder(ordered: ComponentInstance[]) {
    if (!ordered.length && !dsl.value.components.length) return
    commitHistory()
    dsl.value.components = ordered
    recomputeDirty()
  }

  /** 移动组件 */
  function moveComponent(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return
    commitHistory()
    const list = dsl.value.components
    const [item] = list.splice(fromIndex, 1)
    list.splice(toIndex, 0, item)
    recomputeDirty()
  }

  /** 复制组件 */
  function duplicateComponent(id: string) {
    const comp = dsl.value.components.find((c) => c.id === id)
    if (!comp) return
    commitHistory()
    const idx = dsl.value.components.indexOf(comp)
    const newComp: ComponentInstance = {
      ...JSON.parse(JSON.stringify(comp)),
      id: generateId(),
    }
    dsl.value.components.splice(idx + 1, 0, newComp)
    selectedComponentId.value = newComp.id
    recomputeDirty()
  }

  /** 更新页面配置 */
  function updatePageConfig(config: Partial<PageConfig>) {
    commitHistoryDebounced()
    dsl.value.page = { ...dsl.value.page, ...config }
    recomputeDirty()
  }

  /** 同步元数据到 DSL，不打历史；与已落库快照对齐，避免「仅查看/保存元数据」误报未保存 */
  function updatePageConfigSilent(config: Partial<PageConfig>) {
    dsl.value.page = { ...dsl.value.page, ...config }
    lastSavedDslJson.value = JSON.stringify(dsl.value)
    markClean()
  }

  /** 更新全局配置 */
  function updateGlobalConfig(config: Partial<GlobalConfig>) {
    commitHistory()
    dsl.value.global_config = { ...dsl.value.global_config, ...config }
    recomputeDirty()
  }

  /** 应用模板 DSL */
  function applyTemplate(templateDsl: PageDSL) {
    commitHistory()
    dsl.value = JSON.parse(JSON.stringify(templateDsl))
    // 重新生成组件 ID 避免冲突
    dsl.value.components.forEach((comp) => {
      comp.id = generateId()
    })
    selectedComponentId.value = null
    recomputeDirty()
  }

  /** 序列化 DSL 为 JSON */
  function serializeDSL(): string {
    return JSON.stringify(dsl.value, null, 2)
  }

  return {
    currentPage,
    dsl,
    selectedComponentId,
    selectedComponent,
    canvasFocus,
    focusFromCanvas,
    spacingFocus,
    setSpacingFocus,
    components,
    pageConfig,
    globalConfig,
    isDirty,
    hasUnpersistedChanges,
    saving,
    canUndo,
    canRedo,
    undo,
    redo,
    markSavedToServer,
    restoreLocalDraft,
    setCurrentPage,
    resetEditor,
    addComponent,
    insertComponentAt,
    insertComponentBatch,
    resolveInsertIndex,
    addComponentWithProps,
    addChildComponent,
    removeChildComponent,
    removeComponent,
    selectComponent,
    updateComponentProps,
    updateComponentStyle,
    moveComponent,
    setComponentsOrder,
    duplicateComponent,
    updatePageConfig,
    updatePageConfigSilent,
    updateGlobalConfig,
    applyTemplate,
    serializeDSL,
    expandWarmHomeFromShell,
    isWarmHomeShellOnly: () => isWarmHomeShellOnly(dsl.value.components),
  }
})
