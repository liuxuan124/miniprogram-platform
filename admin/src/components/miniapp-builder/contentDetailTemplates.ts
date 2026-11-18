/**
 * 内容详情页模板库（对齐 searchTemplates.ts / loginTemplates.ts 的口径）
 *
 * ============================================================================
 * 详情页为什么也需要模板键
 * ============================================================================
 * `content-detail` 是**硬编码原生页**：1540 行 JS + 471 行 WXML + 156 个类名，
 * 没有 DSL 可依 —— 版式只能靠配置下发。
 * （对比 `content-list` 走 DSL，布局本来就是配置出来的，不需要这一层。）
 *
 * ============================================================================
 * 🔴 评论**不在本页开关里**
 * ============================================================================
 * `commentEnabled` 来自**全局功能开关**（`getCommentEnabledSync()`，
 * 见 content-detail.js:471 / 551），由「系统功能」控制。
 * 本页再加一个 `showComment` 就是两个真相源 ——
 * 关掉其中一个另一个还开着，用户完全无法预测。
 * 要关评论请去「系统功能」，配置页 help 里已写明。
 *
 * ============================================================================
 * 三套模板的差异是「区块有无」（需求一明令不是换色）
 * ============================================================================
 *   simple  → 正文 + 底栏（作者卡/标签/相关阅读/商品推荐/推荐位全部不渲染）
 *   classic → 原有全部区块（线上现状，**缺省值**）
 *   reading → 专注阅读：留作者卡与标签，去掉相关阅读与商品推荐，保留阅读进度
 */

/** 内容详情页配置（与端侧 normalizeContentDetailConfig 同字段） */
export interface ContentDetailConfig {
  template: string
  showAuthorCard: boolean
  showTags: boolean
  showReadProgress: boolean
  showRelatedReads: boolean
  showRelatedProducts: boolean
  showRecommend: boolean
}

export interface ContentDetailTemplatePreset {
  key: string
  name: string
  desc: string
  scene: string
  cover: string
  showAuthorCard: boolean
  showTags: boolean
  showReadProgress: boolean
  showRelatedReads: boolean
  showRelatedProducts: boolean
  showRecommend: boolean
  /** 该模板下不可隐藏的模块 + 原因（需求六要求说明为什么） */
  fixedModules: Record<string, string>
}

/**
 * ⚠️ 缺省必须与端侧 `normalizeContentDetailConfig(null)` **逐字一致**。
 * 不一致 → 面板显示的默认状态与真机首屏不同，用户以为"没改也变了"。
 */
export const DEFAULT_CONTENT_DETAIL_CONFIG: ContentDetailConfig = {
  template: 'classic',
  showAuthorCard: true,
  showTags: true,
  showReadProgress: true,
  showRelatedReads: true,
  showRelatedProducts: true,
  showRecommend: true,
}

export const CONTENT_DETAIL_TEMPLATES: ContentDetailTemplatePreset[] = [
  {
    key: 'simple',
    name: '极简正文',
    desc: '只留正文与底部操作栏，去掉作者卡与全部推荐区块',
    scene: '单篇推送 · 落地页',
    cover: 'linear-gradient(145deg, #f8fafc 0%, #e2e8f0 55%, #cbd5e1 100%)',
    // 🔴 simple 下这四个区块**根本不渲染**，面板开关必须置灰
    showAuthorCard: false,
    showTags: false,
    showReadProgress: false,
    showRelatedReads: false,
    showRelatedProducts: false,
    showRecommend: false,
    fixedModules: {
      body: '正文不可隐藏',
      bottomBar: '底部操作栏（点赞/收藏/评论入口）不可隐藏',
    },
  },
  {
    key: 'classic',
    name: '标准详情',
    desc: '作者卡 + 标签 + 阅读进度 + 相关阅读 + 商品推荐',
    scene: '内容社区 · 通用',
    cover: 'linear-gradient(145deg, #f6ddbf 0%, #d97706 48%, #7c2d12 100%)',
    showAuthorCard: true,
    showTags: true,
    showReadProgress: true,
    showRelatedReads: true,
    showRelatedProducts: true,
    showRecommend: true,
    fixedModules: { body: '正文不可隐藏', bottomBar: '底部操作栏不可隐藏' },
  },
  {
    key: 'reading',
    name: '专注阅读',
    desc: '留作者卡与标签，去掉相关阅读与商品推荐，行距更松',
    scene: '长文 · 深度阅读',
    cover: 'linear-gradient(145deg, #e0f2fe 0%, #38bdf8 55%, #075985 100%)',
    showAuthorCard: true,
    showTags: true,
    showReadProgress: true,
    // 专注阅读的价值就是「读到底」，中间插推荐会打断
    showRelatedReads: false,
    showRelatedProducts: false,
    showRecommend: true,
    fixedModules: {
      body: '正文不可隐藏',
      bottomBar: '底部操作栏（点赞/收藏/评论入口）不可隐藏',
    },
  },
]

const TEMPLATE_MAP = new Map(CONTENT_DETAIL_TEMPLATES.map((t) => [t.key, t]))

export function getContentDetailTemplate(key: string): ContentDetailTemplatePreset | undefined {
  return TEMPLATE_MAP.get(String(key || '').trim().toLowerCase())
}

export function resolveContentDetailTemplateKey(raw: unknown): string {
  const s = String(raw == null ? '' : raw).trim().toLowerCase()
  return TEMPLATE_MAP.has(s) ? s : DEFAULT_CONTENT_DETAIL_CONFIG.template
}

export function resolveContentDetailTemplateName(cfg?: Partial<ContentDetailConfig> | null): string {
  const key = resolveContentDetailTemplateKey(cfg?.template)
  return getContentDetailTemplate(key)?.name || key
}

/**
 * 由模板构造完整配置（深拷贝）。
 *
 * 🔴 **没有** `showComment` 字段 —— 评论由全局功能开关控制（见文件头）。
 * 这里若加一个，就制造了第二个真相源。
 */
export function buildContentDetailTemplateConfig(key: string): ContentDetailConfig {
  const tpl = getContentDetailTemplate(key) || CONTENT_DETAIL_TEMPLATES[1]
  return {
    template: tpl.key,
    showAuthorCard: tpl.showAuthorCard,
    showTags: tpl.showTags,
    showReadProgress: tpl.showReadProgress,
    showRelatedReads: tpl.showRelatedReads,
    showRelatedProducts: tpl.showRelatedProducts,
    showRecommend: tpl.showRecommend,
  }
}

export const CONTENT_DETAIL_TEMPLATE_RESET_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'template', label: '模板键' },
  { key: 'showAuthorCard', label: '作者卡显隐' },
  { key: 'showTags', label: '标签区显隐' },
  { key: 'showReadProgress', label: '阅读进度条显隐' },
  { key: 'showRelatedReads', label: '相关阅读显隐' },
  { key: 'showRelatedProducts', label: '商品推荐显隐' },
  { key: 'showRecommend', label: '「你可能还想读」显隐' },
]

/**
 * 面板专用：某模板下哪些开关**无意义**（要置灰并说明原因）。
 *
 * simple 模板下六个区块开关全部无意义 —— 留着可调就是骗人：
 * 用户取消勾选会发现界面毫无变化。
 */
export function inertSwitchesForDetail(templateKey: string): Record<string, string> {
  if (resolveContentDetailTemplateKey(templateKey) === 'simple') {
    return {
      showAuthorCard: '极简正文模板不显示作者卡，此开关无效',
      showTags: '极简正文模板不显示标签区，此开关无效',
      showReadProgress: '极简正文模板不显示阅读进度，此开关无效',
      showRelatedReads: '极简正文模板不显示相关阅读，此开关无效',
      showRelatedProducts: '极简正文模板不显示商品推荐，此开关无效',
      showRecommend: '极简正文模板不显示推荐位，此开关无效',
    }
  }
  if (resolveContentDetailTemplateKey(templateKey) === 'reading') {
    // reading 模板本身就定义为「去掉相关阅读与商品推荐」
    return {
      showRelatedReads: '专注阅读模板刻意去掉相关阅读，此开关无效',
      showRelatedProducts: '专注阅读模板刻意去掉商品推荐，此开关无效',
    }
  }
  return {}
}