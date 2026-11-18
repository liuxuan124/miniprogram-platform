import { normalizePageNav, type PageNavMode, type PageStatusBarTextTone } from './pageConfigSchema'

/**
 * 画布模拟导航栏（画布顶部那条）的可见性解析。
 *
 * 🔴 2026-10-11 修「后台页面名画进手机预览」：
 *
 *   原来 `CanvasArea.vue` 里是一段**写死**的标题条：
 *   `<div class="mini-top" v-if="!hasBrandHeader">{{ pageStore.pageConfig.name }}</div>`
 *   —— 它无条件把**后台页面名**画进手机屏，还占掉 44px 高度。
 *
 *   三处不成立：
 *   ① 它属于**编辑器模拟区**，不是页面 DSL 渲染内容（`page` 里没有这个节点）；
 *   ② 后台页面名是**管理标签**，已经在编辑器顶部工具栏（`.builder-page-name`）显示，
 *      画布里再画一遍是同一信息出现两次；
 *   ③ 它**无视真实导航栏配置**（`page.nav`）：mode=hidden 不隐藏、sync_title=false
 *      的自定义标题不生效、tab 页在真机上根本没有原生导航栏（见下）。
 *
 *   真机口径（`miniapp/pages/custom/custom.js` + `utils/tab-bar-route.js`）：
 *   · 路径绑定到 TabBar 槽位 → `switchTab` 到壳页，壳页是 `navigationStyle: custom` → **无原生导航栏**；
 *   · 含 `brand_header` 组件 → 跳 `custom-nav`（同样 custom）→ 头部由组件自己画；
 *   · 其余 → 原生导航栏，标题由 `setNavigationBarTitle({ title: page.name })` 给出。
 *
 *   因此**默认（sync_title=true）在画布上不渲染任何标题栏** —— 那种情况下真机标题就等于
 *   后台页面名，与工具栏重复；只有运营**显式关掉「同步页面名」并填了自定义标题**时，
 *   画布才渲染这条独立导航栏（满足「已有真实导航栏标题配置则按该配置展示」）。
 */

/** 画布模拟导航栏高度（px） */
export const CANVAS_NAV_HEIGHT = 44

export type CanvasNavBar = {
  /** 是否渲染这条导航栏并为其保留高度 */
  visible: boolean
  title: string
  /** 导航栏底色；空串 = 用画布默认白底 */
  bgColor: string
  /** 文字色：dark=深色（浅底）/ light=浅色（深底） */
  tone: PageStatusBarTextTone
  /** 沉浸式 / 渐变模式：底色透明、无分隔线 */
  transparent: boolean
  mode: PageNavMode
}

const HIDDEN: CanvasNavBar = {
  visible: false,
  title: '',
  bgColor: '',
  tone: 'dark',
  transparent: false,
  mode: 'standard',
}

export function resolveCanvasNavBar(
  pageConfig: { name?: unknown; nav?: unknown } | null | undefined,
  opts: { hasBrandHeader?: boolean } = {},
): CanvasNavBar {
  // 品牌顶栏组件自带头部（画布另有 .canvas-pinned-brand-header），不重复画
  if (opts.hasBrandHeader) return HIDDEN

  const nav = normalizePageNav(pageConfig?.nav)

  // mode=hidden：真机连原生导航栏都没有
  if (nav.mode === 'hidden') return HIDDEN

  /*
   * sync_title=true（默认）→ 真机标题 == 后台页面名 → 画布不画
   * （它就是工具栏那个名字，画布里再占 44px 属于重复 + 抬高内容起始位置）
   */
  if (nav.sync_title) return HIDDEN

  const title = String(nav.title || '').trim()
  // 关了同步却没填标题 = 没有可展示的独立标题，同样不画
  if (!title) return HIDDEN

  return {
    visible: true,
    title,
    bgColor: String(nav.bg_color || ''),
    tone: nav.status_text_tone,
    transparent: nav.mode === 'immersive' || nav.mode === 'gradient',
    mode: nav.mode,
  }
}

/** 内容区高度：可见导航栏时才扣掉它占的高度 */
export function canvasContentHeight(screenHeight: number, nav: CanvasNavBar): number {
  return Math.max(200, screenHeight - (nav.visible ? CANVAS_NAV_HEIGHT : 0))
}
