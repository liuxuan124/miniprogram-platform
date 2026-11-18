/**
 * 「我的页」视觉令牌 —— **两端唯一真相源**（2026-10-11）
 * ============================================================================
 *
 * ## 为什么必须有这个文件
 *
 * 「我的页」有两份渲染实现：
 *   · 管理端预览 `components/miniapp-builder/MinePagePreview.vue`（SCSS）
 *   · 小程序真机 `miniapp/pages/mine/mine.wxss`（WXSS）
 *
 * 它们是**两套独立维护的色板**，于是必然漂开 —— 本次实测到的具体漂移：
 *
 * | 项 | 预览（改前） | 真机（改前） |
 * |---|---|---|
 * | 页面底色 | `#f7f4f1`（写死，`--mn-page-bg` **从未被注入**） | `--bg` = `#fdf6ec` |
 * | 头部背景 | 写死渐变 `#7c2d12 → #b45309 → #d97706` | `linear-gradient(150deg, brand-dark, brand 58%, accent)` |
 * | 强调色 | `--mine-accent`（装饰色，与主题无关） | `--accent` = 主题辅色 |
 *
 * 这些差异**不会报错**，只会让运营在预览里调好的配色上线后变样。
 *
 * 因此：色值只在这里定义一次，两端都只**消费**（预览注入 `--mn-*` 变量，
 * 端上读同名 CSS 变量），并由门禁 `scripts/qa/check-mine-palette.js` 逐字锁定。
 *
 * ## 与「品牌主题色」的分工（不要混）
 *
 *   · **品牌主题色**（`--mn-brand` / 端上 `--brand`）来自
 *     `system_config.miniappThemeConfig`，可被页面级 `themeSource='page'` 覆盖，
 *     由 `resolveMineEffectiveTheme()` 单点解析（两端同函数、已对锁）。
 *   · **本文件的令牌**是页面自身的底色/文字/辅助色/圆角/间距 ——
 *     与品牌色**无关**，不随主题切换而变。
 *   两者用途不同，谁也**不能**用来兜底对方。
 */

/**
 * 令牌值。**改动此表必须同步 `miniapp/pages/mine/mine.wxss` 的 AUTO 块**，
 * 否则门禁 `check-mine-palette.js` 会报漂移。
 */
export const MINE_PALETTE = {
  /** 页面底色（用户指定） */
  pageBg: '#FCF5EA',
  /** 卡片底色（用户指定） */
  cardBg: '#FFFAF3',
  /** 卡片内的次级区块底（空态 / 图标底） */
  cardBgSoft: '#FDF3E4',
  /** 主文字（用户指定） */
  ink: '#2D2017',
  /** 辅助文字 / 未选中 / 弱说明（用户指定） */
  mute: '#AA8E7B',
  /** 强调色：CTA、图标底、强调数值（用户指定） */
  accent: '#E65308',
  /** 强调色浅底（按钮浅底 / 标签底） */
  accentSoft: '#FCEBDF',
  /** 描边（弱化）：由辅助文字派生，alpha 0.24 */
  line: 'rgba(170, 142, 123, 0.24)',
  /** 卡片阴影（弱化） */
  cardShadow: '0 2px 12px rgba(45, 32, 23, 0.04)',
  /** 图标底（统一图标风格的容器底色） */
  iconChipBg: '#FDF0E4',
  /** 卡片圆角 px */
  radiusCard: 12,
  /** 卡片内层（图标块 / 缩略图）圆角 px */
  radiusInner: 10,
  /** 卡片之间的纵向间距 px */
  gap: 10,
  /** 列表左右留白 px */
  gutter: 14,
  /** 紧凑头像区头像直径 px */
  avatar: 52,
} as const

/**
 * 令牌 → CSS 变量名（两端同名，便于机械对锁）。
 * 预览侧直接内联注入；端上侧写在 mine.wxss 的 AUTO 块里。
 */
export const MINE_PALETTE_CSS_VARS: Array<{ name: string; value: string }> = [
  { name: '--mn-page-bg', value: MINE_PALETTE.pageBg },
  { name: '--mn-card-bg', value: MINE_PALETTE.cardBg },
  { name: '--mn-card-bg-soft', value: MINE_PALETTE.cardBgSoft },
  { name: '--mn-ink', value: MINE_PALETTE.ink },
  { name: '--mn-mute', value: MINE_PALETTE.mute },
  { name: '--mn-accent', value: MINE_PALETTE.accent },
  { name: '--mn-accent-soft', value: MINE_PALETTE.accentSoft },
  { name: '--mn-line', value: MINE_PALETTE.line },
  { name: '--mn-card-shadow', value: MINE_PALETTE.cardShadow },
  { name: '--mn-icon-chip-bg', value: MINE_PALETTE.iconChipBg },
  { name: '--mn-radius', value: `${MINE_PALETTE.radiusCard}px` },
  { name: '--mn-radius-inner', value: `${MINE_PALETTE.radiusInner}px` },
  { name: '--mn-gap', value: `${MINE_PALETTE.gap}px` },
  { name: '--mn-gutter', value: `${MINE_PALETTE.gutter}px` },
]

/** 预览用：令牌对象 → 内联 style 记录 */
export function minePaletteVars(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const { name, value } of MINE_PALETTE_CSS_VARS) out[name] = value
  return out
}

/**
 * 「我的页」图标 —— **单一图标表**（2026-10-11）。
 *
 * 🔴 改前的问题：快捷四宫格在 `mine.wxml` 里**写死 emoji**（⭐️/🕘/📘/💬），
 *    而菜单图标走 `MENU_ICON_EMOJI`（`line:*` → emoji）映射表 ——
 *    同一屏上出现两套来源、两种字号、两种视觉重量，就是需求说的「混杂 Emoji」。
 *    现在所有图标（快捷入口 / 设置 / 会员卡 / 星球）都取这里的 key，
 *    端上经 `resolveMenuIconText()` 统一降级，预览走同一个映射表。
 */
export const MINE_ICON_KEYS = {
  quickFavorite: 'line:star',
  /** ⚠️ 映射表里没有 line:clock；历史用 line:list（= 🕘，与改前快捷入口一致） */
  quickHistory: 'line:list',
  quickLibrary: 'line:book',
  quickNotice: 'line:chat',
  settings: 'line:gear',
  memberCard: 'line:coupon',
  planet: 'line:sun',
} as const

/** AUTO 块标记：门禁按这两个标记定位端上镜像块，勿手改标记本身 */
export const MINE_PALETTE_AUTO_BEGIN = '/* AUTO: mine-palette */'
export const MINE_PALETTE_AUTO_END = '/* /AUTO: mine-palette */'
