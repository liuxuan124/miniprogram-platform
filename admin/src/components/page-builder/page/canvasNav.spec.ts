/**
 * 画布顶部「模拟导航栏」可见性契约（2026-10-11）
 * ============================================================================
 *
 * ## 这次修了什么（测试要防它回来）
 *
 * 用户在 `/page-builder/editor/29`（页面名「墨太白-内容」）看到：手机预览顶部
 * 有一条标题栏显示**后台页面名**，占掉一块高度；而真机根本没有这条标题。
 *
 * 查下来：那条标题栏是 `CanvasArea.vue` 里**写死**的一行
 *   `<div class="mini-top" v-if="!hasBrandHeader">{{ pageStore.pageConfig.name }}</div>`
 * —— 属于**编辑器模拟区域**，不是页面 DSL 渲染内容。它有两个毛病：
 *   ① 后台页面名是**管理标签**，已经在编辑器顶部工具栏（`.builder-page-name`）显示，
 *      画布里再画一遍 = 同一信息出现两次；
 *   ② 它**无视真实导航栏配置** `page.nav`（mode/sync_title/title 全不看），
 *      也无视「这个页面在真机上到底有没有原生导航栏」。
 *
 * ## 真机口径（为什么默认不该画）
 *
 * `miniapp/pages/custom/custom.js`：
 *   · 路径绑定到 TabBar 槽位 → `switchTab` 到壳页；壳页 `navigationStyle: "custom"`
 *     → **没有原生导航栏**（页面 29 就是这种：tab-1「内容」绑定 motai-content）；
 *   · 含 `brand_header` 组件 → 跳 `custom-nav`（同样 custom）→ 头部由组件自己画；
 *   · 其余 → 原生导航栏，标题来自 `setNavigationBarTitle({ title: page.name })`。
 *
 * 所以 `sync_title=true`（默认）时真机标题 **== 后台页面名**，与工具栏重复 ——
 * 画布**不渲染**。只有运营显式关掉「同步页面名」并填了**独立**标题时才渲染。
 *
 * ## 断言要点
 *
 * 行为锁 + 源级锁都要有：
 *   · 行为：默认 / 品牌头 / mode=hidden / sync_title / 有·无独立标题 / 背景色·文字色 /
 *     沉浸式透明 / 内容高度（含 200 下限）；
 *   · 源级：CanvasArea 不得再直接渲染 `pageConfig.name`、不得残留 `TOP_BAR_HEIGHT`、
 *     必须引用 `canvasNavBar.visible`；CSS 高度与 JS 常量一致；**不得出现页面 29 / 墨太白硬编码**。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  resolveCanvasNavBar,
  canvasContentHeight,
  CANVAS_NAV_HEIGHT,
} from './canvasNav'
import { DEFAULT_PAGE_NAV, normalizePageNav } from './pageConfigSchema'

const __dirname = dirname(fileURLToPath(import.meta.url))

const CANVAS = readFileSync(join(__dirname, '../CanvasArea.vue'), 'utf8')
const EDITOR = readFileSync(join(__dirname, '../../../views/page-builder/editor.vue'), 'utf8')

/**
 * 🔴 断言前必须**剥注释**：本轮修复在源码里留了「原来写的是什么」的取证注释
 *    （例如 canvasNav.ts 与 CanvasArea.vue 里的 `TOP_BAR_HEIGHT` / `mini-top` 说明），
 *    不剥就会把注释里的旧实现当成真实现，永远误报 —— 本项目已踩过多次。
 */
function stripComments(src: string): string {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')
    .replace(/\/\/.*$/gm, '')
}

const CANVAS_CODE = stripComments(CANVAS)

/** 页面 29 生产真值形状：`mp_page_version.dsl_content` 的 `page` 节点（**没有 nav 字段**） */
const PAGE_29 = {
  id: '29',
  name: '墨太白-内容',
  path: '/pages/custom/motai-content',
  type: 'custom',
  background_color: '#FDF6EC',
}

/* ================= ① 默认不画（本次修复的核心） ================= */

describe('默认页：画布不渲染标题栏（后台页面名不进画布）', () => {
  it('页面 29 的真实形状（无 nav 字段）→ 隐藏', () => {
    const nav = resolveCanvasNavBar(PAGE_29)
    expect(nav.visible).toBe(false)
    expect(nav.title).toBe('')
  })

  it('nav 为 undefined / null / 空对象 → 一律隐藏', () => {
    for (const raw of [undefined, null, {}, { name: 'X' }]) {
      expect(resolveCanvasNavBar(raw).visible, JSON.stringify(raw)).toBe(false)
    }
  })

  it('显式 sync_title=true 也隐藏（此时真机标题 == 后台页面名，与工具栏重复）', () => {
    const nav = resolveCanvasNavBar({
      name: '墨太白-内容',
      nav: { ...DEFAULT_PAGE_NAV, sync_title: true, title: '随便填的名字' },
    })
    // ⚠️ 关键：即便填了 title，sync_title=true 时它**不生效**（真机也如此），不得当独立标题
    expect(nav.visible).toBe(false)
  })

  it('sync_title=false 但标题为空/空白 → 隐藏（没有可展示的独立标题）', () => {
    for (const t of ['', '   ', '\n']) {
      const nav = resolveCanvasNavBar({ name: 'P', nav: { sync_title: false, title: t } })
      expect(nav.visible, JSON.stringify(t)).toBe(false)
    }
  })

  it('mode=hidden → 隐藏（真机连原生导航栏都没有）', () => {
    const nav = resolveCanvasNavBar({
      name: 'P',
      nav: { ...DEFAULT_PAGE_NAV, mode: 'hidden', sync_title: false, title: '标题' },
    })
    expect(nav.visible).toBe(false)
  })

  it('品牌顶栏组件存在时 → 隐藏（头部由组件自己画，画布另有 pinned 层）', () => {
    const nav = resolveCanvasNavBar(
      { name: 'P', nav: { sync_title: false, title: '标题' } },
      { hasBrandHeader: true },
    )
    expect(nav.visible).toBe(false)
  })
})

/* ================= ② 有独立标题时按配置展示（req 4） ================= */

describe('独立导航标题：按页面配置展示', () => {
  it('sync_title=false + 有标题 → 渲染，标题取配置值（不是页面名）', () => {
    const nav = resolveCanvasNavBar({
      name: '后台管理名',
      nav: { ...DEFAULT_PAGE_NAV, mode: 'standard', sync_title: false, title: '真机标题' },
    })
    expect(nav.visible).toBe(true)
    expect(nav.title).toBe('真机标题')
    expect(nav.title).not.toBe('后台管理名')
  })

  it('标题首尾空白被裁剪', () => {
    const nav = resolveCanvasNavBar({
      nav: { ...DEFAULT_PAGE_NAV, sync_title: false, title: '  内容  ' },
    })
    expect(nav.title).toBe('内容')
  })

  it('mode=standard 时不透明；immersive / gradient 透明', () => {
    const mk = (mode: string) =>
      resolveCanvasNavBar({ nav: { ...DEFAULT_PAGE_NAV, mode, sync_title: false, title: 'T' } })
    expect(mk('standard').transparent).toBe(false)
    expect(mk('immersive').transparent).toBe(true)
    expect(mk('gradient').transparent).toBe(true)
  })

  it('透传底色与文字色（深底 → light）', () => {
    const nav = resolveCanvasNavBar({
      nav: {
        ...DEFAULT_PAGE_NAV,
        sync_title: false,
        title: 'T',
        bg_color: '#123456',
        status_text_tone: 'light',
      },
    })
    expect(nav.bgColor).toBe('#123456')
    expect(nav.tone).toBe('light')
  })
})

/* ================= ③ 内容高度：占位必须同步消失（req 3） ================= */

describe('内容区高度随导航栏可见性变化', () => {
  const SCREEN = 612

  it('隐藏时内容区 = 整屏（不留 44px 空占位）', () => {
    const nav = resolveCanvasNavBar(PAGE_29)
    expect(canvasContentHeight(SCREEN, nav)).toBe(SCREEN)
    expect(CANVAS_NAV_HEIGHT).toBe(44) // 常量本身仍供可见时扣减
  })

  it('可见时内容区 = 整屏 - 导航栏高度', () => {
    const nav = resolveCanvasNavBar({ nav: { sync_title: false, title: 'T' } })
    expect(canvasContentHeight(SCREEN, nav)).toBe(SCREEN - CANVAS_NAV_HEIGHT)
  })

  it('下限 200 仍生效（极矮机型不被扣成负数）', () => {
    const nav = resolveCanvasNavBar({ nav: { sync_title: false, title: 'T' } })
    expect(canvasContentHeight(100, nav)).toBe(200)
  })
})

/* ================= ④ 源级锁：不许走回头路（req 1/3/5） ================= */

describe('CanvasArea 源级锁', () => {
  it('不再直接渲染后台页面名', () => {
    expect(CANVAS_CODE).not.toContain('pageConfig.name')
    expect(CANVAS_CODE).not.toContain('未命名页面')
  })

  it('不再有写死的 TOP_BAR_HEIGHT 常量', () => {
    expect(CANVAS_CODE).not.toContain('TOP_BAR_HEIGHT')
  })

  it('模板按 canvasNavBar.visible 条件渲染', () => {
    expect(CANVAS_CODE).toContain('canvasNavBar.visible')
    expect(CANVAS_CODE).toContain('canvasNavBar.title')
  })

  it('内容高度走 canvasContentHeight（单一真源），不再手写 Math.max 扣减', () => {
    expect(CANVAS_CODE).toContain('canvasContentHeight(screenHeight.value, canvasNavBar.value)')
  })

  it('CSS 高度与 JS 常量一致（44px，否则内容会错位）', () => {
    const m = CANVAS_CODE.match(/\.mini-top\s*\{[^}]*height:\s*(\d+)px/)
    expect(m, '未找到 .mini-top 高度').not.toBeNull()
    expect(Number(m![1])).toBe(CANVAS_NAV_HEIGHT)
  })

  it('🔴 不得为页面 29 / 墨太白 硬编码（req 5：通用逻辑）', () => {
    for (const [name, src] of [
      ['CanvasArea.vue', CANVAS_CODE],
      ['canvasNav.ts', readFileSync(join(__dirname, 'canvasNav.ts'), 'utf8')],
    ] as const) {
      expect(src, name).not.toMatch(/['"`]29['"`]/)
      expect(src, name).not.toContain('墨太白')
      expect(src, name).not.toContain('motai')
    }
  })
})

describe('编辑器顶部工具栏仍能识别当前页面名（req 1）', () => {
  it('工具栏保留 .builder-page-name 且取 pageStore.pageConfig.name', () => {
    const code = stripComments(EDITOR)
    expect(code).toContain('builder-page-name')
    expect(code).toMatch(/builder-page-name[^<]*\{\{\s*pageStore\.pageConfig\.name/)
  })
})

/* ================= ⑤ 单一真相源：复用 normalizePageNav ================= */

describe('导航配置归一化只有一份实现', () => {
  it('canvasNav 复用 pageConfigSchema.normalizePageNav，不另写一套', () => {
    const src = readFileSync(join(__dirname, 'canvasNav.ts'), 'utf8')
    expect(src).toMatch(/import\s*\{[^}]*normalizePageNav[^}]*\}\s*from\s*'\.\/pageConfigSchema'/)
    // 不得自建默认值对象（那必然与 Schema 漂移）
    expect(src).not.toMatch(/mode:\s*'standard'[\s\S]{0,80}sync_title/)
  })

  it('非法 mode 被归一化成 standard（沿用 Schema 行为）', () => {
    const nav = normalizePageNav({ mode: '不存在的模式', sync_title: false, title: 'T' })
    expect(nav.mode).toBe('standard')
  })
})
