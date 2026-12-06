// components/dsl-note-feed/dsl-note-feed.js — 笔记瀑布流（小红书双列）
const { executeAction } = require('../../utils/render')
const { get } = require('../../utils/request')
const { resolveMediaUrl } = require('../../utils/media-url')
const { buildNoteGalleryUrls } = require('../../utils/note-content')
const imageRatio = require('../../utils/image-ratio')
const { isValidContentId } = require('../../utils/content-id')
const { resolveSourceLabel, filterBySourceKeys } = require('../../utils/dsl-source-tag')
const { filterByContentTags, primaryTagQueryParam } = require('../../utils/dsl-content-tag-filter')

function applyListEnhancements(rows, config) {
  const cfg = config || {}
  let list = rows || []
  if (cfg.show_source_tag === true && Array.isArray(cfg.source_filter) && cfg.source_filter.length) {
    list = filterBySourceKeys(list, cfg.source_filter)
  }
  if (cfg.show_source_tag === true) {
    list = list.map((item) => ({
      ...item,
      sourceTagLabel: resolveSourceLabel(item, cfg.source_labels),
    }))
  }
  return filterByContentTags(list, cfg)
}

/**
 * 给列表项挂封面渲染字段。
 * 🔴 放在**每个写 displayData 的出口**（`_commitPage` / `_sliceLocal` /
 *    `_bootstrapFromRuntime`）而不是只挂在 applyListEnhancements：
 *    混排页签（「全部」）与商品页签**不走** applyListEnhancements，
 *    而那正是「按内容类型分别设置封面」最需要生效的场景。
 */
function decorateCovers(list, cfg) {
  return (list || []).map((it) => decorateCoverFields(it, cfg || {}))
}

function formatLikeCount(n) {
  const num = Math.max(0, Number(n) || 0)
  if (num >= 10000) {
    const v = (num / 10000).toFixed(1).replace(/\.0$/, '')
    return `${v}w`
  }
  if (num >= 1000) {
    const v = (num / 1000).toFixed(1).replace(/\.0$/, '')
    return `${v}k`
  }
  return String(num)
}

function stripHtmlToText(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function truncateText(text, max) {
  const t = String(text || '').trim()
  if (!t) return ''
  return t.length > max ? t.slice(0, max) + '…' : t
}

/**
 * 瀑布流卡片封面高度（padding-top 百分比）。
 *
 * 背景：这批内容是小红书竖长信息图（1086×1448 ≈ 3:4，甚至更长的长图），
 * 而卡片容器原本写死 `padding-top:125%`（4:5）配 `mode="aspectFill"`，
 * 结果竖图被强制裁切只显示中间一块，顶部标题和底部内容都被切掉。
 * 小红书原生瀑布流的正确做法是**按封面原始宽高比定卡片高度**。
 *
 * `item.cover_ratio` 由后端或 normalizeNoteItem 计算；若拿不到宽高，
 * 返回 null，模板回落到 wxss 的默认值 125%（保持旧卡片观感不变）。
 */
const DEFAULT_COVER_RATIO = 125

function pickRatio(...cands) {
  for (const v of cands) {
    const n = Number(v)
    if (isFinite(n) && n > 30 && n < 400) return Math.round(n * 100) / 100
  }
  return 0
}

function resolveCoverRatio(item, coverUrl) {
  // 0) URL 上带了 ?w=&h=&r=（后端 stamp_image_ratio.py 写入）—— 零请求最可靠
  const urlRatio = imageRatio.ratioFromUrl(coverUrl)
  if (urlRatio > 0) return urlRatio
  // 1) 接口字段直接给了宽高
  const w = pickRatio(item.coverWidth, item.cover_width, item.width, item.imageWidth, item.image_width)
  const h = pickRatio(item.coverHeight, item.cover_height, item.height, item.imageHeight, item.image_height)
  if (w && h) {
    return Math.max(60, Math.min(260, (h / w) * 100))
  }
  // 2) 只给了比例
  const r = pickRatio(item.coverRatio, item.cover_ratio, item.aspectRatio, item.aspect_ratio)
  if (r) return Math.max(60, Math.min(260, r))
  // 3) 显式声明的竖图/长图标记
  if (item.isLongImage || item.is_long_image) return 200
  return 0
}

/* ======================================================================
 * 封面「按内容类型覆盖」（2026-10-11 新增）
 * ----------------------------------------------------------------------
 * 后台 noteFeedSchema.resolveNoteCover 的同规则镜像：
 *   优先级 = **类型级覆盖（按卡片自身内容类型） > 组件全局**
 *   字段级独立继承：只覆盖「比例」时，显示方式与焦点仍取全局。
 *
 * 🔴 旧页面兼容（req「旧页面保持原有效果」）：
 *   若全局封面字段与 cover_by_type **都从未存在于配置里**，
 *   返回 null → 该卡继续走历史「按原图比例（cover_ratio_known → widthFix）」
 *   分支，真机观感零变化。
 *   一旦运营显式配过任一封面项，才按配置渲染（与编辑器一致）。
 * ====================================================================== */
const NOTE_CONTENT_TYPES = ['note', 'article', 'moment', 'product']
/** 比例 → padding-top 百分比（与后台 coverAspectCss 同数值） */
const COVER_ASPECT_PCT = { '4:5': 125, '1:1': 100, '3:4': 133.3333, '16:9': 56.25 }

function normalizeTypeKey(v) {
  const t = String(v == null ? '' : v).trim().toLowerCase()
  return NOTE_CONTENT_TYPES.indexOf(t) >= 0 ? t : ''
}

/** 全局封面是否被显式配置过（用于旧页面兼容判定） */
function coverConfigured(cfg) {
  const c = cfg || {}
  if (c.cover_fit !== undefined || c.cover_aspect !== undefined
    || c.cover_focus_x !== undefined || c.cover_focus_y !== undefined) return true
  const byType = c.cover_by_type
  return !!(byType && typeof byType === 'object' && !Array.isArray(byType) && Object.keys(byType).length)
}

function toFocusOrNull(v) {
  if (v === undefined || v === null || v === '') return null
  const n = Number(v)
  return isFinite(n) ? Math.min(1, Math.max(0, n)) : null
}

/**
 * 解析单张卡片的生效封面。
 * @returns {null|{art:string,fix:boolean,mode:string,img:string,fixed:string}}
 *          null = 未配置过封面 → 走历史分支
 */
function resolveItemCover(item, cfg) {
  const c = cfg || {}
  const key = normalizeTypeKey(item && item.content_type)
  const byType = (c.cover_by_type && typeof c.cover_by_type === 'object' && !Array.isArray(c.cover_by_type))
    ? c.cover_by_type : {}
  const ov = (key && byType[key] && typeof byType[key] === 'object') ? byType[key] : {}
  const ovFit = ov.cover_fit ? String(ov.cover_fit) : ''
  const ovAspect = ov.cover_aspect ? String(ov.cover_aspect) : ''
  const ovFx = toFocusOrNull(ov.cover_focus_x)
  const ovFy = toFocusOrNull(ov.cover_focus_y)
  const hasOverride = !!(ovFit || ovAspect || ovFx !== null || ovFy !== null)
  if (!hasOverride && !coverConfigured(c)) return null

  const fit = ovFit || String(c.cover_fit || 'cover')
  const aspect = ovAspect || String(c.cover_aspect || '4:5')
  const gFx = toFocusOrNull(c.cover_focus_x)
  const gFy = toFocusOrNull(c.cover_focus_y)
  const fx = ovFx !== null ? ovFx : (gFx !== null ? gFx : 0.5)
  const fy = ovFy !== null ? ovFy : (gFy !== null ? gFy : 0.5)

  if (fit === 'auto') {
    // 容器不再用 padding-top 撑高，交给图片按自身比例撑开
    return { art: 'padding-top:0;', fix: true, mode: 'widthFix', img: '', fixed: '' }
  }
  const pct = COVER_ASPECT_PCT[aspect] || 125
  const pos = `${Math.round(fx * 100)}% ${Math.round(fy * 100)}%`
  return {
    art: `padding-top:${pct}%;`,
    fix: false,
    mode: fit === 'contain' ? 'aspectFit' : 'aspectFill',
    // 裁切焦点：WeChat <image> 对 object-position 支持随基础库/机型而异，
    // 不支持时静默忽略（不报错、不影响布局），行为回落居中。
    img: `object-position:${pos};`,
    // 固定比例容器（图文横滑 / 单列列表）里只取裁切方式与焦点，不动定位
    fixed: fit === 'contain' ? 'object-fit:contain;' : `object-fit:cover;object-position:${pos};`,
  }
}

/** 挂上封面渲染字段；未配置时也给出 `cover_configured=false` 让 wxml 走历史分支 */
function decorateCoverFields(item, cfg) {
  const r = resolveItemCover(item, cfg)
  if (!r) {
    return Object.assign({}, item, {
      cover_configured: false,
      cover_art_style: '',
      cover_fix: false,
      cover_img_mode: 'aspectFill',
      cover_img_style: '',
      cover_img_style_fixed: '',
    })
  }
  return Object.assign({}, item, {
    cover_configured: true,
    cover_art_style: r.art,
    cover_fix: r.fix,
    cover_img_mode: r.mode,
    cover_img_style: r.img,
    cover_img_style_fixed: r.fixed,
  })
}

/** 取时间戳（毫秒）；内容用 publishedAt，商品用 createdAt；取不到返回 0 */
function pickTimestamp(item) {
  if (!item) return 0
  const raw = item.publishedAt || item.published_at || item.firstPublishedAt
    || item.first_published_at || item.createTime || item.create_time
    || item.createdAt || item.created_at
  if (!raw) return 0
  const s = String(raw).trim()
  // 兼容两种格式：
  // - ISO「2026-10-03T18:55:46」——部分运行环境（iOS/低版本 webview）对无时区 ISO 解析返回 NaN，补上 Z 强制按 UTC 之外宽松处理
  // - 空格分隔「2026-10-04 01:14:11」——Safari 不认，必须换成斜杠
  let t = new Date(s).getTime()
  if (!isFinite(t) || isNaN(t)) {
    t = new Date(s.replace(/-/g, '/')).getTime()
  }
  if ((!isFinite(t) || isNaN(t)) && /^\d{4}\/\d{2}\/\d{2}T/.test(s.replace(/-/g, '/'))) {
    // 斜杠 + 残留 T（如 2026/10/03T18:55:46）：去掉 T 变空格再试
    t = new Date(s.replace(/-/g, '/').replace('T', ' ')).getTime()
  }
  return isFinite(t) && !isNaN(t) ? t : 0
}

function normalizeNoteItem(item, index) {
  const images = Array.isArray(item.images) ? item.images : []
  const coverRaw = item.cover_url || item.cover || item.image || item.coverUrl || item.coverImage || ''
  const gallery = buildNoteGalleryUrls(coverRaw, images)
  const cover = resolveMediaUrl(gallery[0] || '')
  const author = String(item.author || item.authorName || '作者').trim() || '作者'
  const rawId = item.id != null ? item.id : (item.contentId != null ? item.contentId : item.content_id)
  const id = isValidContentId(rawId) ? String(rawId) : ''
  const summaryRaw = item.summary || item.description || item.desc || item.content || ''
  // 优先用后端给的宽高；没有就查本地缓存（由 _probeCoverRatios 异步补齐）
  const coverRatio = resolveCoverRatio(item, cover) || imageRatio.getCached(cover)
  return {
    id,
    navigable: !!id,
    title: item.title || item.name || '笔记标题',
    cover,
    cover_url: cover,
    cover_ratio: coverRatio || DEFAULT_COVER_RATIO,
    cover_ratio_known: coverRatio > 0,
    image_count: gallery.length,
    summary: truncateText(stripHtmlToText(summaryRaw), 70),
    author_name: author,
    author_avatar: resolveMediaUrl(item.authorAvatar || item.author_avatar || ''),
    author_initial: author.slice(0, 1),
    like_text: formatLikeCount(item.likeCount || item.like_count || 0),
    view_count_text: formatLikeCount(item.viewCount || item.view_count || 0),
    collect_text: formatLikeCount(item.collectCount || item.collect_count || item.favoriteCount || item.favorite_count || 0),
    view_text: `阅读 ${Math.max(0, Number(item.viewCount || item.view_count || 0))}`,
    source_name: String(item.source || item.sourceTag || item.source_tag || '').trim(),
    categoryId: item.categoryId != null ? String(item.categoryId) : (item.category_id != null ? String(item.category_id) : ''),
    categoryName: item.categoryName || item.category_name || '',
    sourceTag: item.sourceTag || item.source_tag || '',
    tags: item.tags || item.tagList || item.tag_list,
    // 内容类型（note/article/moment）：按内容类型覆盖封面时按**卡片自身类型**取值
    content_type: String(item.contentType || item.content_type || 'note').trim().toLowerCase(),
    _ts: pickTimestamp(item),
  }
}

/** 好物 tab：商品 → 瀑布流卡片（点击进商品详情） */
function normalizeProductItem(item) {
  const rawId = item && item.id != null ? item.id : ''
  const id = isValidContentId(rawId) ? String(rawId) : ''
  const price = Number(item && item.price)
  const cover = resolveMediaUrl((item && (item.mainImage || item.main_image || item.cover)) || '')
  return {
    id,
    navigable: !!id,
    is_product: true,
    title: String((item && (item.name || item.title)) || '商品').trim() || '商品',
    cover,
    cover_url: cover,
    image_count: 0,
    summary: truncateText(stripHtmlToText((item && item.description) || ''), 40),
    author_name: '',
    author_avatar: '',
    author_initial: '',
    like_text: '',
    view_count_text: '0',
    collect_text: '0',
    price_text: Number.isFinite(price) ? `¥${price.toFixed(2)}` : '',
    view_text: '',
    source_name: '',
    categoryId: '',
    categoryName: '',
    sourceTag: '',
    tags: null,
    // 商品卡固定为 product，供「按内容类型覆盖封面」解析
    content_type: 'product',
    _ts: pickTimestamp(item),
  }
}

function calcPageSize(config) {
  const raw = Number(config && config.page_size)
  if (Number.isFinite(raw) && raw >= 6) return Math.min(raw, 30)
  return 12
}

function extractRecords(data) {
  if (!data) return []
  if (Array.isArray(data.records)) return data.records
  if (Array.isArray(data.list)) return data.list
  if (Array.isArray(data)) return data
  return []
}

function resolveHasMore(data, page, pageSize, fetchedLen) {
  if (data && typeof data.total === 'number' && data.total >= 0) {
    return page * pageSize < data.total
  }
  if (data && typeof data.pages === 'number' && data.pages > 0) {
    return page < data.pages
  }
  return fetchedLen >= pageSize
}

/**
 * 混排合并：把内容列表与商品列表合成一条按时间排序的流。
 * - new   → 时间倒序（最新在上）
 * - oldest→ 时间正序（最早在上）
 * - hot   → 各列表已按各自热度排好（内容=阅读/点赞，商品=销量），
 *           口径不同故不做跨列表热度比较，改为按时间稳定穿插，避免某一方霸屏。
 * 时间戳缺失（_ts=0）的项沉到末尾，不因缺字段被顶到最前。
 */
function mergeByTimestamp(lists, sortKey) {
  const all = []
  ;(lists || []).forEach((list) => {
    ;(list || []).forEach((item) => all.push(item))
  })
  const dir = sortKey === 'oldest' ? 1 : -1
  return all.sort((a, b) => {
    const ta = Number(a && a._ts) || 0
    const tb = Number(b && b._ts) || 0
    // 缺时间戳的沉底（无论正序倒序）
    if (!ta && !tb) return 0
    if (!ta) return 1
    if (!tb) return -1
    if (ta === tb) return 0
    return ta < tb ? -dir : dir
  })
}

function resolveThemePrimary() {
  try {
    const app = getApp()
    const theme = (app && app.globalData && app.globalData.miniappThemeConfig) || {}
    return theme.primaryColor || theme.tabBarActiveColor || '#ec2f55'
  } catch (e) {
    return '#ec2f55'
  }
}

function hexToRgba(hex, alpha) {
  const raw = String(hex || '').replace('#', '').trim()
  if (!raw) return `rgba(236, 47, 85, ${alpha})`
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw.slice(0, 6)
  const num = parseInt(full, 16)
  if (Number.isNaN(num)) return `rgba(236, 47, 85, ${alpha})`
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function buildActiveTabStyle(primary) {
  const color = primary || '#ec2f55'
  return `color:${color};background:${hexToRgba(color, 0.12)};font-weight:700;`
}

/** 大 Tab 选中效果（v2）：bar 下划线 / fill 填充色块 / ink 加粗变色 */
function buildActiveTypeStyle(effect, color) {
  const c = color || '#ec2f55'
  if (effect === 'fill') {
    return `color:#fff;background:${c};font-weight:700;border-radius:999rpx;padding:6rpx 30rpx;`
  }
  if (effect === 'ink') {
    return `color:${c};font-weight:800;`
  }
  // bar：只改文字色与加粗，下划线由独立元素渲染（activeBarStyle 控制颜色）
  return `color:${c};font-weight:800;`
}

/** 二级分类胶囊显隐：同时尊重 show_sub_tabs 与 show_category_tabs */
function resolveShowSubTabs(config) {
  const c = config || {}
  if (c.show_sub_tabs === false || c.show_category_tabs === false) return false
  return c.show_category_tabs === true || c.show_sub_tabs === true
}

/** 卡片阴影预设（与后台 NoteFeedRenderer 2× rpx 同口径） */
function buildNoteCardShadowStyle(config) {
  const c = config || {}
  if (c.card_shadow === undefined || c.card_shadow === null || c.card_shadow === '') return ''
  const preset = String(c.card_shadow)
  if (preset === 'none') return 'box-shadow:none;'
  if (preset === 'normal') return 'box-shadow:0 8rpx 32rpx rgba(15, 18, 25, 0.10);'
  if (preset === 'custom') {
    const raw = (c.card_shadow_custom && typeof c.card_shadow_custom === 'object') ? c.card_shadow_custom : {}
    const clamp = (v, lo, hi, fb) => {
      if (v === undefined || v === null || v === '') return fb
      const n = Number(v)
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fb
    }
    const sx = clamp(raw.x, -20, 20, 0) * 2
    const sy = clamp(raw.y, -20, 20, 0) * 2
    const blur = clamp(raw.blur, 0, 80, 12) * 2
    const spread = clamp(raw.spread, -10, 20, 0) * 2
    const color = String(raw.color || 'rgba(15, 18, 25, 0.10)').trim() || 'rgba(15, 18, 25, 0.10)'
    return `box-shadow:${sx}rpx ${sy}rpx ${blur}rpx ${spread}rpx ${color};`
  }
  return 'box-shadow:0 4rpx 16rpx rgba(15, 18, 25, 0.06);'
}

Component({
  properties: {
    config: { type: Object, value: {} },
    runtimeData: { type: Array, value: [] },
    actions: { type: Array, value: [] },
    styleString: { type: String, value: '' },
  },

  data: {
    bgStyle: '',
    gutterStyle: '',
    titleStyle: '',
    metaStyle: '',
    displayData: [],
    listStyle: '',
    itemCardStyle: '',
    cardShadowStyle: '',
    loading: false,
    loadingMore: false,
    tabLoading: false,
    hasMore: true,
    page: 0,
    footerText: '',
    showCategoryTabs: false,
    categoryTabs: [],
    catExpanded: false,
    activeTabId: '',
    activeTabStyle: '',
    layout: 'masonry',
    // 内容类型大 Tab（笔记/长文/好物）
    showTypeTabs: false,
    typeTabs: [],
    activeType: 0,
    showSearch: false,
    // 多图角标：plain=「N 图」右上；xhs=「图文 N」左上 +「1/N」右下
    galleryBadge: 'plain',
    // 无封面渲染文字卡（标题+摘要）
    textCard: false,
    // 点赞图标：false=♡ 线框；true=♥ 红色实心
    likeHeart: false,
    showAuthor: true,
    showSourceBadge: false,
    cardMetric: 'like',
    titleLines: 2,
    // 大 Tab 样式（v2）
    tabFontStyle: '',
    // 2026-10-07 补齐导航/卡片外观字段（此前编辑器可配、真机全部不生效）
    navWrapStyle: '',
    typeTabsBarStyle: '',
    typeTabItemStyle: '',
    tabsBarStyle: '',
    tabsItemStyle: '',
    tabsActiveStyle: '',
    searchIconStyle: '',
    cardBgStyle: '',
    tabActiveEffect: 'bar',
    activeTypeStyle: '',
    activeBarStyle: '',
  },

  lifetimes: {
    attached() {
      this.setData({ activeTabStyle: buildActiveTabStyle(resolveThemePrimary()) })
    },
  },

  observers: {
    /**
     * 列表数据任何一次变化（首屏/翻页/切 tab/筛选）都触发比例探测。
     * 用 observer 而不是逐个赋值点调用 —— 有 6 处 setData displayData，
     * 挂 observer 才不会漏，也不用改每一处。
     * 探测是异步的，且只改 cover_ratio 字段，不会引起列表位置跳动。
     */
    displayData(list) {
      if (!list || !list.length) return
      if (this._probing) return
      this._probing = true
      this._probeCoverRatios()
      // 兜底：探测内部有 6s 超时，这里再给一层延时解除锁
      setTimeout(() => { this._probing = false }, 8000)
    },

    config(config) {
      if (!config || typeof config !== 'object') return
      this._applyConfig(config)
      if (resolveShowSubTabs(config) && (this.data.categoryTabs || []).length <= 1) {
        this._loadCategoryTabsFromApi()
      }
    },
    runtimeData(runtimeData) {
      const cfg = this.data.config || {}
      if (resolveShowSubTabs(cfg)) return
      if (this.data.showTypeTabs) return
      if (Array.isArray(runtimeData) && runtimeData.length && !this.data.displayData.length && !this.data.loading) {
        this._bootstrapFromRuntime(runtimeData)
      }
    },
  },

  methods: {
    /**
     * 为当前列表里还没探测出比例的封面补测宽高比。
     * 探测完成后只 setData 变化的 item，避免整表重刷导致瀑布流跳动。
     */
    _probeCoverRatios() {
      const list = this.data.displayData || []
      if (!list.length) return
      const targets = []
      list.forEach((it, idx) => {
        if (!it || !it.cover_url) return
        if (it.cover_ratio_known) return
        if (imageRatio.getCached(it.cover_url) > 0) return
        if (!targets.some((t) => t.url === it.cover_url)) {
          targets.push({ url: it.cover_url, idx: [idx] })
        } else {
          const hit = targets.find((t) => t.url === it.cover_url)
          if (hit && hit.idx.indexOf(idx) < 0) hit.idx.push(idx)
        }
      })
      if (!targets.length) {
        // 全部命中缓存，直接补 ratio
        this._applyCachedRatios()
        return
      }
      imageRatio.probe(targets.map((t) => t.url), () => this._applyCachedRatios())
    },

    /** 把缓存里的比例写回 displayData（仅改 cover_ratio 字段） */
    _applyCachedRatios() {
      const list = this.data.displayData || []
      if (!list.length) return
      const next = list.map((it) => {
        if (!it || !it.cover_url || it.cover_ratio_known) return it
        const r = imageRatio.getCached(it.cover_url)
        if (!(r > 0)) return it
        return Object.assign({}, it, { cover_ratio: r, cover_ratio_known: true })
      })
      let changed = false
      for (let i = 0; i < next.length; i += 1) {
        if (next[i] !== list[i]) { changed = true; break }
      }
      if (changed) this.setData({ displayData: next })
    },

    loadMore() {
      if (!this.data.hasMore || this.data.loadingMore || this.data.loading || this.data.tabLoading) return
      this._fetchPage(false)
    },

    _loadCategoryTabsFromApi() {
      const cfg = this.data.config || {}
      if (!resolveShowSubTabs(cfg) || this._categoryTabsLoading) return
      this._categoryTabsLoading = true
      get('/api/v1/mp/content-categories', {}, { auth: false, showError: false })
        .then((list) => {
          let rows = []
          if (Array.isArray(list)) rows = list
          else if (list && Array.isArray(list.data)) rows = list.data
          else if (list && Array.isArray(list.records)) rows = list.records
          const tabs = [{ id: '', name: '全部分类' }].concat(
            rows
              .filter((c) => c && (c.status === undefined || Number(c.status) === 1))
              .filter((c) => {
                const pid = c.parentId != null ? c.parentId : c.parent_id
                return pid == null || Number(pid) === 0
              })
              .map((c) => ({
                id: c.id != null ? String(c.id) : String(c.name || ''),
                name: String(c.name || '').trim(),
              }))
              .filter((t) => t.name),
          )
          this.setData({ categoryTabs: tabs, showCategoryTabs: true })
          this._loadByTab(this.data.activeTabId)
        })
        .catch(() => {
          this.setData({ categoryTabs: [{ id: '', name: '全部分类' }], showCategoryTabs: true })
        })
        .finally(() => {
          this._categoryTabsLoading = false
        })
    },

    _applyConfig(cfg) {
      const config = cfg || {}
      const hex = (v) => {
        const t = String(v == null ? '' : v).trim()
        return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(t) ? t : ''
      }
      const px = (v, lo, hi, fb) => {
        if (v === undefined || v === null || v === '') return fb
        const n = Number(v)
        return Number.isFinite(n) ? Math.max(lo, Math.min(n, hi)) : fb
      }

      // 列表底色：运营可在后台配置（默认 #f7f7f7 小红书浅米）
      const bgColor = hex(config.background_color)
      const bgStyle = bgColor ? `background:${bgColor};` : ''

      // 页面左右边距（0~40px）：加在组件自身的 padding 上
      const gutterRaw = Number(config.page_gutter)
      const gutter = Number.isFinite(gutterRaw) ? Math.max(0, Math.min(gutterRaw, 40)) : 0
      const gutterStyle = `padding-left:${gutter * 2}rpx;padding-right:${gutter * 2}rpx;`

      // 标题字号（13~18px 逻辑口径）+ 行数限制 + 文本色
      const titleRaw = Number(config.title_size)
      const legacy = Number.isFinite(titleRaw) && titleRaw > 20
      const titleSize = legacy
        ? Math.max(13, Math.min(Math.round(titleRaw / 2), 18))
        : (Number.isFinite(titleRaw) && titleRaw > 0 ? Math.max(13, Math.min(titleRaw, 18)) : 15)
      const rawTitleLines = (config.title_lines !== undefined && config.title_lines !== null && config.title_lines !== '')
        ? Number(config.title_lines)
        : 2
      const titleLines = [1, 2, 0].indexOf(rawTitleLines) >= 0 ? rawTitleLines : 2
      const titleColor = hex(config.text_color)
      const titleParts = [`font-size:${titleSize * 2}rpx;`]
      if (titleColor) titleParts.push(`color:${titleColor};`)
      if (titleLines === 0) {
        titleParts.push('display:block;-webkit-line-clamp:unset;overflow:visible;')
      } else if (titleLines === 1) {
        titleParts.push('-webkit-line-clamp:1;')
      }
      const titleStyle = titleParts.join('')

      // 辅助元信息文字色
      const metaColor = hex(config.meta_color)
      const metaStyle = metaColor ? `color:${metaColor};` : ''

      const gapRaw = Number(config.item_gap)
      const itemGap = Number.isFinite(gapRaw) ? Math.max(0, Math.min(gapRaw, 48)) : 11
      this._pageSize = calcPageSize(config)
      const radiusRaw = config.item_border_radius
      const radiusNum = radiusRaw === undefined || radiusRaw === null || radiusRaw === ''
        ? 14
        : Number(radiusRaw)
      const itemCardStyle = Number.isFinite(radiusNum)
        ? (`border-radius:${Math.max(0, radiusNum) * 2}rpx;`)
        : ''
      const cardShadowStyle = buildNoteCardShadowStyle(config)
      const showCategoryTabs = resolveShowSubTabs(config)
      const layoutRaw = String(config.layout || 'masonry').toLowerCase()
      const layout = layoutRaw === 'wechat' ? 'wechat' : 'masonry'

      // 内容类型大 Tab（v2）
      const typeTabs = (Array.isArray(config.type_tabs) ? config.type_tabs : [])
        .map((t) => {
          const legacyFilter = String((t && t.filter_type) || 'all')
          const filterType = ['all', 'category', 'tag', 'ids'].indexOf(legacyFilter) >= 0
            ? legacyFilter
            : 'all'
          let contentTypes = Array.isArray(t && t.content_types)
            ? t.content_types.map((v) => String(v).trim().toLowerCase())
              .filter((v) => ['note', 'article', 'moment', 'product'].indexOf(v) >= 0)
            : []
          if (!contentTypes.length && String((t && t.filter_type) || '') === 'type') {
            contentTypes = [String((t && (t.content_type || t.contentType)) || 'note').trim().toLowerCase()]
          }
          let categoryIds = Array.isArray(t && t.category_ids)
            ? t.category_ids.map((v) => String(v)).filter((v) => /^\d+$/.test(v))
            : []
          const legacyCategory = String((t && (t.category_id != null ? t.category_id : (t && t.categoryId))) || '')
          if (!categoryIds.length && /^\d+$/.test(legacyCategory)) categoryIds = [legacyCategory]
          const sortRaw = String((t && t.sort) || 'new').toLowerCase()
          const tabLayoutRaw = String((t && t.layout) || '').toLowerCase()
          return {
            label: String((t && (t.label || t.title)) || '').trim(),
            filter_type: filterType,
            content_types: contentTypes,
            category_ids: categoryIds,
            tag: String((t && t.tag) || '').trim(),
            content_ids: Array.isArray(t && t.content_ids)
              ? t.content_ids.map((v) => Number(v)).filter((v) => Number.isFinite(v) && v > 0)
              : [],
            sort: ['new', 'hot', 'oldest'].indexOf(sortRaw) >= 0 ? sortRaw : 'new',
            layout: ['masonry', 'wechat', 'list'].indexOf(tabLayoutRaw) >= 0 ? tabLayoutRaw : '',
          }
        })
        .filter((t) => t.label)
      const showTypeTabs = typeTabs.length > 1
      const galleryBadgeRaw = String(config.gallery_badge || 'plain').toLowerCase()
      const galleryBadge = galleryBadgeRaw === 'xhs' ? 'xhs' : (galleryBadgeRaw === 'none' ? 'none' : 'plain')
      const cardMetricRaw = String(config.card_metric || 'like').toLowerCase()
      const cardMetric = ['like', 'view', 'collect', 'none'].indexOf(cardMetricRaw) >= 0 ? cardMetricRaw : 'like'
      const showAuthor = config.show_author !== false
      const showSourceBadge = config.show_source_badge === true

      // 大 Tab 样式（v2）：字号 / 选中效果 / 选中色
      this._globalLayout = layout
      let tabFontStyle = ''
      let tabActiveEffect = 'bar'
      let activeTypeStyle = ''
      let activeBarStyle = ''
      if (showTypeTabs) {
        const fontRaw = Number(config.tab_font_size)
        const fontPx = Number.isFinite(fontRaw) ? Math.max(12, Math.min(fontRaw, 24)) : 16
        const effectRaw = String(config.tab_active_style || 'bar').toLowerCase()
        tabActiveEffect = ['bar', 'fill', 'ink'].indexOf(effectRaw) >= 0 ? effectRaw : 'bar'
        const activeColor = hex(config.tab_active_color) || resolveThemePrimary()
        const indicatorColor = hex(config.tab_indicator_color)
        tabFontStyle = `font-size:${fontPx * 2}rpx;`
        activeTypeStyle = buildActiveTypeStyle(tabActiveEffect, activeColor)
        activeBarStyle = config.tab_indicator_color === ''
          ? 'display:none;'
          : `background:${indicatorColor || activeColor};`
      }

      // —— 两层导航容器 ——
      const navWrap = []
      if (hex(config.nav_bg)) navWrap.push(`background:${hex(config.nav_bg)};`)
      const navRadius = px(config.nav_radius, 0, 40, 0)
      if (navRadius > 0) navWrap.push(`border-radius:${navRadius * 2}rpx;`)

      // —— 第一行：内容类型页签 ——
      const bar = []
      if (hex(config.tab_bar_bg)) bar.push(`background:${hex(config.tab_bar_bg)};`)
      const divider = hex(config.tab_divider_color)
      bar.push(`border-bottom:1rpx solid ${divider || 'transparent'};`)
      if (config.tab_padding_x !== undefined && config.tab_padding_x !== null) {
        const p = px(config.tab_padding_x, 0, 48, 12)
        bar.push(`padding-left:${p * 2}rpx;`, `padding-right:${p * 2}rpx;`)
      }

      const item = [`gap:${px(config.tab_gap, 0, 48, 18) * 2}rpx;`]
      const tabTextColor = hex(config.tab_text_color)
      if (tabTextColor) item.push(`color:${tabTextColor};`)

      // —— 第二行：平台分类栏 ——
      const catBar = []
      const catBg = hex(config.sub_tab_bg)
      if (catBg) catBar.push(`background:${catBg};`)
      const catRadius = px(config.sub_tab_radius, 0, 999, 999)
      if (catRadius < 999) catBar.push(`border-radius:${catRadius * 2}rpx;`)

      const catItem = [
        `font-size:${px(config.sub_tab_font_size, 10, 20, 12) * 2}rpx;`,
        `margin-right:${px(config.sub_tab_gap, 0, 32, 8) * 2}rpx;`,
        `padding-left:${px(config.sub_tab_padding_x, 4, 32, 14) * 2}rpx;`,
        `padding-right:${px(config.sub_tab_padding_x, 4, 32, 14) * 2}rpx;`,
      ]
      const catRadiusItem = px(config.sub_tab_radius, 0, 999, 999)
      if (catRadiusItem < 999) catItem.push(`border-radius:${catRadiusItem * 2}rpx;`)
      const catText = hex(config.sub_tab_text_color)
      if (catText) catItem.push(`color:${catText};`)

      // 选中态：兼容后台 schema 的 sub_tab_active_color 与历史 sub_tab_active_text
      const catActiveBg = hex(config.sub_tab_active_bg)
      const catActiveText = hex(config.sub_tab_active_color || config.sub_tab_active_text)
      const tabsActiveStyle = (catActiveBg || catActiveText)
        ? `${catActiveText ? `color:${catActiveText};` : ''}${catActiveBg ? `background:${catActiveBg};` : ''}`
        : ''

      // —— 搜索图标色 & 卡片底色 ——
      const searchColor = hex(config.search_icon_color)
      const searchIconStyle = searchColor ? `color:${searchColor};` : ''
      const cardBg = hex(config.card_bg)
      const cardBgStyle = cardBg ? `background:${cardBg};` : ''

      // 合并为 1 次批量 setData，消除连续 10+ 次同步通信开销
      const patch = {
        bgStyle,
        gutterStyle,
        titleStyle,
        metaStyle,
        listStyle: `gap:${itemGap * 2}rpx;`,
        itemCardStyle,
        cardShadowStyle,
        showCategoryTabs,
        layout,
        showTypeTabs,
        typeTabs: showTypeTabs ? typeTabs : [],
        activeType: 0,
        showSearch: showTypeTabs && config.show_search === true,
        galleryBadge,
        textCard: config.text_card === true,
        likeHeart: config.like_heart === true,
        showAuthor,
        showSourceBadge,
        cardMetric,
        titleLines,
        tabFontStyle,
        tabActiveEffect,
        activeTypeStyle,
        activeBarStyle,
        navWrapStyle: navWrap.join(''),
        typeTabsBarStyle: bar.join(''),
        typeTabItemStyle: item.join(''),
        tabsBarStyle: catBar.join(''),
        tabsItemStyle: catItem.join(''),
        tabsActiveStyle,
        searchIconStyle,
        cardBgStyle,
      }
      if (!showTypeTabs && showCategoryTabs && !this.data.categoryTabs.length) {
        patch.categoryTabs = [{ id: '', name: '全部分类' }]
      }
      this._tabCache = new Map()
      this._reqSeq = (this._reqSeq || 0) + 1
      this.setData(patch)

      if (showTypeTabs) {
        // 大 Tab 模式：由类型驱动数据，首tab直接拉服务端
        this._loadByType(0)
      } else if (!showCategoryTabs && !this.data.displayData.length) {
        this._resetAndLoad(true)
      }
    },

    _currentTab() {
      const tabs = this.data.typeTabs || []
      return this.data.showTypeTabs ? (tabs[this.data.activeType] || tabs[0]) : null
    },

    _cacheKey(typeIdx, tabId) {
      const t = typeIdx != null ? typeIdx : (this.data.activeType || 0)
      const c = tabId != null ? String(tabId) : String(this.data.activeTabId || '')
      return `${t}::${c}`
    },

    _readCache(key) {
      if (!this._tabCache) return null
      const hit = this._tabCache.get(key)
      if (!hit) return null
      // 60 秒内直接秒切；过期后回源刷新
      if (Date.now() - hit.ts > 60000) {
        this._tabCache.delete(key)
        return null
      }
      return hit
    },

    _writeCache(key, entry) {
      if (!this._tabCache) this._tabCache = new Map()
      this._tabCache.set(key, {
        displayData: entry.displayData || [],
        page: entry.page || 1,
        hasMore: Boolean(entry.hasMore),
        footerText: entry.footerText || '',
        localPool: entry.localPool || [],
        ts: Date.now(),
      })
      // 最多保留 24 组筛选缓存，避免内存膨胀
      if (this._tabCache.size > 24) {
        const firstKey = this._tabCache.keys().next().value
        if (firstKey !== undefined) this._tabCache.delete(firstKey)
      }
    },

    onTapType(e) {
      const idx = Number(e.currentTarget.dataset.index || 0)
      if (idx === this.data.activeType) return
      this._loadByType(idx)
    },

    _loadByType(idx) {
      const tab = (this.data.typeTabs || [])[idx]
      const nextLayout = (tab && tab.layout) || this._globalLayout || 'masonry'
      const cacheKey = this._cacheKey(idx, '')
      const cached = this._readCache(cacheKey)
      if (cached) {
        // 命中缓存：单次 setData 0ms 秒切，并递增 seq 作废在途旧请求
        this._reqSeq = (this._reqSeq || 0) + 1
        this._localPool = cached.localPool
        this.setData({
          activeType: idx,
          activeTabId: '',
          layout: nextLayout,
          displayData: cached.displayData,
          page: cached.page,
          hasMore: cached.hasMore,
          footerText: cached.footerText,
          loading: false,
          loadingMore: false,
          tabLoading: false,
        })
        return
      }
      // 未命中缓存：保留旧列表叠加轻柔过渡态，绝不清空 displayData 造成白屏塌陷
      this._localPool = []
      const hasExisting = (this.data.displayData || []).length > 0
      this.setData({
        activeType: idx,
        activeTabId: '',
        page: 0,
        hasMore: true,
        footerText: '',
        layout: nextLayout,
        loading: !hasExisting,
        loadingMore: false,
        tabLoading: true,
      })
      this._fetchPage(true, '', { skipPendingSetData: true, cacheKey })
    },

    onTapSearch() {
      executeAction({ type: 'page', path: '/pages/search/search' })
    },

    onToggleCatExpand() {
      this.setData({ catExpanded: !this.data.catExpanded })
    },

    onTapTab(e) {
      const tabId = e.currentTarget.dataset.id == null ? '' : String(e.currentTarget.dataset.id)
      if (tabId === this.data.activeTabId) return
      this._loadByTab(tabId)
    },

    _loadByTab(tabId) {
      const cacheKey = this._cacheKey(this.data.activeType, tabId)
      const cached = this._readCache(cacheKey)
      if (cached) {
        this._reqSeq = (this._reqSeq || 0) + 1
        this._localPool = cached.localPool
        this.setData({
          activeTabId: tabId,
          displayData: cached.displayData,
          page: cached.page,
          hasMore: cached.hasMore,
          footerText: cached.footerText,
          loading: false,
          loadingMore: false,
          tabLoading: false,
        })
        return
      }
      this._localPool = []
      const hasExisting = (this.data.displayData || []).length > 0
      this.setData({
        activeTabId: tabId,
        page: 0,
        hasMore: true,
        footerText: '',
        loading: !hasExisting,
        loadingMore: false,
        tabLoading: true,
      })
      this._fetchPage(true, tabId, { skipPendingSetData: true, cacheKey })
    },

    _fetchPage(reset, tabId, opts) {
      const options = opts || {}
      const cfg = this.data.config || {}
      const pageSize = this._pageSize || calcPageSize(cfg)
      const nextPage = reset ? 1 : (this.data.page || 0) + 1
      const tid = tabId != null ? tabId : this.data.activeTabId
      const cacheKey = options.cacheKey || this._cacheKey(this.data.activeType, tid)
      const seq = (this._reqSeq = (this._reqSeq || 0) + 1)
      const tab = this._currentTab()
      const mode = tab ? (tab.filter_type || 'all') : 'all'
      // 内容形式：内容类走内容接口；勾了 product 则额外合并商品（单独成页签 / 混排都支持）
      const allTypes = (tab && tab.content_types) || []
      const types = allTypes.filter((v) => v !== 'product')
      const wantProduct = allTypes.indexOf('product') >= 0
      const isProductTab = wantProduct && types.length === 0
      // 混排：内容 + 商品同页展示（渲染层早已支持商品卡，仅数据层需合并）
      const isMixedTab = wantProduct && types.length > 0

      if (!options.skipPendingSetData) {
        if (reset) {
          this.setData({ loading: !(this.data.displayData || []).length, footerText: '', tabLoading: true })
        } else {
          this.setData({ loadingMore: true, footerText: '加载中...' })
        }
      }

      if (isProductTab) {
        this._fetchProductPage(reset, nextPage, pageSize, seq, cacheKey)
        return
      }
      if (isMixedTab) {
        this._fetchMixedPage(reset, tab, mode, types, pageSize, seq, cacheKey)
        return
      }

      const params = {
        current: nextPage,
        size: pageSize,
        status: 'published',
        tag: primaryTagQueryParam(cfg) || undefined,
        sort_by: (tab && tab.sort) || 'new',
      }
      // 内容形式：单选 → contentType；多选 → contentTypes（逗号分隔）；空 = 全部形式
      if (types.length === 1) {
        params.contentType = types[0]
      } else if (types.length > 1) {
        params.contentTypes = types.join(',')
      }
      let idsOrder = null
      if (mode === 'category') {
        const cids = ((tab && tab.category_ids) || []).filter((v) => /^\d+$/.test(String(v)))
        if (!cids.length) {
          // 类别未配置/非法：不给脏数据，直接置空
          this._commitPage({ total: 0 }, reset, nextPage, pageSize, [], cacheKey)
          return
        }
        if (cids.length === 1) params.categoryId = Number(cids[0])
        else params.categoryIds = cids.join(',')
      } else if (mode === 'tag') {
        if (!(tab && tab.tag)) {
          this._commitPage({ total: 0 }, reset, nextPage, pageSize, [], cacheKey)
          return
        }
        params.tag = tab.tag
      } else if (mode === 'ids') {
        const ids = ((tab && tab.content_ids) || []).slice(0, 50)
        if (!ids.length) {
          this._commitPage({ total: 0 }, reset, nextPage, pageSize, [], cacheKey)
          return
        }
        idsOrder = ids.map(String)
        params.ids = ids.join(',')
        params.size = Math.max(ids.length, pageSize)
        params.current = 1
      }
      if (tid && /^\d+$/.test(String(tid))) {
        params.categoryId = Number(tid)
      }

      get('/api/v1/mp/contents', params, { auth: false, showError: false })
        .then((data) => {
          if (seq !== this._reqSeq) return
          const records = extractRecords(data)
          let mapped = applyListEnhancements(
            records.map((item, index) => normalizeNoteItem(item, index)).filter((item) => item.navigable),
            cfg,
          )
          if (idsOrder) {
            // 「指定内容」按配置顺序展示（接口按发布时间排序返回）
            const pos = new Map(idsOrder.map((id, i) => [id, i]))
            mapped = mapped
              .filter((item) => pos.has(String(item.id)))
              .sort((a, b) => (pos.get(String(a.id)) || 0) - (pos.get(String(b.id)) || 0))
          }
          this._commitPage(data, reset, nextPage, pageSize, mapped, cacheKey, Boolean(idsOrder && reset))
        })
        .catch(() => {
          if (seq !== this._reqSeq) return
          if (reset || !this._localPool || !this._localPool.length) {
            this._localPool = this._buildLocalPool(this.data.runtimeData, tid)
          }
          this._sliceLocal(reset, nextPage, pageSize, cacheKey)
        })
    },

    _bootstrapFromRuntime(runtimeData) {
      const pageSize = this._pageSize || calcPageSize(this.data.config)
      const cfg = this.data.config || {}
      const mapped = applyListEnhancements(
        (runtimeData || []).slice(0, pageSize).map((item, index) => normalizeNoteItem(item, index)),
        cfg,
      )
      this.setData({
        displayData: decorateCovers(mapped, cfg),
        page: mapped.length ? 1 : 0,
        hasMore: (runtimeData || []).length >= pageSize,
        footerText: (runtimeData || []).length >= pageSize ? '' : (mapped.length ? '没有更多了' : ''),
      })
    },

    _resetAndLoad(useRuntime) {
      const runtime = Array.isArray(this.data.runtimeData) ? this.data.runtimeData : []
      if (useRuntime && runtime.length) {
        this._bootstrapFromRuntime(runtime)
        return
      }
      this.setData({
        displayData: [],
        page: 0,
        hasMore: true,
        footerText: '',
        loading: true,
        loadingMore: false,
      })
      this._fetchPage(true)
    },

    /**
     * 混排页签：内容 + 商品同页展示
     * 两个接口各自独立分页，无法全局精确分页，故各取「合并后够用」的量后按时间戳重排，
     * 结果进本地池按 pageSize 切片。商品只有几十条，误差可接受。
     */
    _fetchMixedPage(reset, tab, mode, contentTypes, pageSize, seq, cacheKey) {
      const cfg = this.data.config || {}
      const sortKey = (tab && tab.sort) || 'new'
      // 各取 3 倍量：合并重排后仍够铺满若干页
      const fetchSize = Math.min(Math.max(pageSize * 3, 20), 90)
      const tasks = []

      // 1) 内容
      const cParams = {
        current: 1,
        size: fetchSize,
        status: 'published',
        tag: primaryTagQueryParam(cfg) || undefined,
        sort_by: sortKey,
      }
      if (contentTypes.length === 1) cParams.contentType = contentTypes[0]
      else if (contentTypes.length > 1) cParams.contentTypes = contentTypes.join(',')
      // 类别：内容支持多选
      const cids = mode === 'category' ? ((tab && tab.category_ids) || []).filter((v) => /^\d+$/.test(String(v))) : []
      if (mode === 'category') {
        if (!cids.length) {
          this._commitPage({ total: 0 }, reset, 1, pageSize, [], cacheKey)
          return
        }
        if (cids.length === 1) cParams.categoryId = Number(cids[0])
        else cParams.categoryIds = cids.join(',')
      } else if (mode === 'tag') {
        if (!(tab && tab.tag)) {
          this._commitPage({ total: 0 }, reset, 1, pageSize, [], cacheKey)
          return
        }
        cParams.tag = tab.tag
      } else if (mode === 'ids') {
        const ids = ((tab && tab.content_ids) || []).slice(0, 50)
        if (!ids.length) {
          this._commitPage({ total: 0 }, reset, 1, pageSize, [], cacheKey)
          return
        }
        cParams.ids = ids.join(',')
      }
      tasks.push(
        get('/api/v1/mp/contents', cParams, { auth: false, showError: false })
          .then((data) => extractRecords(data)
            .map((item, i) => normalizeNoteItem(item, i))
            .filter((item) => item.navigable))
          // 内容接口失败不阻塞混排（商品仍可展示）
          .catch(() => []),
      )

      // 2) 商品：接口只支持单类别 categoryId，多类别时取首个（运营已知口径）
      const pParams = { current: 1, size: fetchSize, status: 'on_sale' }
      if (mode === 'category' && cids.length) pParams.categoryId = Number(cids[0])
      if (mode === 'ids' && tab && (tab.content_ids || []).length) {
        // 指定内容模式下商品无对应语义，不参与混排
      } else {
        const pSort = sortKey === 'hot' ? 'sales_desc' : (sortKey === 'oldest' ? 'created_desc' : 'created_desc')
        pParams.sort = pSort
        tasks.push(
          get('/api/v1/mp/products', pParams, { auth: false, showError: false })
            .then((data) => extractRecords(data)
              .map((item) => normalizeProductItem(item))
              .filter((item) => item.navigable))
            .catch(() => []),
        )
      }

      Promise.all(tasks).then((lists) => {
        if (seq !== this._reqSeq) return
        const merged = mergeByTimestamp(lists, sortKey)
        this._localPool = merged
        this._sliceLocal(reset, reset ? 1 : (this.data.page || 0) + 1, pageSize, cacheKey)
      })
    },

    _fetchProductPage(reset, nextPage, pageSize, seq, cacheKey) {
      get('/api/v1/mp/products', {
        current: nextPage,
        size: pageSize,
        status: 'on_sale',
      }, { auth: false, showError: false })
        .then((data) => {
          if (seq !== this._reqSeq) return
          const records = extractRecords(data)
          const mapped = records.map((item) => normalizeProductItem(item)).filter((item) => item.navigable)
          this._commitPage(data, reset, nextPage, pageSize, mapped, cacheKey)
        })
        .catch(() => {
          if (seq !== this._reqSeq) return
          this.setData({
            displayData: reset ? [] : this.data.displayData,
            loading: false,
            loadingMore: false,
            tabLoading: false,
            footerText: reset ? '' : '加载失败',
          })
        })
    },

    _commitPage(data, reset, nextPage, pageSize, mapped, cacheKey, forceNoMore) {
      const cfg = this.data.config || {}
      const incoming = decorateCovers(mapped, cfg)
      const merged = reset ? incoming : decorateCovers((this.data.displayData || []).concat(incoming), cfg)
      const hasMore = forceNoMore ? false : resolveHasMore(data, nextPage, pageSize, mapped.length)
      const footerText = hasMore ? '' : (merged.length ? '没有更多了' : '')
      if (cacheKey) {
        this._writeCache(cacheKey, {
          displayData: merged,
          page: nextPage,
          hasMore,
          footerText,
          localPool: this._localPool || [],
        })
      }
      this.setData({
        displayData: merged,
        page: nextPage,
        hasMore,
        loading: false,
        loadingMore: false,
        tabLoading: false,
        footerText,
      })
    },

    _buildLocalPool(runtimeData, tabKey) {
      const all = (runtimeData || []).map((item, index) => normalizeNoteItem(item, index))
      if (!tabKey) return all
      const tab = (this.data.categoryTabs || []).find((t) => String(t.id) === String(tabKey))
      return all.filter((item) => {
        if (tab && tab.id && item.categoryId && String(item.categoryId) === String(tab.id)) return true
        const name = (tab && tab.name) || String(tabKey)
        return `${item.categoryName || ''} ${item.title || ''}`.indexOf(name) >= 0
      })
    },

    _sliceLocal(reset, nextPage, pageSize, cacheKey) {
      const cfg = this.data.config || {}
      const pool = this._localPool || []
      const start = (nextPage - 1) * pageSize
      const slice = pool.slice(start, start + pageSize)
      const merged = decorateCovers(
        reset ? slice : (this.data.displayData || []).concat(slice),
        cfg,
      )
      const hasMore = start + pageSize < pool.length
      const footerText = hasMore ? '' : (merged.length ? '没有更多了' : '')
      if (cacheKey) {
        this._writeCache(cacheKey, {
          displayData: merged,
          page: nextPage,
          hasMore,
          footerText,
          localPool: pool,
        })
      }
      this.setData({
        displayData: merged,
        page: nextPage,
        hasMore,
        loading: false,
        loadingMore: false,
        tabLoading: false,
        footerText,
      })
    },

    /**
     * 封面加载失败 → 该条按「无封面」重绘。
     *
     * 🔴 2026-10-11 补：此前**完全没有失败处理**。<image> 加载失败时不留痕，
     *    但外层 `.dsl-note-feed__art` 仍保留 `padding-top:125%`（封面比例盒），
     *    真机上就是「卡片顶部一大块空白」——商品卡首图尤其明显（图裂了/地址 403/被裁）。
     *    这里清掉该条的 cover_url（+ 比例标记）→ wxml 自动走 `__art--empty`
     *    （200rpx 灰底 + 📷 占位），既不巨大空白、也不影响其它卡片。
     *
     * ⚠️ 只改这一条的显示数据，**不动** DSL、不动分页与后续加载。
     * ⚠️ 不做「重试」：失败的地址重试大概率还是失败，徒增流量。
     */
    onCoverError(e) {
      const idx = Number(((e && e.currentTarget && e.currentTarget.dataset) || {}).index)
      if (!Number.isInteger(idx) || idx < 0) return
      const list = this.data.displayData || []
      const item = list[idx]
      if (!item || (!item.cover_url && !item.cover)) return
      this.setData({
        [`displayData[${idx}].cover`]: '',
        [`displayData[${idx}].cover_url`]: '',
        [`displayData[${idx}].cover_ratio`]: 0,
        [`displayData[${idx}].cover_ratio_known`]: false,
      })
    },

    onTapNote(e) {
      const id = e.currentTarget.dataset.id
      const isProduct = e.currentTarget.dataset.product === true || e.currentTarget.dataset.product === 'true'
      if (!isValidContentId(id)) {
        wx.showToast({ title: '内容暂不可用', icon: 'none' })
        return
      }
      executeAction({
        type: 'page',
        path: isProduct
          ? '/pkg-content/product-detail/product-detail?id=' + id
          : '/pkg-content/content-detail/content-detail?id=' + id,
      })
    },
  },
})
