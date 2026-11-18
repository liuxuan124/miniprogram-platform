/**
 * 「阴影能力」两端对锁 + 幽灵阴影回归（2026-10-11）
 * ============================================================================
 *
 * ## 这次修了什么
 *
 * 用户报「小程序顶部有明显深色阴影，但卡片阴影已是 none，找不到地方关」。
 * 追下来是**能力清单与渲染器不同口径**造成的「幽灵阴影」：
 *
 *   · 后台的「外观 → 卡片阴影」只对 `styleCapability.SHADOW_TYPES` 里的组件渲染控件；
 *   · 而两端渲染器**无条件**消费 `style.shadow_*`。
 *
 * 于是清单外组件（本例是 `note_feed` 笔记瀑布流）只要历史数据里残留了
 * `style.shadow_x/y/blur/spread/color`，就会「后台看不见控件、两端照常渲染阴影」——
 * 运营看得见阴影，却找不到任何地方能关掉它。
 *
 * 实测生产 page 29 的 note_feed.style 就是这种残留：
 *   `{shadow_x:0, shadow_y:4, shadow_blur:16, shadow_spread:0, shadow_color:"rgb(30, 21, 42)"}`
 *   （数值正好等于面板「暖调」预设，只是颜色被改过；而 SHADOW_TYPES 不含 note_feed）
 *
 * 修法：两端**同一份清单**做门禁 —— 清单外组件一律不合成/不注入阴影。
 *
 * ## 为什么必须对锁
 *
 * 清单在两端各写一份（小程序端不能 require TS）。一旦漂移，就会重现
 * 「后台不显示控件、真机却渲染阴影」这一类不可见 bug —— 所以这里**逐项比对**。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { SHADOW_TYPES, supportsShadow } from '../components/page-builder/styleCapability'

const __dirname = dirname(fileURLToPath(import.meta.url))
const read = (p: string) => readFileSync(join(__dirname, p), 'utf8')

const RENDER_JS = read('../../../miniapp/utils/render.js')
const DSL_RENDERER_JS = read('../../../miniapp/components/dsl-renderer/dsl-renderer.js')
const BASE_RENDERER = read('../components/page-builder/renderers/BaseRenderer.vue')
const BLOCK_NODE_RENDERER = read('../components/page-builder/BlockNodeRenderer.vue')
const COMPONENT_ITEM = read('../components/page-builder/ComponentItem.vue')

function stripComments(src: string): string {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')
    .replace(/\/\/.*$/gm, '')
}

/** 从端上 render.js 里抽出 SHADOW_TYPES 字面量 */
function miniappShadowTypes(): string[] {
  const m = RENDER_JS.match(/const SHADOW_TYPES = \[([\s\S]*?)\]/)
  if (!m) return []
  return m[1]
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean)
}

/* ================= ① 两端清单逐项一致 ================= */

describe('阴影能力清单两端对锁', () => {
  it('端上能解析出清单（防止正则失效导致「零项」静默通过）', () => {
    const list = miniappShadowTypes()
    expect(list.length).toBeGreaterThan(5)
  })

  it('🔴 端上 SHADOW_TYPES == 后台 SHADOW_TYPES（集合相等，顺序无关）', () => {
    const a = [...SHADOW_TYPES].map(String).sort()
    const b = miniappShadowTypes().sort()
    expect(b).toEqual(a)
  })

  it('笔记流（note_feed）不在清单里 —— 这是本次问题的组件', () => {
    expect(SHADOW_TYPES.map(String)).not.toContain('note_feed')
    expect(miniappShadowTypes()).not.toContain('note_feed')
    expect(supportsShadow('note_feed')).toBe(false)
  })

  it('清单里的代表项仍支持阴影（防止清单被清空）', () => {
    for (const t of ['article_feed', 'article_list', 'product_list', 'category_nav']) {
      expect(supportsShadow(t), t).toBe(true)
    }
  })
})

/* ================= ② 两端都真的做了门禁 ================= */

describe('门禁确实生效（两端）', () => {
  it('端上 parseStyle 按 type 判定 shadowAllowed 且合成处有 && 条件', () => {
    const code = stripComments(RENDER_JS)
    expect(code).toMatch(/const shadowAllowed = !type \|\| SHADOW_TYPE_SET\.has\(type\)/)
    expect(code).toMatch(/if \(hasShadow && shadowAllowed\)/)
  })

  it('端上 dsl-renderer 把 type 传给了 parseStyle（不传就退化成无门禁）', () => {
    const code = stripComments(DSL_RENDERER_JS)
    expect(code).toMatch(/parseStyle\(\s*normalized\.style \|\| component\.style \|\| \{\}\s*,\s*\{\s*type:\s*normalized\.type\s*\}\s*\)/)
  })

  it('后台 BaseRenderer 用 supportsShadow 门禁，且注入 --component-shadow 在条件内', () => {
    const code = stripComments(BASE_RENDERER)
    expect(code).toMatch(/if \(supportsShadow\(props\.componentType\)\)/)
    expect(code).toMatch(/style\['--component-shadow'\]/)
    // 注入语句必须在条件块内：把「门禁行」到「--component-shadow」之间的文本取出来看缩进层级
    const gate = code.indexOf('if (supportsShadow(props.componentType))')
    const inject = code.indexOf("style['--component-shadow']")
    expect(gate).toBeGreaterThan(-1)
    expect(inject).toBeGreaterThan(gate)
  })

  it('后台 BlockNodeRenderer 同样门禁（另存为区块走的是这条渲染路径）', () => {
    const code = stripComments(BLOCK_NODE_RENDERER)
    expect(code).toMatch(/if \(supportsShadow\(String\(props\.node\.type\)\)\)/)
  })

  it('后台 ComponentItem 把 component.type 传给了 BaseRenderer（否则 props.componentType 恒空）', () => {
    const code = stripComments(COMPONENT_ITEM)
    expect(code).toMatch(/:component-type="String\(component\.type\)"/)
  })
})

/* ================= ③ 平台与路由：胶囊避让（同一轮修的） ================= */

describe('顶部胶囊避让（同一轮修，锁住回归）', () => {
  const DSL_TAB_PAGE = read('../../../miniapp/utils/dsl-tab-page.js')

  it('自定义导航页留「状态栏 + 导航栏」整条，而不是只留状态栏', () => {
    const code = stripComments(DSL_TAB_PAGE)
    expect(code).toMatch(/statusPadPx = useCustomNav && !hasBrandHeader \? layout\.totalHeight : 0/)
  })

  it('🔴 不再退回只留 statusBarHeight（那样搜索按钮会压住微信胶囊）', () => {
    const code = stripComments(DSL_TAB_PAGE)
    expect(code).not.toMatch(/statusPadPx = useCustomNav && !hasBrandHeader \? layout\.statusBarHeight/)
  })

  it('totalHeight 的定义确实含导航栏高（nav-layout）', () => {
    const nav = stripComments(read('../../../miniapp/utils/nav-layout.js'))
    expect(nav).toMatch(/totalHeight: statusBarHeight \+ navBarHeight/)
  })
})

/* ================= ④ 封面加载失败必须回退（不放大空白） ================= */

describe('笔记流封面失败回退（同一轮修）', () => {
  const NF_WXML = read('../../../miniapp/components/dsl-note-feed/dsl-note-feed.wxml')
  const NF_JS = read('../../../miniapp/components/dsl-note-feed/dsl-note-feed.js')
  const NF_WXSS = read('../../../miniapp/components/dsl-note-feed/dsl-note-feed.wxss')

  it('封面 <image> 绑了 binderror 且带上 index', () => {
    const code = stripComments(NF_WXML)
    expect(code).toMatch(/binderror="onCoverError"/)
    expect(code).toMatch(/data-index="\{\{index\}\}"/)
  })

  it('失败时清掉 cover_url（从而走 __art--empty 占位）', () => {
    const code = stripComments(NF_JS)
    expect(code).toMatch(/onCoverError\(e\)/)
    // 按索引路径增量写回 displayData[${idx}]，只改当前卡片不重传整表
    expect(code).toMatch(/\[`displayData\[\$\{idx\}\]\.cover_url`\]:\s*''/)
    expect(code).toMatch(/this\.setData\(\{[\s\S]*?displayData\[\$\{idx\}\]\.cover_url/)
  })

  it('__art--empty 确实会塌陷（padding-top 归零 + 固定高），不是又一个 125% 盒子', () => {
    const m = NF_WXSS.match(/\.dsl-note-feed__art--empty\s*\{([^}]*)\}/)
    expect(m).not.toBeNull()
    expect(m![1]).toMatch(/padding-top:\s*0/)
    expect(m![1]).toMatch(/height:\s*\d+rpx/)
  })

  it('默认比例盒仍是 125%（别把正常卡片的封面比例改掉）', () => {
    const m = NF_WXSS.match(/\.dsl-note-feed__art\s*\{([^}]*)\}/)
    expect(m).not.toBeNull()
    expect(m![1]).toMatch(/padding-top:\s*125%/)
  })
})

/* ============================================================================
 * ⑤ 端上门禁「接通」回归（2026-10-11 二次修复，v176 现场）
 * ----------------------------------------------------------------------------
 * 🔴 上次修完为什么线上还有阴影？
 *    门禁写在 `parseStyle(style, options)` 里：`shadowAllowed = !type || SHADOW_TYPES.has(type)`。
 *    但 `dsl-renderer._normalizeByType` **先**给 `component.styleString` 赋了值
 *    （`parseStyle(shellStyle)`，**没传 type**），`_processComponent` 里那行
 *    `normalized.styleString || parseStyle(..., { type })` 就永远走 `||` 左边 ——
 *    门禁代码在、却从不执行。全仓 21 个调用点只有 1 个传了 type。
 *
 * 🔴 上次的断言为什么没抓到？
 *    只锁了 `parseStyle(normalized.style || component.style || {}, { type })` **这一处存在**，
 *    没锁「**上游预计算路径也必须传 type**」——断言太弱 = 假绿。
 *    所以这里补两条：① 行为级（真跑 parseStyle）② 负向断言（不许出现无 type 的外壳调用）。
 * ========================================================================== */

describe('端上门禁接通（v176 现场回归）', () => {
  const req = createRequire(import.meta.url)
  const renderMod = req('../../../miniapp/utils/render.js')
  const parseStyle = renderMod.parseStyle

  /** page 29 v176 里 note_feed 的真实残留值 */
  const V176_SHADOW = {
    shadow_x: 0,
    shadow_y: 4,
    shadow_blur: 16,
    shadow_spread: 0,
    shadow_color: 'rgb(30, 21, 42)',
  }

  it('行为：note_feed 的真实残留阴影**不再**合成 box-shadow', () => {
    const out = String(parseStyle({ ...V176_SHADOW }, { type: 'note_feed' }))
    expect(out).not.toContain('box-shadow')
  })

  it('行为：对照 —— 清单内组件（article_feed）仍照常合成（门禁没被改成一刀切）', () => {
    const out = String(parseStyle({ ...V176_SHADOW }, { type: 'article_feed' }))
    expect(out).toContain('box-shadow')
  })

  it('行为：漏传 type 时会退化成「无门禁」（这就是上次的漏洞形态）', () => {
    const out = String(parseStyle({ ...V176_SHADOW }))
    expect(out).toContain('box-shadow')
  })

  it('🔴 dsl-renderer 的外壳调用必须带 type（负向断言：不许残留无 type 的写法）', () => {
    const code = stripComments(DSL_RENDERER_JS)
    expect(code).not.toMatch(/parseStyle\(shellStyle\)/)
    expect(code).not.toMatch(/parseStyle\(warmShell\)/)
    expect(code).toMatch(/parseStyle\(shellStyle, \{ type \}\)/)
  })

  it('🔴 render.js 主渲染路径与 updateComponent 必须带 type', () => {
    const code = stripComments(RENDER_JS)
    expect(code).not.toMatch(/parseStyle\(component\.style \|\| \{\}\)/)
    expect(code).toMatch(/parseStyle\(component\.style \|\| \{\}, \{ type: component\.type \}\)/)
    expect(code).toMatch(/parseStyle\(innerStyle, \{ type: component\.type \}\)/)
    expect(code).not.toMatch(/parseStyle\(updatedStyle\)/)
  })
})
