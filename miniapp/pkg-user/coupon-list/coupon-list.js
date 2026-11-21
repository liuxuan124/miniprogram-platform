// pkg-user/coupon-list/coupon-list.js — 优惠券列表页面（可领取/我的切换）
const couponService = require('../../services/coupon')
const { AuthUtil } = require('../../utils/auth')

const TABS = [
  { key: 'available', label: '领券中心' },
  { key: 'my', label: '我的优惠券' },
]

const MY_SUB_TABS = [
  { key: 'available', label: '可使用' },
  { key: 'used', label: '已使用' },
  { key: 'expired', label: '已过期' },
]

/** 前端 Tab → 后端用户券状态 */
const MY_STATUS_MAP = {
  available: 'unused',
  used: 'used',
  expired: 'expired',
}

function toNumber(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function formatPercentDiscount(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return '—'
  const zhe = n > 0 && n <= 1 ? n * 10 : n
  const text = Number.isInteger(zhe)
    ? String(zhe)
    : String(Number(zhe.toFixed(1))).replace(/\.0$/, '')
  return String(text)
}

function pickList(res) {
  if (!res) return []
  if (Array.isArray(res)) return res
  return res.list || res.items || res.records || []
}

function normalizeAvailableCoupon(raw) {
  const type = String((raw && (raw.type || raw.couponType)) || 'fixed')
  const value = toNumber(
    raw && (raw.value != null
      ? raw.value
      : (raw.couponValue != null
        ? raw.couponValue
        : (raw.amount != null ? raw.amount : raw.discount))),
    0,
  )
  const minAmount = toNumber(
    raw && (raw.minOrderAmount != null
      ? raw.minOrderAmount
      : (raw.min_amount != null ? raw.min_amount : raw.minAmount)),
    0,
  )
  const endTime = (raw && (raw.endTime || raw.end_time || raw.expire_at || raw.expire_time)) || ''
  return {
    id: raw && (raw.id != null ? raw.id : raw.couponId),
    name: (raw && (raw.name || raw.title || raw.couponName)) || '优惠券',
    type,
    displayValue: type === 'percent' ? formatPercentDiscount(value) : `${value}`,
    unit: type === 'percent' ? '折' : '元',
    condition: minAmount > 0 ? `满¥${minAmount}可用` : ((raw && raw.condition) || '无门槛'),
    expireText: endTime ? `${String(endTime).replace('T', ' ').slice(0, 16)}到期` : '',
    claimed: !!(raw && raw.claimed),
  }
}

function normalizeMyCoupon(raw) {
  const type = String((raw && (raw.couponType || raw.type)) || 'fixed')
  const value = toNumber(
    raw && (raw.couponValue != null
      ? raw.couponValue
      : (raw.value != null ? raw.value : (raw.amount != null ? raw.amount : raw.discount))),
    0,
  )
  const minAmount = toNumber(raw && (raw.minOrderAmount != null ? raw.minOrderAmount : raw.min_amount), 0)
  const endTime = (raw && (raw.endTime || raw.end_time || raw.expire_at)) || ''
  return {
    id: raw && raw.id,
    userCouponId: raw && (raw.userCouponId != null ? raw.userCouponId : raw.id),
    name: (raw && (raw.couponName || raw.name || raw.title)) || '优惠券',
    type,
    value,
    minOrderAmount: minAmount,
    displayValue: type === 'percent' ? formatPercentDiscount(value) : `${value}`,
    unit: type === 'percent' ? '折' : '元',
    condition: minAmount > 0 ? `满¥${minAmount}可用` : ((raw && raw.condition) || '无门槛'),
    expireText: endTime ? `${String(endTime).replace('T', ' ').slice(0, 16)}到期` : '',
  }
}

Page({
  data: {
    tabs: TABS,
    activeTab: 'available',
    mySubTabs: MY_SUB_TABS,
    activeMySubTab: 'available',
    availableCoupons: [],
    availablePage: 1,
    availableHasMore: true,
    claimingId: '',
    myCoupons: [],
    myPage: 1,
    myHasMore: true,
    loading: false,
    isEmpty: false,
    pageSize: 20,
    selectMode: false,
    orderAmount: 0,
  },

  onLoad(options) {
    const isSelect = !!(options && options.mode === 'select')
    const orderAmount = options && options.amount ? (Number(options.amount) || 0) : 0
    if (isSelect) {
      this.setData({ selectMode: true, orderAmount })
    }
    // 支持 ?tab=my 或 ?mode=select 深链：券组件「去使用」或下单页选券直达「我的优惠券」
    if ((isSelect || (options && options.tab === 'my')) && AuthUtil.requireLoginForAction('查看优惠券')) {
      this.setData({ activeTab: 'my', activeMySubTab: 'unused' })
    }
    this._loadData(true)
  },

  onPullDownRefresh() {
    this._loadData(true).then(() => {
      wx.stopPullDownRefresh()
    })
  },

  onReachBottom() {
    if (!this.data.loading) {
      this._loadData(false)
    }
  },

  onTabTap(e) {
    const key = e.currentTarget.dataset.key
    if (key === this.data.activeTab) return

    if (key === 'my' && !AuthUtil.requireLoginForAction('查看优惠券')) return

    this.setData({
      activeTab: key,
      isEmpty: false,
    })
    this._loadData(true)
  },

  onMySubTabTap(e) {
    const key = e.currentTarget.dataset.key
    if (key === this.data.activeMySubTab) return

    this.setData({
      activeMySubTab: key,
      isEmpty: false,
    })
    this._loadMyCoupons(true)
  },

  _loadData(reset = false) {
    if (this.data.activeTab === 'available') {
      return this._loadAvailableCoupons(reset)
    }
    return this._loadMyCoupons(reset)
  },

  _loadAvailableCoupons(reset = false) {
    if (this.data.loading) return Promise.resolve()

    const page = reset ? 1 : this.data.availablePage + 1
    this.setData({ loading: true })

    return couponService.getAvailableCoupons({ page, page_size: this.data.pageSize })
      .then((res) => {
        const list = pickList(res).map(normalizeAvailableCoupon)
        const total = (res && res.total) || list.length
        const hasMore = page * this.data.pageSize < total
        const availableCoupons = reset ? list : this.data.availableCoupons.concat(list)

        this.setData({
          availableCoupons,
          availablePage: page,
          availableHasMore: hasMore,
          loading: false,
          isEmpty: availableCoupons.length === 0,
        })
      })
      .catch(() => {
        this.setData({ loading: false })
        wx.showToast({ title: '加载失败', icon: 'none' })
      })
  },

  _loadMyCoupons(reset = false) {
    if (this.data.loading) return Promise.resolve()

    const page = reset ? 1 : this.data.myPage + 1
    this.setData({ loading: true })

    const params = {
      page,
      page_size: this.data.pageSize,
      status: MY_STATUS_MAP[this.data.activeMySubTab] || 'unused',
    }

    return couponService.getMyCoupons(params)
      .then((res) => {
        const list = pickList(res).map(normalizeMyCoupon)
        const total = (res && res.total) || list.length
        const hasMore = page * this.data.pageSize < total
        const myCoupons = reset ? list : this.data.myCoupons.concat(list)

        this.setData({
          myCoupons,
          myPage: page,
          myHasMore: hasMore,
          loading: false,
          isEmpty: myCoupons.length === 0,
        })
      })
      .catch(() => {
        this.setData({ loading: false })
        wx.showToast({ title: '加载失败', icon: 'none' })
      })
  },

  onClaimTap(e) {
    if (!AuthUtil.requireLoginForAction('领取优惠券')) return
    if (this.data.claimingId) return

    const id = e.currentTarget.dataset.id
    const idx = e.currentTarget.dataset.index

    // 已领满（后端返回 claimed）：再点一次只会拿到「已达到领取上限」的错误。
    // 直接切到「我的优惠券」——这才是用户点这张券时想要的下一步。
    const tapped = this.data.availableCoupons[idx]
    if (tapped && tapped.claimed) {
      this.setData({ activeTab: 'my', isEmpty: false })
      this._loadMyCoupons(true)
      return
    }

    this.setData({ claimingId: id })
    couponService.claimCoupon(id)
      .then(() => {
        wx.showToast({ title: '领取成功', icon: 'success' })
        const key = `availableCoupons[${idx}].claimed`
        this.setData({
          [key]: true,
          claimingId: '',
        })
      })
      .catch((err) => {
        const msg = (err && err.message) || '领取失败'
        // 老后端 / 缓存旧数据没有 claimed 字段时按文案兜底标记，别让用户反复点同一张券
        const patch = { claimingId: '' }
        if (/上限|已领/.test(String(msg))) {
          patch[`availableCoupons[${idx}].claimed`] = true
        }
        this.setData(patch)
        wx.showToast({ title: msg, icon: 'none' })
      })
  },

  /** 我的优惠券「去使用 / 选择使用」按钮 */
  onUseMyCoupon(e) {
    const idx = Number(e.currentTarget.dataset.index)
    const coupon = this.data.myCoupons[idx]
    if (!coupon) return
    if (this.data.selectMode) {
      const minOrder = Number(coupon.minOrderAmount || coupon.min_order_amount || 0)
      if (minOrder > 0 && this.data.orderAmount > 0 && this.data.orderAmount < minOrder) {
        wx.showToast({ title: `订单满 ¥${minOrder} 可用该券`, icon: 'none' })
        return
      }
      const pages = getCurrentPages()
      const prev = pages.length >= 2 ? pages[pages.length - 2] : null
      if (prev && typeof prev.onCouponSelected === 'function') {
        prev.onCouponSelected(coupon)
      }
      wx.navigateBack()
      return
    }
    wx.switchTab({
      url: '/pages/shop/shop',
      fail: () => wx.navigateTo({ url: '/pkg-content/product-list/product-list' }),
    })
  },
})
