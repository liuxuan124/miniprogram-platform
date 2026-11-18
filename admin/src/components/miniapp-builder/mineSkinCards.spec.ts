/**
 * 「我的」页 · 外观皮肤选择器契约测试（2026-10-11）
 * ============================================================================
 *
 * ## 这个测试防什么
 *
 * 「外观皮肤」原本是 `mine-config.vue` 里一段手写的裸 `<button>` 列表，
 * `.mine-tpl-card` 那一套类名**在该文件里一个样式都没定义** —— 于是三张卡按
 * inline-block 挤在左侧、用浏览器默认按钮外观、文字贴边。这类「类名写了但样式
 * 不存在」的静默失效，靠肉眼 review 很容易放过，所以用断言钉住。
 *
 * ## 三条硬约束
 *
 * 1. **「使用中」不能冒充用户的选择** —— `resolveMineStyleKey` 对任何输入都兜底
 *    返回 `warm`，直接拿它高亮卡片会把「从没配过」的页面标成「暖阁纸感」使用中。
 *    所以有 `resolveMineSkinSelection` 区分 explicit / inferred / default。
 * 2. **两端判定口径必须一致** —— 端上 `services/system.js` 明确「只认 templateStyle，
 *    不再按 themeColor 十六进制自动切蓝/金」；admin 侧若还按颜色反推，就会出现
 *    「预览是蓝皮肤、真机是暖色」。
 * 3. **皮肤不得改菜单与功能** —— 面板文案写的是「只调整外观，不改变菜单和功能」，
 *    这个承诺必须由数据形状兜住（预设里不许出现 menuItems / modules）。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  MINE_STYLE_PRESETS,
  MINE_STYLE_TEMPLATES,
  getMineStyleName,
  resolveMineSkinSelection,
} from '@/types/miniapp'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(HERE, '..', '..', '..', '..')

/**
 * 剥掉注释再断言 —— 注释里的字样会骗过 `toMatch`。
 * 🔴 这轮连着误报两次：旧类名先写在 JS 块注释里，又写在模板的 `<!-- -->` 里，
 *    所以两种注释都要剥。
 */
const stripComments = (s: string): string =>
  s.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8')

// ⚠️ 这两处断言的对象是「真代码」，必须读**剥掉注释**的版本：
//    mine-config.vue 里恰好有注释提到旧类名 `.mine-tpl-card`（说明为什么重构）。
const SELF = stripComments(read('admin/src/components/miniapp-builder/MineSkinCards.vue'))
const MINE_CONFIG = stripComments(read('admin/src/views/page-builder/mine-config.vue'))
// ⚠️ 这两个**不能**剥注释：下面靠注释里的中文标题定位端上函数（源码里没有别的锚点）
const MINIAPP_SYSTEM = read('miniapp/services/system.js')
const MINIAPP_WXML = read('miniapp/pages/mine/mine.wxml')

describe('外观皮肤：选择态判定（resolveMineSkinSelection）', () => {
  it('有 templateStyle → explicit，且复用别名映射（minimal/dark→basic、nuange→warm）', () => {
    expect(resolveMineSkinSelection({ templateStyle: 'basic' })).toMatchObject({
      key: 'basic',
      effective: 'basic',
      source: 'explicit',
    })
    expect(resolveMineSkinSelection({ templateStyle: 'member' }).key).toBe('member')
    // 旧别名必须与端上 system.js 的映射一致（两边都不能各写一份）
    expect(resolveMineSkinSelection({ templateStyle: 'minimal' }).key).toBe('basic')
    expect(resolveMineSkinSelection({ templateStyle: 'dark' }).key).toBe('basic')
    expect(resolveMineSkinSelection({ templateStyle: 'standard' }).key).toBe('basic')
    expect(resolveMineSkinSelection({ templateStyle: 'nuange' }).key).toBe('warm')
  })

  it('没有 templateStyle、只有颜色线索 → inferred，且不高亮任何卡', () => {
    const r = resolveMineSkinSelection({ themeColor: '#5B7FEA' })
    expect(r.source).toBe('inferred')
    // ⛔ 关键：不能替用户宣称他选过
    expect(r.key).toBeNull()
    // 端上只认 templateStyle，缺失即渲染 warm
    expect(r.effective).toBe('warm')
  })

  it('style=outline 也算颜色线索（旧配置的 outline 皮肤）', () => {
    expect(resolveMineSkinSelection({ style: 'outline' }).source).toBe('inferred')
  })

  it('什么都没有 → default，key 为 null，端上按 warm 渲染', () => {
    const r = resolveMineSkinSelection({})
    expect(r.source).toBe('default')
    expect(r.key).toBeNull()
    expect(r.effective).toBe('warm')
  })

  it('null / undefined 不抛异常', () => {
    expect(resolveMineSkinSelection(null).source).toBe('default')
    expect(resolveMineSkinSelection(undefined).key).toBeNull()
  })

  it('label 带皮肤名（面板要显示「当前使用：xxx」）', () => {
    expect(resolveMineSkinSelection({ templateStyle: 'warm' }).label).toContain(getMineStyleName('warm'))
    expect(getMineStyleName('member')).toBe('会员铂金')
  })
})

describe('与小程序端判定口径一致（防「预览≠真机」）', () => {
  it('端上只认 templateStyle，函数体内没有 themeColor 反推分支', () => {
    const i = MINIAPP_SYSTEM.indexOf('我的页布局皮肤')
    expect(i).toBeGreaterThan(-1)
    const block = MINIAPP_SYSTEM.slice(i, i + 800)
    expect(block).toMatch(/mine\.templateStyle/)
    // 该函数内不得按颜色反推（注释里写了「不再根据 themeColor 自动切」，代码也必须如此）
    expect(stripComments(block).split('\n').slice(0, 12).join('\n')).not.toMatch(/themeColor\s*===/)
  })

  it('端上三套皮肤的 key 与 admin 同集合', () => {
    const i = MINIAPP_SYSTEM.indexOf('function resolveMineStyleKey')
    const block = MINIAPP_SYSTEM.slice(i, MINIAPP_SYSTEM.indexOf('\n}', i))
    for (const k of ['warm', 'basic', 'member']) {
      expect(block).toContain(`'${k}'`)
    }
    expect(MINE_STYLE_TEMPLATES.map((t) => t.key).sort()).toEqual(['basic', 'member', 'warm'])
  })

  it('端上把皮肤渲染成 mn-page--{{styleKey}}（纯外观类，不含结构/菜单）', () => {
    expect(MINIAPP_WXML).toMatch(/mn-page--\{\{styleKey\}\}/)
  })
})

describe('区域说明「只调整外观，不改变菜单和功能」有数据支撑', () => {
  it('三套预设的数据形状里没有菜单 / 模块字段', () => {
    for (const k of ['warm', 'basic', 'member'] as const) {
      const keys = Object.keys(MINE_STYLE_PRESETS[k]).sort()
      expect(keys).toEqual(['showMemberCard', 'style', 'themeColor', 'themeColorSecondary'])
      expect(keys).not.toContain('menuItems')
      expect(keys).not.toContain('modules')
    }
  })

  it('文案逐字为「只调整外观，不改变菜单和功能。」', () => {
    expect(SELF).toContain('只调整外观，不改变菜单和功能。')
  })
})

describe('选择区布局（用户要求 1-4）', () => {
  const css = stripComments(SELF)

  it('桌面三列等宽 + gap 16px', () => {
    expect(css).toMatch(/grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/)
    expect(css).toMatch(/gap:\s*16px/)
  })

  it('窄屏降为两列、再窄单列（避免文字溢出）', () => {
    expect(css).toMatch(/@media \(max-width: 1180px\)[\s\S]{0,120}repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
    expect(css).toMatch(/@media \(max-width: 680px\)[\s\S]{0,120}grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  })

  it('去掉浏览器默认按钮外观（appearance: none）', () => {
    expect(css).toMatch(/appearance:\s*none/)
    expect(css).not.toMatch(/appearance:\s*auto/) // ← 注入验证用：改回 auto 必须报红
  })

  it('卡片是上下结构且色板固定高 → 三卡等高', () => {
    expect(css).toMatch(/\.skin__card\s*\{[^}]*flex-direction:\s*column/)
    expect(css).toMatch(/\.skin__swatch\s*\{[^}]*height:\s*66px/)
  })

  it('下半部名称与说明左对齐（不居中）', () => {
    expect(css).toMatch(/\.skin__card\s*\{[^}]*text-align:\s*left/)
  })

  it('选中态：橙色描边 + 对勾', () => {
    // 🔴 固定橙色：后台 classic 主题下 `--saas-accent` 是蓝的（#002fa7），跟它走会变成蓝描边
    expect(css).toMatch(/\.skin__card\.is-selected\s*\{[^}]*border-color:\s*var\(--skin-accent\)/)
    expect(SELF).toContain('skin__check')
    expect(SELF).toContain('✓')
    expect(SELF).toMatch(/:aria-pressed="selection\.key === s\.key"/)
  })

  it('选中橙**不跟随后台主题**（classic 蓝 / warm 橙两套主题都要是橙）', () => {
    expect(css).toMatch(/--skin-accent:\s*#E65308/)
    // 描边与对勾都必须取 --skin-accent，不得用 --saas-accent
    const selBlock = css.slice(css.indexOf('.skin__card.is-selected'), css.indexOf('.skin__card:focus-visible'))
    expect(selBlock).not.toMatch(/--saas-accent/)
    expect(css).toMatch(/\.skin__check\s*\{[^}]*background:\s*var\(--skin-accent\)/)
  })

  it('hover / 选中 / 键盘焦点三者分开表达', () => {
    expect(css).toMatch(/\.skin__card:hover\s*\{/)
    expect(css).toMatch(/\.skin__card:focus-visible\s*\{[^}]*outline:/)
  })

  it('统一内边距 / 圆角 / 浅色边框（不用默认按钮边框）', () => {
    const cardBlock = css.slice(css.indexOf('.skin__card {'), css.indexOf('.skin__card:hover'))
    expect(cardBlock).toMatch(/padding:\s*10px/)
    expect(cardBlock).toMatch(/border-radius:\s*var\(--saas-r-md\)/)
    expect(cardBlock).toMatch(/border:\s*1px solid var\(--saas-border\)/)
  })
})

describe('mine-config.vue 接线', () => {
  it('皮肤区改用组件渲染，旧的手写裸卡彻底移除', () => {
    expect(MINE_CONFIG).toContain('<MineSkinCards')
    expect(MINE_CONFIG).not.toContain('mine-tpl-card')
    expect(MINE_CONFIG).not.toContain('personalCenterTemplates')
    expect(MINE_CONFIG).not.toContain('selectedMineTemplate')
  })

  it('配色来源由 themeSource 判定并传给选择器', () => {
    expect(MINE_CONFIG).toContain(':theme-from-page="mineThemeFromPage"')
    expect(MINE_CONFIG).toMatch(/mineThemeFromPage = computed\([\s\S]{0,160}themeSource/)
  })

  it('页面独立配色态下选皮肤保留用户自定义主色', () => {
    const start = MINE_CONFIG.indexOf('function selectMineTemplate')
    expect(start).toBeGreaterThan(-1)
    const fn = MINE_CONFIG.slice(start, MINE_CONFIG.indexOf('async function onSave', start))
    expect(fn).toMatch(/normalizeMineThemeSource/)
    expect(fn).toMatch(/isPageTheme/)
    expect(fn).toMatch(/keepThemeColor/)
    expect(fn).toMatch(/keepThemeColorSecondary/)
  })
})
