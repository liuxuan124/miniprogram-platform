// utils/theme.js — 将后台主题写入 page CSS 变量，让 var(--brand) 等全局生效
const { USE_LOCAL_SOURCE, WARM_THEME_CONFIG } = require('../data/warm-source')
// 🔴 2026-10-07 统一主题核心（与 admin/src/utils/theme.ts 同一套规则）
const themeCore = require('./theme-core')
const DEFAULT_PRIMARY = '#C2410C'

function resolveTheme(theme) {
  if (USE_LOCAL_SOURCE) return WARM_THEME_CONFIG
  return theme || WARM_THEME_CONFIG
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n))
}

function hexToRgb(hex) {
  const raw = String(hex || '').replace('#', '').trim()
  if (raw.length === 3) {
    const r = parseInt(raw[0] + raw[0], 16)
    const g = parseInt(raw[1] + raw[1], 16)
    const b = parseInt(raw[2] + raw[2], 16)
    return { r, g, b }
  }
  if (raw.length !== 6) return { r: 194, g: 65, b: 12 }
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16),
  }
}

function rgbToHex(r, g, b) {
  const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

function mix(hex, target, ratio) {
  const a = hexToRgb(hex)
  const b = hexToRgb(target)
  const t = clamp(ratio, 0, 1)
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t,
  )
}

/**
 * 生成页面 CSS 变量。
 *
 * 🔴 2026-10-07 改造说明（务必读）：
 * 下面**前 10 个变量保持逐字不变**（仍用本文件的 `mix()` 算法，不是
 * theme-core 的 `shade()`）—— 因为这两个函数的插值口径不同
 * （mix 是与指定色线性插值，shade 是与黑/白按比例靠拢），
 * 换算结果不同。改掉会让**所有旧页面视觉变化**，违反需求十三
 * 「旧配置外观不变」。
 *
 * 改造只在**末尾追加** 9 个新变量（表面/文字/边框/圆角/行高/密度）——
 * 这三类能力原来在真机上完全没有，组件里大量硬编码。
 * 新变量的取值走 theme-core.resolveTheme()，与 admin 端同一套规则。
 */
function buildThemeCssVars(theme) {
  const t = theme || {}
  const primary = t.primaryColor || t.tabBarActiveColor || DEFAULT_PRIMARY
  const secondary = t.secondaryColor || primary
  const pageBg = t.pageBackgroundColor || t.pageBgColor || '#FDF6EC'
  const brandDark = mix(primary, '#000000', 0.22)
  const brandSoft = mix(primary, '#ffffff', 0.88)
  const brandMuted = mix(primary, '#7c879d', 0.45)
  // ── 原有 10 个，逐字保留 ──
  const legacy = [
    `--brand:${primary}`,
    `--brand-dark:${brandDark}`,
    `--brand-deep:${secondary}`,
    `--brand-soft:${brandSoft}`,
    `--brand-muted:${brandMuted}`,
    `--brand-50:${brandSoft}`,
    `--brand-100:${mix(primary, '#ffffff', 0.78)}`,
    `--accent:${secondary}`,
    `--bg:${pageBg}`,
    `--page-bg:${pageBg}`,
  ]
  // ── 新增 9 个（走统一解析，与 admin 端一致）──
  const extras = buildExtraThemeVars(t)
  return legacy.concat(extras).join(';')
}

/**
 * 追加的设计 token。
 *
 * 走 theme-core.resolveTheme 而非就地取值 —— 这样页面独立覆盖、
 * 脏值回落、显式 0 区分都自动与 admin 端一致。
 */
function buildExtraThemeVars(theme) {
  try {
    const r = themeCore.resolveTheme(theme)
    const th = r.theme
    const d = th.design || themeCore.DEFAULT_THEME.design
    return [
      `--surface:${th.surfaceColor}`,
      `--text-color:${th.textColor}`,
      `--text-secondary:${th.textSecondaryColor}`,
      `--border-color:${th.borderColor}`,
      `--radius-base:${d.radiusBase}px`,
      `--radius-sm:${radiusPx(d, 0.5)}`,
      `--radius-md:${radiusPx(d, 1)}`,
      `--radius-lg:${radiusPx(d, 1.6)}`,
      `--line-height:${d.lineHeight}`,
      `--density:${d.density}`,
    ].filter(Boolean)
  } catch (e) {
    // 解析失败不能拖垮整页主题 → 返回空数组，页面继续用 legacy 变量
    return []
  }
}

function radiusPx(design, k) {
  const base = design.radiusBase || 12
  const factor = design.radiusScale === 'sm' ? 0.6
    : design.radiusScale === 'md' ? 0.85
    : design.radiusScale === 'lg' ? 1 : 1.2
  return Math.round(base * factor * k) + 'px'
}

function getAppThemeConfig() {
  if (USE_LOCAL_SOURCE) return WARM_THEME_CONFIG
  try {
    const app = getApp()
    const t = app && app.globalData && app.globalData.miniappThemeConfig
    if (t && typeof t === 'object') return t
  } catch (e) {
    // ignore
  }
  return WARM_THEME_CONFIG
}

function getPrimaryColor() {
  const t = getAppThemeConfig()
  return t.primaryColor || t.tabBarActiveColor || DEFAULT_PRIMARY
}

/** 装修页背景优先；页面未配置时才回退站点主题背景。 */
function resolvePageBackgroundColor(page, theme) {
  const configured = page && typeof page === 'object'
    ? String(page.background_color || page.backgroundColor || '').trim()
    : ''
  if (configured) return configured
  const t = resolveTheme(theme || getAppThemeConfig())
  return t.pageBackgroundColor || t.pageBgColor || '#FDF6EC'
}

function isColorLike(value) {
  if (typeof value !== 'string') return false
  const v = value.trim()
  if (!v) return false
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v) || /^rgba?\(/i.test(v)
}

/**
 * 复合背景归一化（装修器 v2 数据契约，任何脏数据都落合法结果、不抛错）：
 * - page.background 合法 → 原样（solid / gradient）
 * - 仅有旧字段 background_color → 自动映射为 { type:'solid' }
 * - 都没有 → 回退站点主题背景色
 */
function normalizePageBackground(page, theme) {
  const bg = page && typeof page === 'object' ? page.background : null
  // 🔴 image 分支（2026-10-06）：与后台 normalizePageBackground 同规则。
  // 没有这一段时 bg.type==='image' 会掉到末尾 → 回落站点主题色，
  // 后台明明选了背景图、真机却是纯色，且没有任何报错提示。
  if (bg && bg.type === 'image') {
    const url = String((bg.image && bg.image.url) || '').trim()
    if (url) {
      const mode = bg.image.mode
      return {
        type: 'image',
        image: {
          url,
          mode: mode === 'tile-top' || mode === 'center' ? mode : 'cover',
          fixed: !(bg.image && bg.image.fixed === false),
        },
      }
    }
    return { type: 'solid', color: resolvePageBackgroundColor(page, theme) }
  }
  if (bg && (bg.type === 'solid' || bg.type === 'gradient')) {
    if (bg.type === 'solid' && isColorLike(bg.color)) {
      return { type: 'solid', color: String(bg.color).trim() }
    }
    const raw = bg.gradient
    const stops = raw && Array.isArray(raw.stops)
      ? raw.stops
          .filter((s) => s && isColorLike(s.color))
          .map((s) => ({ color: String(s.color).trim(), offset: clamp(Number(s.offset) || 0, 0, 100) }))
      : []
    if (stops.length >= 2) {
      stops.sort((a, b) => a.offset - b.offset)
      stops[0].offset = 0
      stops[stops.length - 1].offset = 100
      return {
        type: 'gradient',
        gradient: { angle: clamp(Number(raw.angle) || 180, 0, 360), stops },
      }
    }
    if (stops.length === 1) return { type: 'solid', color: stops[0].color }
  }
  // 兼容旧数据：background_color 自动映射为 solid
  const legacy = page && typeof page === 'object'
    ? String(page.background_color || page.backgroundColor || '').trim()
    : ''
  if (isColorLike(legacy)) return { type: 'solid', color: legacy }
  return { type: 'solid', color: resolvePageBackgroundColor(page, theme) }
}

/** 背景 → CSS background 值；solid 返回纯色，gradient 返回 linear-gradient，image 返回 url(...) */
function backgroundToCss(bg) {
  // 🔴 image 分支（2026-10-06 新增）：与后台 admin/src/utils/page-background.ts 同规则。
  // 不加这一段的话 bg.type==='image' 会掉到末尾返回 bg.color（undefined），
  // 页面背景变成空白 —— 典型的「后台配了、真机没生效」。
  if (bg && bg.type === 'image' && bg.image && bg.image.url) {
    const url = bg.image.url
    const fixed = bg.image.fixed === false ? 'scroll' : 'fixed'
    if (bg.image.mode === 'tile-top') return `url(${url}) center top / auto repeat-x`
    if (bg.image.mode === 'center') return `url(${url}) center / auto no-repeat ${fixed}`
    return `url(${url}) center / cover no-repeat ${fixed}`
  }
  if (bg && bg.type === 'gradient' && bg.gradient && Array.isArray(bg.gradient.stops) && bg.gradient.stops.length >= 2) {
    const stops = bg.gradient.stops
      .slice()
      .sort((a, b) => a.offset - b.offset)
      .map((s) => `${s.color} ${s.offset}%`)
      .join(', ')
    return `linear-gradient(${bg.gradient.angle}deg, ${stops})`
  }
  return (bg && bg.color) || '#FDF6EC'
}

/** 渐变起点/终点色：iOS 橡皮筋 backgroundColorTop/Bottom、遮罩 auto 取色 */
function backgroundEndpointColors(bg) {
  if (bg && bg.type === 'gradient' && bg.gradient && Array.isArray(bg.gradient.stops) && bg.gradient.stops.length >= 2) {
    const stops = bg.gradient.stops.slice().sort((a, b) => a.offset - b.offset)
    return { top: stops[0].color, bottom: stops[stops.length - 1].color }
  }
  // 🔴 背景图页没有「端点色」概念，橡皮筋与遮罩需要一个可读色。
  // 用中性浅灰兜底（不透明），别给空串 —— 空串会让 iOS 橡皮筋露出下层内容。
  if (bg && bg.type === 'image') return { top: '#f2f3f5', bottom: '#f2f3f5' }
  const color = (bg && bg.color) || '#FDF6EC'
  return { top: color, bottom: color }
}

/**
 * 装修页背景一键解析：
 * {
 *   color:        纯色（渐变/图页取终点色，供导航栏/page-meta 使用）
 *   gradientCss:  background 值（渐变 / 背景图）；纯色页为 ''
 *   topColor / bottomColor: 端点色（橡皮筋对齐、遮罩 auto）
 * }
 */
function resolvePageBackground(page, theme) {
  const bg = normalizePageBackground(page, theme)
  const endpoints = backgroundEndpointColors(bg)
  return {
    type: bg.type,
    color: endpoints.bottom,
    topColor: endpoints.top,
    bottomColor: endpoints.bottom,
    // 🔴 image 也要输出（2026-10-06）：页面容器只认 gradientCss 这一个通道，
    // 只在 gradient 时给值 = 背景图永远进不到真机。
    gradientCss: (bg.type === 'gradient' || bg.type === 'image') ? backgroundToCss(bg) : '',
  }
}

/** 微信导航栏文字色只接受黑/白，根据背景亮度选取可读颜色。 */
function getNavigationFrontColor(backgroundColor) {
  const rgb = hexToRgb(backgroundColor)
  const luminance = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000
  return luminance >= 150 ? '#000000' : '#ffffff'
}

function getThemePageStyle(theme) {
  return buildThemeCssVars(resolveTheme(theme || getAppThemeConfig()))
}

function applyThemeCssVars(theme, pageInstance) {
  const resolved = resolveTheme(theme)
  const style = buildThemeCssVars(resolved)
  try {
    const app = getApp()
    if (app && app.globalData) {
      app.globalData.themePageStyle = style
      app.globalData.miniappThemeConfig = USE_LOCAL_SOURCE
        ? WARM_THEME_CONFIG
        : (theme || app.globalData.miniappThemeConfig)
    }
  } catch (e) {
    // ignore
  }
  try {
    if (pageInstance && typeof pageInstance.setData === 'function') {
      pageInstance.setData({ themePageStyle: style })
    }
  } catch (e) {
    // ignore
  }
  try {
    if (typeof wx !== 'undefined' && typeof wx.setPageStyle === 'function') {
      wx.setPageStyle({ style })
    }
  } catch (e) {
    // 旧基础库无此 API，忽略
  }
  return style
}

/** 包装 Page，使每个页面 onShow 时重新注入主题变量 */
function installPageThemeHook() {
  if (typeof Page !== 'function') return
  if (Page.__themeHookInstalled) return
  const originPage = Page
  // eslint-disable-next-line no-global-assign
  Page = function (config) {
    const cfg = config || {}
    cfg.data = Object.assign({ themePageStyle: '' }, cfg.data || {})
    const originOnShow = cfg.onShow
    const originOnLoad = cfg.onLoad
    cfg.onLoad = function (query) {
      try {
        const app = getApp()
        applyThemeCssVars(app && app.globalData && app.globalData.miniappThemeConfig, this)
      } catch (e) {}
      if (typeof originOnLoad === 'function') originOnLoad.call(this, query)
    }
    cfg.onShow = function (options) {
      try {
        const app = getApp()
        applyThemeCssVars(app && app.globalData && app.globalData.miniappThemeConfig, this)
      } catch (e) {}
      if (typeof originOnShow === 'function') originOnShow.call(this, options)
    }
    return originPage(cfg)
  }
  Page.__themeHookInstalled = true
}

module.exports = {
  DEFAULT_PRIMARY,
  buildThemeCssVars,
  applyThemeCssVars,
  installPageThemeHook,
  getAppThemeConfig,
  getPrimaryColor,
  resolvePageBackgroundColor,
  normalizePageBackground,
  backgroundToCss,
  backgroundEndpointColors,
  resolvePageBackground,
  getNavigationFrontColor,
  getThemePageStyle,
  resolveTheme,
}
