/**
 * 统一主题解析（单一真相源）
 * ============================================================================
 *
 * 2026-10-07「小程序基础方案 → 页面搭建 → 检查发布」流程升级 —— 需求七：
 *   「后台编辑器、H5 预览和小程序端的解析规则必须一致」
 *   「使用统一主题变量和设计规则，避免各页面硬编码颜色」
 *
 * ## 为什么需要这个文件
 *
 * 改造前实测：**20 个文件各自解析主题**，兜底色三处不一致：
 *
 * | 位置 | 兜底色 | 问题 |
 * |--|--|--|
 * | `miniapp/utils/theme.js:3` | `#C2410C` | 规范值 |
 * | `miniapp/components/dsl-note-feed:233` | `#ec2f55` | 组件内直接写死 |
 * | `miniapp/components/dsl-article-feed:157` | `#002FA7` | 又一个值 |
 * | `admin/src/views/mini/appearance-hub.vue:358` | `#C2410C` | 与规范值一致但各自实现 |
 * | `admin/src/views/mini/brand.vue:317` | `#C2410C` | 同上 |
 *
 * 结果：改了品牌主色，A 处变 B 处不变，运营完全无法预期效果。
 *
 * ## 解析优先级（唯一口径，三端共用）
 *
 * ```
 * 页面独立覆盖（themeOverride）
 *   → 全局主题（miniappThemeConfig）
 *     → 内置兜底（DEFAULT_THEME）
 * ```
 *
 * ⚠️ **「留空」与「显式 0」的区分**（需求八）：
 * 空串= 跟随上层；`#000000` 这样的显式值 = 就要黑色。
 * 所以判空用 `isBlank()`（只认 null/undefined/空串/纯空白），
 * 绝不能用 `||`（那会把 `'#000000'` 这种合法值也吃掉）。
 *
 * @author 2026-10-07
 */

/* ============================================================================
 * 类型
 * ========================================================================== */

export type ThemeColor = string

export interface ThemeDesign {
  /** 圆角基准 px */
  radiusBase?: number | null
  /** 圆角刻度 sm/md/lg/xl */
  radiusScale?: string | null
  /** 字号刻度 compact/normal/relaxed */
  fontScale?: string | null
  /** 全局行高 */
  lineHeight?: number | null
  /** 间距刻度 */
  spacingScale?: string | null
  /** 图标风格 line/filled/round */
  iconStyle?: string | null
  /** 内容密度 compact/normal/relaxed */
  density?: string | null
}

export interface ThemeConfig {
  primaryColor?: string | null
  secondaryColor?: string | null
  pageBgColor?: string | null
  surfaceColor?: string | null
  textColor?: string | null
  textSecondaryColor?: string | null
  borderColor?: string | null
  tabBarActiveColor?: string | null
  navBarColor?: { frontColor?: string; backgroundColor?: string } | null
  /** 设计 token（需求七要求：圆角/字号/密度三端一致） */
  design?: ThemeDesign | null
  [key: string]: unknown
}

/** 解析结果：每个字段都带来源，供 UI 表达「继承」而非「未设置」 */
export interface ResolvedTheme {
  primaryColor: string
  secondaryColor: string
  pageBgColor: string
  surfaceColor: string
  textColor: string
  textSecondaryColor: string
  borderColor: string
  tabBarActiveColor: string
  navBarColor: { frontColor: string; backgroundColor: string }
  design: Required<Pick<ThemeDesign,
    'radiusBase' | 'radiusScale' | 'fontScale' | 'lineHeight' | 'spacingScale' | 'iconStyle' | 'density'>>
  /** 每个字段的来源，供面板显示「跟随全局 / 已覆盖」 */
  sources: Record<string, 'override' | 'global' | 'default'>
  /** 是否存在页面级覆盖 */
  hasOverride: boolean
  /** 存在覆盖的字段名列表（需求七：明确标记哪些项已覆盖） */
  overriddenKeys: string[]
}

/* ============================================================================
 * 兜底（唯一一处。小程序端 theme.js 的 DEFAULT_PRIMARY 与此保持一致）
 * ========================================================================== */

export const DEFAULT_THEME: Required<Omit<ThemeConfig, 'design' | 'navBarColor'>> & {
  design: Required<ThemeDesign>
} = {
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
    density: 'relaxed',
  },
}

/**
 * 品牌兜底色（类型收窄视图），供「全局主题缺失」时作为面板 / 预览的兜底传参。
 *
 * 🔴 为什么需要这个别名：
 *    `DEFAULT_THEME` 的类型是映射类型 `Required<Omit<ThemeConfig, 'design' | 'navBarColor'>>`，
 *    而 `ThemeConfig` 带字符串索引签名（`[key: string]: unknown`）——
 *    映射类型遇到索引签名时，TS 会把所有属性归到索引签名上，
 *    于是 `DEFAULT_THEME.primaryColor` 被推断成 `unknown`，
 *    直接当 prop 传出去就是 TS2322。
 *
 * ⚠️ 这里**不新增第二份颜色常量**：值仍然来自 `DEFAULT_THEME`，
 *    只是做一次显式收窄。改色只需改上面那一处。
 * ⚠️ 也不要图省事去用 `@/types/miniapp` 里那个同名的 `DEFAULT_THEME`
 *    （克莱因蓝 #002FA7）—— 端上 `theme-core.js` 的兜底是暖橙 #C2410C，
 *    用错就会出现「后台蓝、真机橙」。
 */
export const BRAND_FALLBACK_THEME = DEFAULT_THEME as unknown as {
  primaryColor: string
  secondaryColor: string
}

/* ============================================================================
 * 基础工具
 * ========================================================================== */

/**
 * 判空：只有 null / undefined / 空串 / 纯空白才算「没配」。
 *
 * 🔴 **不能用 `||`**：`'#000000'` 和 `0` 都是合法配置值，
 * 用 `||` 会把它们误判成「没配」而回退到默认 —— 这正是需求八
 * 「区分默认/继承和显式0」要防的坑。
 */
export function isBlank(v: unknown): boolean {
  if (v === null || v === undefined) return true
  return typeof v === 'string' && v.trim() === ''
}

/** 颜色合法性校验（只接受 #rgb/#rrggbb/#rrggbbaa/rgb()/rgba()） */
export function isValidColor(v: unknown): boolean {
  if (typeof v !== 'string') return false
  const s = v.trim()
  if (!s) return false
  return (
    /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s) ||
    /^rgba?\(\s*[\d.\s,%]+\)$/i.test(s)
  )
}

/**
 * 取第一个合法颜色。
 *
 * 存在的意义：**脏数据不撑坏渲染**。真机上一条非法颜色可能导致整页白屏，
 * 而后台还看不出问题。这里逐个校验并跳过非法项。
 */
export function pickColor(...candidates: unknown[]): string | undefined {
  for (const c of candidates) {
    if (!isBlank(c) && isValidColor(c)) return String(c).trim()
  }
  return undefined
}

/* ============================================================================
 * 核心解析
 * ========================================================================== */

const COLOR_KEYS = [
  'primaryColor',
  'secondaryColor',
  'pageBgColor',
  'surfaceColor',
  'textColor',
  'textSecondaryColor',
  'borderColor',
  'tabBarActiveColor',
] as const

type ColorKey = (typeof COLOR_KEYS)[number]

const DESIGN_KEYS = [
  'radiusBase',
  'radiusScale',
  'fontScale',
  'lineHeight',
  'spacingScale',
  'iconStyle',
  'density',
] as const

/**
 * 解析最终生效主题。
 *
 * @param global  全局主题（来自 miniappThemeConfig / mp_global_theme）
 * @param override 页面独立覆盖（来自 mp_page_template_ref.theme_override）
 *
 * @example
 *   // 跟随全局
 *   resolveTheme({ primaryColor: '#1D4ED8' })
 *   // 页面只覆盖主色，其余跟随全局
 *   resolveTheme({ primaryColor: '#1D4ED8' }, { primaryColor: '#DC2626' })
 *   // 恢复跟随全局
 *   resolveTheme({ primaryColor: '#1D4ED8' }, {})
 */
export function resolveTheme(
  global?: ThemeConfig | null,
  override?: ThemeConfig | null,
): ResolvedTheme {
  const g = global && typeof global === 'object' ? global : {}
  const o = override && typeof override === 'object' ? override : {}

  const sources: Record<string, 'override' | 'global' | 'default'> = {}
  const overriddenKeys: string[] = []
  const out: Record<string, unknown> = {}

  // ── 颜色 ──
  for (const key of COLOR_KEYS) {
    const ov = pickColor(o[key])
    const gl = pickColor(g[key])
    const df = pickColor((DEFAULT_THEME as Record<string, unknown>)[key])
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

  // ── 导航栏色（对象，单独处理）──
  const navOv = isValidColor(o.navBarColor?.frontColor) || isValidColor(o.navBarColor?.backgroundColor)
    ? o.navBarColor : null
  const navGl = g.navBarColor && typeof g.navBarColor === 'object' ? g.navBarColor : null
  const navFront = pickColor(navOv?.frontColor, navGl?.frontColor) || '#000000'
  const navBg = pickColor(navOv?.backgroundColor, navGl?.backgroundColor)
    || String(out.pageBgColor)
  sources.navBarColor = navOv ? 'override' : (navGl ? 'global' : 'default')
  if (navOv) overriddenKeys.push('navBarColor')

  // ── 设计 token ──
  const design: Record<string, unknown> = {}
  const oDesign = (o.design && typeof o.design === 'object' ? o.design : {}) as ThemeDesign
  const gDesign = (g.design && typeof g.design === 'object' ? g.design : {}) as ThemeDesign
  for (const key of DESIGN_KEYS) {
    const ov = oDesign[key]
    const gl = gDesign[key]
    if (!isBlank(ov)) {
      design[key] = ov
      sources[`design.${key}`] = 'override'
      overriddenKeys.push(`design.${key}`)
    } else if (!isBlank(gl)) {
      design[key] = gl
      sources[`design.${key}`] = 'global'
    } else {
      design[key] = (DEFAULT_THEME.design as Record<string, unknown>)[key]
      sources[`design.${key}`] = 'default'
    }
  }

  return {
    ...(out as unknown as Omit<ResolvedTheme, 'navBarColor' | 'design' | 'sources' | 'hasOverride' | 'overriddenKeys'>),
    navBarColor: { frontColor: navFront, backgroundColor: navBg },
    design: design as ResolvedTheme['design'],
    sources,
    hasOverride: overriddenKeys.length > 0,
    overriddenKeys,
  }
}

/**
 * 「恢复跟随全局」：把覆盖里指定字段清空。
 *
 * 🔴 **只清指定键，不整对象清空**（需求七：「支持一键恢复跟随全局」，
 * 但用户可能只想恢复主色、保留圆角）。传空数组 = 全部恢复。
 */
export function clearOverride(override: ThemeConfig | null, keys?: string[]): ThemeConfig {
  const o = override && typeof override === 'object' ? { ...override } : {}
  if (!keys || keys.length === 0) return {}
  for (const k of keys) {
    if (k.startsWith('design.')) {
      const dk = k.slice(7) as keyof ThemeDesign
      if (o.design) {
        const next = { ...o.design }
        delete next[dk]
        o.design = next
      }
    } else {
      delete (o as Record<string, unknown>)[k]
    }
  }
  return o
}

/* ============================================================================
 * CSS 变量（供 admin 预览与小程序端共用同一套变量名）
 * ========================================================================== */

export interface ThemeCssVarOptions {
  /** 变量名前缀，默认 --wb-（小程序端用 --brand 系列，映射见下方 mapBrandVars） */
  prefix?: string
}

/**
 * 生成 CSS 变量串。
 *
 * ⚠️ **空值不输出该变量**：写 `--x: ;` 会让 var(--x) 解析成透明/无效，
 * 把「留空=用默认」变成「强制透明」。这是需求七隐含的正确性要求。
 */
export function themeToCssVars(theme: ResolvedTheme, options: ThemeCssVarOptions = {}): string {
  const p = options.prefix ?? '--wb-'
  const parts: string[] = []
  const put = (k: string, v: unknown) => {
    if (!isBlank(v)) parts.push(`${p}${k}:${String(v)}`)
  }
  put('primary', theme.primaryColor)
  put('primary-dark', shade(theme.primaryColor, -0.12))
  put('primary-soft', shade(theme.primaryColor, 0.88))
  put('secondary', theme.secondaryColor)
  put('page-bg', theme.pageBgColor)
  put('surface', theme.surfaceColor)
  put('text', theme.textColor)
  put('text-secondary', theme.textSecondaryColor)
  put('border', theme.borderColor)
  put('tab-active', theme.tabBarActiveColor)
  put('radius-base', `${theme.design.radiusBase}px`)
  put('radius', `var(${p}radius-base)`)
  put('line-height', theme.design.lineHeight)
  put('density', theme.design.density)
  return parts.join(';')
}

/**
 * 小程序端变量名映射。
 *
 * 🔴 **不能直接改小程序端变量名**：现有 49 个组件在用 `--brand` / `--bg` /
 *    `--page-bg`（`buildThemeCssVars` 生成）。改名字 = 一次性打断全部组件。
 *    所以保留旧名为主，只把新增的设计 token 补进去。
 */
export function mapBrandVars(theme: ResolvedTheme): string {
  const primary = theme.primaryColor
  const pageBg = theme.pageBgColor
  return [
    `--brand:${primary}`,
    `--brand-dark:${shade(primary, -0.18)}`,
    `--brand-deep:${shade(primary, -0.3)}`,
    `--brand-soft:${shade(primary, 0.9)}`,
    `--brand-muted:${shade(primary, 0.74)}`,
    `--brand-50:${shade(primary, 0.94)}`,
    `--brand-100:${shade(primary, 0.78)}`,
    `--accent:${theme.secondaryColor}`,
    `--bg:${pageBg}`,
    `--page-bg:${pageBg}`,
    // 新增：表面/文字/边框（原来完全没有，组件里大量硬编码）
    `--surface:${theme.surfaceColor}`,
    `--text-color:${theme.textColor}`,
    `--text-secondary:${theme.textSecondaryColor}`,
    `--border-color:${theme.borderColor}`,
    `--radius-base:${theme.design.radiusBase}px`,
    `--radius-sm:${radiusByScale(theme.design.radiusScale, 0.5)}`,
    `--radius-md:${radiusByScale(theme.design.radiusScale, 1)}`,
    `--radius-lg:${radiusByScale(theme.design.radiusScale, 1.6)}`,
    `--line-height:${theme.design.lineHeight}`,
    `--density:${theme.design.density}`,
  ].join(';')
}

/* ============================================================================
 * 颜色工具
 * ========================================================================== */

/** #rgb → #rrggbb；非 hex 原样返回 */
function normalizeHex(hex: string): string | null {
  const s = String(hex || '').trim()
  const m = s.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
  if (!m) return null
  const h = m[1]
  if (h.length === 3) {
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toLowerCase()
  }
  return `#${h}`.toLowerCase()
}

/**
 * 调亮/调暗。
 *
 * @param amount -1~1，正数向白靠，负数向黑靠
 */
export function shade(color: string, amount: number): string {
  const h = normalizeHex(color)
  if (!h) return color
  const n = parseInt(h.slice(1), 16)
  const t = amount < 0 ? 0 : 255
  const p = Math.abs(amount)
  const r = Math.round((n >> 16) & 0xff)
  const g = Math.round((n >> 8) & 0xff)
  const b = Math.round(n & 0xff)
  const mix = (c: number) => Math.round((t - c) * p + c)
  return `#${[mix(r), mix(g), mix(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/**
 * 圆角刻度 → px 串。
 *
 * 🔴 参数用 `string | null | undefined` 而非 `string`：
 *    `ThemeDesign` 里所有字段声明成 `| null`（配置可以显式配 null），
 *    而 `Required<Pick<...>>` **不会**去掉 `| null`，
 *    所以 `ResolvedTheme.design.radiusScale` 的真实类型是 `string | null`。
 *    写 `scale: string` 会让 vue-tsc 报 TS2345（两端都报）。
 *
 * ⚠️ null 的语义是「没配 → 用默认值」，不是「刻度不存在」：
 *    回落到 DEFAULT_THEME 的 'lg'（factor=1），
 *    这样 mapBrandVars 在极端输入下产出的圆角与默认主题一致，
 *    不会出现"没配圆角 → 圆角变成 1.2 倍"这种视觉跳变。
 */
function radiusByScale(scale: string | null | undefined, k: number): string {
  const base = DEFAULT_THEME.design.radiusBase ?? 12
  const s = scale ?? DEFAULT_THEME.design.radiusScale ?? 'lg'
  const factor = s === 'sm' ? 0.6 : s === 'md' ? 0.85 : s === 'lg' ? 1 : 1.2
  return `${Math.round(base * factor * k)}px`
}

/**
 * 可读性检查（需求七：「提供输入校验和必要的可读性检查」）。
 *
 * @returns 0~1，对比度不足时建议改文字色或背景色
 */
export function contrastRatio(fg: string, bg: string): number {
  const a = relativeLuminance(fg)
  const b = relativeLuminance(bg)
  const [hi, lo] = a > b ? [a, b] : [b, a]
  return (hi + 0.05) / (lo + 0.05)
}

function relativeLuminance(color: string): number {
  const h = normalizeHex(color)
  if (!h) return 0
  const n = parseInt(h.slice(1), 16)
  const ch = [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}

/**
 * 主题可读性体检（后台面板用）。
 *
 * WCAG AA：正文 ≥4.5:1，大字/次要文字 ≥3:1。
 * 不返回布尔而是返回明细，让面板能指出「哪一项不达标」而不是笼统说「对比度不足」。
 */
export function auditTheme(theme: ResolvedTheme): Array<{
  key: string
  label: string
  ratio: number
  min: number
  pass: boolean
  hint: string
}> {
  const out: Array<{ key: string; label: string; ratio: number; min: number; pass: boolean; hint: string }> = []
  const check = (key: string, label: string, fg: string, bg: string, min: number) => {
    const ratio = contrastRatio(fg, bg)
    out.push({
      key, label, ratio: Math.round(ratio * 100) / 100, min, pass: ratio >= min,
      hint: ratio >= min ? '' : `「${label}」在当前底色上偏${ratio < 3 ? '难' : '弱'}辨认，建议加深或换个底色`,
    })
  }
  check('textOnSurface', '正文/卡片底', theme.textColor, theme.surfaceColor, 4.5)
  check('textOnPage', '正文/页面底', theme.textColor, theme.pageBgColor, 4.5)
  check('secondaryOnPage', '次要文字/页面底', theme.textSecondaryColor, theme.pageBgColor, 3)
  check('primaryOnSurface', '主色按钮/卡片底', theme.primaryColor, theme.surfaceColor, 3)
  return out
}

/* ============================================================================
 * 风格预设（与后端 mp_global_theme 种子一一对应）
 * ========================================================================== */

export interface ThemePreset {
  code: string
  name: string
  description: string
  theme: ThemeConfig
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    code: 'warm',
    name: '温暖',
    description: '橙棕主色 + 大圆角 + 宽松行高，适合生活方式与内容类',
    theme: {
      primaryColor: '#C2410C', secondaryColor: '#EA580C',
      pageBgColor: '#FDF6EC', surfaceColor: '#FFFFFF',
      textColor: '#2A1F17', textSecondaryColor: '#7A6A5C', borderColor: '#E8DFD3',
      tabBarActiveColor: '#C2410C',
      design: { radiusBase: 12, radiusScale: 'lg', lineHeight: 1.65, density: 'relaxed', spacingScale: 'relaxed', iconStyle: 'line' },
    },
  },
  {
    code: 'simple',
    name: '简洁',
    description: '冷灰蓝主色 + 小圆角 + 紧凑密度，适合工具类与专业内容',
    theme: {
      primaryColor: '#1D4ED8', secondaryColor: '#3B82F6',
      pageBgColor: '#F8FAFC', surfaceColor: '#FFFFFF',
      textColor: '#0F172A', textSecondaryColor: '#64748B', borderColor: '#E2E8F0',
      tabBarActiveColor: '#1D4ED8',
      design: { radiusBase: 6, radiusScale: 'sm', lineHeight: 1.5, density: 'compact', spacingScale: 'compact', iconStyle: 'round' },
    },
  },
  {
    code: 'business',
    name: '商务',
    description: '深靛主色 + 中圆角 + 标准密度，适合交易与企业服务',
    theme: {
      primaryColor: '#1E3A8A', secondaryColor: '#3B82F6',
      pageBgColor: '#F1F5F9', surfaceColor: '#FFFFFF',
      textColor: '#0F172A', textSecondaryColor: '#475569', borderColor: '#CBD5E1',
      tabBarActiveColor: '#1E3A8A',
      design: { radiusBase: 8, radiusScale: 'md', lineHeight: 1.6, density: 'normal', spacingScale: 'normal', iconStyle: 'filled' },
    },
  },
]

export function getThemePreset(code: string | null | undefined): ThemePreset | null {
  if (isBlank(code)) return null
  return THEME_PRESETS.find((p) => p.code === code) ?? null
}

/**
 * 判断哪些字段在两个主题之间有差异（需求九：「方案应用前后的差异查看」）。
 * 空数组 = 完全相同，模板比较视图据此显示「无差异」。
 */
export function diffThemes(a: ThemeConfig | null, b: ThemeConfig | null): string[] {
  const ra = resolveTheme(a)
  const rb = resolveTheme(b)
  const keys: string[] = []
  for (const k of COLOR_KEYS) {
    if (String(ra[k]) !== String(rb[k])) keys.push(k)
  }
  for (const k of DESIGN_KEYS) {
    const va = ra.design[k]
    const vb = rb.design[k]
    if (String(va) !== String(vb)) keys.push(`design.${k}`)
  }
  if (ra.navBarColor.frontColor !== rb.navBarColor.frontColor
    || ra.navBarColor.backgroundColor !== rb.navBarColor.backgroundColor) {
    keys.push('navBarColor')
  }
  return keys
}
