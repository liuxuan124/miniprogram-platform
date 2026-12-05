// app.js — 小程序入口，全局状态管理
const { AuthUtil } = require('./utils/auth')
const { StorageUtil } = require('./utils/storage')
const SystemService = require('./services/system')
const { resolveSourceChannel } = require('./utils/source-channel')
const { applyThemeCssVars, installPageThemeHook } = require('./utils/theme')
const { installPageShareHook } = require('./utils/share')
const { installPageProductGuardHook, refreshProductModuleState } = require('./utils/product-module-gate')
const { installPageQaGuardHook, refreshQaModuleState } = require('./utils/qa-module-gate')
const { installPageFormGuardHook, refreshFormModuleState } = require('./utils/form-module-gate')
const { installPageTrackHook, installErrorWatchHook } = require('./utils/page-tracker')
const { hideNativeTabBar } = require('./utils/tab-bar-route')
const { isCustomNavigationRoute } = require('./utils/nav-layout')
const contentView = require('./utils/content-view')
const { captureLaunchPreviewToken } = contentView

installPageThemeHook()
installPageShareHook()
installPageProductGuardHook()
installPageQaGuardHook()
installPageFormGuardHook()
installPageTrackHook()
// 运行事件上报：错误 / 白屏 / Tab 切走。必须在 App() 之前装，
// 否则 App 的 onError 与 wx.onError 会漏掉启动阶段的异常。
installErrorWatchHook()

App({
  /** 全局共享状态 */
  globalData: {
    userInfo: null,       // 用户信息
    token: null,          // JWT Token
    isLoggedIn: false,    // 登录状态
    systemInfo: null,     // 系统信息
    pageDSLCache: {},     // 页面 DSL 缓存
    miniappThemeConfig: null, // 小程序主题配置
    miniappBrandConfig: null, // 品牌基础信息（名称/Logo/登录文案）
    shareConfig: null,        // 全局分享标题/图（来自系统配置）
    sourceChannel: null,  // 首次归因来源
    commentModuleEnabled: true,
  },

  /** 小程序启动 */
  onLaunch(options) {
    const launchOpts = options || {}
    captureLaunchPreviewToken(launchOpts).finally(() => {
      this.globalData.preview_active = contentView.isDraftPreviewActive()
      this._captureSourceChannel(launchOpts)
      hideNativeTabBar()

      this.globalData.systemInfo = {
        ...(wx.getDeviceInfo ? wx.getDeviceInfo() : {}),
        ...(wx.getWindowInfo ? wx.getWindowInfo() : {}),
        ...(wx.getAppBaseInfo ? wx.getAppBaseInfo() : {}),
      }

      this._restoreAuthState()
      this._checkUpdate()
      // 微信提审规范：冷启动无隐私接口调用时不得强弹协议弹窗拦截游客浏览，
      // 隐私授权统一在登录页（open-type="agreePrivacyAuthorization"）及原生 __usePrivacyCheck__ 场景触发。
      this._loadSystemConfig()
      this._warmUpHomeDsl()
    })

    wx.onNetworkStatusChange((res) => {
      this.globalData = this.globalData || {}
      this.globalData.networkOffline = !res.networkType || res.networkType === 'none'
    })
  },

  /**
   * 预热首页装修 DSL：优先按本地缓存的首页 Tab 绑定路径预热（如 pages/custom/motai-home），
   * 与首页 onLoad 的请求同源去重（PageService 内部 in-flight 复用），不会多打接口。
   */
  _warmUpHomeDsl() {
    try {
      const { PageService } = require('./services/page')
      const { resolveActiveTabItems } = require('./utils/tabbar-config')
      let targetPath = 'pages/index/index'
      const cached = SystemService.getCachedConfigNormalized()
      if (cached) {
        const rows = resolveActiveTabItems(cached.plugins, cached.tabbarItems || [])
        const hit = rows.find((row) => row.slotRoute === '/pages/index/index')
        const raw = hit && hit.item && (hit.item.path || hit.item.pagePath)
        if (raw) targetPath = String(raw).replace(/^\/+/, '')
      }
      PageService.getPageDSL(targetPath).catch(() => {})
    } catch (e) { /* ignore */ }
  },

  onShow(options) {
    if (options) {
      captureLaunchPreviewToken(options).then(() => {
        const nowPreview = contentView.isDraftPreviewActive()
        const wasPreview = !!this.globalData.preview_active
        if (wasPreview !== nowPreview) {
          this.globalData.preview_active = nowPreview
          try {
            const SystemService = require('./services/system')
            const { clearAllDslStorageCaches } = require('./services/page')
            SystemService.clearPageDslStorageCaches()
            clearAllDslStorageCaches()
          } catch (e) { /* ignore */ }
          this._loadSystemConfig().catch(() => {})
        }
      })
    }
    if (!this.globalData.sourceChannel && !StorageUtil.get('sourceChannel')) {
      this._captureSourceChannel(options)
    }
    try {
      const { syncContentReleaseIfNeeded } = require('./utils/content-release-sync')
      syncContentReleaseIfNeeded().then((r) => {
        if (r && r.changed) {
          this.globalData.contentReleaseNo = r.releaseNo
        }
      }).catch(() => {})
    } catch (e) { /* ignore */ }
  },

  /** 首次归因：只写一次 */
  _captureSourceChannel(options) {
    const cached = StorageUtil.get('sourceChannel')
    if (cached) {
      this.globalData.sourceChannel = cached
    } else {
      const channel = resolveSourceChannel(options || {})
      this.globalData.sourceChannel = channel
      StorageUtil.set('sourceChannel', channel)
    }
    // F6 邀请归因
    try {
      const q = (options && options.query) || {}
      const inviterId = q.inviterId || (options && options.inviterId)
      if (inviterId) {
        this.globalData.inviterId = Number(inviterId) || inviterId
        StorageUtil.set('inviterId', this.globalData.inviterId)
      } else {
        this.globalData.inviterId = StorageUtil.get('inviterId') || null
      }
      // 渠道归因：解析 ch 参数（小程序码 scene 携带或 query 直传）
      const chKey = q.ch || (options && options.scene && String(options.scene).indexOf('ch=') === 0 ? String(options.scene).slice(3) : '')
      if (chKey) {
        const cachedCh = StorageUtil.get('channelKey')
        if (cachedCh !== chKey) {
          StorageUtil.set('channelKey', chKey)
          // 拉取 channelId 并缓存
          const SystemService = require('./services/system')
          if (SystemService && SystemService.getChannel) {
            SystemService.getChannel(chKey).then((c) => {
              if (c && c.channelId) {
                this.globalData.channelId = c.channelId
                StorageUtil.set('channelId', c.channelId)
              }
            }).catch(() => {})
          }
        } else {
          this.globalData.channelId = StorageUtil.get('channelId') || null
        }
      } else {
        this.globalData.channelId = StorageUtil.get('channelId') || null
      }
    } catch (e) {}
  },

  /** 加载系统配置并应用主题 */
  async _loadSystemConfig() {
    try {
      const config = await SystemService.fetchSystemConfig(true)
      this.globalData.legalAgreementVersions = config.legal_agreement_versions || {}
      this.globalData.commerceVirtualRefundRules = config.commerce_virtual_refund_rules || null
      try {
        require('./utils/iosVirtualPay').applyPublicConfig(config)
      } catch (e) { /* ignore */ }
      await refreshProductModuleState(false)
      await refreshQaModuleState(false)
      await refreshFormModuleState(false)
      this.globalData.commentModuleEnabled = SystemService.isCommentModuleEnabled(config.plugins)
      if (config.miniappBrandConfig) {
        this.globalData.miniappBrandConfig = config.miniappBrandConfig
      }
      this.globalData.shareConfig = {
        title: String(config.miniappShareTitle || (config.miniappBrandConfig && config.miniappBrandConfig.appName) || '').trim(),
        imageUrl: String(config.miniappShareImage || '').trim(),
      }
      try {
        StorageUtil.set('system_config', {
          ...(StorageUtil.get('system_config') || {}),
          miniappShareTitle: this.globalData.shareConfig.title,
          miniappShareImage: this.globalData.shareConfig.imageUrl,
          miniappBrandConfig: config.miniappBrandConfig || null,
        })
      } catch (e) { /* ignore */ }
      const { USE_LOCAL_SOURCE, WARM_THEME_CONFIG, WARM_PAGE_BG } = require('./data/warm-source')
      if (USE_LOCAL_SOURCE) {
        this.globalData.miniappThemeConfig = WARM_THEME_CONFIG
        applyThemeCssVars(WARM_THEME_CONFIG)
        this._applyNativeNavigationColor('#000000', WARM_PAGE_BG)
      } else if (config.miniappThemeConfig) {
        this.globalData.miniappThemeConfig = config.miniappThemeConfig
        applyThemeCssVars(config.miniappThemeConfig)
        const navBarColor = config.miniappThemeConfig.navBarColor
        // 仅显式配置时作用于系统导航页；自定义导航页由各页 DSL 背景负责。
        if (navBarColor) {
          this._applyNativeNavigationColor(
            navBarColor.frontColor || '#000000',
            navBarColor.backgroundColor || navBarColor,
          )
        }
      } else {
        applyThemeCssVars({ primaryColor: '#C2410C' })
      }
    } catch (e) {
      console.warn('[App] 加载系统配置失败:', e)
    }
  },

  _applyNativeNavigationColor(frontColor, backgroundColor) {
    try {
      const pages = getCurrentPages()
      const current = pages && pages.length ? pages[pages.length - 1] : null
      if (current && isCustomNavigationRoute(current.route)) return
      wx.setNavigationBarColor({
        frontColor,
        backgroundColor,
        animation: { duration: 200, timingFunc: 'easeIn' },
      })
    } catch (e) {
      // 页面尚未创建时使用 app.json 默认导航色
    }
  },

  /** 首启隐私同意（本地 + 登录后写服务端） */
  _ensurePrivacyConsent() {
    try {
      const legal = this.globalData.legalAgreementVersions || {}
      const privacyVer = String(legal.privacy || 'draft')
      const storageKey = `privacy_agreed_${privacyVer}`
      if (StorageUtil.get(storageKey)) return
      /*
       * 🔴 微信提审红线：① 不得向用户暴露「草稿版/待法务审核」等内部备注；
       * ② 弹窗必须提供可点击的《隐私保护指引》入口（wx.openPrivacyContract）。
       * 这里把「暂不使用」改成「查看隐私指引」，点击后打开官方协议（旧基础库回退到说明弹窗）。
       */
      wx.showModal({
        title: '隐私与用户协议',
        content: '继续使用即表示你已阅读并同意《隐私保护指引》与《用户协议》。',
        confirmText: '同意并继续',
        cancelText: '查看隐私指引',
        success: (res) => {
          if (!res.confirm) {
            // 「查看隐私指引」：打开微信官方协议页；旧基础库不支持时给出可理解的说明。
            if (typeof wx.openPrivacyContract === 'function') {
              wx.openPrivacyContract({ fail: () => {} })
            } else {
              wx.showToast({ title: '请在微信中打开隐私设置查看', icon: 'none' })
            }
            return
          }
          StorageUtil.set(storageKey, Date.now())
          if (this.globalData.isLoggedIn) {
            const { post } = require('./utils/request')
            post('/api/v1/mp/consent', {
              consentType: 'privacy',
              version: privacyVer,
              agreed: true,
            }, { auth: true }).catch(() => {})
          }
        },
      })
    } catch (e) {
      console.warn('[App] privacy consent skipped', e)
    }
  },

  /** 恢复本地存储的登录态 */
  _restoreAuthState() {
    const token = StorageUtil.get('token')
    const userInfo = StorageUtil.get('userInfo')

    // 必须绑定手机号后才算正式登录；半登录态直接清掉
    if (token && userInfo && userInfo.phoneBound) {
      this.globalData.token = token
      this.globalData.userInfo = userInfo
      this.globalData.isLoggedIn = true
    } else if (token || userInfo) {
      StorageUtil.remove('token')
      StorageUtil.remove('userInfo')
      this.globalData.token = null
      this.globalData.userInfo = null
      this.globalData.isLoggedIn = false
    }
  },

  /** 检查小程序版本更新 */
  _checkUpdate() {
    if (wx.canIUse('getUpdateManager')) {
      const updateManager = wx.getUpdateManager()
      updateManager.onCheckForUpdate((res) => {
        if (res.hasUpdate) {
          updateManager.onUpdateReady(() => {
            wx.showModal({
              title: '更新提示',
              content: '新版本已经准备好，是否重启应用？',
              success: (modalRes) => {
                if (modalRes.confirm) {
                  updateManager.applyUpdate()
                }
              }
            })
          })
          updateManager.onUpdateFailed(() => {
            wx.showModal({
              title: '更新提示',
              content: '新版本下载失败，请检查网络后重试',
            })
          })
        }
      })
    }
  },

  /** 设置登录态（供 login 页面调用） */
  setAuthState({ token, userInfo }) {
    const prev = this.globalData.userInfo || AuthUtil.getUserInfo() || {}
    const prevId = prev.id || prev.userId
    const nextId = userInfo && (userInfo.id || userInfo.userId)
    if (prevId && nextId && String(prevId) !== String(nextId)) {
      try { StorageUtil.remove('content_favorites_' + prevId) } catch (e) { /* ignore */ }
      StorageUtil.remove('moment_likes')
      StorageUtil.remove('moment_favorites')
    }
    const phoneBound = !!(userInfo && userInfo.phoneBound)
    this.globalData.token = token
    this.globalData.userInfo = userInfo
    // 未绑手机号时保留 token 供绑定接口使用，但不算已登录
    this.globalData.isLoggedIn = phoneBound

    StorageUtil.set('token', token)
    StorageUtil.set('userInfo', userInfo)
    if (phoneBound) {
      AuthUtil.clearManualLogout()
    }
  },

  /** 清除登录态（退出登录） */
  clearAuthState() {
    this.globalData.token = null
    this.globalData.userInfo = null
    this.globalData.isLoggedIn = false
    AuthUtil.clearAuth()
  },

  /** 更新用户信息 */
  updateUserInfo(userInfo) {
    this.globalData.userInfo = userInfo
    this.globalData.isLoggedIn = !!(userInfo && userInfo.phoneBound && this.globalData.token)
    StorageUtil.set('userInfo', userInfo)
  },
})
