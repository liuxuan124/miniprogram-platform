const { get } = require('../../utils/request')
const { createSharePageConfig } = require('../../utils/share')
const { openContentDetail } = require('../../utils/content-id')
const { USE_LOCAL_SOURCE, SEARCH_HOT } = require('../../data/warm-source')
const { DEMO_LIST, DEMO_ARTICLE, DEMO_NOTE } = require('../../data/warm-demo')

const HOT = SEARCH_HOT
const HISTORY_KEY = 'search_history_v1'

const LOCAL_SEARCH_POOL = [
  ...DEMO_LIST.ranks.map((r) => ({
    id: r.id,
    type: 'content',
    typeLabel: '内容',
    title: r.title,
    summary: '暖阁本地源 · 热榜',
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
    searched: false,
    loading: false,
    loadError: false,
    hotKeywords: [],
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
     * 两边默认值不一致 → 首屏闪一下旧文案再跳成新文案。
     * （这就是为什么归一化只在 service 层做一遍，页面不自己再算一遍。）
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
    let history = []
    try {
      history = wx.getStorageSync(HISTORY_KEY) || []
    } catch (e) { /* ignore */ }
    this.setData({ history: Array.isArray(history) ? history.slice(0, 8) : [] })
    if (!USE_LOCAL_SOURCE) {
      const SystemService = require('../../services/system')
      SystemService.fetchSystemConfig(true).then((config) => {
        // 🔴 搜索页模板：配置已在 service 层归一化，这里**只做透传**。
        //    页面不自己 normalize —— 那会让归一化规则出现第二份实现。
        const sp = config && config.searchPageConfig
        if (sp && typeof sp === 'object') {
          this.setData({ searchCfg: sp })
        }
        const hot = config && (config.search_hot || config.searchHot)
        if (Array.isArray(hot) && hot.length) {
          this.setData({ hotKeywords: hot })
        }
      }).catch(() => {})
    }
    if (query && query.q) {
      this.setData({ keyword: decodeURIComponent(query.q) })
      this.onSearch()
    }
  },

  goBack() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/index/index' }) })
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value || '' })
  },

  onClearKeyword() {
    this.setData({ keyword: '', searched: false, loadError: false, results: [] })
  },

  tapKeyword(e) {
    const kw = e.currentTarget.dataset.kw || ''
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

  async onSearch() {
    const keyword = (this.data.keyword || '').trim()
    if (!keyword) {
      wx.showToast({ title: '请输入关键词', icon: 'none' })
      return
    }
    this.pushHistory(keyword)
    this.setData({ searched: true, loading: true, loadError: false, results: [] })
    try {
      if (USE_LOCAL_SOURCE) {
        const kw = keyword.toLowerCase()
        const contents = LOCAL_SEARCH_POOL.filter((item) => {
          const hay = `${item.title} ${item.summary}`.toLowerCase()
          return hay.indexOf(kw) >= 0
        })
        this.setData({ results: contents, loading: false })
        try {
          const { trackSearch } = require('../../utils/track')
          trackSearch(keyword, contents.length)
        } catch (e) {}
        return
      }
      const contentsRes = await get('/api/v1/mp/contents', { keyword, current: 1, size: 20 }, { auth: false, showError: false })
      const contents = this._records(contentsRes).map((item) => ({
        id: item.id,
        type: 'content',
        typeLabel: '内容',
        title: item.title,
        summary: this._plainText(item.summary || item.content || ''),
        cover: require('../../utils/article-cover').resolveArticleCover(item),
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
      const merged = serviceHits.concat(contents)
      this.setData({ results: merged, loading: false, loadError: false })
      try {
        const { trackSearch } = require('../../utils/track')
        trackSearch(keyword, merged.length)
      } catch (e) {}
    } catch (e) {
      console.error('[Search] failed:', e)
      this.setData({ loading: false, loadError: true, results: [] })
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
    // request 已解包 data；兼容再包一层
    const data = res.records ? res : (res.data || res)
    if (Array.isArray(data)) return data
    return data.records || data.list || data.items || []
  },

  openResult(e) {
    const { type, id, path } = e.currentTarget.dataset
    if (type === 'page' && path) {
      wx.navigateTo({ url: path, fail: () => wx.showToast({ title: '暂时无法打开该页面', icon: 'none' }) })
      return
    }
    if (!id) return
    if (type === 'content') {
      if (USE_LOCAL_SOURCE) {
        wx.navigateTo({ url: '/pkg-content/content-detail/content-detail?demo=1' })
        return
      }
      openContentDetail(id)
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
      const url = `/pkg-content/product-detail/product-detail?id=${id}`
      if (blockTradeNavigation(url)) return
      wx.navigateTo({ url })
    }
  },
})
