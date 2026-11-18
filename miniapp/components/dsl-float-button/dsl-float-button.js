// components/dsl-float-button/dsl-float-button.js
// 悬浮按钮（圆形 / 图标＋文字胶囊）—— 可拖动、可收边、可滚动出现
//
// 🔴 与后台 `admin/src/components/page-builder/floatButton/floatButtonSchema.ts` **同一口径**：
//    · 图标解析优先级一致（内置图标 → 自定义图片 → 老字段兼容）
//    · `draggable` / `edge_hide` 缺省语义一致（老配置没这两个字段时**保持开启**，不突变）
//    · 收边延迟 / 避让 / 形态 / 文案字段同名
//    两端各写一份是历史现实（小程序不能 require TS），靠单测对锁（admin/src/utils/floatButtonParity.test.ts）。
const { executeAction, navigatePage } = require('../../utils/render')
const { getWindowInfo } = require('../../utils/system-info')

const EDGE_GAP = 8
/** 迷你图标库兜底（内置图标真正的来源是后台图标库的 PNG/SVG，这里只兜 emoji 老配置） */
const ICON_EMOJI_FALLBACK = {
  service: '🎧',
  cart: '🛒',
  home: '🏠',
  top: '⬆️',
  phone: '📞',
}

/** 归一化：只读、不改写传进来的对象（与后台 normalizeFloatButtonProps 同义） */
function normalizeConfig(raw) {
  const p = raw || {}
  const num = (v, d, min, max) => {
    const n = Number(v)
    if (v === undefined || v === null || v === '' || !isFinite(n)) return d
    return Math.min(max, Math.max(min, n))
  }
  const img = String(p.icon_image || '').trim()
  const action = String(p.action_type || '').trim().toLowerCase()
  const actionType =
    action === 'ai' || action === 'service' || action === 'chat' ? 'service'
      : action === 'top' ? 'top'
        : action === 'phone' ? 'phone'
          : action === 'none' ? 'none'
            : 'link'
  return {
    name: String(p.name || p.title || '悬浮按钮'),
    label: String(p.label || ''),
    ariaLabel: String(p.aria_label || p.label || p.title || ''),
    iconSource: p.icon_source === 'image' ? 'image' : (p.icon_source === 'builtin' ? 'builtin' : (img ? 'image' : 'builtin')),
    iconKey: String(p.icon_key || ''),
    iconImage: img,
    actionType,
    linkUrl: String(p.link_url || ''),
    phone: String(p.phone || ''),
    shape: p.shape === 'pill' ? 'pill' : (p.shape === 'circle' ? 'circle' : (String(p.label || '').trim() ? 'pill' : 'circle')),
    size: num(p.size, 52, 44, 72),
    opacity: num(p.opacity, 100, 40, 100),
    color: String(p.color || p.button_color || '#002FA7'),
    iconColor: String(p.icon_color || ''),
    textColor: String(p.text_color || '#FFFFFF'),
    shadow: String(p.shadow || 'soft'),
    dock: String(p.dock || p.position || 'right_bottom').replace(/-/g, '_'),
    offsetX: num(p.offset_x, 16, 0, 80),
    offsetY: num(p.offset_y, 100, 0, 400),
    // 缺省 true（避让底部导航/安全区）
    avoidNav: p.avoid_nav !== false,
    // 🔴 老配置没有 draggable/edge_hide → 保持开启（与改造前行为一致）
    draggable: p.allow_drag === true ? true : (p.draggable === undefined ? true : p.draggable === true),
    edgeHide: p.edge_hide === undefined ? true : p.edge_hide === true,
    edgeDelay: num(p.edge_delay, 3000, 800, 10000),
    showAfterScroll: p.show_after_scroll === true,
    scrollThreshold: num(p.scroll_threshold, 400, 100, 3000),
  }
}

/**
 * 🔴 图标解析**唯一口径**（与后台 `resolveFloatIcon` 逐条对齐）。
 * 改造前这里优先读 `icon_emoji`、而后台面板只认 `icon` →
 * 出现「面板选中客服、真机显示写作图标」。
 */
function resolveIcon(cfg) {
  if (cfg.iconSource === 'image') {
    return { src: cfg.iconImage, emoji: '' }
  }
  if (cfg.iconKey) {
    // 内置图标键：由图标库映射成图片路径（miniapp 侧镜像）
    const src = ICON_KEY_SRC[cfg.iconKey]
    if (src) return { src, emoji: '' }
  }
  const emoji = String(cfg.iconEmoji || '').trim()
  if (emoji) return { src: '', emoji }
  return { src: '', emoji: ICON_EMOJI_FALLBACK.service }
}

/** 内置图标键 → 图片路径（与 admin navIconSet 的 id 对应；未收录的键回落 emoji/默认） */
const ICON_KEY_SRC = {
  phone: '/images/nav-icons/phone.svg',
  pack: '/images/nav-icons/pack.svg',
  book: '/images/nav-icons/book.svg',
  chat: '/images/nav-icons/chat.svg',
  cart: '/images/nav-icons/cart.svg',
  crown: '/images/nav-icons/crown.svg',
  gift: '/images/nav-icons/gift.svg',
  fire: '/images/nav-icons/fire.svg',
  user: '/images/nav-icons/user.svg',
  rocket: '/images/nav-icons/rocket.svg',
  calendar: '/images/nav-icons/calendar.svg',
  globe: '/images/nav-icons/globe.svg',
  search: '/images/nav-icons/search.svg',
  factory: '/images/nav-icons/factory.svg',
  ship: '/images/nav-icons/ship.svg',
  scale: '/images/nav-icons/scale.svg',
  chart: '/images/nav-icons/chart.svg',
}

function resolveSize(cfg) {
  return cfg.size
}

Component({
  properties: {
    config: { type: Object, value: {} },
    actions: { type: Array, value: [] },
    styleString: { type: String, value: '' },
  },

  data: {
    floatButtonStyle: '',
    displayEmoji: '🎧',
    iconSrc: '',
    labelText: '',
    isPill: false,
    dragging: false,
    moved: false,
    docked: false,
    hidden: false,
  },

  observers: {
    'config, styleString, docked, hidden': function () {
      this._refreshStyle()
    },
  },

  lifetimes: {
    attached() {
      const sys = getWindowInfo()
      this._sys = sys || {}
      this._windowWidth = (sys && sys.windowWidth) || 375
      this._windowHeight = (sys && sys.windowHeight) || 667
      this._dragLeft = null
      this._dragTop = null
      this._dockSide = 'right'
      this._justExpanded = false
      // 底部导航推断：拿不到列表就只按安全区避让（保守，不臆造高度）
      try {
        const app = getApp()
        const tab = app && app.globalData && app.globalData.tabBarList
        this._hasTabBar = Array.isArray(tab) && tab.length > 0
      } catch (e) {
        this._hasTabBar = false
      }
      this._bindScrollIfNeeded()
      this._refreshStyle()
      this._scheduleDock()
    },
    detached() {
      this._clearDockTimer()
      this._unbindScroll()
    },
  },

  methods: {
    /* ── 配置读取（每次都走归一化，避免各处拿原始值） ── */
    _cfg() {
      const c = normalizeConfig(this.data.config)
      c.iconEmoji = String((this.data.config || {}).icon_emoji || '')
      return c
    },

    _edgeHideEnabled() {
      return this._cfg().edgeHide
    },

    _draggableEnabled() {
      return this._cfg().draggable
    },

    /** 底部避让：安全区 + TabBar 占位（TabBar 由页面实例推断，拿不到就只留安全区） */
    _avoidBottom() {
      const cfg = this._cfg()
      if (!cfg.avoidNav) return 0
      const sys = this._sys || {}
      const safe = sys.safeArea && sys.screenHeight
        ? Math.max(0, sys.screenHeight - sys.safeArea.bottom)
        : 0
      const tabBar = this._hasTabBar ? 50 : 0
      return tabBar + safe
    },

    /* ── 收边 ── */
    _clearDockTimer() {
      if (this._dockTimer) {
        clearTimeout(this._dockTimer)
        this._dockTimer = null
      }
    },

    _expand() {
      this._clearDockTimer()
      if (this.data.docked) {
        this.setData({ docked: false })
        // 🔴 收边状态下的第一次点击**只展开**，不执行动作
        this._justExpanded = true
      }
    },

    _scheduleDock() {
      this._clearDockTimer()
      if (!this._edgeHideEnabled()) {
        if (this.data.docked) this.setData({ docked: false })
        return
      }
      const delay = this._cfg().edgeDelay
      this._dockTimer = setTimeout(() => {
        this._snapToNearestEdge()
        this.setData({ docked: true })
      }, delay)
    },

    _snapToNearestEdge() {
      if (this._dragLeft === null || this._dragTop === null) return
      const cfg = this._cfg()
      const size = resolveSize(cfg)
      const width = this._windowWidth || 375
      const height = this._windowHeight || 667
      const mid = width / 2
      const centerX = this._dragLeft + size / 2
      const side = centerX < mid ? 'left' : 'right'
      this._dockSide = side
      this._dragLeft = side === 'left' ? EDGE_GAP : Math.max(EDGE_GAP, width - size - EDGE_GAP)
      const maxTop = Math.max(EDGE_GAP, height - size - EDGE_GAP)
      this._dragTop = Math.max(EDGE_GAP, Math.min(this._dragTop, maxTop))
    },

    /** 样式与展示字段（唯一出口：图标/形态/文案都在这里定） */
    _refreshStyle(left, top) {
      const cfg = this._cfg()
      const position = cfg.dock
      const size = resolveSize(cfg)
      const sizeRpx = size * 2
      const ox = cfg.offsetX * 2
      const oy = (cfg.offsetY + this._avoidBottom()) * 2
      const baseOpacity = cfg.opacity / 100
      const color = cfg.color
      const isLeftPos = position.indexOf('left') !== -1
      const isMiddle = position.indexOf('middle') !== -1 || position.indexOf('center') !== -1
      const docked = !!this.data.docked && this._edgeHideEnabled()
      const hidePx = Math.round(size * 0.55)
      const width = this._windowWidth || 375

      const icon = resolveIcon(cfg)
      const label = cfg.shape === 'pill' ? String(cfg.label || '').trim() : ''
      const isPill = cfg.shape === 'pill' && !!label

      if (typeof left === 'number') this._dragLeft = left
      if (typeof top === 'number') this._dragTop = top
      if (!this._dockSide) this._dockSide = isLeftPos ? 'left' : 'right'

      const shadowCss = cfg.shadow === 'none'
        ? 'box-shadow:none'
        : cfg.shadow === 'strong'
          ? 'box-shadow:0 12rpx 36rpx rgba(15,23,42,0.32)'
          : 'box-shadow:0 8rpx 24rpx rgba(15,23,42,0.22)'

      const parts = [
        this.data.styleString || '',
        'position:fixed',
        'z-index:999',
        isPill ? 'width:auto' : `width:${sizeRpx}rpx`,
        `height:${sizeRpx}rpx`,
        `min-width:${sizeRpx}rpx`,
        `background:${color}`,
        `opacity:${docked ? Math.max(0.5, baseOpacity * 0.8) : baseOpacity}`,
        isPill ? 'border-radius:999rpx' : 'border-radius:50%',
        isPill ? 'padding:0 32rpx' : 'padding:0',
        'overflow:hidden',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        shadowCss,
        'border:2rpx solid rgba(255,255,255,0.85)',
        'box-sizing:border-box',
        'transition:transform 0.28s ease, opacity 0.28s ease, left 0.2s ease, right 0.2s ease, top 0.2s ease',
      ]

      if (this.data.dragging) parts.push('transition:opacity 0.15s ease')

      if (this._dragLeft !== null && this._dragTop !== null) {
        parts.push(`top:${this._dragTop}px`)
        parts.push('bottom:auto')
        if (this._dockSide === 'right') {
          const right = Math.max(EDGE_GAP, width - this._dragLeft - size)
          parts.push(`right:${right}px`)
          parts.push('left:auto')
          parts.push(docked ? `transform:translateX(${hidePx}px)` : 'transform:none')
        } else {
          parts.push(`left:${this._dragLeft}px`)
          parts.push('right:auto')
          parts.push(docked ? `transform:translateX(-${hidePx}px)` : 'transform:none')
        }
      } else {
        parts.push(`${isLeftPos ? 'left' : 'right'}:${ox}rpx`)
        if (isMiddle) {
          parts.push('top:50%')
          parts.push('bottom:auto')
          parts.push(docked
            ? `transform:translate(${isLeftPos ? -hidePx : hidePx}px, -50%)`
            : 'transform:translateY(-50%)')
        } else {
          parts.push(`bottom:${oy}rpx`)
          parts.push(docked ? `transform:translateX(${isLeftPos ? -hidePx : hidePx}px)` : 'transform:none')
        }
      }

      this.setData({
        floatButtonStyle: parts.filter(Boolean).join(';'),
        displayEmoji: icon.emoji,
        iconSrc: icon.src,
        labelText: label,
        isPill,
      })
    },

    /* ── 滚动出现（可选）：挂到页面实例的 onPageScroll 上，安全保存并可解绑 ── */
    _bindScrollIfNeeded() {
      this._unbindScroll()
      const cfg = this._cfg()
      if (!cfg.showAfterScroll) return
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
      const page = pages && pages.length ? pages[pages.length - 1] : null
      if (!page) return
      this._page = page
      const listener = (e) => {
        const threshold = this._cfg().scrollThreshold
        const shouldHide = !(e && e.scrollTop >= threshold)
        if (shouldHide !== this.data.hidden) this.setData({ hidden: shouldHide })
      }
      this._scrollListener = listener
      if (!page.__fbScrollHub) {
        const prevOnPageScroll = page.onPageScroll
        const listeners = new Set()
        const wrapper = function (e) {
          if (typeof prevOnPageScroll === 'function') prevOnPageScroll.call(this, e)
          listeners.forEach((fn) => {
            try { fn(e) } catch (err) { /* ignore */ }
          })
        }
        page.__fbScrollHub = { prevOnPageScroll, listeners, wrapper }
        page.onPageScroll = wrapper
      }
      page.__fbScrollHub.listeners.add(listener)
      // 初始按「未达阈值」处理
      this.setData({ hidden: true })
    },

    _unbindScroll() {
      const page = this._page
      const listener = this._scrollListener
      if (page && page.__fbScrollHub && listener) {
        page.__fbScrollHub.listeners.delete(listener)
        if (page.__fbScrollHub.listeners.size === 0 && page.onPageScroll === page.__fbScrollHub.wrapper) {
          page.onPageScroll = page.__fbScrollHub.prevOnPageScroll
          delete page.__fbScrollHub
        }
      }
      this._scrollListener = null
      this._page = null
    },

    /* ── 点击 ── */
    onTap() {
      // 🔴 收边状态下：第一次点击只展开，第二次才执行动作
      if (this.data.docked) {
        this._expand()
        this._scheduleDock()
        return
      }
      if (this._justExpanded) {
        this._justExpanded = false
        this._scheduleDock()
        return
      }
      this._expand()
      this._scheduleDock()
      if (this.data.moved) {
        this.setData({ moved: false })
        return
      }
      const cfg = this._cfg()
      if (cfg.actionType === 'top') {
        wx.pageScrollTo({ scrollTop: 0, duration: 200 })
        return
      }
      if (cfg.actionType === 'phone') {
        const phone = String(cfg.phone || '').trim()
        if (phone) wx.makePhoneCall({ phoneNumber: phone.replace(/[^\d+]/g, '') })
        return
      }
      if (cfg.actionType === 'service') {
        navigatePage('/pkg-user/service-chat/service-chat')
        return
      }
      if (cfg.actionType === 'none') return
      if (cfg.linkUrl) {
        navigatePage(String(cfg.linkUrl).trim())
        return
      }
      if (this.data.actions && this.data.actions.length > 0) {
        executeAction(this.data.actions[0])
      }
    },

    /* ── 拖动 ── */
    onTouchStart(e) {
      this._expand()
      if (!this._draggableEnabled()) return
      const touch = e.touches[0]
      const cfg = this._cfg()
      const size = resolveSize(cfg)
      const width = this._windowWidth || 375
      const height = this._windowHeight || 667

      if (this._dragLeft === null || this._dragTop === null) {
        const position = cfg.dock
        const isLeft = position.indexOf('left') !== -1
        const isMiddle = position.indexOf('middle') !== -1 || position.indexOf('center') !== -1
        this._dockSide = isLeft ? 'left' : 'right'
        this._dragLeft = isLeft ? cfg.offsetX : Math.max(EDGE_GAP, width - size - cfg.offsetX)
        this._dragTop = isMiddle
          ? Math.max(EDGE_GAP, (height - size) / 2)
          : Math.max(EDGE_GAP, height - size - cfg.offsetY - this._avoidBottom())
      }

      this._startX = touch.clientX
      this._startY = touch.clientY
      this._originLeft = this._dragLeft
      this._originTop = this._dragTop
      this.setData({ dragging: true, moved: false })
    },

    onTouchMove(e) {
      if (!this._draggableEnabled() || !this.data.dragging) return
      if (typeof e.stopPropagation === 'function') e.stopPropagation()
      const touch = e.touches[0]
      const cfg = this._cfg()
      const size = resolveSize(cfg)
      const width = this._windowWidth || 375
      const height = this._windowHeight || 667
      const dx = touch.clientX - (this._startX || 0)
      const dy = touch.clientY - (this._startY || 0)
      let left = (this._originLeft || 0) + dx
      let top = (this._originTop || 0) + dy
      left = Math.max(0, Math.min(left, width - size))
      top = Math.max(0, Math.min(top, height - size))
      this._dockSide = left + size / 2 < width / 2 ? 'left' : 'right'
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        if (!this.data.moved) this.setData({ moved: true })
      }
      this._refreshStyle(left, top)
    },

    onTouchEnd() {
      if (this.data.dragging) {
        this._snapToNearestEdge()
        this._refreshStyle(this._dragLeft, this._dragTop)
      }
      this.setData({ dragging: false })
      this._scheduleDock()
    },
  },
})
