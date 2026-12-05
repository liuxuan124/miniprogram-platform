const { get } = require('../../utils/request')
const { getMemberInfo } = require('../../services/member')
const { AuthUtil } = require('../../utils/auth')
const iosVirtualPay = require('../../utils/iosVirtualPay')

function pickLocalUser() {
  const app = getApp()
  const local = AuthUtil.getUserInfo()
    || (app && app.globalData && app.globalData.userInfo)
    || {}
  const nick = local.nickName || local.nickname || ''
  return {
    displayName: (nick && nick !== '未登录') ? nick : '点击开通会员',
    avatarUrl: local.avatarUrl || local.avatar || '',
  }
}

function fmtPrice(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return ''
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}

function fmtDate(raw) {
  if (!raw) return ''
  return String(raw).slice(0, 10)
}

function normalizePackages(platformPackages, products) {
  const out = []
  const seen = {}
  const pushItem = (raw, idx) => {
    if (!raw) return
    const pid = raw.productId || raw.product_id || raw.id || ''
    const price = Number(raw.price)
    if (!Number.isFinite(price) || price < 0) return
    const key = pid ? `p_${pid}` : `pkg_${idx}`
    if (seen[key]) return
    seen[key] = true
    const days = Number(raw.days || raw.durationDays || raw.membershipDays || 365) || 365
    const desc = raw.subtitle || raw.desc
      || (days >= 360 ? '开通即享全年全站资料免费下载 + 跨境实战圈权益' : `有效期 ${days} 天 · 解锁全站资料与实战圈`)
    out.push({
      key,
      productId: pid ? Number(pid) : null,
      name: raw.name || raw.title || '墨太白 · 年度会员',
      price,
      priceText: fmtPrice(price),
      originalPriceText: raw.originalPrice && Number(raw.originalPrice) > price ? fmtPrice(raw.originalPrice) : '',
      desc,
      mainImage: raw.mainImage || raw.cover || '',
      productType: 'membership',
    })
  }
  if (Array.isArray(products)) {
    products.forEach((p, i) => pushItem(p, i))
  }
  if (!out.length && Array.isArray(platformPackages)) {
    platformPackages.forEach((p, i) => pushItem(p, i))
  }
  return out
}

Page({
  data: {
    loading: true,
    submitting: false,
    userInfo: {
      displayName: '跨境实战会员',
      avatarUrl: '',
    },
    isMember: false,
    expireDate: '',
    statusDesc: '开通即解锁全站资料与跨境实战圈',
    packages: [],
    selectedIndex: 0,
    selectedPlan: null,
    ctaText: '立即开通',
    perks: [
      {
        title: '全站资料免费下载',
        desc: '行业月报、财税合规模型、运营 SOP 持续更新，随下随用',
      },
      {
        title: '免费加入跨境实战圈',
        desc: '初期各类型主题星球免费加入，看精华复盘、跟一线实战',
      },
      {
        title: '专属会员服务支持',
        desc: '优先获取最新专题资料更新与工作日专属客服响应',
      },
    ],
  },

  onLoad() {
    this._syncLocalUser()
    this._loadAll()
  },

  onShow() {
    this._syncLocalUser()
    this._loadAll()
  },

  onAvatarError() {
    this.setData({ 'userInfo.avatarUrl': '' })
  },

  _syncLocalUser() {
    this.setData({ userInfo: pickLocalUser() })
  },

  async _loadAll() {
    this.setData({ loading: this.data.packages.length === 0 })
    try {
      const [planetHome, prodRes, memberRes] = await Promise.all([
        get('/api/v1/mp/planet/home', {}, { auth: true, showError: false }).catch(() => null),
        get('/api/v1/mp/products', { productType: 'membership', page: 1, pageSize: 10 }, { auth: false, showError: false }).catch(() => null),
        AuthUtil.isLoggedIn() ? getMemberInfo().catch(() => null) : Promise.resolve(null),
      ])

      const prodRecords = (prodRes && (prodRes.records || prodRes.list)) || (Array.isArray(prodRes) ? prodRes : [])
      const membershipProds = prodRecords.filter((p) => String(p.productType || p.product_type || '').toLowerCase() === 'membership')
      const platformPackages = (planetHome && planetHome.platformPackages) || []
      const packages = normalizePackages(platformPackages, membershipProds)

      const isMember = !!(
        (planetHome && planetHome.platformMemberActive)
        || (memberRes && (memberRes.isMember || memberRes.memberActive))
      )
      const expireDate = fmtDate(
        (planetHome && (planetHome.platformExpireAt || planetHome.expireAt))
        || (memberRes && (memberRes.memberExpireAt || memberRes.expireAt))
        || ''
      )
      const statusDesc = isMember
        ? (expireDate ? `会员生效中 · 有效期至 ${expireDate}` : '会员生效中 · 全站权益已解锁')
        : '开通即解锁全站资料与跨境实战圈'

      const local = pickLocalUser()
      const nick = (memberRes && (memberRes.nickname || memberRes.nickName)) || local.displayName
      const avatarUrl = (memberRes && (memberRes.avatarUrl || memberRes.avatar_url)) || local.avatarUrl

      const idx = Math.min(this.data.selectedIndex || 0, Math.max(0, packages.length - 1))
      const selectedPlan = packages[idx] || null
      const ctaText = selectedPlan
        ? `¥${selectedPlan.priceText} ${isMember ? '立即续费' : '立即开通'}`
        : (isMember ? '续费会员' : '立即开通')

      this.setData({
        loading: false,
        userInfo: {
          displayName: nick && nick !== '未登录' ? nick : '跨境实战会员',
          avatarUrl,
        },
        isMember,
        expireDate,
        statusDesc,
        packages,
        selectedIndex: idx,
        selectedPlan,
        ctaText,
      })
    } catch (e) {
      this.setData({ loading: false })
    }
  },

  onSelectPlan(e) {
    const idx = Number(e.currentTarget.dataset.index) || 0
    const selectedPlan = this.data.packages[idx] || null
    const ctaText = selectedPlan
      ? `¥${selectedPlan.priceText} ${this.data.isMember ? '立即续费' : '立即开通'}`
      : '立即开通'
    this.setData({ selectedIndex: idx, selectedPlan, ctaText })
  },

  onServiceTap() {
    wx.navigateTo({ url: '/pkg-user/service-chat/service-chat' })
  },

  onBuyTap() {
    const plan = this.data.selectedPlan
    if (!plan || this.data.submitting) return
    if (!AuthUtil.requireLoginThen('开通会员', () => this._startCheckout(plan))) return
    this._startCheckout(plan)
  },

  _startCheckout(plan) {
    if (iosVirtualPay.shouldBlockVirtualPurchase('membership', plan)) {
      wx.showModal({
        title: '暂不支持直接购买',
        content: iosVirtualPay.blockReason(plan),
        confirmText: '联系客服',
        success: (res) => {
          if (res.confirm) this.onServiceTap()
        },
      })
      return
    }
    if (!plan.productId) {
      wx.showToast({ title: '会员套餐暂未绑定商品', icon: 'none' })
      return
    }
    const items = encodeURIComponent(JSON.stringify([{
      product_id: plan.productId,
      product_name: plan.name,
      product_image: plan.mainImage || '',
      sku_id: '',
      sku_name: '',
      price: plan.price,
      quantity: 1,
      product_type: plan.productType || 'membership',
      productType: plan.productType || 'membership',
      delivery_mode: 'auto',
      deliveryMode: 'auto',
    }]))
    wx.navigateTo({
      url: `/pkg-content/order-create/order-create?items=${items}&from=buy_now`,
    })
  },
})
