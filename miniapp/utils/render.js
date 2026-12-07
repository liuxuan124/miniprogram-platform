// utils/render.js — DSL 渲染引擎
// 将 JSON 格式的页面 DSL 解析为小程序可渲染的数据结构
// 支持数据源绑定、事件处理、样式解析

const { DatasourceService } = require('../services/datasource')
const { filterProductsByPrice, resolvePriceFilterConfig } = require('./product-price-filter')
const SystemService = require('../services/system')
const { filterTradeComponents, blockTradeNavigation, getProductEnabledSync } = require('./product-module-gate')
const { blockQaNavigation } = require('./qa-module-gate')
const { filterFormComponents, blockFormNavigation } = require('./form-module-gate')
const { isValidContentId, extractContentIdFromPath } = require('./content-id')
const { resolveTabRouteForBoundCustomPath } = require('./tab-bar-route')

// ========== 工具函数 ==========

/**
 * 支持通用「卡片阴影」(`style.shadow_*`) 的组件类型。
 *
 * 🔴 必须与后台 `admin/src/components/page-builder/styleCapability.ts` 的
 *    `SHADOW_TYPES` **逐项一致**（同一份能力清单的两端镜像，与 theme-core.js 同一类对锁）。
 *
 * 为什么要门禁（2026-10-11 实测的「幽灵阴影」）：
 *   后台的「外观 → 卡片阴影」只对这份清单里的组件渲染控件；但渲染器此前
 *   **无条件**消费 `style.shadow_*`，于是清单外组件（如笔记流）一旦在历史数据里
 *   残留了阴影值，就变成「后台看不见控件、两端却照常显示阴影」——运营找不到地方关掉。
 *   现在两端同口径：清单外组件一律不合成 box-shadow。
 */
const SHADOW_TYPES = [
  'appointment_service',
  'countdown',
  'form_entry',
  'join_group',
  'activity_entry',
  'activity_list',
  'contact_info',
  'brand_intro',
  'notice_bar',
  'product_list',
  'article_list',
  'article_feed',
  'category_nav',
]
const SHADOW_TYPE_SET = new Set(SHADOW_TYPES)

/**
 * 支持通用「组件背景」(`style.background_color`) 的组件类型。
 * 镜像 `admin/src/components/page-builder/styleCapability.ts` 的 `COMPONENT_BG_TYPES`。
 */
const COMPONENT_BG_TYPES = [
  'image_text',
  'member_card',
  'planet_feed',
  'video',
]
const COMPONENT_BG_TYPE_SET = new Set(COMPONENT_BG_TYPES)

/**
 * 支持通用「正文颜色 / 正文字号」(`style.text_color` / `style.font_size`) 的组件类型。
 * 镜像 `admin/src/components/page-builder/styleCapability.ts` 的 `GENERIC_TEXT_TYPES`，
 * 排除自带分级字号（split-text-typography）或专属排版的组件，防止历史残留字号/颜色覆盖内部样式。
 */
const GENERIC_TEXT_TYPES = [
  'image',
  'notice_bar',
  'section_title',
  'rich_text',
  'hot_news',
  'moments_feed',
  'search',
  'category_nav',
  'coupon',
  'flash_sale',
  'promo_banner',
  'video',
  'nav',
  'qa_list',
  'material_list',
]
const GENERIC_TEXT_TYPE_SET = new Set(GENERIC_TEXT_TYPES)

/** 通用外层禁止生效的 padding_* 键（BaseRenderer.surfaceStyle 硬编码四向 0px） */
const PADDING_STYLE_KEYS = new Set([
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
])

/** 明确需要按 px × 2 → rpx 换算的距离/尺寸白名单键（防止 z-index/opacity/font-weight 等非距离数字误转 rpx） */
const RPX_DISTANCE_KEYS = new Set([
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'border-radius',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
  'border-width',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'top',
  'right',
  'bottom',
  'left',
  'gap',
  'row-gap',
  'column-gap',
  'font-size',
  'letter-spacing',
])

/**
 * 判断字符串是否为图片 URL（必须有图片扩展名）
 * 避免将页面路径（如 /pages/xxx）误当成图片
 */
function isImageUrl(str) {
  if (!str || typeof str !== 'string') return false
  return str.indexOf('http') === 0 || str.indexOf('//') === 0 ||
    (str.indexOf('/') === 0 && (str.indexOf('.jpg') > -1 || str.indexOf('.png') > -1 || str.indexOf('.jpeg') > -1 || str.indexOf('.gif') > -1 || str.indexOf('.webp') > -1 || str.indexOf('.svg') > -1 || str.indexOf('.bmp') > -1))
}

// ========== 支持的全部 82 种组件类型 ==========
// 此列表须与 admin/src/types/page.ts 的 ComponentType 枚举及 dsl-renderer.wxml 渲染分支保持 1:1 同步。
const COMPONENT_TYPES = {
  SEARCH: 'search',
  NOTICE_BAR: 'notice_bar',
  CATEGORY_NAV: 'category_nav',
  BANNER: 'banner',
  IMAGE: 'image',
  NAV: 'nav',
  PRODUCT_LIST: 'product_list',
  FLASH_SALE: 'flash_sale',
  ARTICLE_LIST: 'article_list',
  ARTICLE_FEED: 'article_feed',
  NOTE_FEED: 'note_feed',
  MOMENTS_FEED: 'moments_feed',
  HOT_NEWS: 'hot_news',
  JOIN_GROUP: 'join_group',
  BRAND_HEADER: 'brand_header',
  ACTIVITY_ENTRY: 'activity_entry',
  ACTIVITY_LIST: 'activity_list',
  APPOINTMENT_SERVICE: 'appointment_service',
  MEMBER_CARD: 'member_card',
  PROMO_BANNER: 'promo_banner',
  COUPON: 'coupon',
  VIDEO: 'video',
  AUDIO: 'audio',
  WECHAT_CHANNEL: 'wechat_channel',
  BRAND_INTRO: 'brand_intro',
  IMAGE_TEXT: 'image_text',
  CONTACT_INFO: 'contact_info',
  CERTIFICATE: 'certificate',
  COUNTDOWN: 'countdown',
  FLOAT_BUTTON: 'float_button',
  RICH_TEXT: 'rich_text',
  CONTENT_PAYWALL: 'content_paywall',
  MATERIAL_LIST: 'material_list',
  MEMBER_PLAN: 'member_plan',
  QA_LIST: 'qa_list',
  SECTION_TITLE: 'section_title',
  DIVIDER: 'divider',
  SPACER: 'spacer',
  FORM_ENTRY: 'form_entry',
  CONTAINER: 'container',
  IMAGE_HOTSPOT: 'image_hotspot',
  SECTION_BG: 'section_bg',
  FEATURE_CARDS: 'feature_cards',
  IMAGE_CUBE: 'image_cube',
  CONTENT_TABS: 'content_tabs',
  PLANET_HERO: 'planet_hero',
  PLANET_TOPICS: 'planet_topics',
  PLANET_FEED: 'planet_feed',
  WARM_GREET: 'warm_greet',
  WARM_AUTHORS: 'warm_authors',
  WARM_FEATURE: 'warm_feature',
  WARM_COLUMNS: 'warm_columns',
  WARM_PLANET_REC: 'warm_planet_rec',
  WARM_FEED: 'warm_feed',
  WARM_HOME: 'warm_home',
  WARM_DISCOVER: 'warm_discover',
  WARM_PLANET: 'warm_planet',
  WARM_SHOP: 'warm_shop',
  WARM_MINE: 'warm_mine',
  // ===== 暖调装修器 22 组件（5 大类） =====
  PLANET_QA_CARD: 'planet_qa_card',
  PLANET_ASK_BANNER: 'planet_ask_banner',
  PLANET_MEMBERS_STRIP: 'planet_members_strip',
  PLANET_CHALLENGE_CARD: 'planet_challenge_card',
  PLANET_BENEFIT_CARD: 'planet_benefit_card',
  OP_CREATOR_BANNER: 'op_creator_banner',
  OP_QUOTE_CARD: 'op_quote_card',
  OP_SMART_GROUP_CARD: 'op_smart_group_card',
  OP_REFERRAL_BANNER: 'op_referral_banner',
  OP_GATED_DOWNLOAD_CARD: 'op_gated_download_card',
  H_PEEK_CAROUSEL: 'h_peek_carousel',
  H_COMPARISON_CARD: 'h_comparison_card',
  H_METRIC_STRIP: 'h_metric_strip',
  H_FILTER_CHIPS: 'h_filter_chips',
  H_SPLIT_BANNER: 'h_split_banner',
  CONTENT_FAQ_ACCORDION: 'content_faq_accordion',
  CONTENT_MINI_AUDIO: 'content_mini_audio',
  CONTENT_MILESTONE_TRACKER: 'content_milestone_tracker',
  LAYOUT_OVERLAP_WRAPPER: 'layout_overlap_wrapper',
  LAYOUT_PAPER_SHEET: 'layout_paper_sheet',
  LAYOUT_STICKY_WRAPPER: 'layout_sticky_wrapper',
  LAYOUT_FLEXIBLE_GRID: 'layout_flexible_grid',
}

/** 历史/外部组件 type 别名 → 已支持类型 */
const COMPONENT_TYPE_ALIASES = {}

function normalizeComponentType(type) {
  if (!type) return type
  return COMPONENT_TYPE_ALIASES[type] || type
}

// 需要数据源的组件类型
const DATASOURCE_COMPONENTS = [
  COMPONENT_TYPES.NOTICE_BAR,
  COMPONENT_TYPES.CATEGORY_NAV,
  COMPONENT_TYPES.PRODUCT_LIST,
  COMPONENT_TYPES.ARTICLE_LIST,
  COMPONENT_TYPES.ARTICLE_FEED,
  COMPONENT_TYPES.NOTE_FEED,
  COMPONENT_TYPES.MOMENTS_FEED,
  COMPONENT_TYPES.HOT_NEWS,
  COMPONENT_TYPES.ACTIVITY_ENTRY,
  COMPONENT_TYPES.ACTIVITY_LIST,
  COMPONENT_TYPES.APPOINTMENT_SERVICE,
  COMPONENT_TYPES.COUPON,
  COMPONENT_TYPES.FLASH_SALE,
]

/**
 * 验证 DSL 结构合法性
 * @param {Object} dsl 页面 DSL 对象
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateDSL(dsl) {
  const errors = []

  if (!dsl || typeof dsl !== 'object') {
    errors.push('DSL 必须是非空对象')
    return { valid: false, errors }
  }

  if (!dsl.components || !Array.isArray(dsl.components)) {
    errors.push('DSL 必须包含 components 数组')
  } else {
    dsl.components.forEach((comp, index) => {
      if (!comp.type) {
        errors.push(`components[${index}] 缺少 type`)
      }
      if (!comp.id) {
        errors.push(`components[${index}] 缺少 id`)
      }
      // 校验组件类型
      const validTypes = Object.values(COMPONENT_TYPES)
      const norm = normalizeComponentType(comp.type)
      if (comp.type && !validTypes.includes(norm)) {
        console.warn(`[RenderEngine] 跳过未知组件类型: ${comp.type}`)
      }
    })
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

/**
 * 解析样式对象为小程序内联样式字符串
 * @param {Object} style 样式对象
 * @returns {string} 内联样式字符串
 */
/**
 * 通用组件样式 → 行内样式串。
 *
 * @param {object} style  组件的 `component.style`
 * @param {{type?: string}} [options] 组件类型。仅用于**阴影门禁**：
 *   `shadow_*` 只对 styleCapability.SHADOW_TYPES 里的组件生效，
 *   与后台 `supportsShadow()` 同一口径（否则会出现「后台看不到控件、
 *   真机却照常渲染阴影」的幽灵阴影 —— 2026-10-11 实测）
 */
function parseStyle(style, options) {
  if (!style || typeof style !== 'object') return ''

  const type = options && options.type ? String(options.type) : ''
  const shadowAllowed = !type || SHADOW_TYPE_SET.has(type)
  const bgAllowed = !type || COMPONENT_BG_TYPE_SET.has(type)
  const textAllowed = !type || GENERIC_TEXT_TYPE_SET.has(type)

  const parts = []
  if (style.visible === false) {
    parts.push('display:none')
  }

  if (textAllowed) {
    if (style.text_color) {
      parts.push(`color: ${style.text_color}`)
    }
    if (style.font_size !== undefined && style.font_size !== null && Number(style.font_size) > 0) {
      parts.push(`font-size: ${Number(style.font_size) * 2}rpx`)
    }
  }

  let hasHorizontalMargin = false
  let hasShadow = false
  Object.entries(style).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    if (key === 'text_color' || key === 'font_size' || key === 'visible') return
    if (key === 'shadow_x' || key === 'shadow_y' || key === 'shadow_blur' || key === 'shadow_spread' || key === 'shadow_color') {
      hasShadow = true
      return
    }
    if (typeof value === 'boolean') return

    const cssKey = key
      .replace(/_/g, '-')
      .replace(/([A-Z])/g, '-$1')
      .toLowerCase()

    // 同步后台 styleCapability.ts 门禁：
    // 1) 禁止通用外层残留 padding_* 生效
    if (PADDING_STYLE_KEYS.has(cssKey)) return
    // 2) 仅 COMPONENT_BG_TYPES 允许外层 background_color
    if ((cssKey === 'background-color' || cssKey === 'background') && !bgAllowed) return
    // 3) 非通用文字能力组件不透传外层 color
    if (cssKey === 'color' && !textAllowed) return

    if (cssKey === 'margin-left' || cssKey === 'margin-right') {
      const n = typeof value === 'number' ? value : Number(value)
      if (Number.isFinite(n) ? n !== 0 : String(value).trim() !== '0') {
        hasHorizontalMargin = true
      }
    }
    const cssValue = typeof value === 'number'
      ? (RPX_DISTANCE_KEYS.has(cssKey) ? (value === 0 ? '0' : (value * 2) + 'rpx') : String(value))
      : value
    parts.push(`${cssKey}: ${cssValue}`)
  })

  // 合成暖调环境阴影（rpx = px * 2，与其它尺寸字段同一换算口径）
  // ⚠️ shadowAllowed=false（组件不在 SHADOW_TYPES）时**不合成** ——
  //    与后台一致，避免「后台无控件、真机有阴影」的幽灵阴影
  if (hasShadow && shadowAllowed) {
    const num = (v) => {
      const n = Number(v)
      return Number.isFinite(n) ? n : 0
    }
    const sx = num(style.shadow_x)
    const sy = num(style.shadow_y)
    const blur = num(style.shadow_blur)
    const spread = num(style.shadow_spread)
    const color = typeof style.shadow_color === 'string' && style.shadow_color.trim()
      ? style.shadow_color.trim()
      : 'rgba(0, 0, 0, 0)'
    if (sx !== 0 || sy !== 0 || blur !== 0 || spread !== 0) {
      parts.push(`box-shadow: ${sx * 2}rpx ${sy * 2}rpx ${blur * 2}rpx ${spread * 2}rpx ${color}`)
    }
  }

  // width:100% + 左右 margin 会撑出视口，导致整页可左右拖歪、右边贴边
  if (hasHorizontalMargin) {
    parts.push('width: auto')
    parts.push('max-width: 100%')
    parts.push('box-sizing: border-box')
  }

  return parts.join('; ')
}

/** 导航栏负边距重叠时保持在最上层（z-index 勿放入 parseStyle，会被当成 rpx） */
function appendNavStackStyle(styleString) {
  const stack = 'position: relative; z-index: 20'
  return styleString ? `${styleString}; ${stack}` : stack
}

/**
 * 解析组件的 actions 配置
 * @param {Array} actions 动作列表
 * @returns {Array} 标准化后的动作列表
 */
function parseActions(actions) {
  if (!actions || !Array.isArray(actions)) return []

  return actions.map((action) => ({
    type: action.type || 'none',
    ...action,
  }))
}

/**
 * 处理单个组件节点
 * @param {Object} component 原始 DSL 组件
 * @returns {Object} 处理后的渲染数据
 */
function processComponent(component) {
  const validTypes = Object.values(COMPONENT_TYPES)
  const normalizedType = normalizeComponentType(component.type)
  if (component.type && !validTypes.includes(normalizedType)) {
    console.warn('[RenderEngine] 跳过未知组件类型:', component.type)
    return {
      id: component.id,
      type: component.type,
      skipped: true,
      visible: false,
      props: component.props || {},
    }
  }
  if (normalizedType !== component.type) {
    component = { ...component, type: normalizedType }
  }
  // 🔴 必须传 type：parseStyle 的门禁是 `!type || SHADOW_TYPES.has(type)`，
  //    漏传 type 会让 `!type` 恒真 → 清单外组件的历史残留 shadow_* 照样合成（= 门禁形同虚设）
  let styleString = parseStyle(component.style || {}, { type: component.type })
  const rawStyle = component.style || {}
  const headerTypes = ['brand_header']
  const stackTypes = ['nav', 'product_list', 'hot_news']
  const belowTypes = ['image', 'banner']
  const isHeader = headerTypes.includes(component.type)
  const isStack = stackTypes.includes(component.type)
  const isBelow = belowTypes.includes(component.type)

  // 负边距 + z-index 打在页面原生外层，避免自定义组件叠层失效
  // 🔴 brand_header 吸顶必须高于 stackTypes(20)，否则同级 z-index:20 时后置的 product_list/nav 会盖住顶部品牌栏
  const hostParts = ['position:relative']
  if (isHeader) hostParts.push('z-index:120')
  else if (isStack) hostParts.push('z-index:20')
  else if (isBelow) hostParts.push('z-index:1')
  ;['margin_top', 'margin_bottom', 'margin_left', 'margin_right'].forEach((key) => {
    const val = rawStyle[key]
    if (val === undefined || val === null || val === '') return
    const n = Number(val)
    if (!Number.isFinite(n)) return
    hostParts.push(`${key.replace(/_/g, '-')}:${n * 2}rpx`)
  })
  const hostStyle = hostParts.join(';')

  // 内层不再重复外边距，避免双倍间距
  if (isStack || isBelow || rawStyle.margin_top || rawStyle.margin_bottom || rawStyle.margin_left || rawStyle.margin_right) {
    const innerStyle = { ...rawStyle }
    delete innerStyle.margin_top
    delete innerStyle.margin_bottom
    delete innerStyle.margin_left
    delete innerStyle.margin_right
    styleString = parseStyle(innerStyle, { type: component.type })
  }
  if (isStack && component.type !== 'brand_header') {
    // brand_header 自带 fixed 顶栏，不能注入 position:relative，否则会顶掉 fixed 并叠出空白
    styleString = appendNavStackStyle(styleString)
  }
  // image：圆角跟样式面板，显式 0 生效；未设置默认 0（勿写死 CSS 圆角）
  if (component.type === 'image') {
    const raw = component.style || {}
    const radius = raw.border_radius
    const r = radius === undefined || radius === null || radius === ''
      ? 0
      : Number(radius)
    const radiusCss = `border-radius:${(Number.isFinite(r) ? r : 0) * 2}rpx;overflow:hidden`
    styleString = styleString ? `${styleString};${radiusCss}` : radiusCss
  }
  const props = component.props || {}
  const resolvedDataSource = component.data_source || props.data_source || null
  const dataSourceTypeByComponent = {
    product_list: 'product',
    article_list: 'content',
    article_feed: 'content',
    note_feed: 'content',
    moments_feed: 'content',
    hot_news: 'content',
    activity_list: 'activity',
    activity_entry: 'activity',
    appointment_service: 'appointment_service',
    coupon: 'coupon',
    material_list: 'file',
    qa_list: 'paid_qa',
    member_plan: 'membership_plan',
  }
  let normalizedDataSource = resolvedDataSource && resolvedDataSource.type === 'api' && !resolvedDataSource.api && !(resolvedDataSource.config && resolvedDataSource.config.api)
    ? {
        ...resolvedDataSource,
        type: dataSourceTypeByComponent[component.type] || resolvedDataSource.type,
      }
    : resolvedDataSource

  // 历史页面可能未配置 data_source：按组件类型自动挂默认数据源
  if (!normalizedDataSource && dataSourceTypeByComponent[component.type]) {
    normalizedDataSource = {
      type: dataSourceTypeByComponent[component.type],
      params: {},
    }
  }

  const processed = {
    id: component.id || `comp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: component.type,
    props,
    dataSource: normalizedDataSource,
    actions: parseActions(component.actions),
    style: component.style || {},
    styleString,
    hostStyle,
    _stackClass: isHeader
      ? 'dsl-flow--header'
      : (isStack ? 'dsl-flow--stack' : (isBelow ? 'dsl-flow--below' : '')),
    visible: component.visible !== false && (component.style || {}).visible !== false,
    // 运行时数据（由数据源填充）
    runtimeData: [],
    runtimeDataLoaded: false,
    children: Array.isArray(component.children)
      ? component.children.map((child) => processComponent(child)).filter((c) => !c.skipped)
      : undefined,
  }

  return processed
}

/**
 * 解析完整页面 DSL
 * @param {Object} dsl 页面 DSL 对象
 * @returns {Object} 解析后的页面渲染数据
 */
function parseDSL(dsl) {
  const validation = validateDSL(dsl)
  if (!validation.valid) {
    console.warn('[RenderEngine] DSL 验证警告（不影响渲染）:', validation.errors)
  }

  // 解析页面级配置
  const rawPage = dsl.page || {}
  const page = {
    id: rawPage.id || '',
    name: rawPage.name || '',
    type: rawPage.type || '',
    path: rawPage.path || '',
    share_title: rawPage.share_title || '',
    share_image: rawPage.share_image || '',
    background_color: rawPage.background_color || '#f5f5f5',
    // v2 复合背景 / 底部渐隐遮罩：原样透传，消费方用 theme.resolvePageBackground 归一化
    background: rawPage.background || null,
    bottomOverlay: rawPage.bottomOverlay || null,
  }

  // 解析全局配置
  const globalConfig = {
    pull_refresh: dsl.global_config ? dsl.global_config.pull_refresh !== false : true,
    reach_bottom_load: dsl.global_config ? dsl.global_config.reach_bottom_load === true : false,
  }

  // 解析组件列表
  let components = (dsl.components || [])
    .map((comp) => processComponent(comp))
    .filter((comp) => !comp.skipped)
  try {
    const cached = SystemService.getCachedConfig()
    components = filterTradeComponents(components, cached && cached.plugins)
    components = filterFormComponents(components, cached && cached.plugins)
  } catch (e) {
    // ignore
  }

  return {
    page,
    components,
    globalConfig,
    errors: [],
  }
}

/**
 * 为组件加载数据源数据
 * @param {Object} component 处理后的组件数据
 * @param {boolean} [forceRefresh] 是否强制刷新
 * @returns {Promise<Object>} 更新后的组件数据
 */
async function loadComponentData(component, forceRefresh = false) {
  if (!component.dataSource || !component.dataSource.type) {
    return { ...component, runtimeDataLoaded: true }
  }

  // 仅特定组件类型需要数据源
  if (!DATASOURCE_COMPONENTS.includes(component.type)) {
    return { ...component, runtimeDataLoaded: true }
  }

  try {
    // 商品列表/秒杀区手动选品：把 props.product_ids 写入 dataSource，便于接口侧/客户端过滤
    let dataSource = component.dataSource
    const props = component.props || {}
    const isProductStream = component.type === 'product_list'
      && (props.display_mode === 'stream' || props.page_strategy === 'stream')
    const supportsProductIds = component.type === 'product_list' || component.type === 'flash_sale'
    if (supportsProductIds) {
      // 手动选品 id：面板双写 product_ids / manual_ids，历史页面可能只有其一
      const ids = (Array.isArray(props.product_ids) && props.product_ids.length)
        ? props.product_ids
        : (Array.isArray(props.manual_ids) ? props.manual_ids : [])
      const extraParams = isProductStream ? { display_mode: 'stream' } : {}
      if (ids.length) {
        const idStr = ids.map((id) => String(id)).join(',')
        dataSource = {
          ...dataSource,
          params: { ...(dataSource.params || {}), status: 'on_sale', ids: idStr, ...extraParams },
          query: { ...(dataSource.query || {}), status: 'on_sale', ids: idStr, ...extraParams },
        }
      } else if (isProductStream) {
        dataSource = {
          ...dataSource,
          params: { ...(dataSource.params || {}), ...extraParams },
          query: { ...(dataSource.query || {}), ...extraParams },
        }
      }
    }

    // 限制数据量，避免 setData 过大；热门资讯需多取一点做前端排序/日期筛选
    const limit = Math.max(Number(props.limit || 10), 1)
    const feedPageSize = Math.max(Number(props.page_size || 10), 5)
    const priceFilter = component.type === 'product_list'
      ? resolvePriceFilterConfig(props)
      : { mode: 'all' }
    const MAX_ITEMS = component.type === 'coupon'
      // 🔴 优惠券必须多取一些：组件支持「面额从大到小 / 即将过期优先」排序，
      //    排序是在客户端对这批发完的券做的。原来沿用默认 10 条 →
      //    券库超过 10 张时，真机只能在前 10 条里挑最大的，
      //    而画布（后台接口取 50 条）能看见第 11~50 名 → 「画布有券、真机没有」。
      ? 50
      : (component.type === 'hot_news'
        ? Math.max(limit, 12)
        : (component.type === 'article_feed' || component.type === 'note_feed'
          ? feedPageSize
          : (component.type === 'product_list' && isProductStream
            ? feedPageSize
            : (component.type === 'product_list' && priceFilter.mode !== 'all'
              ? Math.min(Math.max(limit * 5, 30), 50)
              : Math.max(limit, 10)))))
    // 数据源层不能再写死“首页 6 条”：商城等页面应尊重当前组件的显式数量。
    // 仍传入上限，避免接口结果未经约束直接进入 setData。
    const data = await DatasourceService.fetchData(dataSource, forceRefresh, MAX_ITEMS)
    let trimmed = Array.isArray(data) ? data.slice(0, MAX_ITEMS) : data

    // 信息流：按标题去重，避免导入脏数据重复刷屏
    if ((component.type === 'article_feed' || component.type === 'note_feed' || component.type === 'moments_feed')
      && Array.isArray(trimmed)) {
      const seenTitle = {}
      trimmed = trimmed.filter((item) => {
        const title = String((item && (item.title || item.name)) || '').trim().toLowerCase()
        if (!title) return true
        if (seenTitle[title]) return false
        seenTitle[title] = true
        return true
      })
    }

    if (component.type === 'hot_news' && Array.isArray(trimmed)) {
      const ds = dataSource || {}
      const q = { ...(ds.query || {}), ...(ds.params || {}) }
      const publishDate = String(q.publish_date || '').trim()
      if (publishDate) {
        trimmed = trimmed.filter((item) => {
          const raw = String(item.publishedAt || item.publishTime || item.publish_time || item.createTime || item.createdAt || '')
          return raw.indexOf(publishDate) === 0
        })
      }
      const sortBy = String(q.sort_by || 'popular')
      if (sortBy === 'popular') {
        trimmed = trimmed.slice().sort((a, b) => (Number(b.viewCount || b.view_count || 0) || 0) - (Number(a.viewCount || a.view_count || 0) || 0))
      } else if (sortBy === 'newest') {
        trimmed = trimmed.slice().sort((a, b) => {
          const ta = new Date(String(a.publishedAt || a.publishTime || a.createTime || 0).replace(/-/g, '/')).getTime() || 0
          const tb = new Date(String(b.publishedAt || b.publishTime || b.createTime || 0).replace(/-/g, '/')).getTime() || 0
          return tb - ta
        })
      }
      trimmed = trimmed.slice(0, limit)
    }

    // 商品列表：按售价筛选后再截断
    if (component.type === 'product_list' && Array.isArray(trimmed)) {
      if (priceFilter.mode !== 'all') {
        trimmed = filterProductsByPrice(trimmed, priceFilter)
      }
      if (!isProductStream) {
        trimmed = trimmed.slice(0, limit)
      } else {
        trimmed = trimmed.slice(0, feedPageSize)
      }
    }

    // 接口失败/空列表时，手动选品回退到 DSL 内保存的 items
    if (supportsProductIds) {
      const ids = (Array.isArray(props.product_ids) && props.product_ids.length)
        ? props.product_ids.map((id) => String(id))
        : (Array.isArray(props.manual_ids) ? props.manual_ids.map((id) => String(id)) : [])
      const sliceCap = isProductStream && ids.length
        ? Math.max(ids.length, Array.isArray(props.items) ? props.items.length : 0, feedPageSize)
        : Math.max(Number(props.limit || MAX_ITEMS), 1)
      if ((!trimmed || !trimmed.length) && Array.isArray(props.items) && props.items.length) {
        trimmed = props.items.slice(0, sliceCap)
      } else if (ids.length && Array.isArray(trimmed) && trimmed.length) {
        const map = {}
        trimmed.forEach((item) => {
          if (item && item.id != null) map[String(item.id)] = item
        })
        const ordered = ids.map((id) => map[String(id)]).filter(Boolean)
        if (ordered.length) trimmed = ordered.slice(0, sliceCap)
      }
    }

    return {
      ...component,
      runtimeData: trimmed,
      runtimeDataLoaded: true,
    }
  } catch (err) {
    console.error('[RenderEngine] 组件数据源加载失败:', component.id, err)
    const props = (component && component.props) || {}
    const fallback = (component.type === 'product_list' && Array.isArray(props.items))
      ? props.items.slice(0, Math.max(Number(props.limit || 10), 1))
      : []
    return {
      ...component,
      runtimeData: fallback,
      runtimeDataLoaded: true,
    }
  }
}

/**
 * 批量加载所有组件的数据源
 * @param {Array} components 组件列表
 * @param {boolean} [forceRefresh] 是否强制刷新
 * @returns {Promise<Array>} 更新后的组件列表
 */
async function loadAllComponentData(components, forceRefresh = false) {
  let list = Array.isArray(components) ? components : []
  try {
    const cached = SystemService.getCachedConfig()
    list = filterTradeComponents(list, cached && cached.plugins)
    list = filterFormComponents(list, cached && cached.plugins)
  } catch (e) {
    // ignore
  }
  const tasks = list.map(async (comp) => {
    const loaded = await loadComponentData(comp, forceRefresh)
    const childKeys = ['children', 'components']
    for (let i = 0; i < childKeys.length; i++) {
      const key = childKeys[i]
      const nested = loaded && loaded[key]
      if (Array.isArray(nested) && nested.length) {
        loaded[key] = await loadAllComponentData(nested, forceRefresh)
      }
    }
    return loaded
  })
  // 与各组件自身数据源并发拉取 warm_home 聚合数据，避免串行多等一轮 RTT
  let warmHomeTask = null
  let applyWarmHomeView = null
  try {
    const warmRuntime = require('./warm-home-runtime')
    if (warmRuntime && typeof warmRuntime.fetchWarmHomeView === 'function') {
      warmHomeTask = warmRuntime.fetchWarmHomeView(list).catch(() => null)
      applyWarmHomeView = warmRuntime.applyWarmHomeView
    }
  } catch (e) { /* ignore */ }

  const [loaded, warmView] = await Promise.all([
    Promise.all(tasks),
    warmHomeTask || Promise.resolve(null),
  ])
  if (applyWarmHomeView && warmView) {
    return applyWarmHomeView(loaded, warmView)
  }
  return loaded
}

// ========== 事件处理 ==========

const TAB_PAGE_PATHS = [
  '/pages/index/index',
  '/pages/discover/discover',
  '/pages/planet/planet',
  '/pages/shop/shop',
  '/pages/mine/mine',
]

function normalizeRoutePath(path) {
  if (!path || typeof path !== 'string') return ''
  const trimmed = path.trim()
  if (!trimmed) return ''
  return trimmed.startsWith('/') ? trimmed : '/' + trimmed
}

function stripQuery(path) {
  return normalizeRoutePath(path).split('?')[0]
}

function parseQuery(path) {
  const raw = normalizeRoutePath(path)
  const idx = raw.indexOf('?')
  if (idx < 0) return {}
  const query = {}
  raw.slice(idx + 1).split('&').forEach((pair) => {
    if (!pair) return
    const [k, v = ''] = pair.split('=')
    if (k) query[decodeURIComponent(k)] = decodeURIComponent(v)
  })
  return query
}

function isTabPage(path) {
  return TAB_PAGE_PATHS.includes(stripQuery(path))
}

function rewriteUnregisteredPage(path) {
  const url = normalizeRoutePath(path)
  const base = stripQuery(url)
  if (!base) return url
  // 兼容已拼成 /pages/custom/custom?path=... 的历史会员/资料库入口，统一收口到原生页
  if (base === '/pages/custom/custom') {
    const q = parseQuery(url)
    let decodedPath = String(q.path || '')
    try { decodedPath = decodeURIComponent(decodedPath) } catch (_) {}
    const logicalPath = decodedPath.replace(/^\/+/, '')
    if (logicalPath === 'pages/custom/motai-member') {
      return '/pkg-user/member-center/member-center'
    }
    if (
      logicalPath === 'pages/custom/motai-library'
      || logicalPath === 'pages/custom/motai-resources'
      || logicalPath === 'pages/custom/motai-materials'
      || logicalPath === 'pages/custom/resources'
      || logicalPath === 'pages/custom/materials'
    ) {
      return '/pkg-content/resources/resources'
    }
    return url
  }
  const query = url.includes('?') ? url.slice(url.indexOf('?')) : ''

  // 常见错误主包路径 → 分包真实路径（避免点击无反应 / navigateTo fail）
  const PAGE_ALIASES = {
    '/pages/content-detail/content-detail': '/pkg-content/content-detail/content-detail',
    '/pages/product-detail/product-detail': '/pkg-content/product-detail/product-detail',
    '/pages/moment-detail/moment-detail': '/pkg-content/moment-detail/moment-detail',
    '/pages/question-ask/question-ask': '/pkg-content/question-ask/question-ask',
    '/pages/question-detail/question-detail': '/pkg-content/question-detail/question-detail',
    '/pages/cart/cart': '/pkg-content/cart/cart',
    '/pages/order-create/order-create': '/pkg-content/order-create/order-create',
    '/pages/content-list/content-list': '/pkg-content/content-list/content-list',
    '/pages/knowledge-mall/knowledge-mall': '/pkg-content/knowledge-mall/knowledge-mall',
    '/pages/product-list/product-list': '/pkg-content/product-list/product-list',
    '/pages/planet-list/planet-list': '/pkg-content/planet-list/planet-list',
    '/pages/planet-intro/planet-intro': '/pkg-content/planet-intro/planet-intro',
    '/pages/planet-feed/planet-feed': '/pkg-content/planet-feed/planet-feed',
    '/pages/author-list/author-list': '/pkg-content/author-list/author-list',
    '/pages/author-feed/author-feed': '/pkg-content/author-feed/author-feed',
    '/pages/resources/resources': '/pkg-content/resources/resources',
    '/pages/file-preview/file-preview': '/pkg-content/file-preview/file-preview',
    '/pages/join/join': '/pkg-content/join/join',
    '/pages/share/share': '/pkg-content/share/share',
    '/pages/contribute/contribute': '/pkg-content/contribute/contribute',
    '/pages/states/states': '/pkg-content/states/states',
    '/pages/tab-hub/tab-hub': '/pkg-content/tab-hub/tab-hub',
    '/pages/service-chat/service-chat': '/pkg-user/service-chat/service-chat',
    '/pages/favorites/favorites': '/pkg-user/favorites/favorites',
    '/pages/feedback/feedback': '/pkg-user/feedback/feedback',
    '/pages/settings/settings': '/pkg-user/settings/settings',
    '/pages/member-center/member-center': '/pkg-user/member-center/member-center',
    '/pages/agreement/agreement': '/pkg-user/agreement/agreement',
    '/pages/order-detail/order-detail': '/pkg-trade/order-detail/order-detail',
    '/pages/order-list/order-list': '/pkg-trade/order-list/order-list',
    '/pages/order-paid/order-paid': '/pkg-trade/order-paid/order-paid',
    '/pages/reviews/reviews': '/pkg-trade/reviews/reviews',
    '/pages/write-review/write-review': '/pkg-trade/write-review/write-review',
    '/pages/appointment-calendar/appointment-calendar': '/pkg-trade/appointment-calendar/appointment-calendar',
    '/pages/appointment-book/appointment-book': '/pkg-trade/appointment-book/appointment-book',
    '/pages/notices/notices': '/pkg-user/notices/notices',
    '/pages/coupon-list/coupon-list': '/pkg-user/coupon-list/coupon-list',
    '/pages/points-log/points-log': '/pkg-user/points-log/points-log',
    '/pages/address-list/address-list': '/pkg-user/address-list/address-list',
    '/pages/my-appointments/my-appointments': '/pkg-user/my-appointments/my-appointments',
    '/pages/appointment-list/appointment-list': '/pkg-user/appointment-list/appointment-list',
    '/pages/sign-in/sign-in': '/pkg-user/sign-in/sign-in',
    '/pages/activity-list/activity-list': '/pkg-extra/activity-list/activity-list',
    '/pages/activity-detail/activity-detail': '/pkg-extra/activity-detail/activity-detail',
    '/pages/qa/qa': '/pkg-content/question-detail/question-detail',
    // ── 2026-10-05 补：以下 6 条是历史遗留死链，目录从不存在，点了报「页面不存在」──
    // 线上 mp_page_version 实测仍有引用（content/list 7、product/list 7、
    // qa-list/qa-list 5、ask/ask 4 条），故兜底到真实存在的落点。
    //
    // ⚠️ 落点只能是「app.json 注册的真实文件页」或「custom 宿主页 + ?path=」形式。
    //    `/pages/custom/motai-qa` 这种写法是**错的**：`pages/custom/` 下只有
    //    custom.js 一个宿主页，motai-qa 是 `mp_page.path` 里的**数据库 DSL 路径**，
    //    不是文件系统页面。而且 PAGE_ALIASES 在下面 713 行就 return 了，
    //    会绕过 717-719 的 `/pages/custom/*` → `custom?path=` 兜底，等于自己把兜底堵死。
    //    正确写法见下面 3 条（custom + encodeURIComponent）。
    '/pages/content/list': '/pkg-content/content-list/content-list',
    '/pages/product/list': '/pkg-content/product-list/product-list',
    '/pages/qa-list/qa-list': '/pages/custom/custom?path=' + encodeURIComponent('pages/custom/motai-qa'),
    '/pages/ask/ask': '/pkg-content/question-ask/question-ask',
    // 后台 stores/page.ts 的 Nav 组件默认 seed 仍在生成这 2 条，一并兜底
    '/pages/member/index': '/pkg-user/member-center/member-center',
    '/pages/custom/motai-member': '/pkg-user/member-center/member-center',
    // 统一将简版资料库自定义页收口到完整版原生资料库，消除两套资料库往返死循环
    '/pages/custom/motai-library': '/pkg-content/resources/resources',
    '/pages/custom/motai-resources': '/pkg-content/resources/resources',
    '/pages/custom/motai-materials': '/pkg-content/resources/resources',
    '/pages/custom/resources': '/pkg-content/resources/resources',
    '/pages/custom/materials': '/pkg-content/resources/resources',
    '/pages/activity/list': '/pkg-extra/activity-list/activity-list',
  }
  if (PAGE_ALIASES[base]) {
    return PAGE_ALIASES[base] + query
  }


  if (base.startsWith('/pages/custom/') || base.startsWith('/pages/activity/')) {
    const logical = base.replace(/^\//, '')
    return '/pages/custom/custom?path=' + encodeURIComponent(logical) + (query ? '&' + query.slice(1) : '')
  }
  return url
}

function navigatePage(path) {
  if (blockTradeNavigation(path)) return
  if (blockQaNavigation(path)) return
  if (blockFormNavigation(path)) return

  const rawPath = String(path || '')
  if (rawPath.indexOf('content-detail') >= 0 && !isValidContentId(extractContentIdFromPath(rawPath))) {
    wx.showToast({ title: '内容暂不可用', icon: 'none' })
    return
  }

  const customBase = stripQuery(normalizeRoutePath(path))
  if (customBase.startsWith('/pages/custom/')) {
    const tabRoute = resolveTabRouteForBoundCustomPath(customBase)
    if (tabRoute) {
      wx.switchTab({ url: tabRoute })
      return
    }
  }

  let url = rewriteUnregisteredPage(path)
  if (!url) return

  // 旧商城/内容 Tab 路径统一改写到现网五 Tab
  {
    const q = parseQuery(url)
    const qs = Object.keys(q).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(q[k])}`).join('&')
    const base0 = stripQuery(url)
    if (base0 === '/pkg-content/product-list/product-list' || base0 === '/pkg-content/knowledge-mall/knowledge-mall') {
      if (!getProductEnabledSync()) {
        wx.switchTab({ url: '/pages/discover/discover' })
        return
      }
      url = '/pages/shop/shop' + (qs ? '?' + qs : '')
    } else if (base0 === '/pkg-content/content-list/content-list') {
      // 带快讯/分类/标签等定向筛选参数时，放行直达内容列表页，不再强行跳无关的发现 Tab
      const hasScopedFilter = !!(
        q.from === 'hot_news'
        || q.categoryId
        || q.category_id
        || q.tag
        || q.contentType
        || q.content_type
        || q.source
      )
      if (!hasScopedFilter) {
        url = '/pages/discover/discover' + (qs ? '?' + qs : '')
      }
    }
  }

  if (isTabPage(url)) {
    const query = parseQuery(url)
    let base = stripQuery(url)
    if (
      !getProductEnabledSync()
      && base === '/pages/shop/shop'
    ) {
      wx.switchTab({ url: '/pages/discover/discover' })
      return
    }
    // switchTab 不支持 query，暂存给目标 Tab 页 onShow 读取
    if (Object.keys(query).length) {
      try {
        wx.setStorageSync('__tab_query__' + base, query)
      } catch (e) { /* ignore */ }
    }
    wx.switchTab({
      url: base,
      fail: () => {
        console.warn('[RenderEngine] Tab 页面跳转失败:', url)
      },
    })
    return
  }

  wx.navigateTo({
    url,
    fail: () => {
      console.warn('[RenderEngine] 页面跳转失败:', url)
    },
  })
}

/**
 * 与装修器 LinkPicker 一致：link_type + link_url / link
 * @param {Object} fields 组件 props 或条目字段
 * @returns {{ type: string, path?: string, url?: string, number?: string, appid?: string }|null}
 */
function resolveLinkAction(fields) {
  if (!fields || typeof fields !== 'object') return null
  const legacyLink = String(fields.link || '').trim()
  let type = String(fields.link_type || fields.type || fields.jump_type || '').trim().toLowerCase()
  let target = String(fields.link_url || fields.target || fields.jump_url || fields.url || fields.phone || '').trim()
  if (!type && legacyLink) {
    type = /^https?:\/\//i.test(legacyLink) ? 'url' : 'page'
    target = target || legacyLink
  }
  if (!target && legacyLink) target = legacyLink
  if (type === 'none' || !target) return null
  if (type === 'url') type = 'webview'
  if (type === 'webview' || /^https?:\/\//i.test(target)) {
    const url = /^https?:\/\//i.test(target) ? target : `https://${target}`
    return { type: 'webview', url }
  }
  if (type === 'phone') return { type: 'phone', number: target }
  if (type === 'miniapp') {
    return { type: 'miniapp', appid: target, path: String(fields.path || fields.miniapp_path || '') }
  }
  return { type: 'page', path: target }
}

function executeLinkFields(fields) {
  const action = resolveLinkAction(fields)
  if (action) executeAction(action)
}

/**
 * 执行动作
 * @param {Object} action 动作配置 { type, ... }
 */
function executeAction(action) {
  if (!action || !action.type) return

  switch (action.type) {
    case 'page':
      // 页面跳转
      if (action.path) {
        navigatePage(action.path)
      }
      break

    case 'webview':
      // WebView 跳转
      if (action.url) {
        wx.navigateTo({
          url: '/pkg-user/webview/webview?url=' + encodeURIComponent(action.url),
        })
      }
      break

    case 'miniapp':
      // 跳转其他小程序
      if (action.appid) {
        wx.navigateToMiniProgram({
          appId: action.appid,
          path: action.path || '',
          fail: (err) => {
            console.warn('[RenderEngine] 跳转小程序失败:', err)
          },
        })
      }
      break

    case 'phone':
      // 拨打电话
      if (action.number) {
        wx.makePhoneCall({
          phoneNumber: action.number,
          fail: (err) => {
            console.warn('[RenderEngine] 拨打电话失败:', err)
          },
        })
      }
      break

    case 'copy':
      // 复制文本
      if (action.text) {
        wx.setClipboardData({
          data: action.text,
          success() {
            wx.showToast({ title: '已复制', icon: 'success' })
          },
        })
      }
      break

    case 'share':
      // 触发分享（需要页面配合 onShareAppMessage）
      // 通过 triggerEvent 通知页面
      break

    default:
      console.warn('[RenderEngine] 未知动作类型:', action.type)
  }
}

/**
 * 执行组件的第一个动作
 * @param {Array} actions 动作列表
 */
function executeFirstAction(actions) {
  if (!actions || !actions.length) return
  executeAction(actions[0])
}

/**
 * 根据动作类型和参数执行
 * @param {string} type 动作类型
 * @param {Object} params 动作参数
 */
function executeActionByType(type, params) {
  executeAction({ type, ...params })
}

/**
 * 兼容旧版 executeEvent
 * @param {Object} eventConfig 事件配置 { action, params }
 * @param {Object} context 页面上下文
 */
function executeEvent(eventConfig, context) {
  if (!eventConfig) return

  // 新格式：{ action, params } 映射到 executeAction
  if (eventConfig.action) {
    const action = {
      type: eventConfig.action,
      ...eventConfig.params,
    }
    // 兼容旧版 action 名称映射
    const actionMap = {
      navigate: 'page',
      redirect: 'page',
      call: 'phone',
    }
    if (actionMap[action.type]) {
      if (action.type === 'navigate' || action.type === 'redirect') {
        action.path = action.path || action.url
      }
      action.type = actionMap[action.type]
    }
    executeAction(action)
    return
  }

  // 旧格式兼容
  if (eventConfig.type) {
    executeAction(eventConfig)
  }
}

/**
 * 根据组件 ID 查找组件
 * @param {Array} components 组件列表
 * @param {string} id 组件 ID
 * @returns {Object|null}
 */
function findComponentById(components, id) {
  for (const comp of components) {
    if (comp.id === id) return comp
  }
  return null
}

/**
 * 更新组件属性
 * @param {Array}  components 组件列表
 * @param {string} id         组件 ID
 * @param {Object} newProps   新属性
 * @returns {Array} 更新后的组件列表
 */
function updateComponent(components, id, newProps) {
  return components.map((comp) => {
    if (comp.id === id) {
      const updatedStyle = { ...comp.style, ...(newProps.style || {}) }
      return {
        ...comp,
        props: { ...comp.props, ...newProps },
        style: updatedStyle,
        styleString: comp.type === 'nav' || comp.type === 'product_list'
          ? appendNavStackStyle(parseStyle(updatedStyle, { type: comp.type }))
          : parseStyle(updatedStyle, { type: comp.type }),
      }
    }
    return comp
  })
}

module.exports = {
  COMPONENT_TYPES,
  DATASOURCE_COMPONENTS,
  SHADOW_TYPES,
  COMPONENT_BG_TYPES,
  GENERIC_TEXT_TYPES,
  RPX_DISTANCE_KEYS,
  isImageUrl,
  validateDSL,
  parseStyle,
  appendNavStackStyle,
  parseActions,
  processComponent,
  parseDSL,
  loadComponentData,
  loadAllComponentData,
  resolveLinkAction,
  executeLinkFields,
  executeAction,
  navigatePage,
  executeFirstAction,
  executeActionByType,
  executeEvent,
  findComponentById,
  updateComponent,
}
