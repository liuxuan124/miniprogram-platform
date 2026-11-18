/**
 * 视觉主题目录 —— **真实数据驱动，不虚构主题与分类**
 * ============================================================================
 *
 * 数据源：`GET /api/v1/admin/solutions/themes` → `mp_global_theme` 表。
 *
 * 生产实测（2026-10-07 直接查库）：
 * ```
 * warm     温暖  #C2410C  radius 12  font normal   density relaxed
 * simple   简洁  #1D4ED8  radius  6  font compact  density compact
 * business 商务  #1E3A8A  radius  8  font normal   density normal
 * ```
 * **一共 3 行**。面板上的数量、分类、卡片全部由接口返回值推导，
 * **前端不写死任何主题、不写死任何数量**。
 *
 * ---------------------------------------------------------------------------
 * 分类从哪来（需求三：分类来自实际主题数据）
 * ---------------------------------------------------------------------------
 * `mp_global_theme` **没有 category 列**（V126 建表即如此），所以分类由
 * **表内已有的真实字段**推导：`radiusScale` + `density` 组合出的「风格族」。
 * 这是主题自身真实的设计倾向，不是凭空编的标签；接口若以后加了 category 字段，
 * 这里优先用它（`resolveThemeCategory` 第一分支）。
 *
 * ⚠️ 生产目前 3 套主题 → 3 个分类、每类 1 个。**这就是真实数量**，
 *    不要为了让筛选「看起来有用」而把分类凑多或把主题数写大。
 *
 * ---------------------------------------------------------------------------
 * 「应用主题」到底写了什么（需求四 / 五）
 * ---------------------------------------------------------------------------
 * 只写**视觉字段**，且分两种情况：
 *
 * | themeSource | 颜色（themeColor / secondary / pageBackgroundColor） | 非颜色装饰（headerStyle / cardStyle） |
 * |--|--|--|
 * | `page`（使用主题配色） | **写** | 写 |
 * | `inherit`（继承品牌） | **不写**（保留品牌色） | 写 |
 *
 * 这正是需求五那句「主题除颜色外的布局装饰、卡片效果等，仍可在继承品牌色时应用」。
 *
 * 品牌信息、文案、菜单名称与目标、模块开关与排序、登录 / 会员可见性 —— **一律不碰**。
 *
 * ⚠️ 装饰映射是我们定的规则（因为端上「我的页」只有 headerStyle / cardStyle
 *    两个非颜色旋钮可用），规则来源是主题**真实的** `radiusScale` + `density`，
 *    见 `deriveDecorations`。端上不读 themeCode，装饰在应用时已落进具体字段。
 */

import { listSolutionThemes } from '@/api/solution'
import type { GlobalTheme } from '@/api/solution'
import { normalizeMineCardStyle, normalizeMineHeaderStyle, normalizeMineThemeSource } from '@/types/miniapp'
import type { MineCardStyle, MineHeaderStyle, MinePageConfig, MineThemeSource } from '@/types/miniapp'

/* ============================================================================
 * 一、主题记录的完整形状（与后端 GlobalTheme 实体逐字段对应）
 * ========================================================================== */

export interface ThemeRecord {
  code: string
  name: string
  description: string
  primaryColor: string
  secondaryColor: string
  pageBgColor: string
  surfaceColor: string
  textColor: string
  textSecondaryColor: string
  borderColor: string
  tabBarActiveColor: string
  radiusBase: number | null
  radiusScale: string
  fontScale: string
  lineHeight: number | null
  spacingScale: string
  iconStyle: string
  density: string
  tokens: Record<string, unknown>
}

/** 后端返回的行是宽松 JSON（字段可能是驼峰也可能带类型差异），这里统一收口 */
function pickStr(...vals: unknown[]): string {
  for (const v of vals) {
    const s = String(v ?? '').trim()
    if (s) return s
  }
  return ''
}

function pickNum(...vals: unknown[]): number | null {
  for (const v of vals) {
    if (v === null || v === undefined || v === '') continue
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return null
}

function parseTokens(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  return {}
}

export function normalizeTheme(raw: Partial<GlobalTheme> & Record<string, unknown>): ThemeRecord | null {
  const code = pickStr(raw.code)
  if (!code) return null
  return {
    code,
    name: pickStr(raw.name) || code,
    description: pickStr(raw.description),
    primaryColor: pickStr(raw.primaryColor, raw.primary_color),
    secondaryColor: pickStr(raw.secondaryColor, raw.secondary_color),
    pageBgColor: pickStr(raw.pageBgColor, raw.page_bg_color),
    surfaceColor: pickStr(raw.surfaceColor, raw.surface_color),
    textColor: pickStr(raw.textColor, raw.text_color),
    textSecondaryColor: pickStr(raw.textSecondaryColor, raw.text_secondary_color),
    borderColor: pickStr(raw.borderColor, raw.border_color),
    tabBarActiveColor: pickStr(raw.tabBarActiveColor, raw.tab_bar_active_color),
    radiusBase: pickNum(raw.radiusBase, raw.radius_base),
    radiusScale: pickStr(raw.radiusScale, raw.radius_scale),
    fontScale: pickStr(raw.fontScale, raw.font_scale),
    lineHeight: pickNum(raw.lineHeight, raw.line_height),
    spacingScale: pickStr(raw.spacingScale, raw.spacing_scale),
    iconStyle: pickStr(raw.iconStyle, raw.icon_style),
    density: pickStr(raw.density),
    tokens: parseTokens(raw.tokens),
  }
}

/**
 * 拉取主题列表。
 * 🔴 接口失败/为空时返回**空数组**，绝不返回内置假主题 ——
 *    需求三明令不得虚构主题数量。UI 拿到空数组要显示「没有可用主题」。
 */
export async function fetchThemes(): Promise<ThemeRecord[]> {
  try {
    const rows = await listSolutionThemes()
    if (!Array.isArray(rows)) return []
    return rows
      .map((r) => normalizeTheme(r as Partial<GlobalTheme> & Record<string, unknown>))
      .filter((t): t is ThemeRecord => !!t)
  } catch {
    return []
  }
}

/* ============================================================================
 * 二、分类：从真实字段推导，并生成筛选项
 * ========================================================================== */

export interface ThemeCategory {
  key: string
  label: string
}

/** 全部分类的特殊 key（不是真实分类，UI 单独处理） */
export const THEME_CATEGORY_ALL = 'all'

/**
 * 推导主题所属风格族。
 *
 * 优先用主题自带的 `category`（若后端未来补了该字段），否则按**真实的**
 * `radiusScale` + `density` 组合判定 —— 这两项正是三套主题视觉差异最大的地方。
 */
export function resolveThemeCategory(theme: ThemeRecord): ThemeCategory {
  const explicit = pickStr(theme.tokens.category)
  if (explicit) return { key: explicit, label: explicit }

  const radius = theme.radiusScale
  const density = theme.density
  if (density === 'relaxed' || radius === 'lg') {
    return { key: 'relaxed', label: '宽松圆润' }
  }
  if (density === 'compact' || radius === 'sm') {
    return { key: 'compact', label: '紧凑利落' }
  }
  return { key: 'balanced', label: '标准均衡' }
}

export interface ThemeFacet extends ThemeCategory {
  count: number
}

/**
 * 由**实际返回的主题**聚出筛选项（含「全部」）。
 * 分类数量、每类计数都来自数据本身 —— 没有的主题不会出现在筛选里。
 */
export function buildThemeFacets(themes: ThemeRecord[]): ThemeFacet[] {
  const map = new Map<string, ThemeFacet>()
  for (const t of themes) {
    const c = resolveThemeCategory(t)
    const hit = map.get(c.key)
    if (hit) hit.count += 1
    else map.set(c.key, { key: c.key, label: c.label, count: 1 })
  }
  const facets = [...map.values()]
  return [
    { key: THEME_CATEGORY_ALL, label: '全部', count: themes.length },
    ...facets,
  ]
}

/**
 * 按分类筛选。
 * 🔴 **纯函数**：只影响列表，不碰任何配置（需求三：筛选只改变列表，不修改当前配置）。
 */
export function filterThemes(themes: ThemeRecord[], categoryKey: string): ThemeRecord[] {
  if (!categoryKey || categoryKey === THEME_CATEGORY_ALL) return themes
  return themes.filter((t) => resolveThemeCategory(t).key === categoryKey)
}

/* ============================================================================
 * 三、卡片上要显示的「主要视觉特点」
 * ========================================================================== */

/**
 * 主题 → 缩略图配色。
 * 直接取主题**真实字段**，不做二次近似：缩略图里看到的颜色就是小程序端会用的颜色。
 */
export function themePalette(theme: ThemeRecord): {
  primary: string
  secondary: string
  bg: string
  surface: string
  border: string
  text: string
  textSecondary: string
  radius: number | null
} {
  return {
    primary: theme.primaryColor,
    secondary: theme.secondaryColor || theme.primaryColor,
    bg: theme.pageBgColor,
    surface: theme.surfaceColor,
    border: theme.borderColor,
    text: theme.textColor,
    textSecondary: theme.textSecondaryColor,
    radius: theme.radiusBase,
  }
}

const DENSITY_LABEL: Record<string, string> = {
  relaxed: '宽松',
  normal: '标准',
  compact: '紧凑',
}
const RADIUS_LABEL: Record<string, string> = { sm: '小圆角', md: '中圆角', lg: '大圆角' }
const FONT_LABEL: Record<string, string> = { compact: '小字', normal: '标准字', relaxed: '大字' }

/**
 * 只列出**主题真的声明了**的特点，缺字段就不显示 ——
 * 不为了凑满一行而编造「装饰图案」之类的词。
 */
export function themeVisualTraits(theme: ThemeRecord): string[] {
  const out: string[] = []
  if (theme.primaryColor) out.push(`主色 ${theme.primaryColor.toUpperCase()}`)
  if (theme.radiusScale && RADIUS_LABEL[theme.radiusScale]) out.push(RADIUS_LABEL[theme.radiusScale])
  else if (theme.radiusBase !== null) out.push(`圆角 ${theme.radiusBase}px`)
  if (theme.density && DENSITY_LABEL[theme.density]) out.push(`${DENSITY_LABEL[theme.density]}密度`)
  if (theme.fontScale && FONT_LABEL[theme.fontScale]) out.push(FONT_LABEL[theme.fontScale])
  return out
}

/* ============================================================================
 * 四、应用主题：只写视觉字段
 * ========================================================================== */

export interface MineThemeFieldChange {
  field: string
  label: string
  from: unknown
  to: unknown
}

export interface MineThemeApplyResult {
  next: MinePageConfig
  /** 实际写了的字段（用于结果提示与「已自定义」比对） */
  changed: MineThemeFieldChange[]
  /** themeSource=inherit，颜色按需求五被跳过 */
  colorsSkipped: boolean
}

/**
 * 由主题**真实的设计 token** 推出端上我的页可用的两个非颜色装饰。
 *
 * 规则（一条，写死在这里，避免与端上判断漂移）：
 *   · 紧凑（density=compact 或 radiusScale=sm）→ 不用阴影：`flat`
 *   · 宽松（density=relaxed 或 radiusScale=lg）→ 沿用线上现状：`shadow`
 *   · 其余（标准）                            → 用描边区分：`outline`
 * 头部：宽松 → 渐变（线上现状）；其余 → 纯色铺满。
 */
export function deriveDecorations(theme: ThemeRecord): {
  headerStyle: MineHeaderStyle
  cardStyle: MineCardStyle
} {
  const compactish = theme.density === 'compact' || theme.radiusScale === 'sm'
  const relaxedish = theme.density === 'relaxed' || theme.radiusScale === 'lg'

  const cardStyle: MineCardStyle = compactish ? 'flat' : relaxedish ? 'shadow' : 'outline'
  const headerStyle: MineHeaderStyle = relaxedish ? 'gradient' : 'solid'
  return { headerStyle, cardStyle }
}

/** 主题应用到我的页时会写入的全部字段（供「已自定义」比对与恢复默认复用） */
export function themeTargetValues(
  mine: MinePageConfig | null | undefined,
  theme: ThemeRecord,
): {
  themeCode: string
  themeColor: string
  themeColorSecondary: string
  pageBackgroundColor: string
  headerStyle: MineHeaderStyle
  cardStyle: MineCardStyle
  themeSource: MineThemeSource
} {
  const source = normalizeMineThemeSource(mine?.themeSource)
  const deco = deriveDecorations(theme)
  return {
    themeCode: theme.code,
    // themeSource=inherit 时这些值只是「主题声明值」，不会被写入（见 colorsSkipped）
    themeColor: theme.primaryColor,
    themeColorSecondary: theme.secondaryColor,
    pageBackgroundColor: theme.pageBgColor,
    headerStyle: deco.headerStyle,
    cardStyle: deco.cardStyle,
    themeSource: source,
  }
}

/**
 * 把主题应用到我的页配置。
 *
 * 🔴 不修改入参，返回新对象 —— 调用方在「应用主题」按钮上才提交，预览走另外的路径。
 *
 * 保留：品牌信息 / 文案 / 菜单名称与目标 / 模块开关与排序 / 登录·会员可见性
 *       / 资料区细项 / 当前样式（`template`）。
 */
export function applyThemeToMine(
  mine: MinePageConfig | null | undefined,
  theme: ThemeRecord,
): MineThemeApplyResult {
  const base = (mine && typeof mine === 'object' ? mine : {}) as MinePageConfig
  const source = normalizeMineThemeSource(base.themeSource)
  const deco = deriveDecorations(theme)
  const changed: MineThemeFieldChange[] = []

  const next: MinePageConfig = { ...base }

  const write = <K extends keyof MinePageConfig>(
    field: K,
    label: string,
    value: MinePageConfig[K],
  ): void => {
    if (next[field] === value) return
    changed.push({ field: String(field), label, from: next[field], to: value })
    next[field] = value
  }

  // 1) 主题标识（永远写 —— 面板靠它标识「当前主题」）
  write('themeCode', '已应用主题', theme.code)

  // 2) 非颜色装饰：继承品牌色时也要应用（需求五）
  write('headerStyle', '头部样式', deco.headerStyle)
  write('cardStyle', '卡片样式', deco.cardStyle)

  // 3) 颜色：只在「使用主题配色」时写；继承品牌时保留品牌色
  const colorsSkipped = source !== 'page'
  if (!colorsSkipped) {
    if (theme.primaryColor) write('themeColor', '页面主色', theme.primaryColor)
    if (theme.secondaryColor) write('themeColorSecondary', '页面辅色', theme.secondaryColor)
    if (theme.pageBgColor) write('pageBackgroundColor', '页面背景', theme.pageBgColor)
  }

  return { next, changed, colorsSkipped }
}

/* ============================================================================
 * 五、当前主题 / 已自定义 判定
 * ========================================================================== */

export interface MineThemeSelection {
  /** 命中的主题；null = 无法识别来源（UI 显示「自定义」并且不选中任何卡片） */
  theme: ThemeRecord | null
  /** 命中主题但视觉字段被改过 */
  customized: boolean
  /** 直接可用的状态文案 */
  label: string
  /** 与主题默认值不一致的字段（用于「恢复主题默认值」的提示） */
  driftedFields: MineThemeFieldChange[]
}

/**
 * 判定当前配置用的是哪套主题。
 *
 * 判定顺序（先看显式记录，再按颜色兜底）：
 *   1. `themeCode` 命中列表 → 该主题；再比对视觉字段是否被改过 → 已自定义
 *   2. 没有 themeCode 时按**颜色**唯一命中一个主题 → 「推断」
 *   3. 都不命中 → `theme: null` → UI 显示「自定义」，**不错误选中默认主题**
 */
export function resolveMineThemeSelection(
  mine: MinePageConfig | null | undefined,
  themes: ThemeRecord[],
): MineThemeSelection {
  const base = (mine && typeof mine === 'object' ? mine : {}) as MinePageConfig
  const norm = (v: unknown) => String(v ?? '').trim().toLowerCase()

  const compare = (theme: ThemeRecord): MineThemeFieldChange[] => {
    const target = themeTargetValues(base, theme)
    const out: MineThemeFieldChange[] = []
    const push = (field: keyof MinePageConfig, label: string, want: unknown) => {
      if (norm(base[field]) !== norm(want)) {
        out.push({ field: String(field), label, from: base[field], to: want })
      }
    }
    push('headerStyle', '头部样式', target.headerStyle)
    push('cardStyle', '卡片样式', target.cardStyle)
    if (normalizeMineThemeSource(base.themeSource) === 'page') {
      push('themeColor', '页面主色', target.themeColor)
      push('themeColorSecondary', '页面辅色', target.themeColorSecondary)
      push('pageBackgroundColor', '页面背景', target.pageBackgroundColor)
    }
    return out
  }

  // 1) 显式记录
  const code = norm(base.themeCode)
  if (code) {
    const hit = themes.find((t) => norm(t.code) === code)
    if (hit) {
      const drifted = compare(hit)
      return {
        theme: hit,
        customized: drifted.length > 0,
        label: drifted.length ? `基于「${hit.name}」，已自定义` : `当前主题：${hit.name}`,
        driftedFields: drifted,
      }
    }
  }

  // 2) 按颜色兜底推断（只在「使用主题配色」时有意义 —— 继承品牌时颜色不属于本页）
  if (normalizeMineThemeSource(base.themeSource) === 'page') {
    const pc = norm(base.themeColor)
    if (pc) {
      const hits = themes.filter((t) => norm(t.primaryColor) === pc)
      if (hits.length === 1) {
        const drifted = compare(hits[0])
        return {
          theme: hits[0],
          customized: drifted.length > 0,
          label: drifted.length
            ? `基于「${hits[0].name}」，已自定义（按主色推断）`
            : `当前主题：${hits[0].name}（按主色推断）`,
          driftedFields: drifted,
        }
      }
      if (hits.length > 1) {
        // 多套主题同色 —— 不猜，如实说无法唯一确定
        return {
          theme: null,
          customized: false,
          label: '自定义（主色匹配到多套主题，无法确定来源）',
          driftedFields: [],
        }
      }
    }
  }

  // 3) 识别不出
  return {
    theme: null,
    customized: false,
    label: normalizeMineThemeSource(base.themeSource) === 'inherit'
      ? '自定义（继承品牌色，未应用主题）'
      : '自定义（配色与现有主题都不匹配）',
    driftedFields: [],
  }
}

/**
 * 恢复主题默认值 —— 用已记录的主题重跑一次应用，把被改过的视觉字段拉回主题原值。
 * 没有 `themeCode` 时返回 null（UI 要禁用入口并说明原因，不能静默什么都不做）。
 */
export function resetThemeOverrides(
  mine: MinePageConfig | null | undefined,
  themes: ThemeRecord[],
): MineThemeApplyResult | null {
  const sel = resolveMineThemeSelection(mine, themes)
  if (!sel.theme) return null
  return applyThemeToMine(mine, sel.theme)
}

export { normalizeMineHeaderStyle, normalizeMineCardStyle, normalizeMineThemeSource }
