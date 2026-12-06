const SystemService = require('../services/system')
const { TAB_SLOT_ROUTES, resolveActiveTabItems } = require('../utils/tabbar-config')
const { USE_LOCAL_SOURCE, WARM_THEME_CONFIG } = require('../data/warm-source')

/**
 * Tab 壳默认图标/文案；联调时文案与主题以后台为准，图标仍用壳映射兜底
 */
const PATH_META_MAP = {
  '/pages/index/index': {
    text: '首页',
    icon: '/images/tab/home.png',
    selectedIcon: '/images/tab/home-active.png',
  },
  '/pages/discover/discover': {
    text: '内容',
    icon: '/images/tab/content.png',
    selectedIcon: '/images/tab/content-active.png',
  },
  '/pages/planet/planet': {
    text: '星球',
    icon: '/images/tab/member.png',
    selectedIcon: '/images/tab/member-active.png',
  },
  '/pages/shop/shop': {
    text: '商城',
    icon: '/images/tab/shop.png',
    selectedIcon: '/images/tab/shop-active.png',
  },
  '/pages/mine/mine': {
    text: '我的',
    icon: '/images/tab/mine.png',
    selectedIcon: '/images/tab/mine-active.png',
  },
}

const WARM_THEME = {
  activeColor: '#C2410C',
  inactiveColor: '#B3A091',
  backgroundColor: 'rgba(255,250,243,0.96)',
}

function buildDefaultList() {
  return TAB_SLOT_ROUTES.map((pagePath) => {
    const meta = PATH_META_MAP[pagePath] || {}
    return {
      pagePath,
      text: meta.text || '页面',
      icon: meta.icon || '/images/tab/home.png',
      selectedIcon: meta.selectedIcon || meta.icon || '/images/tab/home-active.png',
    }
  })
}

const DEFAULT_LIST = buildDefaultList()

function buildListFromConfig(config) {
  if (USE_LOCAL_SOURCE) return DEFAULT_LIST
  const plugins = config && config.plugins
  const tabbarItems = (config && config.tabbarItems) || []
  const rows = resolveActiveTabItems(plugins, tabbarItems)
  if (!rows.length) return DEFAULT_LIST

  return rows.map((row, index) => {
    const pagePath = row.slotRoute || TAB_SLOT_ROUTES[index] || TAB_SLOT_ROUTES[0]
    const meta = PATH_META_MAP[pagePath] || {}
    const item = row.item || {}
    // 配置了图标则用配置；否则回落暖阁默认套件
    const icon = item.iconPath || item.icon || meta.icon || '/images/tab/home.png'
    const selectedIcon = item.selectedIconPath || item.selectedIcon || item.selectedIconPath
      || meta.selectedIcon || meta.icon || '/images/tab/home-active.png'
    return {
      pagePath,
      text: (item.text || item.name) || meta.text || '页面',
      icon: usableIconUrl(icon) || meta.icon || '/images/tab/home.png',
      selectedIcon: usableIconUrl(selectedIcon) || meta.selectedIcon || meta.icon || '/images/tab/home-active.png',
    }
  })
}

/**
 * 图标地址是否可用。
 * 旧判断只看 `indexOf('/') === 0`，后台「本地上传」返回的是 https://… 完整地址，
 * 会被判为不可用并静默回落到默认图标——用户传了图却看不到，且没有任何提示。
 * 这里放行两种形态：小程序包内绝对路径、以及 http(s) 远程地址。
 */
function usableIconUrl(value) {
  if (typeof value !== 'string') return ''
  const s = value.trim()
  if (!s) return ''
  if (s.indexOf('/') === 0) return s
  if (/^https?:\/\//i.test(s)) return s
  return ''
}

function resolveThemeColors(config) {
  if (USE_LOCAL_SOURCE) return WARM_THEME
  const theme = (config && config.miniappThemeConfig) || WARM_THEME_CONFIG || {}
  return {
    activeColor: theme.tabBarActiveColor || theme.primaryColor || WARM_THEME.activeColor,
    inactiveColor: theme.tabBarColor || WARM_THEME.inactiveColor,
    backgroundColor: theme.tabBarBgColor || WARM_THEME.backgroundColor,
  }
}

// 模块级共享快照：微信 5 个 Tab 页各自持有独立 custom-tab-bar 实例，
// 共享同一份已解析配置与未读数，确保首次切入任意 Tab 0 延迟同步到位、不发重复请求。
const _shared = {
  loaded: false,
  list: null,
  colors: null,
  inflight: null,
  noticeUnread: 0,
  noticeFetchedAt: 0,
}
const NOTICE_TTL_MS = 30 * 1000

function getSyncSnapshot() {
  if (_shared.list && _shared.colors) {
    return { list: _shared.list, colors: _shared.colors, ready: _shared.loaded }
  }
  const cached = SystemService.getCachedConfig && SystemService.getCachedConfig()
  if (cached && typeof cached === 'object') {
    const list = buildListFromConfig(cached)
    const colors = resolveThemeColors(cached)
    _shared.list = list
    _shared.colors = colors
    return { list, colors, ready: true }
  }
  return { list: DEFAULT_LIST, colors: WARM_THEME, ready: false }
}

function isSameList(a, b) {
  if (a === b) return true
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].pagePath !== b[i].pagePath
      || a[i].text !== b[i].text
      || a[i].icon !== b[i].icon
      || a[i].selectedIcon !== b[i].selectedIcon
    ) {
      return false
    }
  }
  return true
}

Component({
  data: {
    selected: -1,
    hidden: false,
    list: DEFAULT_LIST,
    activeColor: WARM_THEME.activeColor,
    inactiveColor: WARM_THEME.inactiveColor,
    backgroundColor: WARM_THEME.backgroundColor,
    noticeUnread: 0,
  },

  lifetimes: {
    attached() {
      // 同步用共享/本地缓存一步到位设置当前 Tab 高亮与文案，消除首次切换白闪与跳变
      const snap = getSyncSnapshot()
      const selected = this._getCurrentIndex(snap.list)
      this.setData({
        list: snap.list,
        selected,
        activeColor: snap.colors.activeColor,
        inactiveColor: snap.colors.inactiveColor,
        backgroundColor: snap.colors.backgroundColor,
        noticeUnread: _shared.noticeUnread,
      })
      if (!_shared.loaded) {
        this._loadTabBar(false)
      }
    },
  },

  pageLifetimes: {
    show() {
      const snap = getSyncSnapshot()
      const list = snap.list && snap.list.length ? snap.list : DEFAULT_LIST
      const nextSelected = this._getCurrentIndex(list)
      const patch = {}
      if (this.data.selected !== nextSelected) patch.selected = nextSelected
      if (this.data.hidden) patch.hidden = false
      if (!isSameList(this.data.list, list)) patch.list = list
      if (this.data.activeColor !== snap.colors.activeColor) patch.activeColor = snap.colors.activeColor
      if (this.data.inactiveColor !== snap.colors.inactiveColor) patch.inactiveColor = snap.colors.inactiveColor
      if (this.data.backgroundColor !== snap.colors.backgroundColor) patch.backgroundColor = snap.colors.backgroundColor
      if (this.data.noticeUnread !== _shared.noticeUnread) patch.noticeUnread = _shared.noticeUnread
      if (Object.keys(patch).length) {
        this.setData(patch)
      }
      this._loadNoticeUnread(false)
    },
  },

  methods: {
    _normalizePath(path) {
      return '/' + String(path || '').replace(/^\/+/, '')
    },

    async _loadTabBar(forceRefresh = false) {
      try {
        if (!forceRefresh && _shared.loaded && _shared.list && _shared.colors) {
          this._applyConfigPatch(_shared.list, _shared.colors)
          return
        }
        if (!forceRefresh && _shared.inflight) {
          await _shared.inflight
          if (_shared.list && _shared.colors) {
            this._applyConfigPatch(_shared.list, _shared.colors)
          }
          return
        }
        const task = SystemService.fetchSystemConfig(!!forceRefresh)
        if (!forceRefresh) _shared.inflight = task
        const config = await task
        try {
          const { applyThemeCssVars } = require('../utils/theme')
          applyThemeCssVars(
            USE_LOCAL_SOURCE
              ? WARM_THEME_CONFIG
              : ((config && config.miniappThemeConfig) || WARM_THEME_CONFIG),
          )
        } catch (e) { /* ignore */ }

        const list = buildListFromConfig(config)
        const colors = resolveThemeColors(config)
        _shared.list = list
        _shared.colors = colors
        _shared.loaded = true
        this._applyConfigPatch(list, colors)
        this._ensureCurrentRouteVisible(list)
      } catch (e) {
        console.warn('[TabBar] 配置加载失败，使用默认五 Tab:', e)
        if (!this.data.list || !this.data.list.length) {
          this._applyConfigPatch(DEFAULT_LIST, WARM_THEME)
        }
      } finally {
        if (!forceRefresh) _shared.inflight = null
      }
    },

    _applyConfigPatch(list, colors) {
      const nextSelected = this._getCurrentIndex(list)
      const patch = {}
      if (!isSameList(this.data.list, list)) patch.list = list
      if (this.data.selected !== nextSelected) patch.selected = nextSelected
      if (this.data.activeColor !== colors.activeColor) patch.activeColor = colors.activeColor
      if (this.data.inactiveColor !== colors.inactiveColor) patch.inactiveColor = colors.inactiveColor
      if (this.data.backgroundColor !== colors.backgroundColor) patch.backgroundColor = colors.backgroundColor
      if (Object.keys(patch).length) {
        this.setData(patch)
      }
    },

    _getCurrentIndex(list) {
      const tabs = list || this.data.list || DEFAULT_LIST
      const pages = getCurrentPages()
      if (!pages.length) return 0
      const currentPath = '/' + pages[pages.length - 1].route
      const idx = tabs.findIndex((item) => this._normalizePath(item.pagePath) === currentPath)
      return idx >= 0 ? idx : 0
    },

    /** 导航项被删后，当前页不在列表里则回到第一个 Tab */
    _ensureCurrentRouteVisible(list) {
      const tabs = list || this.data.list || DEFAULT_LIST
      if (!tabs.length) return
      const pages = getCurrentPages()
      if (!pages.length) return
      const currentPath = this._normalizePath('/' + pages[pages.length - 1].route)
      // 只在「当前就在 Tab 容器壳」上做兜底。
      // 若用户已经 navigateTo 进二级页（商品详情/内容详情/下单等），此处 switchTab
      // 会把用户强行弹回首页（体验版实测：商城点开商品 → 自动回首页）。
      // 本方法是异步配置回调触发的，栈顶可能已不是 Tab 壳，必须按栈顶路由判定。
      const tabShells = TAB_SLOT_ROUTES.map((p) => this._normalizePath(p))
      if (tabShells.indexOf(currentPath) < 0) return
      const visible = tabs.some((item) => this._normalizePath(item.pagePath) === currentPath)
      if (visible) return
      const first = this._normalizePath(tabs[0].pagePath)
      if (first && first !== currentPath) {
        wx.switchTab({ url: first, fail() {} })
      }
    },

    switchTab(e) {
      const { path } = e.currentTarget.dataset
      let url = this._normalizePath(path)
      // 旧壳一次性落到现行 Tab，避免 knowledge-mall「正在前往商城」再二次跳
      if (url === '/pkg-content/knowledge-mall/knowledge-mall' || url === '/pkg-content/product-list/product-list') {
        url = '/pages/shop/shop'
      } else if (url === '/pkg-content/content-list/content-list') {
        url = '/pages/discover/discover'
      } else if (url === '/pkg-content/tab-hub/tab-hub') {
        url = '/pages/mine/mine'
      }
      // 点当前所在 Tab 直接忽略，避免多余 switchTab / 重绘
      const pages = getCurrentPages()
      if (pages.length) {
        const currentPath = this._normalizePath('/' + pages[pages.length - 1].route)
        if (currentPath === url) return
      }
      // ⛔ 严禁在这里对旧页 tabBar 实例 setData({ selected })：
      // 微信 5 个 Tab 各自持有独立 custom-tab-bar 实例，若修改旧页实例的 selected，
      // 下次切回旧页时会先闪一帧旧目标再回弹，造成明显卡顿与闪跳。
      wx.switchTab({
        url,
        fail: (err) => {
          console.warn('[TabBar] switchTab 失败:', url, err)
        },
      })
    },

    refresh() {
      _shared.loaded = false
      this._loadTabBar(true)
      this._loadNoticeUnread(true)
    },

    setNoticeUnread(count) {
      const val = Number(count) || 0
      _shared.noticeUnread = val
      _shared.noticeFetchedAt = Date.now()
      if (this.data.noticeUnread !== val) {
        this.setData({ noticeUnread: val })
      }
    },

    _loadNoticeUnread(force = false) {
      try {
        const { AuthUtil } = require('../utils/auth')
        if (!AuthUtil.isLoggedIn()) {
          _shared.noticeUnread = 0
          if (this.data.noticeUnread !== 0) this.setData({ noticeUnread: 0 })
          return
        }
        const now = Date.now()
        if (!force && _shared.noticeFetchedAt && now - _shared.noticeFetchedAt < NOTICE_TTL_MS) {
          if (this.data.noticeUnread !== _shared.noticeUnread) {
            this.setData({ noticeUnread: _shared.noticeUnread })
          }
          return
        }
        _shared.noticeFetchedAt = now
        const noticeService = require('../services/notice')
        noticeService.unreadCount()
          .then((data) => {
            const count = Number((data && (data.count || data.unread)) || 0)
            const val = Number.isFinite(count) ? count : 0
            _shared.noticeUnread = val
            if (this.data.noticeUnread !== val) {
              this.setData({ noticeUnread: val })
            }
          })
          .catch(() => {})
      } catch (_) {
        if (this.data.noticeUnread !== 0) this.setData({ noticeUnread: 0 })
      }
    },
  },
})
