const { get } = require('../../utils/request')
const { createSharePageConfig } = require('../../utils/share')
const { openContentDetail } = require('../../utils/content-id')
const { USE_LOCAL_SOURCE, SEARCH_HOT } = require('../../data/warm-source')
const { DEMO_LIST, DEMO_ARTICLE, DEMO_NOTE } = require('../../data/warm-demo')

const HOT = SEARCH_HOT
const HISTORY_KEY = 'search_history_v1'

/**
 * 热搜词校准与去噪：
 * - 移除线上配置中非内容检索词（如「墨太白会员」，易误导用户）
 * - 将已知无连续字面命中的复合词校准为有真实结果的核心词
 * - 保留「财税合规」「出口退税」「9710申报」等有效热词
 */
const HOT_WORD_CALIBRATION = {
  '多平台回款对账': '回款对账',
  '选品罗盘': '选品',
  '墨太白会员': '',
}

/** 复合关键词二段拆词回退（仅当整词 0 命中时向后端查询真实内容，绝不伪造结果） */
const FALLBACK_SUB_KEYWORDS = {
  '9710申报': ['9710'],
  '多平台回款对账': ['回款', '对账'],
  '回款对账': ['回款', '对账'],
  '选品罗盘': ['选品'],
}

function calibrateHotKeywords(rawList) {
  const src = Array.isArray(rawList) && rawList.length ? rawList : HOT
  const out = []
  src.forEach((raw) => {
    const w = String(raw || '').trim()
    if (!w) return
    const mapped = Object.prototype.hasOwnProperty.call(HOT_WORD_CALIBRATION, w)
      ? HOT_WORD_CALIBRATION[w]
      : w
    if (mapped && out.indexOf(mapped) < 0) {
      out.push(mapped)
    }
  })
  HOT.forEach((fallback) => {
    if (out.length < 6 && out.indexOf(fallback) < 0) {
      out.push(fallback)
    }
  })
  return out.slice(0, 8)
}

function buildFallbackTerms(keyword) {
  const kw = String(keyword || '').trim()
  if (!kw) return []
  if (FALLBACK_SUB_KEYWORDS[kw]) {
    return FALLBACK_SUB_KEYWORDS[kw]
  }
  const spaced = kw
    .replace(/([A-Za-z0-9]+)([\u4e00-\u9fa5]+)/g, '$1 $2')
    .replace(/([\u4e00-\u9fa5]+)([A-Za-z0-9]+)/g, '$1 $2')
  const parts = spaced.split(/\s+/).map((s) => s.trim()).filter((s) => s.length >= 2 && s !== kw)
  return Array.from(new Set(parts)).slice(0, 3)
}

const LOCAL_SEARCH_POOL = [
  ...DEMO_LIST.ranks.map((r) => ({
    id: r.id,
    type: 'content',
    typeLabel: '内容',
    title: r.title,
    summary: '跨境墨太白本地源 · 热榜',
    cover: '',
  })),
  {
    id: 'big1',
    type: 'content',
    typeLabel: '长文',
    title: DEMO_LIST.big.title,
    summary: DEMO_LIST.big.summary,
    cover: DEMO_LIST.big.cover,
  },
  {
    id: 'art1',
    type: 'content',
    typeLabel: '长文',
    title: DEMO_ARTICLE.title,
    summary: DEMO_ARTICLE.lead,
    cover: DEMO_ARTICLE.cover,
  },
  {
    id: 'note1',
    type: 'content',
    typeLabel: '笔记',
    title: DEMO_NOTE.title,
    summary: (DEMO_NOTE.topics || []).join(' '),
    cover: (DEMO_NOTE.gallery && DEMO_NOTE.gallery[0]) || '',
  },
].concat(
  DEMO_LIST.rows.map((r) => ({
    id: r.id,
    type: 'content',
    typeLabel: r.tag || '内容',
    title: r.title,
    summary: r.summary || r.meta || '',
    cover: r.cover || (r.images && r.images[0]) || '',
  }))
)

Page({
  ...createSharePageConfig(),
  data: {
    keyword: '',
    searchedKeyword: '',
    searched: false,
    loading: false,
    loadError: false,
    errorMsg: '',
    hotKeywords: calibrateHotKeywords(HOT),
    history: [],
    suggestions: [
      { icon: '📚', title: '跨境资讯与长文', desc: '干货解读 / 平台动态', type: 'page', path: '/pkg-content/content-list/content-list' },
      { icon: '🎧', title: '客服中心', desc: '咨询与售后服务', type: 'page', path: '/pkg-user/service-chat/service-chat' },
    ],
    results: [],
    /**
     * 🔴 2026-10-07 需求六：搜索页模板配置。
     * 这里的默认值必须与 `services/system.js` 的 `normalizeSearchPageConfig(null)`
     * **逐字一致** —— 页面先渲染一次，再异步拉配置覆盖。
     */
    searchCfg: {
      template: 'classic',
      showHot: true,
      showHistory: true,
      showSuggest: true,
      showClearHistory: true,
      placeholder: '搜亚马逊新规、TikTok 选品、关税…',
      emptyTitle: '',
      emptyHint: '',
      historyTitle: '搜索历史',
      hotTitle: '热门搜索',
      suggestTitle: '猜你想找',
    },
  },

  onLoad(query) {
    this._searchSeq = 0
    this._hideTabBarSafely()
    let history = []
    try {
      history = wx.getStorageSync(HISTORY_KEY) || []
    } catch (e) { /* ignore */ }
    this.setData({ history: Array.isArray(history) ? history.slice(0, 8) : [] })
    if (!USE_LOCAL_SOURCE) {
      const SystemService = require('../../services/system')
      SystemService.fetchSystemConfig(true).then((config) => {
        const sp = config && config.searchPageConfig
        if (sp && typeof sp === 'object') {
          this.setData({ searchCfg: sp })
        }
        const hot = config && (config.search_hot || config.searchHot)
        this.setData({ hotKeywords: calibrateHotKeywords(hot) })
      }).catch(() => {})
    }
    if (query && query.q) {
      this.setData({ keyword: decodeURIComponent(query.q) })
      this.onSearch()
    }
  },

  onShow() {
    this._hideTabBarSafely()
  },

  _hideTabBarSafely() {
    if (typeof wx.hideTabBar === 'function') {
      wx.hideTabBar({ animation: false, fail() {} })
    }
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ hidden: true })
    }
  },

  goBack() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/index/index' }) })
  },

  onInput(e) {
    const val = (e && e.detail && e.detail.value) || ''
    if (!val.trim()) {
      this._searchSeq = (this._searchSeq || 0) + 1
      this.setData({
        keyword: val,
        searchedKeyword: '',
        searched: false,
        loading: false,
        loadError: false,
        errorMsg: '',
        results: [],
      })
      return
    }
    this.setData({ keyword: val })
  },

  onClearKeyword() {
    this._searchSeq = (this._searchSeq || 0) + 1
    this.setData({
      keyword: '',
      searchedKeyword: '',
      searched: false,
      loading: false,
      loadError: false,
      errorMsg: '',
      results: [],
    })
  },

  tapKeyword(e) {
    const kw = e.currentTarget.dataset.kw || ''
    if (!kw) return
    this.setData({ keyword: kw })
    this.onSearch()
  },

  clearHistory() {
    try { wx.removeStorageSync(HISTORY_KEY) } catch (e) { /* ignore */ }
    this.setData({ history: [] })
    wx.showToast({ title: '已清空', icon: 'none' })
  },

  tapSuggestion(e) {
    const { path } = e.currentTarget.dataset
    if (!path) return
    const base = path.split('?')[0]
    const { getProductEnabledSync } = require('../../utils/product-module-gate')
    const productOn = getProductEnabledSync()
    if (!productOn && (base === '/pkg-content/knowledge-mall/knowledge-mall' || base === '/pkg-content/product-list/product-list' || base === '/pages/shop/shop')) {
      wx.switchTab({ url: '/pages/discover/discover' })
      return
    }
    const isTab = [
      '/pages/index/index',
      '/pages/discover/discover',
      '/pages/planet/planet',
      '/pages/shop/shop',
      '/pages/mine/mine',
    ].indexOf(base) >= 0
    if (base === '/pkg-content/product-list/product-list' || base === '/pkg-content/knowledge-mall/knowledge-mall') {
      wx.switchTab({ url: '/pages/shop/shop' })
      return
    }
    if (base === '/pkg-content/content-list/content-list') {
      wx.switchTab({ url: '/pages/discover/discover' })
      return
    }
    if (isTab) {
      wx.switchTab({ url: base })
    } else {
      wx.navigateTo({ url: path })
    }
  },

  pushHistory(kw) {
    const next = [kw, ...this.data.history.filter((x) => x !== kw)].slice(0, 8)
    this.setData({ history: next })
    try { wx.setStorageSync(HISTORY_KEY, next) } catch (e) { /* ignore */ }
  },

  async _searchContentsWithFallback(keyword) {
    const primaryRes = await get('/api/v1/mp/contents', { keyword, current: 1, size: 20 }, { auth: false, showError: false })
    let list = this._records(primaryRes)
    if (list.length) return list

    const fallbackTerms = buildFallbackTerms(keyword)
    if (!fallbackTerms.length) return list

    const seen = {}
    const collected = []
    for (let i = 0; i < fallbackTerms.length; i += 1) {
      const term = fallbackTerms[i]
      try {
        const subRes = await get('/api/v1/mp/contents', { keyword: term, current: 1, size: 12 }, { auth: false, showError: false })
        this._records(subRes).forEach((item) => {
          const key = String(item && item.id || '')
          if (key && !seen[key]) {
            seen[key] = true
            collected.push(item)
          }
        })
      } catch (_) {
        // 单个拆词降级失败忽略，不掩盖主流程
      }
    }
    return collected.slice(0, 20)
  },

  async onSearch() {
    const keyword = (this.data.keyword || '').trim()
    if (!keyword) {
      this.onClearKeyword()
      wx.showToast({ title: '请输入关键词', icon: 'none' })
      return
    }
    const seq = (this._searchSeq || 0) + 1
    this._searchSeq = seq
    this.pushHistory(keyword)
    this.setData({
      searchedKeyword: keyword,
      searched: true,
      loading: true,
      loadError: false,
      errorMsg: '',
      results: [],
    })
    try {
      if (USE_LOCAL_SOURCE) {
        const kw = keyword.toLowerCase()
        const contents = LOCAL_SEARCH_POOL.filter((item) => {
          const hay = `${item.title} ${item.summary}`.toLowerCase()
          return hay.indexOf(kw) >= 0
        })
        if (this._searchSeq !== seq) return
        this.setData({ results: contents, loading: false, loadError: false })
        try {
          const { trackSearch } = require('../../utils/track')
          trackSearch(keyword, contents.length)
        } catch (e) {}
        return
      }

      const [contentItems, filesRes, productsRes] = await Promise.all([
        this._searchContentsWithFallback(keyword),
        get('/api/v1/mp/files', { keyword, current: 1, size: 10 }, { auth: false, showError: false }).catch(() => null),
        get('/api/v1/mp/products', { keyword, current: 1, size: 10 }, { auth: false, showError: false }).catch(() => null),
      ])

      if (this._searchSeq !== seq) return

      const resolveArticleCover = require('../../utils/article-cover').resolveArticleCover
      const contents = contentItems.map((item) => ({
        id: `c-${item.id}`,
        rawId: item.id,
        type: 'content',
        typeLabel: '内容',
        title: item.title,
        summary: this._plainText(item.summary || item.content || ''),
        cover: resolveArticleCover(item),
      }))

      const files = this._records(filesRes).map((item) => ({
        id: `f-${item.id}`,
        rawId: item.id,
        type: 'file',
        typeLabel: '资料',
        title: item.name || item.title || '资料文件',
        summary: this._plainText(item.summary || item.description || (item.canPreview ? '支持在线试读' : '会员专享资料')),
        cover: item.coverUrl || item.iconUrl || '',
      }))

      const products = this._records(productsRes)
        .filter((item) => item && item.name && String(item.name).indexOf('暖阁体验包') < 0)
        .map((item) => ({
          id: `p-${item.id}`,
          rawId: item.id,
          type: 'product',
          typeLabel: '商品',
          title: item.name || item.title || '',
          summary: this._plainText(item.subtitle || item.summary || item.description || (item.price != null ? `¥${item.price}` : '')),
          cover: item.coverImage || item.mainImage || item.cover || '',
        }))

      // 功能服务直达：搜「客服 / 售后 / 咨询」等时置顶客服中心入口，避免误点进文章详情
      const serviceHits = []
      const kwLower = keyword.toLowerCase()
      if (/客服|售后|咨询|人工|联系/.test(kwLower)) {
        serviceHits.push({
          id: 'svc-service-chat',
          type: 'page',
          typeLabel: '服务直达',
          title: '客服中心',
          summary: '在线咨询、订单交付与售后服务',
          path: '/pkg-user/service-chat/service-chat',
        })
      }
      if (/资料库|下载模板|sop模板/.test(kwLower)) {
        serviceHits.push({
          id: 'svc-resources',
          type: 'page',
          typeLabel: '功能直达',
          title: '跨境资料库',
          summary: '查看可试读与会员专享资料模板',
          path: '/pkg-content/resources/resources',
        })
      }

      const merged = serviceHits.concat(contents, files, products)
      this.setData({ results: merged, loading: false, loadError: false, errorMsg: '' })
      try {
        const { trackSearch } = require('../../utils/track')
        trackSearch(keyword, merged.length)
      } catch (e) {}
    } catch (e) {
      if (this._searchSeq !== seq) return
      console.error('[Search] failed:', e)
      const rawErr = String((e && (e.errMsg || e.message)) || '')
      const errorMsg = /timeout/i.test(rawErr)
        ? '搜索请求超时，请检查网络后重试'
        : '搜索服务暂时不可用，请重试'
      this.setData({ loading: false, loadError: true, errorMsg, results: [] })
      try {
        const { trackSearch } = require('../../utils/track')
        trackSearch(keyword, 0)
      } catch (err) {}
      wx.showToast({ title: '搜索失败，请重试', icon: 'none' })
    }
  },

  _plainText(html) {
    return String(html || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#165;|&yen;/g, '¥')
      .replace(/\s+/g, ' ')
      .trim()
  },

  _records(res) {
    if (!res) return []
    if (Array.isArray(res)) return res
    const data = res.records ? res : (res.data || res)
    if (Array.isArray(data)) return data
    return data.records || data.list || data.items || []
  },

  openResult(e) {
    const { type, id, path } = e.currentTarget.dataset
    const item = (this.data.results || []).find((r) => String(r.id) === String(id))
    const realId = (item && item.rawId != null) ? item.rawId : id
    if (type === 'page' && path) {
      wx.navigateTo({ url: path, fail: () => wx.showToast({ title: '暂时无法打开该页面', icon: 'none' }) })
      return
    }
    if (!realId) return
    if (type === 'content') {
      if (USE_LOCAL_SOURCE) {
        wx.navigateTo({ url: '/pkg-content/content-detail/content-detail?demo=1' })
        return
      }
      openContentDetail(realId)
      return
    }
    if (type === 'file') {
      wx.navigateTo({
        url: `/pkg-content/file-preview/file-preview?id=${realId}`,
        fail: () => wx.showToast({ title: '暂时无法打开该资料', icon: 'none' }),
      })
      return
    }
    if (type === 'product') {
      const { blockTradeNavigation } = require('../../utils/product-module-gate')
      if (USE_LOCAL_SOURCE) {
        const url = '/pkg-content/product-detail/product-detail?demo=goods'
        if (blockTradeNavigation(url)) return
        wx.navigateTo({ url })
        return
      }
      const url = `/pkg-content/product-detail/product-detail?id=${realId}`
      if (blockTradeNavigation(url)) return
      wx.navigateTo({ url })
    }
  },
})
