const PlanetService = require('../../services/planet')
const { resolveMediaUrl } = require('../../utils/media-url')

function relativeTime(raw) {
  if (!raw) return ''
  const t = new Date(String(raw).replace(/-/g, '/')).getTime()
  if (!Number.isFinite(t)) return String(raw).slice(0, 16)
  const diff = Date.now() - t
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' 分钟前'
  if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / 3600000) + ' 小时前'
  if (diff < 7 * 24 * 60 * 60 * 1000) return Math.floor(diff / 86400000) + ' 天前'
  return String(raw).replace('T', ' ').slice(0, 16)
}

function mapFeedItem(item) {
  const tags = Array.isArray(item.tags) ? item.tags : []
  const tagStr = tags.map((t) => String(t)).join(' ')
  const author = item.author || '球友'
  let content = String(item.summary || item.title || '').replace(/<[^>]+>/g, '').trim()
  if (!content && item.content) {
    content = String(item.content).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  }
  return {
    id: item.id || '',
    author,
    tag: /提问/.test(tagStr) ? '提问' : (/精华/.test(tagStr) ? '精华' : (tags[0] || '')),
    time: relativeTime(item.publishedAt || item.createTime),
    content: content || '（无文案）',
    likes: item.likeCount != null ? item.likeCount : 0,
    comments: item.commentCount != null ? item.commentCount : 0,
    cover: resolveMediaUrl(item.coverUrl || item.coverImage || ''),
  }
}

const FEED_CACHE_TTL_MS = 60 * 1000
const _planetFeedCache = {}

Page({
  data: {
    planetId: 'warm-main',
    mainPlanetId: '',
    isWandering: false,
    modeLabel: '',
    community: {},
    list: [],
    loading: true,
    switching: false,
    loadError: false,
    page: 1,
    hasMore: false,
  },

  onLoad(query) {
    this._reqSeq = 0
    const planetId = (query && query.planetId) ? String(query.planetId) : 'warm-main'
    const cached = _planetFeedCache[planetId]
    if (cached && Date.now() - cached.ts < FEED_CACHE_TTL_MS) {
      this.setData(Object.assign({ planetId }, cached.payload, { loading: false, switching: false, loadError: false }))
      if (cached.payload.community && cached.payload.community.title) {
        wx.setNavigationBarTitle({
          title: cached.payload.isWandering
            ? `流浪 · ${cached.payload.community.title}`
            : cached.payload.community.title,
        })
      }
      return
    }
    this.setData({ planetId })
    this._load(true)
  },

  onPullDownRefresh() {
    this._load(true, true).finally(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (!this.data.hasMore || this.data.loading || this.data.switching) return
    this._load(false)
  },

  onRetry() {
    this._load(true, true)
  },

  _load(reset, forceRefresh = false) {
    const planetId = this.data.planetId
    const page = reset ? 1 : (this.data.page + 1)
    if (reset && !forceRefresh) {
      const cached = _planetFeedCache[planetId]
      if (cached && Date.now() - cached.ts < FEED_CACHE_TTL_MS) {
        this.setData(Object.assign({}, cached.payload, { loading: false, switching: false, loadError: false }))
        if (cached.payload.community && cached.payload.community.title) {
          wx.setNavigationBarTitle({
            title: cached.payload.isWandering
              ? `流浪 · ${cached.payload.community.title}`
              : cached.payload.community.title,
          })
        }
        return Promise.resolve()
      }
    }
    const seq = (this._reqSeq || 0) + 1
    this._reqSeq = seq
    const hasExisting = (this.data.list || []).length > 0
    this.setData({
      loading: !hasExisting || !reset,
      switching: reset && hasExisting,
      loadError: false,
    })
    const tasks = [
      PlanetService.getPlanetCommunity(planetId).catch(() => null),
      PlanetService.getPlanetFeed({ current: page, size: 20, planetId }).catch(() => null),
      PlanetService.getMainPlanet().catch(() => null),
    ]
    return Promise.all(tasks).then(([community, feed, main]) => {
      if (seq !== this._reqSeq) return
      const records = (feed && (feed.records || feed.list || feed.rows)) || []
      const mapped = records.map(mapFeedItem).filter((i) => i.id)
      const total = feed && (feed.total != null ? Number(feed.total) : mapped.length)
      const list = reset ? mapped : (this.data.list || []).concat(mapped)
      const mainPlanetId = (main && main.planetId)
        || PlanetService.getCachedMainPlanetId()
        || ''
      const isWandering = !!(mainPlanetId && String(mainPlanetId) !== String(planetId))
      const patch = {
        loading: false,
        switching: false,
        loadError: !feed,
        list,
        page,
        hasMore: list.length < total,
        mainPlanetId,
        isWandering,
        modeLabel: isWandering ? '流浪中 · 非常驻星球' : '我的常驻星球',
      }
      if (community) {
        patch.community = community
        if (community.title) {
          wx.setNavigationBarTitle({
            title: isWandering ? `流浪 · ${community.title}` : community.title,
          })
        }
      }
      if (reset && feed) {
        _planetFeedCache[planetId] = {
          ts: Date.now(),
          payload: {
            list: patch.list,
            page: patch.page,
            hasMore: patch.hasMore,
            mainPlanetId: patch.mainPlanetId,
            isWandering: patch.isWandering,
            modeLabel: patch.modeLabel,
            community: patch.community || this.data.community,
          },
        }
      }
      this.setData(patch)
    }).catch(() => {
      if (seq !== this._reqSeq) return
      this.setData({ loading: false, switching: false, loadError: true })
    })
  },

  onOpen(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/pkg-content/moment-detail/moment-detail?id=${id}` })
  },

  onGoPlanetHome() {
    wx.switchTab({ url: '/pages/planet/planet' })
  },

  onSwitchPlanet() {
    const sheet = this.selectComponent('#planet-switch-sheet')
    if (sheet && typeof sheet.open === 'function') {
      sheet.open()
      return
    }
    // 兜底：组件未挂载时退回列表页
    wx.navigateTo({ url: '/pkg-content/planet-list/planet-list', fail: () => {} })
  },

  /** 半屏切到别的星球后，本页跟着换成那颗的动态流（不清空旧列表防白屏塌陷） */
  onSwitchChange(e) {
    const id = (e && e.detail && e.detail.planetId) || ''
    if (!id || String(id) === String(this.data.planetId)) return
    this.data.planetId = id
    this._load(true)
  },

  onSwitchIntro(e) {
    const id = (e && e.detail && e.detail.planetId) || ''
    if (!id) return
    wx.navigateTo({ url: `/pkg-content/planet-intro/planet-intro?planetId=${encodeURIComponent(id)}` })
  },
})
