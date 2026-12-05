// components/dsl-article-feed/dsl-article-feed.js — 文章流（全站无限加载 + 可选分类 Tab）
const { executeAction } = require('../../utils/render')
const { get } = require('../../utils/request')
const { resolveArticleCover } = require('../../utils/article-cover')
const { isValidContentId } = require('../../utils/content-id')
const { resolveSourceLabel, resolveSourceTag, filterBySourceKeys } = require('../../utils/dsl-source-tag')
const { filterByContentTags, primaryTagQueryParam } = require('../../utils/dsl-content-tag-filter')

function applyListEnhancements(rows, config) {
  const cfg = config || {}
  let list = rows || []
  if (cfg.show_source_tag === true && Array.isArray(cfg.source_filter) && cfg.source_filter.length) {
    list = filterBySourceKeys(list, cfg.source_filter)
  }
  if (cfg.show_source_tag === true) {
    list = list.map((item) => {
      // 🔴 2026-10-06：sourceTagLabel（旧字段，无配色）保留不动，
      // 新增 sourceTag* 四件套供 wxml 直接用 —— 此前 wxml 渲染的是 item.source，
      // 导致后台配的文案/配色在真机上完全没生效，且关掉开关也照样显示。
      const tag = resolveSourceTag(item, cfg)
      return {
        ...item,
        source: item.source || item.categoryName || item.category_name || '',
        sourceTagLabel: resolveSourceLabel(item, cfg.source_labels),
        sourceTagText: tag.text,
        sourceTagKey: tag.key,
        sourceTagBg: tag.bg,
        sourceTagFg: tag.fg,
        sourceTagColored: tag.colored,
      }
    })
  } else {
    // 开关关闭：把展示字段清空，wxml 用 sourceTagText 判空即可不再渲染
    list = list.map((item) => ({
      ...item,
      sourceTagLabel: '',
      sourceTagText: '',
      sourceTagKey: '',
      sourceTagBg: '',
      sourceTagFg: '',
      sourceTagColored: false,
    }))
  }
  return filterByContentTags(list, cfg)
}

function formatPublishDateTime(value) {
  if (value == null || value === '') return ''
  const raw = String(value).trim()
  const matched = raw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/)
  if (matched) return matched[1] + ' ' + matched[2]
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const normalized = (raw.indexOf('T') >= 0 || raw.indexOf('-') >= 0) ? raw.replace(/-/g, '/') : raw
  const d = new Date(normalized)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

function normalizeArticleItem(item, index) {
  const cover = resolveArticleCover(item)
  const rawId = item.id != null ? item.id : (item.contentId != null ? item.contentId : item.content_id)
  const id = isValidContentId(rawId) ? String(rawId) : ''
  return {
    id,
    navigable: !!id,
    title: item.title || item.name || '文章标题',
    name: item.name || item.title || '文章标题',
    cover_url: cover,
    image: cover,
    link_url: item.link_url || '',
    created_at: formatPublishDateTime(item.publishedAt || item.publishTime || item.publish_time || item.createTime || item.createdAt || item.created_at),
    publish_time: formatPublishDateTime(item.publishedAt || item.publishTime || item.publish_time || item.createTime || item.createdAt || item.created_at),
    source: item.source || item.categoryName || item.category_name || '',
    sourceTag: item.sourceTag || item.source_tag || '',
    tags: item.tags || item.tagList || item.tag_list,
    summary: String(item.summary || item.excerpt || item.subtitle || '').trim(),
    categoryId: item.categoryId != null ? String(item.categoryId) : (item.category_id != null ? String(item.category_id) : ''),
    categoryName: item.categoryName || item.category_name || '',
    // —— 卡片要素（本轮新增）——
    // 专栏 / 话题胶囊
    columnName: String(item.columnName || item.column_name || item.column || '').trim(),
    // 作者认证
    authorName: String(item.authorName || item.author_name || '').trim(),
    authorAvatar: item.authorAvatar || item.author_avatar || '',
    authorVerified: Number(item.authorVerified || item.author_verified || 0) === 1,
    // 互动热度
    likeCount: Number(item.likeCount || item.like_count || 0) || 0,
    viewCount: Number(item.viewCount || item.view_count || 0) || 0,
    // 预估阅读时长（分钟）：后端没给时按摘要字数粗估，约 400 字/分钟
    readingMinutes:
      Number(item.readingMinutes || item.reading_minutes || 0) ||
      (String(item.summary || item.excerpt || '').trim()
        ? Math.max(1, Math.round(String(item.summary || item.excerpt || '').trim().length / 400))
        : 0),
    // 状态角标标记
    isOriginal: Number(item.isOriginal || item.is_original || 0) === 1,
    isPinned: Number(item.isPinned || item.is_pinned || 0) === 1,
    isFeatured: Number(item.isFeatured || item.is_featured || 0) === 1,
    isLatest: Number(item.isLatest || item.is_latest || 0) === 1,
    isDeepReport: Number(item.isDeepReport || item.is_deep_report || 0) === 1,
    hasAudio: Number(item.hasAudio || item.has_audio || 0) === 1,
    hasVideo: Number(item.hasVideo || item.has_video || 0) === 1,
    isMemberOnly: Number(item.isMemberOnly || item.is_member_only || 0) === 1,
    isFreeLimited: Number(item.isFreeLimited || item.is_free_limited || 0) === 1,
  }
}

function calcPageSize(config) {
  const raw = Number(config && config.page_size)
  if (Number.isFinite(raw) && raw >= 5) return Math.min(raw, 30)
  try {
    const info = require('../../utils/system-info').getWindowInfo()
    const h = Number(info.windowHeight) || 667
    const layout = (config && config.layout) || 'list'
    let itemH = 76
    if (layout === 'compact') itemH = 56
    if (layout === 'card') itemH = 200
    if (layout === 'overlay') itemH = 220
    if (layout === 'magazine') itemH = 140
    if (layout === 'grid') itemH = 130
    if (layout === 'editorial') itemH = 88
    const n = Math.ceil(h / itemH) + 2
    return Math.max(5, Math.min(n, 30))
  } catch (e) {
    return 10
  }
}

function extractRecords(data) {
  if (!data) return []
  if (Array.isArray(data.records)) return data.records
  if (Array.isArray(data.list)) return data.list
  if (Array.isArray(data)) return data
  return []
}

function resolveHasMore(data, page, pageSize, fetchedLen) {
  if (data && typeof data.total === 'number' && data.total >= 0) {
    return page * pageSize < data.total
  }
  if (data && typeof data.pages === 'number' && data.pages > 0) {
    return page < data.pages
  }
  return fetchedLen >= pageSize
}

const { getPrimaryColor } = require('../../utils/theme')

function resolveThemePrimary() {
  return getPrimaryColor()
}

function hexToRgba(hex, alpha) {
  const raw = String(hex || '').replace('#', '').trim()
  if (!raw) return `rgba(0, 47, 167, ${alpha})`
  const full = raw.length === 3
    ? raw.split('').map((c) => c + c).join('')
    : raw.slice(0, 6)
  const num = parseInt(full, 16)
  if (Number.isNaN(num)) return `rgba(0, 47, 167, ${alpha})`
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function buildActiveTabStyle(primary, cfg) {
  const c = cfg || {}
  const brand = primary || getPrimaryColor()
  const tabStyle = c.tab_style || 'pill'
  const color = c.tab_inherit_brand === false
    ? ((c.tab_active_color || '').trim() || brand)
    : brand
  if (tabStyle === 'underline') {
    const indColor = (c.tab_indicator_color || '').trim() || color
    const rawIndSize = Number(c.tab_indicator_size)
    const indSizePx = Number.isFinite(rawIndSize) && rawIndSize > 0 ? rawIndSize : 2
    return `color:${color};box-shadow:inset 0 -${indSizePx * 2}rpx 0 0 ${indColor};font-weight:700;`
  }
  if (c.tab_inherit_brand === false) {
    const bg = (c.tab_active_bg || '').trim()
    return `color:${color};${bg ? `background:${bg};` : ''}font-weight:700;`
  }
  if (tabStyle === 'segmented') {
    return `color:${brand};background:#fff;font-weight:700;`
  }
  return `color:${brand};background:${hexToRgba(brand, 0.12)};font-weight:700;`
}

/**
 * 导航容器与分类项样式串（2026-10-07）。
 * 全部字段缺省时输出空串 → 继续走 wxss 里各形态的原样式 → 旧页面不变。
 */
function buildTabsStyle(c) {
  const cfg = c || {}
  const bar = []
  const tab = []
  // ── 导航容器 ──
  if (cfg.tab_bg) bar.push(`background:${cfg.tab_bg};`)
  if (cfg.tab_divider_color) bar.push(`border-bottom:1rpx solid ${cfg.tab_divider_color};`)
  if (typeof cfg.tab_radius === 'number' && cfg.tab_radius > 0) bar.push(`border-radius:${cfg.tab_radius * 2}rpx;`)
  const px = typeof cfg.tab_padding_x === 'number' ? cfg.tab_padding_x : null
  if (px !== null) bar.push(`padding-left:${px * 2}rpx;`, `padding-right:${px * 2}rpx;`)
  const py = typeof cfg.tab_padding_y === 'number' ? cfg.tab_padding_y : null
  if (py !== null) bar.push(`padding-top:${py * 2}rpx;`, `padding-bottom:${py * 2}rpx;`)
  const mb = typeof cfg.tab_margin_bottom === 'number' ? cfg.tab_margin_bottom : null
  if (mb !== null) bar.push(`margin-bottom:${mb * 2}rpx;`)
  // ── 分类项 ──
  const gap = typeof cfg.tab_gap === 'number' ? cfg.tab_gap : null
  if (gap !== null) tab.push(`margin-right:${gap * 2}rpx;`)
  const ipx = typeof cfg.tab_item_padding_x === 'number' ? cfg.tab_item_padding_x : null
  if (ipx !== null) tab.push(`padding-left:${ipx * 2}rpx;`, `padding-right:${ipx * 2}rpx;`)
  const ir = typeof cfg.tab_item_radius === 'number' ? cfg.tab_item_radius : null
  if (ir !== null) tab.push(`border-radius:${ir * 2}rpx;`)
  if (typeof cfg.tab_font_size === 'number' && cfg.tab_font_size !== 14) tab.push(`font-size:${cfg.tab_font_size * 2}rpx;`)
  if (typeof cfg.tab_font_weight === 'number' && cfg.tab_font_weight !== 400) tab.push(`font-weight:${cfg.tab_font_weight};`)
  if (cfg.tab_text_color) tab.push(`color:${cfg.tab_text_color};`)
  return { bar: bar.join(''), tab: tab.join('') }
}

/** 导航形态 → wxss 修饰类后缀 */
function buildTabStyleClass(cfg) {
  const s = (cfg && cfg.tab_style) || 'pill'
  return ['pill', 'underline', 'segmented'].indexOf(s) >= 0 ? s : 'pill'
}

Component({
  properties: {
    config: { type: Object, value: {} },
    runtimeData: { type: Array, value: [] },
    actions: { type: Array, value: [] },
    styleString: { type: String, value: '' },
  },

  data: {
    displayData: [],
    titleStyle: '',
    metaStyle: '',
    listStyle: '',
    itemCardStyle: '',
    coverStyle: '',
    layout: 'list',
    // —— 本轮新增的卡片要素派生字段 ——
    hideCover: false,
    coverOnLeft: false,
    dividerStyle: 'line',
    badgeTypes: [],
    badgePosition: 'meta',
    metricTypes: [],
    showColumnTag: false,
    showCta: false,
    ctaText: '阅读全文 →',
    showAuthor: false,
    showExcerpt: false,
    excerptLines: 2,
    excerptColor: '#666666',
    loading: false,
    loadingMore: false,
    tabLoading: false,
    hasMore: true,
    page: 0,
    footerText: '',
    showCategoryTabs: false,
    // 导航形态与外观（2026-10-07 新增；必须在 data 里显式声明，
    // 契约脚本用 `(\w+):` 提取字段，简写 `tabStyleClass,` 抓不到）
    tabStyleClass: 'pill',
    tabsBarStyle: '',
    tabsItemStyle: '',
    categoryTabs: [],
    activeTabId: '',
    // scroll-into-view 需要合法元素 id；「全部」的 id 是空串，
    // 直接拼会得到 'dsl-tab-' 这种无效选择器 → 改为 'dsl-tab-all'
    activeTabAnchorId: '',
    activeTabStyle: '',
  },

  lifetimes: {
    attached() {
      const primary = resolveThemePrimary()
      // 传入 config：选中态要支持「跟随品牌色 / 单独指定」两种模式（2026-10-07）
      this.setData({ activeTabStyle: buildActiveTabStyle(primary, this.data.config) })
    },
  },

  observers: {
    config(config) {
      if (!config || typeof config !== 'object') return
      this._applyConfig(config)
      if (config.show_category_tabs === true && (this.data.categoryTabs || []).length <= 1) {
        this._loadCategoryTabsFromApi()
      }
    },
    runtimeData(runtimeData) {
      const cfg = this.data.config || {}
      if (cfg.show_category_tabs === true) return
      if (Array.isArray(runtimeData) && runtimeData.length && !this.data.displayData.length && !this.data.loading) {
        this._bootstrapFromRuntime(runtimeData)
      }
    },
  },

  methods: {
    loadMore() {
      if (!this.data.hasMore || this.data.loadingMore || this.data.loading || this.data.tabLoading) return
      if (this.data.showCategoryTabs) {
        this._fetchPage(false)
        return
      }
      this._fetchPage(false)
    },

    _loadCategoryTabsFromApi() {
      const cfg = this.data.config || {}
      if (cfg.show_category_tabs !== true) return
      if (this._categoryTabsLoading) return
      this._categoryTabsLoading = true

      get('/api/v1/mp/content-categories', {}, { auth: false, showError: false })
        .then((list) => {
          let rows = []
          if (Array.isArray(list)) rows = list
          else if (list && Array.isArray(list.data)) rows = list.data
          else if (list && Array.isArray(list.records)) rows = list.records

          // 🔴 2026-10-07 修复双端断链：
          //   「全部」标签原来**硬编码**存在（忽略 tab_show_all），
          //   文案也写死 '全部' → 后台配的「显示全部」与「全部名称」在真机上无效。
          const allLabel = (cfg.tab_all_label || '全部').trim() || '全部'
          const allTab = { id: '', name: allLabel }
          const list0 = (cfg.tab_show_all === false) ? [] : [allTab]
          const tabs = list0.concat(
            rows
              .filter((c) => c && (c.status === undefined || Number(c.status) === 1))
              .filter((c) => {
                const pid = c.parentId != null ? c.parentId : c.parent_id
                return pid == null || Number(pid) === 0
              })
              .map((c) => ({
                id: c.id != null ? String(c.id) : String(c.name || ''),
                name: String(c.name || '').trim(),
              }))
              .filter((t) => t.name),
          )
          // anchorId：给 scroll-view 的 scroll-into-view 用，必须是合法且非空的 id
          const withAnchor = tabs.map((t) => Object.assign({}, t, {
            anchorId: t.id === '' ? 'dsl-tab-all' : 'dsl-tab-' + t.id,
          }))
          const firstTabId = withAnchor.length
            ? (withAnchor.some((t) => t.id === this.data.activeTabId) ? this.data.activeTabId : withAnchor[0].id)
            : ''
          this.setData({ categoryTabs: withAnchor, showCategoryTabs: true, activeTabId: firstTabId })
          this._loadByTab(firstTabId)
        })
        .catch(() => {
          if (cfg.show_category_tabs === true) {
            const allLabel = (cfg.tab_all_label || '全部').trim() || '全部'
            this.setData({
              categoryTabs: cfg.tab_show_all === false ? [] : [{ id: '', name: allLabel, anchorId: 'dsl-tab-all' }],
              showCategoryTabs: true,
            })
          }
        })
        .finally(() => {
          this._categoryTabsLoading = false
        })
    },

    _applyConfig(cfg) {
      const config = cfg || {}
      const titleSize = Number(config.title_font_size) > 0 ? Number(config.title_font_size) : 13
      const metaSize = Number(config.subtitle_font_size) > 0 ? Number(config.subtitle_font_size) : 11
      const raw = config.layout || config.style_type || 'list'
      const layout = ['card', 'list', 'compact', 'overlay', 'magazine', 'grid', 'editorial'].indexOf(raw) >= 0 ? raw : 'list'
      const gapRaw = Number(config.item_gap)
      const itemGap = Number.isFinite(gapRaw) ? Math.max(0, Math.min(gapRaw, 48)) : 8
      const marginRaw = Number(config.card_margin)
      const cardMargin = Number.isFinite(marginRaw) && marginRaw > 0 ? Math.min(marginRaw, 24) : 0
      this._pageSize = calcPageSize(config)

      // 卡片圆角与底色：card_radius 优先，回退历史 item_border_radius
      const radiusRaw = (config.card_radius !== undefined && config.card_radius !== null && config.card_radius !== '')
        ? config.card_radius
        : config.item_border_radius
      const radiusNum = (radiusRaw === undefined || radiusRaw === null || radiusRaw === '')
        ? 12
        : Number(radiusRaw)
      const cardParts = []
      if (Number.isFinite(radiusNum)) {
        cardParts.push('border-radius:' + Math.max(0, radiusNum) * 2 + 'rpx')
      }
      const cardBg = typeof config.card_bg === 'string' ? config.card_bg.trim() : ''
      if (cardBg) {
        cardParts.push('background:' + cardBg)
      }
      const itemCardStyle = cardParts.length ? (cardParts.join(';') + ';') : ''

      // 封面圆角（px × 2 → rpx）
      const coverRadiusRaw = config.cover_radius
      const coverRadiusNum = (coverRadiusRaw === undefined || coverRadiusRaw === null || coverRadiusRaw === '')
        ? NaN
        : Number(coverRadiusRaw)
      const coverStyle = Number.isFinite(coverRadiusNum)
        ? ('border-radius:' + Math.max(0, coverRadiusNum) * 2 + 'rpx;')
        : ''

      // 标题字号 / 颜色 / 加粗
      const titleParts = ['font-size:' + (titleSize * 2) + 'rpx']
      const titleColor = typeof config.title_color === 'string' ? config.title_color.trim() : ''
      if (titleColor) titleParts.push('color:' + titleColor)
      if (config.title_bold === true) titleParts.push('font-weight:700')
      else if (config.title_bold === false) titleParts.push('font-weight:400')
      const titleStyle = titleParts.join(';') + ';'

      // 副标题/元信息字号与颜色
      const metaParts = ['font-size:' + (metaSize * 2) + 'rpx']
      const subtitleColor = typeof config.subtitle_color === 'string' ? config.subtitle_color.trim() : ''
      if (subtitleColor) metaParts.push('color:' + subtitleColor)
      const metaStyle = metaParts.join(';') + ';'

      const listParts = ['gap:' + (itemGap * 2) + 'rpx']
      if (cardMargin > 0) listParts.push('padding-left:' + (cardMargin * 2) + 'rpx', 'padding-right:' + (cardMargin * 2) + 'rpx')
      const listStyle = listParts.join(';') + ';'

      const showCategoryTabs = config.show_category_tabs === true
      const tabsStyle = buildTabsStyle(config)
      const tabStyleClass = buildTabStyleClass(config)
      const activeTabStyle = buildActiveTabStyle(resolveThemePrimary(), config)
      // 纯文字版式（compact）或显式关闭 show_cover 时隐藏封面
      const hideCover = layout === 'compact' || config.show_cover === false
      // 封面位置：仅横向图文版式生效；网格/大图类封面在上方，忽略该设置
      const coverLeft =
        (layout === 'list' || layout === 'card' || layout === 'compact') &&
        config.cover_position === 'left'
      // 容器风格：细分割线 / 独立卡片
      const dividerStyle = config.divider_style === 'card' ? 'card' : 'line'
      // 状态角标：勾选类型 ∩ 端上已映射的字段
      const badgeTypes = Array.isArray(config.show_badges) ? config.show_badges : []
      // 旧字段 show_badge 兜底（未升级后台只写了这个布尔开关）
      const legacyBadge = config.show_badges === undefined && config.show_badge !== false
      const patch = {
        tabsBarStyle: tabsStyle.bar,
        tabsItemStyle: tabsStyle.tab,
        tabStyleClass: tabStyleClass,
        activeTabStyle: activeTabStyle,
        titleStyle: titleStyle,
        metaStyle: metaStyle,
        listStyle: listStyle,
        itemCardStyle: itemCardStyle,
        coverStyle: coverStyle,
        layout: layout,
        showCategoryTabs: showCategoryTabs,
        hideCover: hideCover,
        coverOnLeft: coverLeft,
        dividerStyle: dividerStyle,
        badgeTypes: legacyBadge ? ['original'] : badgeTypes,
        badgePosition: config.badge_position || 'meta',
        metricTypes: Array.isArray(config.show_metrics) ? config.show_metrics : [],
        showColumnTag: config.show_column_tag === true,
        showCta: config.show_cta === true,
        ctaText: config.cta_text || '阅读全文 →',
        showAuthor: config.show_author === true,
        showExcerpt: config.show_excerpt === true,
        excerptLines: Number(config.excerpt_lines) > 0 ? Number(config.excerpt_lines) : 2,
        excerptColor: config.excerpt_color || '#666666',
      }
      if (showCategoryTabs && !this.data.categoryTabs.length) {
        const allLabel = (config.tab_all_label || '全部').trim() || '全部'
        patch.categoryTabs = config.tab_show_all === false ? [] : [{ id: '', name: allLabel, anchorId: 'dsl-tab-all' }]
      }
      this.setData(patch)

      if (!showCategoryTabs && !this.data.displayData.length) {
        this._resetAndLoad(true)
      }
    },

    onTapTab(e) {
      const id = e.currentTarget.dataset.id
      const tabId = id == null ? '' : String(id)
      if (tabId === this.data.activeTabId) return
      this.setData({
        activeTabId: tabId,
        activeTabAnchorId: tabId === '' ? 'dsl-tab-all' : 'dsl-tab-' + tabId,
      })
      this._loadByTab(tabId)
    },

    _loadByTab(tabId) {
      this._localPool = []
      this.setData({
        page: 0,
        hasMore: true,
        footerText: '',
        displayData: [],
      })
      this._fetchPage(true, tabId)
    },

    _bootstrapFromRuntime(runtimeData) {
      const cfg = this.data.config || {}
      const pageSize = this._pageSize || calcPageSize(cfg)
      const mapped = applyListEnhancements(
        (runtimeData || []).slice(0, pageSize).map((item, index) => normalizeArticleItem(item, index)),
        cfg,
      )
      this.setData({
        displayData: mapped,
        page: mapped.length ? 1 : 0,
        hasMore: (runtimeData || []).length >= pageSize,
        footerText: (runtimeData || []).length >= pageSize ? '' : (mapped.length ? '没有更多了' : ''),
      })
    },

    _resetAndLoad(useRuntime) {
      const cfg = this.data.config || {}
      const runtime = Array.isArray(this.data.runtimeData) ? this.data.runtimeData : []
      if (useRuntime && runtime.length) {
        this._bootstrapFromRuntime(runtime)
        return
      }
      this.setData({
        displayData: [],
        page: 0,
        hasMore: true,
        footerText: '',
        loading: true,
        loadingMore: false,
      })
      this._fetchPage(true)
    },

    _fetchPage(reset, tabId) {
      const cfg = this.data.config || {}
      const pageSize = this._pageSize || calcPageSize(cfg)
      const nextPage = reset ? 1 : (this.data.page || 0) + 1
      const tid = tabId != null ? tabId : this.data.activeTabId

      if (reset) {
        this.setData({ loading: true, footerText: '', tabLoading: cfg.show_category_tabs === true })
      } else {
        this.setData({ loadingMore: true, footerText: '加载中...' })
      }

      if (tid && /^\d+$/.test(String(tid))) {
        this._requestContents({
          reset,
          nextPage,
          pageSize,
          params: {
            current: nextPage,
            size: pageSize,
            categoryId: Number(tid),
            status: 'published',
          },
          onFail: () => {
            this._localPool = this._buildLocalPool(this.data.runtimeData, tid)
            this._sliceLocal(reset, nextPage, pageSize)
          },
        })
        return
      }

      if (!tid) {
        this._requestContents({
          reset,
          nextPage,
          pageSize,
          params: {
            current: nextPage,
            size: pageSize,
            status: 'published',
            tag: primaryTagQueryParam(cfg) || undefined,
          },
          onFail: () => {
            this._localPool = this._buildLocalPool(this.data.runtimeData, '')
            this._sliceLocal(reset, nextPage, pageSize)
          },
        })
        return
      }

      if (reset || !this._localPool || !this._localPool.length) {
        this._localPool = this._buildLocalPool(this.data.runtimeData, tid)
      }
      this._sliceLocal(reset, nextPage, pageSize)
    },

    _requestContents({ reset, nextPage, pageSize, params, onFail }) {
      const cfg = this.data.config || {}
      get('/api/v1/mp/contents', params, { auth: false, showError: false })
        .then((data) => {
          const records = extractRecords(data)
          const mapped = applyListEnhancements(
            records.map((item, index) => normalizeArticleItem(item, index)).filter((item) => item.navigable),
            cfg,
          )
          const merged = reset ? mapped : (this.data.displayData || []).concat(mapped)
          const hasMore = resolveHasMore(data, nextPage, pageSize, mapped.length)
          this.setData({
            displayData: merged,
            page: nextPage,
            hasMore,
            loading: false,
            loadingMore: false,
            tabLoading: false,
            footerText: hasMore ? '' : (merged.length ? '没有更多了' : ''),
          })
        })
        .catch(() => {
          if (typeof onFail === 'function') onFail()
          else {
            this.setData({
              loading: false,
              loadingMore: false,
              tabLoading: false,
              hasMore: false,
              footerText: this.data.displayData.length ? '没有更多了' : '',
            })
          }
        })
    },

    _buildLocalPool(runtimeData, tabKey) {
      const all = (runtimeData || []).map((item, index) => normalizeArticleItem(item, index))
      if (!tabKey) return all
      const tab = (this.data.categoryTabs || []).find((t) => String(t.id) === String(tabKey) || t.name === tabKey)
      return all.filter((item) => {
        if (tab && tab.id && item.categoryId && String(item.categoryId) === String(tab.id)) return true
        const name = (tab && tab.name) || String(tabKey)
        const blob = `${item.categoryName || ''} ${item.source || ''} ${item.title || ''}`
        return blob.indexOf(name) >= 0
      })
    },

    _sliceLocal(reset, nextPage, pageSize) {
      const pool = this._localPool || []
      const start = (nextPage - 1) * pageSize
      const slice = pool.slice(start, start + pageSize)
      const merged = reset ? slice : (this.data.displayData || []).concat(slice)
      const hasMore = start + pageSize < pool.length
      this.setData({
        displayData: merged,
        page: nextPage,
        hasMore,
        loading: false,
        loadingMore: false,
        tabLoading: false,
        footerText: hasMore ? '' : (merged.length ? '没有更多了' : ''),
      })
    },

    onTapArticle(e) {
      const id = e.currentTarget.dataset.id
      if (!isValidContentId(id)) {
        wx.showToast({ title: '内容暂不可用', icon: 'none' })
        return
      }
      const article = (this.data.displayData || []).find((a) => String(a.id) === String(id))
      if (article && article.action) {
        executeAction(article.action)
      } else if (article && article.link_url) {
        executeAction({ type: 'page', path: article.link_url })
      } else {
        executeAction({
          type: 'page',
          path: '/pkg-content/content-detail/content-detail?id=' + id,
        })
      }
    },
  },
})
