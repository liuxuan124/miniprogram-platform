// pages/shop/shop.js — DSL 宿主薄壳
// 页面结构与数据完全由后台「页面装修」下发；此文件只负责生命周期与刷新。
const { createSharePageConfig } = require('../../utils/share')
const { showTabBarForRoute } = require('../../utils/tab-bar-route')
const { getNavLayout } = require('../../utils/nav-layout')
const { loadTabBoundDslPage, handleDslReachBottom, TAB_DSL_INITIAL } = require('../../utils/dsl-tab-page')
const { AuthUtil } = require('../../utils/auth')
const cartService = require('../../services/cart')

const ROUTE = '/pages/shop/shop'

Page({
  ...createSharePageConfig({ title: '商城' }),

  data: {
    ...TAB_DSL_INITIAL,
    themePageStyle: '',
    statusBarHeight: 0,
    topBarPadPx: 76,
    cartCount: 0,
  },

  onLoad() {
    try {
      const layout = getNavLayout()
      const barH = Math.max(layout.navBarHeight || 44, 48) + 8
      this.setData({
        statusBarHeight: layout.statusBarHeight || 20,
        topBarPadPx: (layout.statusBarHeight || 20) + barH,
      })
    } catch (e) { /* ignore */ }
    this._offCart = cartService.onCartChanged(() => this._refreshCartCount())
    loadTabBoundDslPage(this, ROUTE)
  },

  onUnload() {
    if (this._offCart) {
      this._offCart()
      this._offCart = null
    }
  },

  onShow() {
    wx.hideTabBar({ animation: false, fail() {} })
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      showTabBarForRoute(this, ROUTE)
    }
    const { onTabPageShow } = require('../../utils/content-release-sync')
    onTabPageShow(this, ROUTE, () => loadTabBoundDslPage(this, ROUTE, true))
    this._refreshCartCount()
  },

  _refreshCartCount() {
    if (!AuthUtil.isLoggedIn()) {
      this.setData({ cartCount: cartService.getLocalCartCount() })
      return
    }
    cartService.getCartList({ showError: false })
      .then((res) => {
        const list = Array.isArray(res) ? res : ((res && (res.list || res.items || res.records)) || [])
        const total = list.reduce((sum, it) => sum + (Number(it && it.quantity) || 1), 0)
        this.setData({ cartCount: total + cartService.getLocalCartCount() })
      })
      .catch(() => {
        this.setData({ cartCount: cartService.getLocalCartCount() })
      })
  },

  onOpenCart() {
    wx.navigateTo({
      url: '/pkg-content/cart/cart',
      fail: () => wx.showToast({ title: '暂时无法打开购物车', icon: 'none' }),
    })
  },

  onPullDownRefresh() {
    const { onTabPagePullDownRefresh } = require('../../utils/content-release-sync')
    onTabPagePullDownRefresh(this, ROUTE, () => loadTabBoundDslPage(this, ROUTE, true))
      .finally(() => wx.stopPullDownRefresh())
  },

  onPageScroll(e) {},

  onReachBottom() {
    if (this.data.dslMode) handleDslReachBottom(this)
  },
})
