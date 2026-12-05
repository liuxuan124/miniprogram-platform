const { createSharePageConfig } = require('../../utils/share')
const { DEMO_CONTRIBUTE } = require('../../data/warm-demo')
const { USE_LOCAL_SOURCE, FORCE_LOCAL_DEMO } = require('../../data/warm-source')
const { post, upload, get } = require('../../utils/request')
const { AuthUtil } = require('../../utils/auth')
const { StorageUtil } = require('../../utils/storage')
const { isPersistedMediaUrl } = require('../../utils/image-fallback')
const { resolveMediaUrl } = require('../../utils/media-url')
const { getWindowInfo } = require('../../utils/system-info')

function filterPersistedImages(list) {
  return (Array.isArray(list) ? list : []).filter((p) => p && isPersistedMediaUrl(p))
}

function uploadLocalImage(filePath) {
  if (isPersistedMediaUrl(filePath)) {
    return Promise.resolve(filePath)
  }
  if (!filePath) {
    return Promise.reject(new Error('无效图片'))
  }
  return upload(filePath, { name: 'file', url: '/api/v1/mp/upload' })
    .then((uploaded) => {
      const raw = (uploaded && (uploaded.url || uploaded.fileUrl)) || ''
      const url = resolveMediaUrl(raw) || raw
      if (!url || !isPersistedMediaUrl(url)) {
        throw new Error('图片上传失败')
      }
      return url
    })
}

const TOPIC_OPTIONS = ['财税合规', '出口退税与9710', '平台运营', '选品与广告', '跨境物流', '实战复盘']
const DRAFT_KEY = 'contribute_draft_v1'
const APPLY_DRAFT_KEY = 'contribute_apply_draft_v1'

const DEFAULT_HERO_TITLE = '墨太白正在招募\n跨境实战特约作者'
const DEFAULT_HERO_DESC = '面向一线跨境卖家、财税合规从业者与资深服务商开放供稿通道。审核通过后，可在站内署名发布实战复盘、财税指南与行业深度观察。'
const DEFAULT_STATS = [
  { b: '严选邀约', s: '实战导向' },
  { b: '1-3 天', s: '编辑部审核' },
  { b: '专属署名', s: '作者专栏' },
]
const DEFAULT_WHY = [
  { ic: '✦', b: '特约作者署名标识', p: '通过后获得「特约作者」认证标识，展示在首页作者栏与每篇内容署名处，沉淀个人行业口碑。' },
  { ic: '◈', b: '星球共建与精选推荐', p: '优质实战复盘与合规干货将加精同步至「跨境实战圈」与资料库，触达精准跨境卖家群体。' },
  { ic: '♛', b: '年度会员与工具包礼遇', p: '持续输出高质量实战内容的特约作者，可获赠墨太白年度会员或全链路实战工具包权益。' },
]
const FALLBACK_TOPICS = ['财税合规', '出口退税与9710', '平台运营', '选品与广告', '跨境物流', '供应链管理']
const FALLBACK_FORMS = ['深度长文', '图文笔记', '实战案例', '短视频']
const FALLBACK_PUBLISH_TYPES = [
  { key: 'note', label: '图文笔记' },
  { key: 'video', label: '视频' },
  { key: 'article', label: '长文' },
  { key: 'moment', label: '星球动态' },
]

function sanitizeContributeConfig(rawCfg) {
  const cfg = rawCfg && typeof rawCfg === 'object' ? rawCfg : {}
  const rawTitle = String(cfg.heroTitle || DEFAULT_HERO_TITLE).replace(/暖阁/g, '墨太白')
  const rawDesc = String(cfg.heroDesc || DEFAULT_HERO_DESC).replace(/暖阁/g, '墨太白')
  const hasLegacySplit = Array.isArray(cfg.stats)
    && cfg.stats.some((x) => /分成/.test(String((x && x.s) || '')))
  const stats = Array.isArray(cfg.stats) && cfg.stats.length && !hasLegacySplit
    ? cfg.stats
    : DEFAULT_STATS
  const hasLegacyWhy = Array.isArray(cfg.why)
    && cfg.why.some((x) => /阅读时长与转化参与分成|🪧|💰|🪐/.test(JSON.stringify(x || {})))
  const why = Array.isArray(cfg.why) && cfg.why.length && !hasLegacyWhy
    ? cfg.why
    : DEFAULT_WHY
  const hasLegacyTopics = Array.isArray(cfg.topics)
    && cfg.topics.some((t) => /工位美学|咖啡|书桌/.test(String(t || '')))
  const topics = Array.isArray(cfg.topics) && cfg.topics.length && !hasLegacyTopics
    ? cfg.topics
    : FALLBACK_TOPICS
  const forms = Array.isArray(cfg.forms) && cfg.forms.length ? cfg.forms : FALLBACK_FORMS
  return { heroTitle: rawTitle, heroDesc: rawDesc, stats, why, topics, forms }
}

const EDITOR_TITLES = { article: '写长文', note: '写笔记', moment: '发动态', video: '发视频' }
const VIDEO_MAX_SIZE_MB = 50
const VIDEO_MAX_DURATION_SEC = 180

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

/**
 * 后台 contributeConfig.publishTypes 是旧配置（无 video）时会冲掉前端兜底，
 * 这里保证「视频」入口始终存在：配置里没有就在 图文笔记 后面插入。
 */
function withVideoType(types) {
  const list = Array.isArray(types) && types.length ? types.slice() : FALLBACK_PUBLISH_TYPES.slice()
  if (!list.some((t) => t && t.key === 'video')) {
    const idx = list.findIndex((t) => t && t.key === 'note')
    list.splice(idx >= 0 ? idx + 1 : 0, 0, { key: 'video', label: '视频' })
  }
  return list
}

function getNavMetrics() {
  const sys = getWindowInfo() || {}
  const statusBarHeight = Number(sys.statusBarHeight) || 20
  const winW = Number(sys.windowWidth) || 375
  let navBarHeight = 44
  let navPadRight = 24
  try {
    const mb = wx.getMenuButtonBoundingClientRect()
    if (mb && mb.height) {
      navBarHeight = (mb.top - statusBarHeight) * 2 + mb.height
      navPadRight = Math.max(12, winW - mb.left + 8)
    }
  } catch (e) {}
  return { statusBarHeight, navBarHeight, navPadRight }
}

Page({
  ...createSharePageConfig(),
  data: {
    statusBarHeight: 20,
    navBarHeight: 44,
    navPadRight: 24,
    stage: 1,
    editorUnlocked: false,
    applyStatus: '',
    applyStatusText: '',
    name: '',
    contact: '',
    intro: '',
    portfolio: '',
    portfolioImages: [],
    submitting: false,
    heroTitle: DEFAULT_HERO_TITLE,
    heroDesc: DEFAULT_HERO_DESC,
    stats: DEFAULT_STATS,
    why: DEFAULT_WHY,
    topics: FALLBACK_TOPICS,
    forms: FALLBACK_FORMS,
    selectedTopicMap: {},
    selectedFormMap: {},
    publishTypes: FALLBACK_PUBLISH_TYPES,
    publishType: 'note',
    editorTitle: '写笔记',
    draftTitle: '',
    draftBody: '',
    draftImages: [],
    draftTopics: '',
    syncPlanet: true,
    memberOnly: false,
    draftSavedAt: '',
    videoPath: '',
    videoCover: '',
    videoDuration: 0,
    videoDurationText: '',
    videoRatio: '3:4',
  },

  onLoad(options) {
    const metrics = getNavMetrics()
    const stage = options && Number(options.stage) === 2 ? 2 : 1
    // 生产禁止 URL 强开发布器；仅本地演示可 unlocked=1
    const unlocked = (USE_LOCAL_SOURCE || FORCE_LOCAL_DEMO)
      && !!(options && (options.unlocked === '1' || options.stage2 === '1'))
    this.setData({
      ...metrics,
      editorUnlocked: unlocked,
      stage,
      editorTitle: stage === 2 ? (unlocked ? '写笔记' : '发布器预览') : '写笔记',
    })
    this._restoreApplyDraft()
    this._restorePublishDraft()
    if (USE_LOCAL_SOURCE || FORCE_LOCAL_DEMO) {
      this.setData({
        heroTitle: DEMO_CONTRIBUTE.heroTitle,
        heroDesc: DEMO_CONTRIBUTE.heroDesc,
        stats: DEMO_CONTRIBUTE.stats,
        why: DEMO_CONTRIBUTE.why,
        topics: DEMO_CONTRIBUTE.topics,
        forms: DEMO_CONTRIBUTE.forms,
        publishTypes: DEMO_CONTRIBUTE.publishTypes,
      })
      return
    }
    const SystemService = require('../../services/system')
    SystemService.fetchSystemConfig(true).then((config) => {
      const cfg = (config && (config.contributeConfig || config.contribute_config)) || {}
      const clean = sanitizeContributeConfig(cfg)
      this.setData({
        ...clean,
        publishTypes: withVideoType(cfg.publishTypes),
      })
      this._checkCreatorStatus()
    }).catch(() => {
      this.setData({
        heroTitle: DEFAULT_HERO_TITLE,
        heroDesc: DEFAULT_HERO_DESC,
        stats: DEFAULT_STATS,
        why: DEFAULT_WHY,
        topics: FALLBACK_TOPICS,
        forms: FALLBACK_FORMS,
        publishTypes: FALLBACK_PUBLISH_TYPES,
      })
      this._checkCreatorStatus()
    })
  },

  _restoreApplyDraft() {
    try {
      const d = StorageUtil.get(APPLY_DRAFT_KEY)
      if (!d || typeof d !== 'object') return
      this.setData({
        name: d.name || '',
        intro: d.intro || '',
        portfolio: d.portfolio || '',
        portfolioImages: filterPersistedImages(d.portfolioImages),
        selectedTopicMap: d.selectedTopicMap || {},
        selectedFormMap: d.selectedFormMap || {},
      })
    } catch (e) { /* ignore */ }
  },

  _saveApplyDraft() {
    try {
      StorageUtil.set(APPLY_DRAFT_KEY, {
        name: this.data.name,
        intro: this.data.intro,
        portfolio: this.data.portfolio,
        // 草稿不落临时路径（重启后 wxfile 失效）
        portfolioImages: filterPersistedImages(this.data.portfolioImages),
        selectedTopicMap: this.data.selectedTopicMap,
        selectedFormMap: this.data.selectedFormMap,
        savedAt: Date.now(),
      })
    } catch (e) { /* ignore */ }
  },

  _restorePublishDraft() {
    try {
      const d = StorageUtil.get(DRAFT_KEY)
      if (!d || typeof d !== 'object') return
      this.setData({
        draftTitle: d.draftTitle || '',
        draftBody: d.draftBody || '',
        draftImages: filterPersistedImages(d.draftImages),
        draftTopics: d.draftTopics || '',
        publishType: d.publishType || 'note',
        syncPlanet: d.syncPlanet !== false,
        memberOnly: !!d.memberOnly,
        videoRatio: d.videoRatio === '1:1' ? '1:1' : '3:4',
        // 视频临时文件重启后失效，只恢复已落盘的 URL
        videoPath: filterPersistedImages(d.videoPath)[0] || '',
        videoCover: filterPersistedImages(d.videoCover)[0] || '',
        videoDuration: Number(d.videoDuration) || 0,
        videoDurationText: formatDuration(d.videoDuration),
        draftSavedAt: d.savedAt ? String(d.savedAt) : '',
      })
    } catch (e) { /* ignore */ }
  },

  _savePublishDraft() {
    try {
      const savedAt = Date.now()
      StorageUtil.set(DRAFT_KEY, {
        draftTitle: this.data.draftTitle,
        draftBody: this.data.draftBody,
        draftImages: filterPersistedImages(this.data.draftImages),
        draftTopics: this.data.draftTopics,
        publishType: this.data.publishType,
        syncPlanet: this.data.syncPlanet,
        memberOnly: this.data.memberOnly,
        videoRatio: this.data.videoRatio,
        videoPath: filterPersistedImages([this.data.videoPath])[0] || '',
        videoCover: filterPersistedImages([this.data.videoCover])[0] || '',
        videoDuration: this.data.videoDuration,
        savedAt,
      })
      this.setData({ draftSavedAt: String(savedAt) })
    } catch (e) { /* ignore */ }
  },

  _checkCreatorStatus() {
    if (this.data.editorUnlocked) return
    if (!AuthUtil.isLoggedIn()) return
    get('/api/v1/mp/creator/me', {}, { auth: true, showError: false })
      .then((res) => {
        const status = String((res && (res.status || res.applyStatus || res.state)) || '').toLowerCase()
        const ok = !!(res && (res.approved || res.canPublish || status === 'approved' || status === 'passed'))
        let applyStatusText = ''
        if (ok) applyStatusText = '已通过审核，可发布内容'
        else if (status === 'pending' || status === 'reviewing' || status === 'submitted') {
          applyStatusText = '申请审核中，请耐心等待通知'
        } else if (status === 'rejected' || status === 'denied') {
          applyStatusText = '上次申请未通过，可修改后重新提交'
        }
        this.setData({
          editorUnlocked: ok,
          applyStatus: status,
          applyStatusText,
        })
      })
      .catch(() => {})
  },

  onNavBack() {
    if (this.data.stage === 2) {
      this.onBackToApply()
      return
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/mine/mine' }) })
  },

  onBackToApply() {
    this.setData({ stage: 1, editorTitle: '写笔记' })
  },

  onNameInput(e) {
    this.setData({ name: e.detail.value })
    this._saveApplyDraft()
  },
  onIntroInput(e) {
    this.setData({ intro: e.detail.value })
    this._saveApplyDraft()
  },
  onPortfolioInput(e) {
    this.setData({ portfolio: e.detail.value })
    this._saveApplyDraft()
  },

  onTopicTap(e) {
    const topic = e.currentTarget.dataset.topic
    const map = { ...(this.data.selectedTopicMap || {}) }
    const on = !map[topic]
    const selected = Object.keys(map).filter((k) => map[k])
    if (on && selected.length >= 2) {
      wx.showToast({ title: '最多选 2 个方向', icon: 'none' })
      return
    }
    map[topic] = on
    this.setData({ selectedTopicMap: map })
    this._saveApplyDraft()
  },

  onFormTap(e) {
    const form = e.currentTarget.dataset.form
    const key = `selectedFormMap.${form}`
    this.setData({ [key]: !this.data.selectedFormMap[form] })
    this._saveApplyDraft()
  },

  onAddPortfolioImages() {
    const remain = 3 - (this.data.portfolioImages || []).length
    if (remain <= 0) {
      wx.showToast({ title: '最多上传 3 张', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const files = (res.tempFiles || []).map((f) => f.tempFilePath).filter(Boolean)
        this.setData({
          portfolioImages: (this.data.portfolioImages || []).concat(files).slice(0, 3),
        })
        this._saveApplyDraft()
      },
      fail: (err) => {
        const msg = String((err && err.errMsg) || '')
        if (/cancel/i.test(msg)) return
        wx.showToast({ title: '选图失败', icon: 'none' })
      },
    })
  },

  onRemovePortfolioImage(e) {
    const index = Number(e.currentTarget.dataset.index)
    const list = (this.data.portfolioImages || []).slice()
    list.splice(index, 1)
    this.setData({ portfolioImages: list })
    this._saveApplyDraft()
  },

  _resolveContact() {
    const user = AuthUtil.getUserInfo && AuthUtil.getUserInfo()
    const phone = user && (user.phone || user.mobile || user.phoneNumber)
    if (phone) return String(phone)
    if (this.data.contact) return String(this.data.contact).trim()
    return '微信用户'
  },

  _uploadPortfolioImages() {
    const locals = (this.data.portfolioImages || []).filter(Boolean)
    if (!locals.length) return Promise.resolve([])
    return Promise.all(locals.map((filePath) => uploadLocalImage(filePath)))
  },

  /** 键盘收起后再 toast，避免校验/成功提示被键盘动画吞掉；不用 success 图标（文案易超 7 字不显示） */
  _toast(title) {
    const msg = String(title || '').trim() || '操作失败'
    try { wx.hideKeyboard({ complete() {} }) } catch (e) { /* ignore */ }
    setTimeout(() => {
      wx.showToast({ title: msg.slice(0, 20), icon: 'none', duration: 2500 })
    }, 80)
  },

  onSubmit() {
    if (this.data.submitting) return
    if (!AuthUtil.requireLoginForAction('创作者申请')) return

    const name = String(this.data.name || '').trim()
    const intro = String(this.data.intro || '').trim()
    const topics = Object.keys(this.data.selectedTopicMap || {}).filter((k) => this.data.selectedTopicMap[k])
    const forms = Object.keys(this.data.selectedFormMap || {}).filter((k) => this.data.selectedFormMap[k])

    if (!name) {
      this._toast('请填写笔名或昵称')
      try { wx.pageScrollTo({ scrollTop: 0, duration: 200 }) } catch (e) { /* ignore */ }
      return
    }
    if (!topics.length) {
      this._toast('请选择写作方向')
      return
    }
    if (!forms.length) {
      this._toast('请选择内容形态')
      return
    }
    if (!intro) {
      this._toast('请填写自我介绍')
      return
    }

    this.setData({ submitting: true, name, intro })
    this._uploadPortfolioImages()
      .then((images) => {
        let bodyIntro = intro
        bodyIntro += `\n方向：${topics.join('、')}`
        bodyIntro += `\n形态：${forms.join('、')}`
        if (this.data.portfolio) bodyIntro += `\n代表作：${this.data.portfolio}`
        if (images.length) bodyIntro += `\n代表作截图：${images.join(' ')}`
        return post('/api/v1/mp/creator/apply', {
          name,
          contact: this._resolveContact(),
          intro: bodyIntro,
        }, { auth: true, showError: false })
      })
      .then(() => {
        try { StorageUtil.remove(APPLY_DRAFT_KEY) } catch (e) { /* ignore */ }
        const isResubmit = this.data.applyStatus === 'pending'
          || this.data.applyStatus === 'rejected'
          || this.data.applyStatus === 'denied'
        this.setData({
          applyStatus: 'pending',
          applyStatusText: isResubmit
            ? '已重新提交，编辑部审核中，请耐心等待通知'
            : '已提交，编辑部审核中，请耐心等待通知',
          submitting: false,
        })
        this._toast(isResubmit ? '已重新提交' : '已提交，等待审核')
        try { wx.pageScrollTo({ scrollTop: 0, duration: 240 }) } catch (e) { /* ignore */ }
      })
      .catch((err) => {
        this.setData({ submitting: false })
        this._toast((err && err.message) || '提交失败，请重试')
      })
  },

  onPublishTypeTap(e) {
    if (!this.data.editorUnlocked) {
      wx.showToast({ title: '审核通过后可发布', icon: 'none' })
      return
    }
    const key = e.currentTarget.dataset.key
    this.setData({
      publishType: key,
      editorTitle: EDITOR_TITLES[key] || '写内容',
    })
    this._savePublishDraft()
  },

  /** 视频画面比例：3:4 / 1:1（影响编辑预览裁切） */
  onRatioTap(e) {
    if (!this.data.editorUnlocked) return
    const ratio = e.currentTarget.dataset.ratio === '1:1' ? '1:1' : '3:4'
    if (ratio === this.data.videoRatio) return
    this.setData({ videoRatio: ratio })
    this._savePublishDraft()
  },

  onPickVideo() {
    if (!this.data.editorUnlocked) {
      wx.showToast({ title: '审核通过后可编辑', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      sourceType: ['album', 'camera'],
      maxDuration: 60,
      success: (res) => {
        const f = (res.tempFiles || [])[0]
        if (!f || !f.tempFilePath) return
        const duration = Number(f.duration) || 0
        const sizeMB = (Number(f.size) || 0) / 1024 / 1024
        if (duration > VIDEO_MAX_DURATION_SEC) {
          this._toast(`视频 ${formatDuration(duration)}，超 ${VIDEO_MAX_DURATION_SEC / 60} 分钟请先裁剪`)
          return
        }
        if (sizeMB > VIDEO_MAX_SIZE_MB) {
          this._toast(`视频 ${sizeMB.toFixed(0)}MB，超过 ${VIDEO_MAX_SIZE_MB}MB 上限`)
          return
        }
        this.setData({
          videoPath: f.tempFilePath,
          videoCover: f.thumbTempFilePath || '',
          videoDuration: duration,
          videoDurationText: formatDuration(duration),
        })
        this._savePublishDraft()
      },
      fail: (err) => {
        const msg = String((err && err.errMsg) || '')
        if (/cancel/i.test(msg)) return
        wx.showToast({ title: '选视频失败', icon: 'none' })
      },
    })
  },

  onRemoveVideo() {
    if (!this.data.editorUnlocked) return
    this.setData({
      videoPath: '',
      videoCover: '',
      videoDuration: 0,
      videoDurationText: '',
    })
    this._savePublishDraft()
  },

  onDraftTitleInput(e) {
    this.setData({ draftTitle: e.detail.value })
    this._savePublishDraft()
  },
  onDraftBodyInput(e) {
    this.setData({ draftBody: e.detail.value })
    this._savePublishDraft()
  },

  onAddImages() {
    if (!this.data.editorUnlocked) {
      wx.showToast({ title: '审核通过后可编辑', icon: 'none' })
      return
    }
    const remain = 9 - (this.data.draftImages || []).length
    if (remain <= 0) {
      wx.showToast({ title: '最多上传 9 张', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const files = (res.tempFiles || []).map((f) => f.tempFilePath).filter(Boolean)
        this.setData({
          draftImages: (this.data.draftImages || []).concat(files).slice(0, 9),
        })
        this._savePublishDraft()
      },
      fail: (err) => {
        const msg = String((err && err.errMsg) || '')
        if (/cancel/i.test(msg)) return
        wx.showToast({ title: '选图失败', icon: 'none' })
      },
    })
  },

  onRemoveImage(e) {
    if (!this.data.editorUnlocked) return
    const index = Number(e.currentTarget.dataset.index)
    const list = (this.data.draftImages || []).slice()
    list.splice(index, 1)
    this.setData({ draftImages: list })
    this._savePublishDraft()
  },

  onPickTopic() {
    if (!this.data.editorUnlocked) {
      wx.showToast({ title: '审核通过后可编辑', icon: 'none' })
      return
    }
    wx.showActionSheet({
      itemList: TOPIC_OPTIONS.map((t) => `#${t}`),
      success: (res) => {
        const picked = TOPIC_OPTIONS[res.tapIndex]
        if (!picked) return
        const cur = this.data.draftTopics || ''
        const tag = `#${picked}`
        if (cur.indexOf(tag) >= 0) return
        this.setData({
          draftTopics: cur ? `${cur} ${tag}` : tag,
        })
        this._savePublishDraft()
      },
    })
  },

  onToggleSyncPlanet() {
    if (!this.data.editorUnlocked) return
    this.setData({ syncPlanet: !this.data.syncPlanet })
    this._savePublishDraft()
  },

  onToggleMemberOnly() {
    if (!this.data.editorUnlocked) return
    this.setData({ memberOnly: !this.data.memberOnly })
    this._savePublishDraft()
  },

  onEditorCancel() {
    this._savePublishDraft()
    this.onBackToApply()
  },

  onGoEditor() {
    const title = this.data.editorUnlocked
      ? (EDITOR_TITLES[this.data.publishType] || '写内容')
      : '发布器预览'
    this.setData({ stage: 2, editorTitle: title })
  },

  _uploadDraftImages() {
    const locals = (this.data.draftImages || []).filter(Boolean)
    if (!locals.length) return Promise.resolve([])
    return Promise.all(locals.map((filePath) => uploadLocalImage(filePath)))
  },

  /** 上传视频本体（multipart，直传不走 base64 回退的重试也无妨） */
  _uploadVideoFile() {
    const p = this.data.videoPath
    if (!p) return Promise.resolve('')
    if (isPersistedMediaUrl(p)) return Promise.resolve(p)
    return upload(p, { name: 'file', url: '/api/v1/mp/upload' }).then((uploaded) => {
      const raw = (uploaded && (uploaded.url || uploaded.fileUrl)) || ''
      const url = resolveMediaUrl(raw) || raw
      if (!url || !isPersistedMediaUrl(url)) throw new Error('视频上传失败')
      return url
    })
  },

  /** 上传视频封面（首帧缩略图） */
  _uploadVideoCover() {
    const p = this.data.videoCover
    if (!p) return Promise.resolve('')
    return uploadLocalImage(p).catch(() => '') // 封面失败不阻塞发布
  },

  onPublishDemo() {
    if (!this.data.editorUnlocked) {
      wx.showToast({ title: '审核通过后开放发布', icon: 'none' })
      return
    }
    if (this.data.submitting) return
    if (!AuthUtil.requireLoginForAction('投稿发布')) return

    const isVideo = this.data.publishType === 'video'
    if (isVideo && !this.data.videoPath) {
      this._toast('先选择视频再发布')
      return
    }
    if (!isVideo && !this.data.draftTitle && !this.data.draftBody && !(this.data.draftImages || []).length) {
      this._toast('先写点内容再发布')
      return
    }

    const tags = String(this.data.draftTopics || '')
      .split(/\s+/)
      .map((t) => t.replace(/^#/, '').trim())
      .filter(Boolean)

    this.setData({ submitting: true })
    wx.showLoading({ title: isVideo ? '视频上传中…' : '提交中…', mask: true })

    const videoReady = isVideo
      ? this._uploadVideoFile().then((videoUrl) =>
          this._uploadVideoCover().then((coverUrl) => ({ videoUrl, coverUrl })))
      : Promise.resolve({ videoUrl: '', coverUrl: '' })

    videoReady
      .then(({ videoUrl, coverUrl }) => this._uploadDraftImages().then((images) => ({
        images,
        videoUrl,
        coverUrl,
      })))
      .then(({ images, videoUrl, coverUrl }) => {
        const payload = {
          title: this.data.draftTitle || '',
          content: this.data.draftBody || '',
          contentType: this.data.publishType || 'note',
          images,
          tags,
          syncPlanet: !!this.data.syncPlanet,
          memberOnly: !!this.data.memberOnly,
        }
        if (isVideo) {
          payload.videoUrl = videoUrl
          payload.videoDuration = this.data.videoDuration
          if (coverUrl) payload.coverImage = coverUrl
        }
        return post('/api/v1/mp/creator/contents', payload, { auth: true, showError: true })
      })
      .then(() => {
        try { StorageUtil.remove(DRAFT_KEY) } catch (e) { /* ignore */ }
        wx.hideLoading()
        wx.showToast({ title: '已提交，等待审核', icon: 'success' })
        this.setData({
          draftTitle: '',
          draftBody: '',
          draftImages: [],
          draftTopics: '',
          draftSavedAt: '',
          videoPath: '',
          videoCover: '',
          videoDuration: 0,
          videoDurationText: '',
          stage: 1,
          editorTitle: '写笔记',
        })
      })
      .catch((err) => {
        wx.hideLoading()
        const msg = (err && (err.message || err.msg || err.errMsg)) || '发布失败，请重试'
        wx.showToast({ title: String(msg).slice(0, 40), icon: 'none' })
      })
      .finally(() => {
        this.setData({ submitting: false })
      })
  },
})
