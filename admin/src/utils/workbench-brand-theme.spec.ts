/**
 * 搭建工作台「全局品牌主色」+ 系统页配色继承 的契约测试（2026-10-11）
 * ============================================================================
 *
 * ## 这次修了什么（测试要防它回来）
 *
 * 用户报的三件事，查下来根因在**三个不同的地方**：
 *
 * 1. 「继承全局」时**只读**，且提示写「在「品牌导航」里改全局主色」——
 *    入口名写错了（工作台里那一步叫「配品牌」），而且**没有可点的入口**。
 * 2. **辅色被写成主色**：工作台把 `{ primaryColor: accent, secondaryColor: accent }`
 *    同时传给系统页组件、两处预览和版式缩略图。
 *    生产真值里主色 `#C2410C`、辅色 `#EA580C` 是两个色 ——
 *    于是「继承全局」的辅色、以及任何用 `secondary` 的地方全是错的。
 * 3. **主色读数取的是派生值**：`currentAccent()` 把 `getMiniSite('draft').theme`
 *    （live + site_builder_draft 覆盖层合并）排在真源 `miniappThemeConfig` 之前。
 *    覆盖层可能是过期副本，一旦带旧值这里就显示旧值 ——
 *    而面板上看不出区别（项目里已记录过同类事故）。
 *
 * 外加两条口径修正：保存提示不再声称「发布后线上生效」
 * （这几个键是后端 RUNTIME_PUBLIC_CONFIG_KEYS，端上读的是表值），
 * 以及版式装饰色「不跟随品牌色」要写在界面上。
 *
 * ## 为什么两端各写一份却必须对锁
 *
 * `resolveMineEffectiveTheme` 在 admin（`types/miniapp.ts`）与端上
 * （`miniapp/services/system.js`）各有一份实现 —— 小程序端不能 require TS。
 * 两份一旦漂移，就是「后台显示继承全局、真机还在用页面覆盖色」。
 * 端上那份可以被 require（是 CommonJS 服务模块），所以这里做**真行为对锁**，
 * 而不是只比字符串。
 *
 * @author 2026-10-11
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  resolveMineEffectiveTheme,
  resolveLoginEffectiveTheme,
} from '@/types/miniapp'
// 🔴 品牌默认色必须取这一套（与端上 theme-core.js 对锁）；`@/types/miniapp` 的同名常量是克莱因蓝的另一套
import { DEFAULT_THEME, BRAND_FALLBACK_THEME } from '@/utils/theme'

const require = createRequire(import.meta.url)
const __dirname = dirname(fileURLToPath(import.meta.url))
// 端侧是 CommonJS，直接 require 真实文件（不是 mock）
const sys = require(join(__dirname, '../../../miniapp/services/system.js'))

const HUB = readFileSync(join(__dirname, '../views/mini/appearance-hub.vue'), 'utf8')
const MINE_CFG = readFileSync(
  join(__dirname, '../components/miniapp-builder/MinePageConfig.vue'),
  'utf8',
)
const LOGIN_CFG = readFileSync(
  join(__dirname, '../components/miniapp-builder/LoginPageConfig.vue'),
  'utf8',
)
const STYLE_CARDS = readFileSync(
  join(__dirname, '../components/miniapp-builder/MineStyleCards.vue'),
  'utf8',
)

/** 造一份「用户改过不少东西」的配置 —— 未使用，仅保留说明性注释位 */
/**
 * 🔴 下面所有 `not.toContain` 都必须先**剥注释**。
 * 这些文件里保留着「原来写的是什么」的说明性注释（本轮修复的取证），
 * 不剥就会把注释里的旧文案当成真文案，永远误报 —— 这个坑本项目踩过 4 次。
 */
function stripComments(src: string): string {
  return src
    .replace(/<!--[\s\S]*?-->/g, '') // 模板注释
    .replace(/\/\*[\s\S]*?\*\//g, '') // 块注释
    .replace(/^[ \t]*\/\/.*$/gm, '') // 整行行注释
    .replace(/\/\/.*$/gm, '') // 行尾行注释
}

const HUB_CODE = stripComments(HUB)
const MINE_CFG_CODE = stripComments(MINE_CFG)
const LOGIN_CFG_CODE = stripComments(LOGIN_CFG)

/* ================= ① 两端继承规则逐项一致（真行为对锁） ================= */

describe('「我的页」生效主题：两端行为逐项一致', () => {
  const GLOBAL = { primaryColor: '#C2410C', secondaryColor: '#EA580C' }

  const CASES: Array<[string, any]> = [
    ['继承（缺省）', {}],
    ['继承（显式）', { themeSource: 'inherit' }],
    ['页面覆盖（主色+辅色）', { themeSource: 'page', themeColor: '#1D4ED8', themeColorSecondary: '#7C3AED' }],
    ['页面覆盖（只有主色）', { themeSource: 'page', themeColor: '#1D4ED8' }],
    ['页面覆盖但主色为空 → 回落全局', { themeSource: 'page', themeColor: '', themeColorSecondary: '#7C3AED' }],
    ['页面覆盖但主色是空白串 → 回落全局', { themeSource: 'page', themeColor: '   ' }],
    ['脏 themeSource → 当继承', { themeSource: 'weird', themeColor: '#1D4ED8' }],
    ['null 配置', null],
  ]

  for (const [name, cfg] of CASES) {
    it(`${name}：两端 primary/secondary/source 完全一致`, () => {
      const a = resolveMineEffectiveTheme(cfg, GLOBAL)
      const b = sys.resolveMineEffectiveTheme(cfg, GLOBAL)
      expect(b).toEqual(a)
    })
  }

  it('🔴 继承时必须拿到**辅色**，不能拿主色顶替（本轮修的 bug）', () => {
    const admin = resolveMineEffectiveTheme({ themeSource: 'inherit' }, GLOBAL)
    const mini = sys.resolveMineEffectiveTheme({ themeSource: 'inherit' }, GLOBAL)
    expect(admin.primary).toBe('#C2410C')
    expect(admin.secondary).toBe('#EA580C')
    expect(admin.secondary).not.toBe(admin.primary)
    expect(mini.secondary).toBe('#EA580C')
  })

  it('页面覆盖只填主色时，辅色回落全局辅色（不是回落主色）', () => {
    const r = resolveMineEffectiveTheme(
      { themeSource: 'page', themeColor: '#1D4ED8' },
      GLOBAL,
    )
    expect(r).toMatchObject({ primary: '#1D4ED8', secondary: '#EA580C', source: 'page' })
  })

  it('全局主题缺失时两端都不抛错，且结果一致', () => {
    for (const g of [null, undefined, {}, { primaryColor: '#111111' }]) {
      const a = resolveMineEffectiveTheme({ themeSource: 'inherit' }, g as never)
      const b = sys.resolveMineEffectiveTheme({ themeSource: 'inherit' }, g)
      expect(b).toEqual(a)
    }
  })
})

describe('「登录页」生效主题：两端行为逐项一致', () => {
  const GLOBAL = { primaryColor: '#C2410C', secondaryColor: '#EA580C' }
  const CASES: Array<[string, any]> = [
    ['继承（缺省）', {}],
    ['页面覆盖', { themeSource: 'page', themeColor: '#0F766E', themeColorSecondary: '#134E4A' }],
    ['页面覆盖但主色空', { themeSource: 'page', themeColor: '' }],
    ['脏值', { themeSource: 'x' }],
  ]
  for (const [name, cfg] of CASES) {
    it(`${name}：两端一致`, () => {
      expect(sys.resolveLoginEffectiveTheme(cfg, GLOBAL)).toEqual(
        resolveLoginEffectiveTheme(cfg, GLOBAL),
      )
    })
  }
})

/* ================= ② 辅色不得再被主色顶替（源级锁） ================= */

describe('工作台：全局主题取值', () => {
  it('🔴 不存在 `secondaryColor: accent` 这种「辅色=主色」写法', () => {
    // 三处历史传参：sysGlobalTheme / MinePagePreview / LoginPagePreview
    expect(HUB).not.toMatch(/secondaryColor:\s*accent\b/)
    expect(HUB).not.toMatch(/secondary:\s*accent\b/)
    // 版式缩略图的调色板同样不许把辅色写成主色
    expect(HUB).not.toMatch(/palette="\{\{?\s*primary:\s*accent/)
  })

  it('辅色真源是 miniappThemeConfig.secondaryColor，并回落品牌兜底辅色', () => {
    expect(HUB).toMatch(/secondary:\s*hex6\(raw\?\.secondaryColor\)/)
    expect(HUB).toMatch(/themeConfig\.value\.secondary \|\| BRAND_FALLBACK_THEME\.secondaryColor/)
    expect(BRAND_FALLBACK_THEME.secondaryColor).toBe('#EA580C')
    expect(BRAND_FALLBACK_THEME.primaryColor).toBe('#C2410C')
    // 与端上 theme-core.js 的兜底逐字一致（暖橙）
    expect(DEFAULT_THEME.primaryColor).toBe('#C2410C')
    expect(DEFAULT_THEME.secondaryColor).toBe('#EA580C')
  })

  it('🔴 品牌兜底色取与端上对锁的那套（@/utils/theme），不用 types/miniapp 的克莱因蓝', () => {
    for (const [name, src] of [['工作台', HUB], ['我的页', MINE_CFG], ['登录页', LOGIN_CFG]] as const) {
      expect(src, `${name} 应 import BRAND_FALLBACK_THEME from '@/utils/theme'`).toMatch(
        /import \{ BRAND_FALLBACK_THEME \} from '@\/utils\/theme'/,
      )
    }
    // 不得再从 types/miniapp 取出同名常量（两套同名默认色 =「后台蓝、真机橙」的根源）
    expect(MINE_CFG).not.toMatch(/DEFAULT_THEME,\s*\} from '@\/types\/miniapp'/)
    expect(LOGIN_CFG).not.toMatch(/DEFAULT_THEME,\s*\} from '@\/types\/miniapp'/)
    expect(HUB).not.toMatch(/DEFAULT_THEME,.*\} from '@\/types\/miniapp'/)
    // 兜底色只允许有一处定义：BRAND_FALLBACK_THEME 从 DEFAULT_THEME 收窄而来
    expect(readFileSync(join(__dirname, 'theme.ts'), 'utf8')).toMatch(
      /BRAND_FALLBACK_THEME = DEFAULT_THEME as unknown as/,
    )
  })

  it('系统页组件与两处预览、缩略图统一走 sysGlobalTheme / thumbPalette（不再各自拼对象）', () => {
    const uses = HUB.match(/:global-theme="sysGlobalTheme"/g) || []
    expect(uses.length).toBe(2) // 我的页 + 登录页
    expect(HUB).toContain('@goto-brand="onGotoBrand"')
    expect(HUB).toContain(':theme="sysGlobalTheme"')
    expect(HUB).toContain(':palette="thumbPalette"')
  })
})

/* ================= ③ 主色读数：真源优先 ================= */

describe('工作台：主色读数以真源为先', () => {
  it('🔴 miniappThemeConfig 必须排在 site.theme 之前', () => {
    const fnStart = HUB.indexOf('function currentAccent')
    expect(fnStart).toBeGreaterThan(-1)
    const body = HUB.slice(fnStart, fnStart + 900)
    const realIdx = body.indexOf('themeConfig.value.primary')
    const derivedIdx = body.indexOf('site.value.theme')
    expect(realIdx).toBeGreaterThan(-1)
    expect(derivedIdx).toBeGreaterThan(-1)
    expect(realIdx).toBeLessThan(derivedIdx)
  })

  it('真源为空时才回落派生态，最后回落品牌兜底主色', () => {
    const body = HUB.slice(HUB.indexOf('function currentAccent'), HUB.indexOf('function currentAccent') + 900)
    expect(body).toContain('BRAND_FALLBACK_THEME.primaryColor')
  })
})

/* ================= ④ 「继承全局」必须有可操作入口 ================= */

describe('「继承全局」的入口与文案', () => {
  for (const [name, src] of [['我的页', MINE_CFG_CODE], ['登录页', LOGIN_CFG_CODE]] as const) {
    it(`${name}：不再指向不存在的「品牌导航」`, () => {
      expect(src).not.toContain('在「品牌导航」里改全局主色')
    })
    it(`${name}：如实写出入口名「配品牌」并给出跳转事件`, () => {
      expect(src).toContain('前往「配品牌」修改')
      expect(src).toContain("'goto-brand'")
      expect(src).toContain("emit('goto-brand')")
    })
    it(`${name}：继承态同时展示主色与辅色（继承口径可见）`, () => {
      expect(src).toContain('全局主色')
      expect(src).toContain('全局辅色')
      expect(src).toContain('globalTheme.secondaryColor')
    })
    it(`${name}：写明生效顺序与装饰色边界`, () => {
      expect(src).toContain('生效顺序')
      expect(src).toContain('不跟随品牌色')
    })
  }

  it('工作台接住 goto-brand：跳第②步「配品牌」，并提示未保存改动', () => {
    expect(HUB).toMatch(/function onGotoBrand\(\)/)
    expect(HUB).toMatch(/goStep\('brand'\)/)
    // 有未保存品牌改动时必须提示（不静默切走）
    expect(HUB).toMatch(/if \(brandDirty\.value\)/)
  })
})

/* ================= ⑤ 草稿 vs 线上：文案不得再说反 ================= */

describe('保存提示与「预览 / 手机端」口径', () => {
  it('🔴 不再声称「发布后线上生效 / 发布后生效」', () => {
    expect(HUB_CODE).not.toContain('品牌配置已存入草稿')
    expect(HUB_CODE).not.toContain('系统页配置已存入草稿')
    expect(HUB_CODE).not.toContain('改动存入草稿，发布后生效')
    // 文件头的「保存语义」也不得再把品牌与导航并成一类
    expect(HUB_CODE).not.toMatch(/导航 \/ 品牌 \/ 功能开关/)
  })

  it('如实说明端上读取时机与缓存（含 10 分钟）', () => {
    expect(HUB).toContain('小程序端下次拉取配置后生效')
    expect(HUB).toContain('端上缓存最长 10 分钟')
  })

  it('明确区分「本页草稿预览」与手机端线上配置', () => {
    expect(HUB).toContain('本页草稿预览')
    expect(HUB).toContain('未保存也会跟着变')
  })
})

/* ================= ⑥ 装饰色边界要写在界面上 ================= */

describe('版式装饰色的明确标识', () => {
  it('页面样式区块写明装饰色不跟随品牌主色', () => {
    expect(STYLE_CARDS).toContain('不跟随品牌主色')
    expect(STYLE_CARDS).toContain('装饰色')
  })
})
