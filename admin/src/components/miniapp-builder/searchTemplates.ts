/**
 * 搜索页模板库（对齐 loginTemplates.ts / mineTemplates.ts 的口径）
 *
 * ============================================================================
 * 为什么搜索页也要模板
 * ============================================================================
 * 需求六原文：「内容列表/详情/搜索/空状态都要有模板」。
 * 但实测发现三者的实现基础完全不同，**不能用同一套做法**：
 *
 *   · content-list  生产走 DSL（`dslMode` 分支渲染装修器内容），
 *                    布局本来就是配置出来的 → **不需要模板键**。
 *                    再加一层就是两个真相源。
 *   · search        硬编码原生页（热门词/历史/猜你想找/结果全写死在 wxml），
 *                    没有 DSL 可依 → **只能靠模板键**提供结构变化。
 *
 * 所以本文件只管 search。这也是为什么它不叫 contentPageTemplates。
 *
 * ============================================================================
 * 三套模板的差异是「区块有无」，不是换色（需求一明令）
 * ============================================================================
 *   simple  → 只有搜索框 + 结果流；无热门词 / 无历史 / 无推荐
 *   classic → 原有四区块（线上现状，**缺省值**）
 *   rich    → 四区块齐全，热门区多一句「平台推荐」、结果摘要放开两行
 *
 * 🔴 缺省必须是 classic：存量小程序没配过 `template`，
 *    落到 classic = 界面一个字都不变。这是需求十三「兼容既有页面」的要求。
 */

/** 搜索页配置（与端侧 `miniapp/services/system.js` 的 normalizeSearchPageConfig 同字段） */
export interface SearchPageConfig {
  template: string
  showHot: boolean
  showHistory: boolean
  showSuggest: boolean
  showClearHistory: boolean
  placeholder: string
  emptyTitle: string
  emptyHint: string
  historyTitle: string
  hotTitle: string
  suggestTitle: string
}

export interface SearchTemplatePreset {
  key: string
  name: string
  desc: string
  /** 适用业态，用于卡片副标 */
  scene: string
  /** 卡片封面渐变 */
  cover: string
  placeholder: string
  emptyTitle: string
  emptyHint: string
  historyTitle: string
  hotTitle: string
  suggestTitle: string
  showHot: boolean
  showHistory: boolean
  showSuggest: boolean
  showClearHistory: boolean
  /** 该模板下不可隐藏的模块 + 原因（需求六要求说明为什么） */
  fixedModules: Record<string, string>
}

/**
 * ⚠️ 缺省值必须与端侧 `normalizeSearchPageConfig(null)` **逐字一致**。
 * 两边不一致 → 面板显示的默认状态与真机首屏不一样，
 * 用户会以为"改了没反应"或"没改也变了"。
 */
export const DEFAULT_SEARCH_PAGE_CONFIG: SearchPageConfig = {
  template: 'classic',
  showHot: true,
  showHistory: true,
  showSuggest: true,
  showClearHistory: true,
  placeholder: '搜索内容、文创好物',
  emptyTitle: '',
  emptyHint: '',
  historyTitle: '搜索历史',
  hotTitle: '热门搜索',
  suggestTitle: '猜你想找',
}

export const SEARCH_TEMPLATES: SearchTemplatePreset[] = [
  {
    key: 'simple',
    name: '极简搜索',
    desc: '只留搜索框与结果流，不显示热门、历史与推荐',
    scene: '单一品类 · 工具型',
    cover: 'linear-gradient(145deg, #f8fafc 0%, #e2e8f0 55%, #cbd5e1 100%)',
    placeholder: '搜索',
    emptyTitle: '没有找到相关内容',
    emptyHint: '换个关键词试试',
    historyTitle: '搜索历史',
    hotTitle: '热门搜索',
    suggestTitle: '猜你想找',
    // 🔴 simple 下这三个区块**根本不渲染**，面板开关应置灰而不是留着
    //    让用户以为"关了也没用"。
    showHot: true,
    showHistory: true,
    showSuggest: true,
    showClearHistory: true,
    fixedModules: { searchBar: '搜索输入框是搜索页的核心，不可隐藏' },
  },
  {
    key: 'classic',
    name: '标准搜索',
    desc: '热门词 + 搜索历史 + 猜你想找 + 结果列表',
    scene: '内容社区 · 通用',
    cover: 'linear-gradient(145deg, #f6ddbf 0%, #d97706 48%, #7c2d12 100%)',
    placeholder: '搜索内容、文创好物',
    emptyTitle: '',
    emptyHint: '',
    historyTitle: '搜索历史',
    hotTitle: '热门搜索',
    suggestTitle: '猜你想找',
    showHot: true,
    showHistory: true,
    showSuggest: true,
    showClearHistory: true,
    fixedModules: { searchBar: '搜索输入框不可隐藏' },
  },
  {
    key: 'rich',
    name: '增强搜索',
    desc: '四区块齐全，热门区标注平台推荐、摘要显示两行',
    scene: '电商 · 需要强引导',
    cover: 'linear-gradient(145deg, #dbeafe 0%, #3b82f6 50%, #1e3a8a 100%)',
    placeholder: '搜索商品、内容、知识',
    emptyTitle: '没有找到「相关」的内容',
    emptyHint: '试试更短的关键词，或浏览下方推荐',
    historyTitle: '最近搜过',
    hotTitle: '大家都在搜',
    suggestTitle: '为你推荐',
    showHot: true,
    showHistory: true,
    showSuggest: true,
    showClearHistory: true,
    fixedModules: { searchBar: '搜索输入框不可隐藏' },
  },
]

const TEMPLATE_MAP = new Map(SEARCH_TEMPLATES.map((t) => [t.key, t]))

export function getSearchTemplate(key: string): SearchTemplatePreset | undefined {
  return TEMPLATE_MAP.get(String(key || '').trim().toLowerCase())
}

/** 归一化模板键。未知值回落 classic —— 不猜。 */
export function resolveSearchTemplateKey(raw: unknown): string {
  const s = String(raw == null ? '' : raw).trim().toLowerCase()
  return TEMPLATE_MAP.has(s) ? s : DEFAULT_SEARCH_PAGE_CONFIG.template
}

export function resolveSearchTemplateName(cfg?: Partial<SearchPageConfig> | null): string {
  const key = resolveSearchTemplateKey(cfg?.template)
  if (key) return getSearchTemplate(key)?.name || key
  return '默认配置'
}

/**
 * 由模板构造完整配置（深拷贝，多套模板不共享对象）。
 *
 * 🔴 只写模板定义的字段，**不碰** `search_hot`（热门词是运营在后台单独配的
 * 内容数据，不是版式的一部分）—— 套用版式不该把运营填的词清空。
 */
export function buildSearchTemplateConfig(key: string): SearchPageConfig {
  const tpl = getSearchTemplate(key) || SEARCH_TEMPLATES[1]
  return {
    template: tpl.key,
    showHot: tpl.showHot,
    showHistory: tpl.showHistory,
    showSuggest: tpl.showSuggest,
    showClearHistory: tpl.showClearHistory,
    placeholder: tpl.placeholder,
    emptyTitle: tpl.emptyTitle,
    emptyHint: tpl.emptyHint,
    historyTitle: tpl.historyTitle,
    hotTitle: tpl.hotTitle,
    suggestTitle: tpl.suggestTitle,
  }
}

/** 套用模板时**保留**的字段（弹窗里说清楚「这些不会动」） */
export const SEARCH_TEMPLATE_KEEP_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'searchHot', label: '热门搜索词（内容数据，套用版式不会清空）' },
]

/** 套用模板时会被**重置**的字段（在确认弹窗里列出来） */
export const SEARCH_TEMPLATE_RESET_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'template', label: '模板键' },
  { key: 'placeholder', label: '搜索框提示文案' },
  { key: 'hotTitle', label: '热门区标题' },
  { key: 'historyTitle', label: '历史区标题' },
  { key: 'suggestTitle', label: '推荐区标题' },
  { key: 'emptyTitle', label: '空状态主文案' },
  { key: 'emptyHint', label: '空状态副文案' },
  { key: 'showHot', label: '热门区显隐' },
  { key: 'showHistory', label: '历史区显隐' },
  { key: 'showSuggest', label: '推荐区显隐' },
  { key: 'showClearHistory', label: '「清空历史」按钮显隐' },
]

/**
 * 🔴 面板专用：某模板下哪些开关**无意义**（要置灰并说明原因）。
 *
 * simple 模板下三个区块不渲染 —— 开关还显示"可调"就是骗人：
 * 用户取消勾选，界面上什么都不会变。
 */
export function inertSwitchesFor(templateKey: string): Record<string, string> {
  if (resolveSearchTemplateKey(templateKey) === 'simple') {
    return {
      showHot: '极简搜索模板不显示热门区，此开关无效',
      showHistory: '极简搜索模板不显示搜索历史，此开关无效',
      showSuggest: '极简搜索模板不显示猜你想找，此开关无效',
    }
  }
  return {}
}
