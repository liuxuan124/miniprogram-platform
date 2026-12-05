// components/dsl-coupon/dsl-coupon.js — 优惠券组件
const { executeAction, navigatePage } = require('../../utils/render')
const couponService = require('../../services/coupon')
const { AuthUtil } = require('../../utils/auth')
const {
  normalizeCouponProps,
  resolveCouponState,
  resolveButtonText,
  toGray,
  matchFilter,
  sortCoupons,
} = require('../../utils/coupon-props')

function toNumber(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function isDarkHex(color) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(String(color || '').trim())
  if (!m) return false
  const n = parseInt(m[1], 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55
}

function formatPercentDiscount(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return '—'
  const zhe = n > 0 && n <= 1 ? n * 10 : n
  const text = Number.isInteger(zhe)
    ? String(zhe)
    : String(Number(zhe.toFixed(1))).replace(/\.0$/, '')
  return `${text}折`
}

/**
 * 归一化单张券。
 *
 * 🔴 `state`（claim/used/soldout）与 `buttonText` 现在由 coupon-props统一判定，
 *    端上与后台画布同规则 —— 否则会出现「后台画布显示『已抢光』、
 *    真机还写『立即领取』」这种双口径。
 */
function normalizeCoupon(raw, index, cfg) {
  const type = String((raw && raw.type) || 'fixed')
  const value = toNumber(
    raw && (raw.value != null ? raw.value : (raw.amount != null ? raw.amount : raw.discount)),
    0,
  )
  const minAmount = toNumber(
    raw && (raw.minOrderAmount != null
      ? raw.minOrderAmount
      : (raw.min_amount != null ? raw.min_amount : raw.minAmount)),
    0,
  )
  const endTime = (raw && (raw.endTime || raw.end_time || raw.expire_time || raw.expire_at)) || ''
  const state = resolveCouponState(raw, cfg)
  const dim = state !== 'claim'
  return {
    id: (raw && (raw.id != null ? raw.id : raw.couponId)) || `coupon_${index}`,
    name: (raw && (raw.name || raw.title || raw.couponName)) || '优惠券',
    type,
    displayValue: type === 'percent' ? formatPercentDiscount(value) : `¥${value}`,
    condition: minAmount > 0 ? `满${minAmount}可用` : ((raw && raw.condition) || '无门槛'),
    expireText: endTime ? `${String(endTime).replace('T', ' ').slice(0, 16)}到期` : '',
    // 券自带 button_text 优先（运营可能在券级别单独配），否则用组件级三态文案
    button_text: (raw && raw.button_text) || resolveButtonText(state, cfg),
    state,
    claimed: state === 'used',
    isDim: dim,
    // 🔴 需求要求「已失效/已领取置灰」：金额与按钮都按底色混白算灰，
    //    不额外配一套灰度色 —— 运营改了主色，置灰自动跟随。
    amount_color: dim ? toGray(cfg.amountColor) : cfg.amountColor,
    btn_color: dim ? toGray(cfg.btnColor) : cfg.btnColor,
    btn_text_color: isDarkHex(dim ? toGray(cfg.btnColor) : cfg.btnColor) ? '#fff' : '#2b1b12',
  }
}

/** 手动自选模式下的券：面板已存好展示字段，直接补 state 与文案 */
function normalizeManualPick(pick, index, cfg) {
  const state = resolveCouponState(pick, cfg)
  const dim = state !== 'claim'
  return {
    id: pick.id,
    name: pick.name || `券 #${pick.id}`,
    type: 'fixed',
    displayValue: pick.display_value || '—',
    condition: pick.condition || '',
    expireText: '',
    button_text: resolveButtonText(state, cfg),
    state,
    claimed: state === 'used',
    isDim: dim,
    amount_color: dim ? toGray(cfg.amountColor) : cfg.amountColor,
    btn_color: dim ? toGray(cfg.btnColor) : cfg.btnColor,
    btn_text_color: isDarkHex(dim ? toGray(cfg.btnColor) : cfg.btnColor) ? '#fff' : '#2b1b12',
  }
}

Component({
  properties: {
    config: { type: Object, value: {} },
    runtimeData: { type: Array, value: [] },
    actions: { type: Array, value: [] },
    styleString: { type: String, value: '' },
    /** 编辑器预览用：无券时兜底一张示例券（真机恒为 false，不显示假券） */
    demoSample: { type: Boolean, value: false },
  },

  data: {
    displayCoupons: [],
    layoutClass: 'dsl-coupon--horizontal',
    themeClass: 'dsl-coupon--tear',
    title: '领券中心',
    titleStyle: '',
    showMore: false,
    moreText: '更多',
    moreLink: '',
    moreStyle: '',
    listStyle: '',
    rootStyle: '',
    cardStyle: '',
    amountSize: 24,
    nameStyle: '',
    condStyle: '',
    btnStyle: '',
    claimingId: '',
    autoHideWhenEmpty: true,
    /** auto_hide_when_empty=true 且无券 → 整块不渲染 */
    hidden: false,
  },

  observers: {
    'config, runtimeData': function () {
      this._refreshDisplayCoupons()
    },
  },

  lifetimes: {
    attached() {
      this._refreshDisplayCoupons()
    },
  },

  methods: {
    _refreshDisplayCoupons() {
      const config = this.data.config || {}
      const cfg = normalizeCouponProps(config)
      const runtimeData = Array.isArray(this.data.runtimeData) ? this.data.runtimeData : []

      // ---- 取券源：手动自选 > 运行时数据源 > 旧 items > 兜底 ----
      let source = []
      if (cfg.dataMode === 'manual') {
        source = cfg.manualItems.map((pick, index) => normalizeManualPick(pick, index, cfg))
        // 手动模式不发请求；runtimeData 若已取到券库快照，就按它校正两张纸片：
        //   ① 实时领取态（库存/是否领完）
        //   ② 🔴 券是否还存在：手选时存的是名称/面额的**冗余快照**，
        //      券被改成草稿/停用/删除后，快照不会跟着变 —— 以前真机会继续展示这张
        //      已下架的券，用户点了必定失败（后端「优惠券不可领取」）。
        //      现在只要拿到了券库快照，就只保留仍然可领的那些券。
        const liveMap = {}
        runtimeData.forEach((r) => {
          if (r && r.id != null) liveMap[String(r.id)] = r
        })
        if (runtimeData.length) {
          source = source
            .filter((c) => !!liveMap[String(c.id)])
            .map((c) => normalizeCoupon(liveMap[String(c.id)], 0, cfg))
        }
      } else {
        const legacy = cfg.legacyItems
        if (runtimeData.length) {
          source = sortCoupons(
            runtimeData.filter((c) => matchFilter(c, cfg.filterTypes)),
            cfg.sort,
          ).map((item, index) => normalizeCoupon(item, index, cfg))
        } else if (legacy.length) {
          source = legacy.slice(0, cfg.displayLimit).map((item, index) => normalizeCoupon(item, index, cfg))
        } else if (this.data.demoSample) {
          // 示例券：只在显式开启 demo（编辑器预览）时用，保住组件不会塌成 0 高度
          source = [normalizeCoupon({
            id: 'fallback-new-user',
            name: '新人专享券',
            type: 'fixed',
            value: 10,
            minOrderAmount: 100,
          }, 0, cfg)]
        } else {
          // 🔴 真机无券就是无券。
          //    原来这里无条件塞一张「新人专享券」，导致：
          //      ① 商城没有可用券时，用户会看到一张**不存在的券**并弹出领取流程；
          //      ② `auto_hide_when_empty` 永远算不出「空」→ 后台开的「无券自动隐藏」从未生效。
          source = []
        }
      }

      const list = source.slice(0, cfg.displayLimit)

      // ---- 样式（rpx：px × 2） ----
      const dim = cfg.autoHideWhenEmpty && !list.length
      const darkBg = isDarkHex(cfg.bgColor)
      this.setData({
        displayCoupons: list,
        title: cfg.title,
        titleStyle: `font-size:${cfg.titleSize * 2}rpx`,
        showMore: cfg.showMore,
        moreText: cfg.moreText,
        moreLink: cfg.moreLink,
        moreStyle: `font-size:${Math.max(20, cfg.descSize * 2 - 2)}rpx`,
        layoutClass: `dsl-coupon--${cfg.layout}`,
        themeClass: `dsl-coupon--theme-${cfg.theme}${darkBg ? ' dsl-coupon--dark-bg' : ''}`,
        rootStyle: `padding:${cfg.blockPadding * 2}rpx`,
        listStyle: `gap:${cfg.cardGap * 2}rpx`,
        cardStyle: `background:${cfg.bgColor};--cp-accent:${cfg.amountColor}`,
        // 🔴 rpx 单位：px × 2 才对（标题/券名都 ×2，唯面额漏乘 → 面额被渲染成一半大小）
        amountSize: cfg.amountSize * 2,
        nameStyle: `font-size:${(cfg.descSize + 1) * 2}rpx;color:${darkBg ? '#ffffff' : '#172033'}`,
        condStyle: `font-size:${cfg.descSize * 2}rpx;color:${darkBg ? 'rgba(255,255,255,0.78)' : '#7d8796'}`,
        btnStyle: `background:${cfg.btnColor};color:${isDarkHex(cfg.btnColor) ? '#fff' : '#2b1b12'}`,
        autoHideWhenEmpty: cfg.autoHideWhenEmpty,
        // 供 wxml 判断「是否整块隐藏」
        hidden: dim,
      })
    },

    onTapCoupon(e) {
      const id = e.currentTarget.dataset.id
      const index = e.currentTarget.dataset.index
      const coupons = this.data.displayCoupons || []
      const coupon = coupons[index] || coupons.find((c) => String(c.id) === String(id))
      if (!coupon) return

      // 🔴 状态优先于动作：按钮上的字已经写着「去使用」「已抢光」，
      //    点下去就必须有对应结果，否则就是「按钮点了没反应」。
      if (coupon.state === 'used') {
        // 已领取 → 直接进「我的优惠券」，这才是「去使用」该去的地方
        navigatePage('/pkg-user/coupon-list/coupon-list?tab=my')
        return
      }
      if (coupon.state === 'soldout') {
        // 已抢光 → 明确告知，不再发一次注定失败的请求
        wx.showToast({ title: '该券已抢光', icon: 'none' })
        return
      }
      if (coupon.claimed) return

      if (coupon.action) {
        executeAction(coupon.action)
        return
      }
      if (this.data.actions && this.data.actions.length > 0) {
        executeAction(this.data.actions[0])
        return
      }

      // 真实领取：登录后调接口
      if (!AuthUtil.requireLoginForAction('领取优惠券')) return
      if (this.data.claimingId) return
      if (String(id).indexOf('fallback') === 0) {
        navigatePage('/pkg-user/coupon-list/coupon-list')
        return
      }

      this.setData({ claimingId: String(id) })
      couponService.claimCoupon(id)
        .then(() => {
          // 🔴 领取成功后按钮应变「去使用」—— 这是新配置里的第二态文案。
          //    旧代码置 claimed:true 让 wxml 写死显示「已领取」，与面板配的
          //    「已领取文案」完全脱钩，运营改了 use_text 端上永远看不到。
          const cfg = normalizeCouponProps(this.data.config || {})
          const keyState = `displayCoupons[${index}].state`
          const keyBtn = `displayCoupons[${index}].button_text`
          this.setData({
            [keyState]: 'used',
            [keyBtn]: resolveButtonText('used', cfg),
            [`displayCoupons[${index}].claimed`]: true,
            [`displayCoupons[${index}].isDim`]: true,
            claimingId: '',
          })
          wx.showToast({ title: '领取成功', icon: 'success' })
          this.triggerEvent('componentevent', {
            type: 'coupon_claimed',
            couponId: id,
          })
        })
        .catch((err) => {
          const msg = (err && err.message) || '领取失败'
          // 兜底：后端已在可领列表里返回 claimed（达每人限领即 true），正常情况下走不到这里。
          // 只有老后端 / 缓存里的旧数据没有该字段时才会「显示可领但一领就报上限」，
          // 这时按错误文案切到「已领取 / 去使用」，避免用户反复点同一张注定失败的券。
          if (/上限|已领/.test(String(msg))) {
            const cfg = normalizeCouponProps(this.data.config || {})
            const patch = {
              claimingId: '',
              [`displayCoupons[${index}].state`]: 'used',
              [`displayCoupons[${index}].button_text`]: resolveButtonText('used', cfg),
              [`displayCoupons[${index}].claimed`]: true,
              [`displayCoupons[${index}].isDim`]: true,
              [`displayCoupons[${index}].amount_color`]: toGray(cfg.amountColor),
              [`displayCoupons[${index}].btn_color`]: toGray(cfg.btnColor),
            }
            this.setData(patch)
            wx.showToast({ title: '你已领过这张券，去「我的优惠券」查看', icon: 'none' })
            return
          }
          this.setData({ claimingId: '' })
          wx.showToast({ title: msg, icon: 'none' })
        })
    },

    onMoreTap() {
      // 优先跳面板配的落地页；没配时回落领券中心（老行为）
      const link = String(this.data.moreLink || '').trim()
      if (link) {
        navigatePage(link)
        return
      }
      navigatePage('/pkg-user/coupon-list/coupon-list')
    },
  },
})
