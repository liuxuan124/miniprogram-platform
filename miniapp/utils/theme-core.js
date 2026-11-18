// utils/theme-core.js — 统一主题解析（与 admin/src/utils/theme.ts 同一套规则）
// ============================================================================
//
// 2026-10-07「小程序基础方案 → 页面搭建 → 检查发布」流程升级 —— 需求七：
//   「后台编辑器、H5 预览和小程序端的解析规则必须一致」
//
// ## 为什么单独一个文件而不是直接改 theme.js
//
// theme.js 里有两处**迁移期短路**必须保留，不能动：
//   1. `USE_LOCAL_SOURCE` 开关：开启时直接返回本地 WARM_THEME_CONFIG，
//      整段服务端主题解析被跳过（这是本地开发用的后门）
//   2. `buildThemeCssVars()` 生成的 11 个旧变量名被 49 个组件依赖
//      （--brand / --brand-dark / --bg / --page-bg …）
//
// 所以本文件提供**纯函数**（无 getApp 依赖、可单测），
// theme.js 调它来算，但保留原有出口与变量名。改动面最小、行为不回退。
//
// ## 与 admin 端的一致性保证
//
// 判空、颜色校验、优先级、来源标记的规则与 theme.ts 逐条对应，
// 两处都改了主题色预览与真机会一致。⚠️ 改一侧必须同步另一侧。
//
// ============================================================================

/** 兜底主色：与 theme.js:3 的 DEFAULT_PRIMARY、admin theme.ts 的 DEFAULT_THEME 一致 */
var DEFAULT_PRIMARY = '#C2410C'

var DEFAULT_THEME = {
  primaryColor: '#C2410C',
  secondaryColor: '#EA580C',
  pageBgColor: '#FDF6EC',
  surfaceColor: '#FFFFFF',
  textColor: '#2A1F17',
  textSecondaryColor: '#7A6A5C',
  borderColor: '#E8DFD3',
  tabBarActiveColor: '#C2410C',
  design: {
    radiusBase: 12,
    radiusScale: 'lg',
    fontScale: 'normal',
    lineHeight: 1.65,
    spacingScale: 'relaxed',
    iconStyle: 'line',
    density: 'relaxed'
  }
}

/**
 * 判空：只有 null/undefined/空串/纯空白才算「没配」。
 * 🔴 不能用 `||`：`'#000000'` 和 0 是合法值，会被误判成「没配」。
 *    对应需求八「区分默认/继承和显式0」。
 */
function isBlank(v) {
  if (v === null || v === undefined) return true
  return typeof v === 'string' && v.trim() === ''
}

/** 颜色合法性：与 admin theme.ts isValidColor 同规则 */
function isValidColor(v) {
  if (typeof v !== 'string') return false
  var s = v.trim()
  if (!s) return false
  return (
    /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s) ||
    /^rgba?\(\s*[\d.\s,%]+\)$/i.test(s)
  )
}

/** 取第一个合法颜色：脏数据不撑坏渲染（真机上一条非法色可能整页白屏） */
function pickColor() {
  for (var i = 0; i < arguments.length; i++) {
    var c = arguments[i]
    if (!isBlank(c) && isValidColor(c)) return String(c).trim()
  }
  return undefined
}

var COLOR_KEYS = [
  'primaryColor', 'secondaryColor', 'pageBgColor', 'surfaceColor',
  'textColor', 'textSecondaryColor', 'borderColor', 'tabBarActiveColor'
]
var DESIGN_KEYS = ['radiusBase', 'radiusScale', 'fontScale', 'lineHeight', 'spacingScale', 'iconStyle', 'density']

/**
 * 解析最终生效主题。
 *
 * 优先级（唯一口径，与 admin 端一致）：
 *   页面独立覆盖 → 全局主题 → 内置兜底
 *
 * @param {object} [global] 全局主题（miniappThemeConfig）
 * @param {object} [override] 页面独立覆盖
 * @returns {{theme: object, sources: object, hasOverride: boolean, overriddenKeys: string[]}}
 */
function resolveTheme(global, override) {
  var g = global && typeof global === 'object' ? global : {}
  var o = override && typeof override === 'object' ? override : {}
  var out = {}
  var sources = {}
  var overriddenKeys = []

  for (var i = 0; i < COLOR_KEYS.length; i++) {
    var key = COLOR_KEYS[i]
    var ov = pickColor(o[key])
    var gl = pickColor(g[key])
    var df = pickColor(DEFAULT_THEME[key])
    if (ov) {
      out[key] = ov
      sources[key] = 'override'
      overriddenKeys.push(key)
    } else if (gl) {
      out[key] = gl
      sources[key] = 'global'
    } else {
      out[key] = df
      sources[key] = 'default'
    }
  }

  // 导航栏色（对象，单独处理）
  var navOv = (o.navBarColor && (isValidColor(o.navBarColor.frontColor) || isValidColor(o.navBarColor.backgroundColor)))
    ? o.navBarColor : null
  var navGl = (g.navBarColor && typeof g.navBarColor === 'object') ? g.navBarColor : null
  var navFront = pickColor(navOv && navOv.frontColor, navGl && navGl.frontColor) || '#000000'
  var navBg = pickColor(navOv && navOv.backgroundColor, navGl && navGl.backgroundColor) || out.pageBgColor
  sources.navBarColor = navOv ? 'override' : (navGl ? 'global' : 'default')
  if (navOv) overriddenKeys.push('navBarColor')

  // 设计 token
  var oDesign = (o.design && typeof o.design === 'object') ? o.design : {}
  var gDesign = (g.design && typeof g.design === 'object') ? g.design : {}
  var design = {}
  for (var j = 0; j < DESIGN_KEYS.length; j++) {
    var dk = DESIGN_KEYS[j]
    if (!isBlank(oDesign[dk])) {
      design[dk] = oDesign[dk]
      sources['design.' + dk] = 'override'
      overriddenKeys.push('design.' + dk)
    } else if (!isBlank(gDesign[dk])) {
      design[dk] = gDesign[dk]
      sources['design.' + dk] = 'global'
    } else {
      design[dk] = DEFAULT_THEME.design[dk]
      sources['design.' + dk] = 'default'
    }
  }

  out.navBarColor = { frontColor: navFront, backgroundColor: navBg }
  out.design = design
  return { theme: out, sources: sources, hasOverride: overriddenKeys.length > 0, overriddenKeys: overriddenKeys }
}

/** 「恢复跟随全局」：只清指定键，不整对象清空（用户可能只想恢复主色） */
function clearOverride(override, keys) {
  var o = (override && typeof override === 'object') ? Object.assign({}, override) : {}
  if (!keys || !keys.length) return {}
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i]
    if (k.indexOf('design.') === 0) {
      var dk = k.slice(7)
      if (o.design) {
        var next = Object.assign({}, o.design)
        delete next[dk]
        o.design = next
      }
    } else {
      delete o[k]
    }
  }
  return o
}

function normalizeHex(hex) {
  var s = String(hex || '').trim()
  var m = s.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
  if (!m) return null
  var h = m[1]
  if (h.length === 3) {
    return ('#' + h[0] + h[0] + h[1] + h[1] + h[2] + h[2]).toLowerCase()
  }
  return ('#' + h).toLowerCase()
}

/** 调亮/调暗。amount 正数向白靠、负数向黑靠 */
function shade(color, amount) {
  var h = normalizeHex(color)
  if (!h) return color
  var n = parseInt(h.slice(1), 16)
  var t = amount < 0 ? 0 : 255
  var p = Math.abs(amount)
  var r = (n >> 16) & 0xff
  var g = (n >> 8) & 0xff
  var b = n & 0xff
  var mix = function (c) { return Math.round((t - c) * p + c) }
  return '#' + [mix(r), mix(g), mix(b)].map(function (v) { return v.toString(16).padStart(2, '0') }).join('')
}

/**
 * 圆角刻度 → px 串。
 *
 * 🔴 必须与 admin/src/utils/theme.ts 的同名函数**逐字同规则**：
 *    scale 为 null/undefined 时回落到 DEFAULT_THEME 的 radiusScale（=lg，factor=1），
 *    不是走 else 分支的 1.2。差这一点，两端在"没配圆角"时圆角会差 20%，
 *    而两端外观不一致是这类工具最典型的静默 bug。
 */
function radiusByScale(scale, k) {
  var base = DEFAULT_THEME.design.radiusBase == null ? 12 : DEFAULT_THEME.design.radiusBase
  var s = scale == null ? (DEFAULT_THEME.design.radiusScale || 'lg') : scale
  var factor = s === 'sm' ? 0.6 : s === 'md' ? 0.85 : s === 'lg' ? 1 : 1.2
  return Math.round(base * factor * k) + 'px'
}

/**
 * 生成 CSS 变量串。
 *
 * ⚠️ **空值不输出该变量**：写 `--x: ;` 会让 var(--x) 解析成透明/无效，
 *    把「留空=用默认」变成「强制透明」。
 * ⚠️ **保留 11 个旧变量名**（--brand/--bg/--page-bg…）—— 49 个组件依赖它们，
 *    新增的表面/文字/边框/圆角是补齐原来完全缺失的能力。
 */
function mapBrandVars(theme) {
  var primary = theme.primaryColor
  var pageBg = theme.pageBgColor
  var d = theme.design || DEFAULT_THEME.design
  return [
    '--brand:' + primary,
    '--brand-dark:' + shade(primary, -0.18),
    '--brand-deep:' + shade(primary, -0.3),
    '--brand-soft:' + shade(primary, 0.9),
    '--brand-muted:' + shade(primary, 0.74),
    '--brand-50:' + shade(primary, 0.94),
    '--brand-100:' + shade(primary, 0.78),
    '--accent:' + theme.secondaryColor,
    '--bg:' + pageBg,
    '--page-bg:' + pageBg,
    // 新增：原来完全没有，组件里大量硬编码这三个
    '--surface:' + theme.surfaceColor,
    '--text-color:' + theme.textColor,
    '--text-secondary:' + theme.textSecondaryColor,
    '--border-color:' + theme.borderColor,
    '--radius-base:' + d.radiusBase + 'px',
    '--radius-sm:' + radiusByScale(d.radiusScale, 0.5),
    '--radius-md:' + radiusByScale(d.radiusScale, 1),
    '--radius-lg:' + radiusByScale(d.radiusScale, 1.6),
    '--line-height:' + d.lineHeight,
    '--density:' + d.density
  ].join(';')
}

/** 对比度（WCAG）。后台 theme.ts 的同名函数同规则。 */
function contrastRatio(fg, bg) {
  var lum = function (color) {
    var h = normalizeHex(color)
    if (!h) return 0
    var n = parseInt(h.slice(1), 16)
    var ch = [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff].map(function (v) {
      var s = v / 255
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
  }
  var a = lum(fg)
  var b = lum(bg)
  var hi = a > b ? a : b
  var lo = a > b ? b : a
  return (hi + 0.05) / (lo + 0.05)
}

module.exports = {
  DEFAULT_PRIMARY: DEFAULT_PRIMARY,
  DEFAULT_THEME: DEFAULT_THEME,
  isBlank: isBlank,
  isValidColor: isValidColor,
  pickColor: pickColor,
  resolveTheme: resolveTheme,
  clearOverride: clearOverride,
  shade: shade,
  mapBrandVars: mapBrandVars,
  contrastRatio: contrastRatio
}
