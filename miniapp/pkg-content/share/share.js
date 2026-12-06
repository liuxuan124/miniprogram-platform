const request = require('../../utils/request')
const { createSharePageConfig, buildSharePath } = require('../../utils/share')
const { AuthUtil } = require('../../utils/auth')
const { StorageUtil } = require('../../utils/storage')
const { getNavLayout } = require('../../utils/nav-layout')
const qrcode = require('../../utils/qrcode')
const { hasFavoriteId, readFavoriteIds, writeFavoriteIds } = require('../../utils/favorite-ids')
const { DEFAULT_AVATAR, DEFAULT_PRODUCT } = require('../../utils/image-fallback')
const QR_CANVAS_SIZE = 174

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const chars = String(text || '').split('')
  let line = ''
  let row = 0
  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i]
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + row * lineHeight)
      line = chars[i]
      row += 1
      if (maxLines && row >= maxLines) {
        if (i < chars.length - 1) {
          const clipped = line.slice(0, Math.max(0, line.length - 1)) + '…'
          ctx.fillText(clipped, x, y + row * lineHeight)
        }
        return row + 1
      }
    } else {
      line = test
    }
  }
  if (line) ctx.fillText(line, x, y + row * lineHeight)
  return row + 1
}

function loadImage(canvas, src) {
  return new Promise((resolve, reject) => {
    if (!src) {
      reject(new Error('无封面图'))
      return
    }
    const img = canvas.createImage()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('封面加载失败'))
    img.src = src
  })
}

Page({
  ...createSharePageConfig({ title: '跨境墨太白｜分享邀请' }),
  data: {
    title: '',
    cover: '',
    quote: '',
    author: '',
    avatar: '/images/default-avatar.png',
    inviteCount: 0,
    inviteDays: 0,
    inviteLoggedIn: false,
    shareFrom: '来自跨境墨太白读者的分享',
    inviterTip: '',
    path: '/pages/index/index',
    shortCode: '',
    showPoster: false,
    posterStyle: 'cover',
    canvasW: 375,
    canvasH: 560,
    saving: false,
    favorited: false,
    contentId: '',
    fontSizeLabel: '标准',
    qrImageUrl: '',
    statusBarHeight: 20,
    navBarHeight: 44,
    navTotalHeight: 64,
    capsuleRight: 96,
  },

  onLoad(options) {
    const layout = getNavLayout()
    const title = options && options.title ? decodeURIComponent(options.title) : ''
    const path = options && options.path ? decodeURIComponent(options.path) : '/pages/index/index'
    const code = options && options.code ? String(options.code).trim().toUpperCase() : ''
    const cover = options && options.cover ? decodeURIComponent(options.cover) : ''
    const incomingQuote = options && options.quote ? decodeURIComponent(options.quote) : ''
    const contentId = options && options.contentId ? String(options.contentId) : ''
    const quote = incomingQuote
    let favorited = false
    if (contentId) {
      try {
        favorited = hasFavoriteId(contentId)
      } catch (e) { /* ignore */ }
    }
    let fontSizeLabel = '标准'
    try {
      const savedFont = StorageUtil.get('reader_font_size')
      if (savedFont) fontSizeLabel = String(savedFont)
    } catch (e) { /* ignore */ }
    this.setData({
      title: title || '跨境墨太白',
      path,
      shortCode: code,
      cover: cover || '',
      quote: quote || '',
      author: '',
      avatar: '/images/default-avatar.png',
      inviteCount: 0,
      inviteDays: 0,
      inviteLoggedIn: AuthUtil.isLoggedIn(),
      inviterTip: '',
      contentId,
      favorited,
      fontSizeLabel,
      statusBarHeight: layout.statusBarHeight,
      navBarHeight: layout.navBarHeight,
      navTotalHeight: layout.totalHeight,
      capsuleRight: layout.capsuleRight,
    })
    try {
      if (AuthUtil.isLoggedIn()) {
        const u = AuthUtil.getUserInfo && AuthUtil.getUserInfo()
        if (u && (u.nickName || u.nickname)) {
          this.setData({ shareFrom: '来自 ' + (u.nickName || u.nickname) + ' 的分享' })
        }
        if (u && (u.avatarUrl || u.avatar)) {
          this.setData({ avatar: u.avatarUrl || u.avatar })
        }
        request.get('/api/v1/mp/mine/overview', {}, { auth: true, showError: false }).then((data) => {
          const count = Number(data && data.inviteCount)
          this.setData({
            inviteCount: Number.isFinite(count) ? count : 0,
            inviteDays: 0,
            inviteLoggedIn: true,
          })
        }).catch(() => {
          this.setData({ inviteLoggedIn: true })
        })
      } else {
        this.setData({ inviteLoggedIn: false })
      }
    } catch (e) { /* ignore */ }
    if (code) {
      this._resolveCode(code)
    } else if (AuthUtil.isLoggedIn()) {
      this._createScene(path)
    } else {
      this._refreshQr()
    }
  },

  _buildQrText() {
    const code = String(this.data.shortCode || '').trim()
    if (code) return 'https://api.example.com/i/' + encodeURIComponent(code)
    const path = String(this.data.path || '/pages/index/index').replace(/^\//, '')
    return 'https://api.example.com/' + path
  },

  _qrFallbackUrl(text) {
    return 'https://api.qrserver.com/v1/create-qr-code/?size=180x180&data='
      + encodeURIComponent(text) + '&margin=0'
  },

  _refreshQr() {
    const text = this._buildQrText()
    const fallback = this._qrFallbackUrl(text)
    const apply = (url) => {
      if (url) this.setData({ qrImageUrl: url })
    }
    try {
      const ctx = wx.createCanvasContext('shareQrCanvas', this)
      qrcode.drawQrcode(ctx, text, { size: QR_CANVAS_SIZE })
      setTimeout(() => {
        wx.canvasToTempFilePath({
          canvasId: 'shareQrCanvas',
          width: QR_CANVAS_SIZE,
          height: QR_CANVAS_SIZE,
          destWidth: QR_CANVAS_SIZE * 2,
          destHeight: QR_CANVAS_SIZE * 2,
          success: (res) => apply(res.tempFilePath || fallback),
          fail: () => apply(fallback),
        }, this)
      }, 60)
    } catch (e) {
      apply(fallback)
    }
  },

  _createScene(path) {
    return request.post('/api/v1/mp/invite/scene', {
      targetType: 'page',
      targetId: path || '/pages/index/index',
    }, { auth: true, showError: false })
      .then((res) => {
        if (!res || !res.shortCode) {
          this._refreshQr()
          return
        }
        const sharePath = buildSharePath('/pkg-content/share/share', { code: res.shortCode })
        this.setData({ shortCode: res.shortCode, path: sharePath }, () => this._refreshQr())
      })
      .catch(() => { this._refreshQr() })
  },

  _resolveCode(code) {
    return request.get('/api/v1/mp/invite/scene/' + encodeURIComponent(code), {}, { auth: false, showError: false })
      .then((res) => {
        if (!res) return
        const inviterId = res.inviterId
        if (inviterId != null && inviterId !== '') {
          try {
            const app = getApp()
            const value = Number(inviterId) || inviterId
            if (app && app.globalData) app.globalData.inviterId = value
            const { StorageUtil } = require('../../utils/storage')
            StorageUtil.set('inviterId', value)
          } catch (e) { /* ignore */ }
        }
        const targetId = String(res.targetId || '').trim()
        const nextPath = targetId
          ? (targetId.indexOf('/') === 0 ? targetId : '/' + targetId)
          : this.data.path
        this.setData({
          shortCode: res.shortCode || code,
          path: nextPath,
          inviterTip: inviterId
            ? '已记录邀请人，登录后自动绑定；也可继续转发'
            : this.data.inviterTip,
        }, () => this._refreshQr())
      })
      .catch(() => { this._refreshQr() })
  },

  onShareAppMessage() {
    return {
      title: this.data.title || '跨境墨太白｜分享给好友',
      path: this.data.path || '/pages/index/index',
      imageUrl: this.data.cover,
    }
  },

  _syncNavBarTheme(isDark) {
    try {
      wx.setNavigationBarColor({
        frontColor: isDark ? '#ffffff' : '#000000',
        backgroundColor: isDark ? '#1E140D' : '#FDF6EC',
        animation: { duration: 180, timingFunc: 'easeIn' },
      })
    } catch (e) { /* ignore */ }
  },

  onMakePoster() {
    this._syncNavBarTheme(true)
    this.setData({ showPoster: true, posterStyle: 'cover' }, () => this._refreshQr())
  },

  onClosePoster() {
    this._syncNavBarTheme(false)
    this.setData({ showPoster: false })
  },

  onCopyCode() {
    const code = String(this.data.shortCode || '').trim()
    if (!code) return
    wx.setClipboardData({
      data: code,
      success: () => wx.showToast({ title: '已复制邀请码', icon: 'success' }),
    })
  },

  onSwitchStyle(e) {
    const style = e.currentTarget.dataset.style
    if (!style) return
    this.setData({ posterStyle: style })
  },

  onTimelineHint() {
    this._syncNavBarTheme(true)
    this.setData({ showPoster: true }, () => this._refreshQr())
    wx.showToast({ title: '生成海报后保存，发到朋友圈', icon: 'none' })
  },

  onSendToGroup() {
    const url = '/pkg-user/service-chat/service-chat'
    wx.navigateTo({
      url,
      fail: () => wx.redirectTo({ url: '/pkg-content/join/join' }),
    })
  },

  onCopyTitle() {
    wx.setClipboardData({
      data: this.data.title || '',
      success: () => wx.showToast({ title: '已复制标题', icon: 'success' }),
    })
  },

  onCopyPath() {
    const text = this.data.shortCode
      ? `邀请码 ${this.data.shortCode}｜${this.data.path}`
      : (this.data.path || '/pages/index/index')
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '已复制', icon: 'success' }),
    })
  },

  onFav() {
    if (!AuthUtil.requireLoginQuiet('收藏')) return
    const id = String(this.data.contentId || '').trim()
    const favorited = !this.data.favorited
    if (id) {
      try {
        const ids = readFavoriteIds()
        if (favorited && !ids.includes(id)) ids.push(id)
        else if (!favorited) {
          const idx = ids.indexOf(id)
          if (idx >= 0) ids.splice(idx, 1)
        }
        writeFavoriteIds(ids)
      } catch (e) { /* ignore */ }
      if (AuthUtil.isLoggedIn() && id.indexOf('warm-demo') !== 0 && id !== 'demo') {
        request.post(`/api/v1/mp/contents/${id}/favorite`, {}, { showError: false }).catch(() => {})
      }
    }
    this.setData({ favorited })
    wx.showToast({ title: favorited ? '已收藏' : '已取消收藏', icon: 'success' })
  },

  onFontSize() {
    wx.showActionSheet({
      itemList: ['小', '标准', '大', '特大'],
      success: (res) => {
        const labels = ['小', '标准', '大', '特大']
        const label = labels[res.tapIndex] || '标准'
        try { StorageUtil.set('reader_font_size', label) } catch (e) { /* ignore */ }
        this.setData({ fontSizeLabel: label })
        wx.showToast({ title: '字号：' + label, icon: 'none' })
      },
    })
  },

  onReport() {
    // 2026-10-05：原来是 wx.showToast('已收到反馈') 的假实现，不发请求。
    // 现在真发到 /api/v1/mp/report，落 mp_copyright_complaint，运营在审核中心能看到。
    const { reportWithReason, TARGET } = require('../../utils/report')
    // 优先报内容本身（contentId 来自分享时带的 content id），没有再退到短码
    const targetId = this.data.contentId || this.data.shortCode
    if (!targetId) {
      wx.showToast({ title: '暂无可举报的内容', icon: 'none' })
      return
    }
    reportWithReason({ targetType: TARGET.CONTENT, targetId, presetTitle: '这个分享内容' })
  },
  onCancel() {
    if (this.data.showPoster) {
      this._syncNavBarTheme(false)
      this.setData({ showPoster: false })
      return
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/index/index' }) })
  },

  onCoverError() {
    this.setData({ cover: DEFAULT_PRODUCT })
  },

  onAvatarError() {
    this.setData({ avatar: DEFAULT_AVATAR })
  },

  onSavePoster() {
    if (this.data.saving) return
    this.setData({ saving: true })
    wx.showLoading({ title: '生成中', mask: true })
    this._drawPoster()
      .then((filePath) => this._saveToAlbum(filePath))
      .then(() => {
        wx.hideLoading()
        this.setData({ saving: false })
        wx.showToast({ title: '已保存到相册', icon: 'success' })
      })
      .catch((err) => {
        wx.hideLoading()
        this.setData({ saving: false })
        const msg = (err && err.message) || (err && err.errMsg) || '保存失败'
        wx.showToast({ title: String(msg).slice(0, 36), icon: 'none' })
      })
  },

  _saveToAlbum(filePath) {
    return new Promise((resolve, reject) => {
      const doSave = () => {
        wx.saveImageToPhotosAlbum({
          filePath,
          success: resolve,
          fail: (err) => {
            const raw = String((err && err.errMsg) || '')
            if (raw.indexOf('auth deny') >= 0 || raw.indexOf('authorize') >= 0 || raw.indexOf('privacy') >= 0) {
              wx.showModal({
                title: '需要相册权限',
                content: '请在设置中允许保存到相册后重试',
                confirmText: '去设置',
                success: (res) => { if (res.confirm) wx.openSetting({}) },
              })
              reject(new Error('未授权相册权限'))
              return
            }
            reject(new Error(raw || '保存到相册失败'))
          },
        })
      }
      wx.getSetting({
        success: (setting) => {
          if (setting.authSetting && setting.authSetting['scope.writePhotosAlbum'] === false) {
            wx.authorize({
              scope: 'scope.writePhotosAlbum',
              success: doSave,
              fail: () => {
                wx.showModal({
                  title: '需要相册权限',
                  content: '请在设置中允许保存到相册后重试',
                  confirmText: '去设置',
                  success: (res) => { if (res.confirm) wx.openSetting({}) },
                })
                reject(new Error('未授权相册权限'))
              },
            })
            return
          }
          doSave()
        },
        fail: () => doSave(),
      })
    })
  },

  _drawPoster() {
    const W = 375
    const H = this.data.posterStyle === 'cover' ? 560 : 480
    this.setData({ canvasW: W, canvasH: H })
    return new Promise((resolve, reject) => {
      const query = wx.createSelectorQuery()
      query.select('#posterCanvas').fields({ node: true, size: true }).exec(async (res) => {
        try {
          const canvas = res && res[0] && res[0].node
          if (!canvas) {
            // fallback: download cover image and save
            const path = await this._downloadFallback()
            resolve(path)
            return
          }
          const ctx = canvas.getContext('2d')
          const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2
          canvas.width = W * dpr
          canvas.height = H * dpr
          ctx.scale(dpr, dpr)

          ctx.fillStyle = '#fffaf3'
          ctx.fillRect(0, 0, W, H)

          const style = this.data.posterStyle
          const title = this.data.title
          const quote = this.data.quote || this.data.title || '欢迎来到跨境墨太白'
          const author = this.data.author || ''
          const code = this.data.shortCode || '墨太白'
          const qrUrl = this.data.qrImageUrl
          const avatarUrl = this.data.avatar
          const authorLine = author ? (author + ' · 跨境墨太白') : '跨境墨太白'

          const drawQrBox = async (x, y, size) => {
            ctx.fillStyle = '#fff'
            ctx.fillRect(x, y, size, size)
            if (qrUrl) {
              try {
                const qrImg = await loadImage(canvas, qrUrl)
                ctx.drawImage(qrImg, x, y, size, size)
                return
              } catch (e) { /* fallback below */ }
            }
            ctx.strokeStyle = '#ecd6ba'
            ctx.strokeRect(x, y, size, size)
            ctx.fillStyle = '#a79383'
            ctx.font = '10px sans-serif'
            ctx.fillText(String(code).slice(0, 8), x + 8, y + size / 2)
          }

          if (style === 'cover') {
            // 1. 封面刊物款：暖米宣纸底 + 独立黑金刊头 + 无遮挡圆角封面 + 宋体标题 + 二维码底栏
            ctx.fillStyle = '#fffaf3'
            ctx.fillRect(0, 0, W, H)

            // 顶部刊头栏
            ctx.fillStyle = '#faf0e1'
            ctx.fillRect(0, 0, W, 44)
            ctx.fillStyle = '#1f1813'
            ctx.beginPath()
            ctx.arc(28, 22, 11, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillStyle = '#f0cf8e'
            ctx.font = 'bold 11px serif'
            ctx.fillText('墨', 22, 26)
            ctx.fillStyle = '#292524'
            ctx.font = 'bold 13px serif'
            ctx.fillText('跨境墨太白', 46, 27)
            ctx.fillStyle = '#1f1914'
            ctx.fillRect(118, 14, 30, 16)
            ctx.fillStyle = '#f0cf8e'
            ctx.font = 'bold 9px sans-serif'
            ctx.fillText('OPC', 123, 25)
            ctx.fillStyle = '#8c7a6b'
            ctx.font = '10px sans-serif'
            ctx.fillText('实战精选', W - 62, 26)

            // 独立完整封面图（零文字遮挡）
            try {
              const img = await loadImage(canvas, this.data.cover)
              ctx.drawImage(img, 18, 56, W - 36, 178)
            } catch (e) {
              ctx.fillStyle = '#2b221b'
              ctx.fillRect(18, 56, W - 36, 178)
            }

            // 宋体标题与金句
            ctx.fillStyle = '#292524'
            ctx.font = 'bold 17px serif'
            wrapText(ctx, title, 18, 260, W - 36, 24, 2)

            ctx.fillStyle = '#6b5443'
            ctx.font = '12px sans-serif'
            wrapText(ctx, quote, 18, 314, W - 36, 20, 3)

            ctx.strokeStyle = 'rgba(120,72,40,0.16)'
            ctx.setLineDash([4, 4])
            ctx.beginPath()
            ctx.moveTo(18, H - 108)
            ctx.lineTo(W - 18, H - 108)
            ctx.stroke()
            ctx.setLineDash([])

            if (avatarUrl) {
              try {
                const av = await loadImage(canvas, avatarUrl)
                ctx.save()
                ctx.beginPath()
                ctx.arc(34, H - 62, 16, 0, Math.PI * 2)
                ctx.closePath()
                ctx.clip()
                ctx.drawImage(av, 18, H - 78, 32, 32)
                ctx.restore()
              } catch (e) { /* ignore avatar */ }
            }

            ctx.fillStyle = '#292524'
            ctx.font = 'bold 13px sans-serif'
            ctx.fillText(authorLine, 58, H - 68)
            ctx.fillStyle = '#8c7a6b'
            ctx.font = '10px sans-serif'
            ctx.fillText('成就 AI 时代的跨境超级个体', 58, H - 50)

            await drawQrBox(W - 86, H - 96, 68)
          } else if (style === 'quote') {
            // 2. 黑金金句款：深胡桃黑金渐变 + 细金框 + 香槟金大字
            const bgGrd = ctx.createLinearGradient(0, 0, W, H)
            bgGrd.addColorStop(0, '#2b221b')
            bgGrd.addColorStop(0.55, '#1f1813')
            bgGrd.addColorStop(1, '#14100d')
            ctx.fillStyle = bgGrd
            ctx.fillRect(0, 0, W, H)

            ctx.strokeStyle = 'rgba(214, 176, 114, 0.35)'
            ctx.lineWidth = 1
            ctx.strokeRect(14, 14, W - 28, H - 28)

            ctx.fillStyle = '#f3d49b'
            ctx.font = 'bold 11px sans-serif'
            ctx.fillText('✦ 跨境墨太白 · OPC', 26, 42)
            ctx.fillStyle = '#cbb696'
            ctx.font = '10px sans-serif'
            ctx.fillText('金句摘录', W - 68, 42)

            ctx.fillStyle = 'rgba(243, 212, 155, 0.35)'
            ctx.font = 'bold 46px serif'
            ctx.fillText('“', 22, 102)

            ctx.fillStyle = '#fff5e4'
            ctx.font = 'bold 19px serif'
            wrapText(ctx, quote || title, 26, 130, W - 52, 30, 5)

            ctx.fillStyle = '#cbb696'
            ctx.font = '12px sans-serif'
            wrapText(ctx, '—— 《' + title + '》', 26, H - 146, W - 52, 18, 2)

            ctx.strokeStyle = 'rgba(243, 212, 155, 0.18)'
            ctx.beginPath()
            ctx.moveTo(26, H - 110)
            ctx.lineTo(W - 26, H - 110)
            ctx.stroke()

            ctx.fillStyle = '#fff5e4'
            ctx.font = 'bold 13px sans-serif'
            ctx.fillText(authorLine, 26, H - 64)
            ctx.fillStyle = '#cbb696'
            ctx.font = '10px sans-serif'
            ctx.fillText('成就 AI 时代的跨境超级个体', 26, H - 46)
            await drawQrBox(W - 92, H - 98, 66)
          } else {
            // 3. 宣纸书签款：暖米宣纸 + 细金内框 + 出版物排版
            ctx.fillStyle = '#fdf6ec'
            ctx.fillRect(0, 0, W, H)
            ctx.strokeStyle = 'rgba(180, 128, 72, 0.32)'
            ctx.lineWidth = 1
            ctx.strokeRect(14, 14, W - 28, H - 28)

            ctx.fillStyle = '#1f1813'
            ctx.beginPath()
            ctx.arc(36, 40, 11, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillStyle = '#f0cf8e'
            ctx.font = 'bold 11px serif'
            ctx.fillText('墨', 30, 44)
            ctx.fillStyle = '#292524'
            ctx.font = 'bold 13px serif'
            ctx.fillText('跨境墨太白 · OPC', 54, 45)

            ctx.fillStyle = '#292524'
            ctx.font = 'bold 20px serif'
            wrapText(ctx, title, 26, 98, W - 52, 29, 3)

            ctx.fillStyle = '#c2410c'
            ctx.fillRect(26, 198, 3, 72)
            ctx.fillStyle = '#5c4a3b'
            ctx.font = '13px serif'
            wrapText(ctx, quote, 38, 212, W - 64, 22, 4)

            ctx.strokeStyle = 'rgba(120,72,40,0.16)'
            ctx.beginPath()
            ctx.moveTo(26, H - 110)
            ctx.lineTo(W - 26, H - 110)
            ctx.stroke()

            ctx.fillStyle = '#292524'
            ctx.font = 'bold 13px sans-serif'
            ctx.fillText(authorLine, 26, H - 64)
            ctx.fillStyle = '#8c7a6b'
            ctx.font = '10px sans-serif'
            ctx.fillText(code ? ('邀请码 ' + code + ' · 长按识别阅读') : '成就 AI 时代的跨境超级个体', 26, H - 46)
            await drawQrBox(W - 92, H - 98, 66)
          }

          wx.canvasToTempFilePath({
            canvas,
            success: (r) => resolve(r.tempFilePath),
            fail: (err) => reject(new Error((err && err.errMsg) || '导出海报失败')),
          })
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)))
        }
      })
    })
  },

  _downloadFallback() {
    return new Promise((resolve, reject) => {
      const url = this.data.cover
      if (!url) {
        reject(new Error('无可用海报图'))
        return
      }
      wx.downloadFile({
        url,
        success: (res) => {
          if (res.statusCode === 200 && res.tempFilePath) resolve(res.tempFilePath)
          else reject(new Error('下载海报图失败'))
        },
        fail: () => reject(new Error('下载海报图失败')),
      })
    })
  },
})
