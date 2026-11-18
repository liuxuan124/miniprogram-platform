// components/dsl-wechat-channel/dsl-wechat-channel.js — 视频号组件
// ============================================================================
// 三模式（与后台 wechatChannelSchema.ts 同口径镜像）：
//   embed   —— channel-video 内嵌播放（基础库 2.25.1+；低版本 / bind:error 降级为跳转卡）
//   jump    —— 封面卡点击 openChannelsActivity 跳转观看（2.19.2+，无主体限制）
//   profile —— 主页入口卡，点击 openChannelsUserProfile（2.21.2+）
//
// 🔴 同主体通道：feed-id + finder-user-name；feed-token（非同主体）为 P2 通道，本组件不消费。
// 🔴 开发者工具无法渲染 channel-video，验收必须真机。
const { normalizeImageUrl } = require('../../utils/image-preload')
const { resolveMediaUrl } = require('../../utils/media-url')

const MODES = ['embed', 'jump', 'profile']
const FITS = ['contain', 'cover', 'fill']

/** channel-video 需基础库 2.25.1+：canIUse 优先，版本比较兜底 */
function supportsChannelVideo() {
  try {
    if (wx.canIUse && wx.canIUse('channel-video')) return true
  } catch (e) { /* canIUse 异常时走版本比较 */ }
  try {
    const info = (wx.getAppBaseInfo && wx.getAppBaseInfo())
      || (wx.getSystemInfoSync && wx.getSystemInfoSync())
      || {}
    const v = String(info.SDKVersion || '0').split('.')
    const min = ['2', '25', '1']
    for (let i = 0; i < 3; i++) {
      const a = parseInt(v[i] || '0', 10)
      const b = parseInt(min[i], 10)
      if (a !== b) return a > b
    }
    return true
  } catch (e) {
    return false
  }
}

Component({
  properties: {
    /** 组件 props（后台 wechatChannelSchema 的产物） */
    config: {
      type: Object,
      value: {},
    },
    /** 外层通用样式（外边距等，由 dsl-renderer 生成） */
    styleString: {
      type: String,
      value: '',
    },
  },

  data: {
    c: {},
    coverSrc: '',
    canEmbed: false,
    /** channel-video bind:error 后置 true，本会话内降级为跳转卡 */
    embedError: false,
  },

  observers: {
    config: function (config) {
      this._applyConfig(config || {})
    },
  },

  lifetimes: {
    attached() {
      this.setData({ canEmbed: supportsChannelVideo() })
      this._applyConfig(this.data.config || {})
    },
  },

  methods: {
    /** 归一化（admin wechatChannelSchema.normalizeWeChatChannelProps 的端上镜像） */
    _applyConfig(raw) {
      const p = raw && typeof raw === 'object' ? raw : {}
      const mode = MODES.indexOf(p.mode) >= 0 ? p.mode : 'embed'
      const fit = FITS.indexOf(p.objectFit) >= 0 ? p.objectFit : 'contain'
      const radius = Number(p.card_radius)
      const finderUserName = String(p.finderUserName || '').trim()
      const feedId = String(p.feedId || '').trim()
      const profileName = String(p.profileName || '').trim()
      const c = {
        mode,
        finderUserName,
        feedId,
        cover: String(p.cover || '').trim(),
        title: String(p.title || '').trim(),
        autoplay: p.autoplay === true,
        loop: p.loop === true,
        muted: p.muted === true,
        objectFit: fit,
        profileName,
        profileDesc: String(p.profileDesc || '').trim(),
        cardRadius:
          Number.isFinite(radius) && radius >= 0 && radius <= 32
            ? Math.round(radius) * 2
            : 24,
        avatarChar: (profileName || finderUserName || '号').charAt(0),
        sourceName: profileName || finderUserName || '未设置视频号 ID',
        hasVideo: !!finderUserName && !!feedId,
      }
      this.setData({
        c,
        coverSrc: c.cover ? resolveMediaUrl(normalizeImageUrl(c.cover)) : '',
        embedError: false,
      })
    },

    /** channel-video 播放失败 → 本组件实例降级为跳转卡 */
    onVideoError() {
      if (!this.data.embedError) this.setData({ embedError: true })
    },

    /** 封面卡点击：跳转打开视频号视频 */
    onTapMedia() {
      const c = this.data.c || {}
      if (!c.hasVideo) {
        wx.showToast({ title: '未配置视频号内容', icon: 'none' })
        return
      }
      wx.openChannelsActivity({
        finderUserName: c.finderUserName,
        feedId: c.feedId,
        fail: () => {
          wx.showToast({ title: '打开视频号失败，请升级微信后重试', icon: 'none' })
        },
      })
    },

    /** 主页卡 / 关注按钮：打开视频号主页 */
    onTapProfile() {
      const c = this.data.c || {}
      if (!c.finderUserName) {
        wx.showToast({ title: '未配置视频号 ID', icon: 'none' })
        return
      }
      wx.openChannelsUserProfile({
        finderUserName: c.finderUserName,
        fail: () => {
          wx.showToast({ title: '打开视频号主页失败', icon: 'none' })
        },
      })
    },
  },
})
