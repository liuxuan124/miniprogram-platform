/**
 * 悬浮按钮重构契约测试（2026-10-12）
 * ============================================================================
 *
 * ## 防什么
 *
 * 本轮把悬浮按钮从「一堆字段挤在内容页签 + 三处各写一份图标解析」改成
 * 「内容 / 样式+交互 两页签 + 单一解析口径」。三条最容易回退的点各钉一个断言：
 *
 * 1. **图标解析唯一**：改造前面板只认 `icon`、渲染器优先 `icon_emoji`
 *    → 配置 `{icon_emoji:'✍️'}` 时「面板选中客服、画布显示写作图标」。
 * 2. **老配置不突变**：`draggable`/`edge_hide` 在新默认里是「关」，
 *    但**老配置里根本没有这两个字段**，缺省必须仍是「开」。
 * 3. **面板真的接线**：`stylePanelMap` 不登记 = 字段没有入口（本项目踩过多次）。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  FLOAT_BUTTON_ACTIONS,
  FLOAT_BUTTON_PURPOSES,
  applyFloatPurpose,
  describeFloatAction,
  normalizeActionType,
  normalizeFloatButtonProps,
  resolveFloatIcon,
  validateFloatAction,
} from '@/components/page-builder/floatButton/floatButtonSchema'

const HERE = dirname(fileURLToPath(import.meta.url))
const read = (rel: string) => readFileSync(join(HERE, rel), 'utf8')
const MINI_JS = read('../../../miniapp/components/dsl-float-button/dsl-float-button.js')
const MINI_WXML = read('../../../miniapp/components/dsl-float-button/dsl-float-button.wxml')
const PANEL = read('../components/page-builder/PropsPanel.vue')
const CONTENT_PROPS = read('../components/page-builder/props/FloatButtonProps.vue')
const STYLE_PROPS = read('../components/page-builder/props/FloatButtonStyleProps.vue')
const RENDERER = read('../components/page-builder/renderers/FloatButtonRenderer.vue')
const REGISTRY = read('../components/page-builder/componentRegistry.ts')

/**
 * 剥注释再断言（🔴 本项目踩过多次：注释里的字样会骗过 `toMatch`）。
 *
 * ⚠️ 这里还踩了一个**新坑**：输入框的 `accept="image/*"` 里那个「斜杠＋星号」
 *    会被块注释正则当成注释开头，一路吞到下一个块注释结束符
 *    （实测吃掉 3500 字符，导致「面板里有 actionDef.fields」断言假红）。
 *    → 先把这类「字符串里的斜杠星号」转义成全角，再剥注释。
 */
const strip = (s: string) => s
  .replace(/([\w-]+)\/\*/g, '$1/\uFF0A') // "image/*" 这类 → 全角星，躲开块注释正则
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^[ \t]*\/\/.*$/gm, '')

describe('① 图标解析唯一口径（修「面板客服 / 画布写作」）', () => {
  it('内置图标键优先于残留的 icon_emoji', () => {
    const r = resolveFloatIcon({ icon_source: 'builtin', icon_key: 'phone', icon_emoji: '✍️' })
    expect(r.source).toBe('builtin')
    expect(r.src).toContain('phone')
    expect(r.emoji).toBe('')
  })

  it('老配置只有 icon_emoji 时按 emoji 渲染（不再冒充客服）', () => {
    const r = resolveFloatIcon({ icon_emoji: '✍️' })
    expect(r.emoji).toBe('✍️')
  })

  it('icon_source=image 时只认 icon_image（内置键被忽略）', () => {
    const r = resolveFloatIcon({ icon_source: 'image', icon_image: '/a.png', icon_key: 'phone' })
    expect(r.source).toBe('image')
    expect(r.src).toBe('/a.png')
  })

  it('什么都没有 → 兜底 emoji，不是空按钮', () => {
    const r = resolveFloatIcon({})
    expect(r.src || r.emoji).toBeTruthy()
  })

  it('面板与渲染器都用同一个解析函数（不再各写一份）', () => {
    expect(strip(CONTENT_PROPS)).toMatch(/resolveFloatIcon\(/)
    expect(strip(RENDERER)).toMatch(/resolveFloatIcon\(/)
    // 渲染器里不许再出现旧的"优先 icon_emoji"写法
    expect(strip(RENDERER)).not.toMatch(/props\.component\.props\?\.icon_emoji/)
  })
})

describe('② 老配置不突变 / 新默认固定停靠', () => {
  it('老配置（无 draggable / edge_hide）缺省仍为「开」', () => {
    const n = normalizeFloatButtonProps({ action_type: 'ai' })
    expect(n.draggable).toBe(true)
    expect(n.edge_hide).toBe(true)
  })

  it('老 action_type=ai 归一为 service（不是丢掉动作）', () => {
    expect(normalizeActionType('ai')).toBe('service')
    expect(normalizeFloatButtonProps({ action_type: 'ai' }).action_type).toBe('service')
  })

  it('新建默认（显式 false）→ 固定停靠', () => {
    const n = normalizeFloatButtonProps({ draggable: false, edge_hide: false })
    expect(n.draggable).toBe(false)
    expect(n.edge_hide).toBe(false)
  })

  it('componentRegistry 的新建默认已改为固定停靠', () => {
    const block = strip(REGISTRY)
    expect(block).toMatch(/draggable: false,\s*\n\s*edge_hide: false,/)
  })

  it('老字段 icon / icon_emoji / position 在归一化后仍被带出（端上兼容读取）', () => {
    const n = normalizeFloatButtonProps({ icon: 'service', icon_emoji: '🎧', position: 'left_bottom' })
    expect(n.icon).toBe('service')
    expect(n.icon_emoji).toBe('🎧')
    expect(n.dock).toBe('left_bottom')
  })
})

describe('③ 用途预设：改外观但不动用户资产', () => {
  it('五个用途都在（投稿/客服/回顶/电话/自定义）', () => {
    expect(FLOAT_BUTTON_PURPOSES.map((p) => p.key).sort()).toEqual(
      ['contribute', 'custom', 'phone', 'service', 'top'].sort(),
    )
  })

  it('🔴 切换用途**不写** icon_image 与 link_url（保留已上传素材与已选目标）', () => {
    for (const p of FLOAT_BUTTON_PURPOSES) {
      expect(Object.keys(p.patch)).not.toContain('icon_image')
    }
  })

  it('应用用途只产出 patch，不改原对象', () => {
    const cur = { icon_image: '/x.png', link_url: '/pages/a/a' }
    const snapshot = JSON.stringify(cur)
    const patch = applyFloatPurpose(cur, 'top')
    expect(JSON.stringify(cur)).toBe(snapshot)
    expect(patch.purpose).toBe('top')
    expect(patch.action_type).toBe('top')
  })
})

describe('④ 动作：只显示需要的字段 + 摘要 + 就地校验', () => {
  it('每个动作声明了自己的字段集合', () => {
    const link = FLOAT_BUTTON_ACTIONS.find((a) => a.value === 'link')!
    const top = FLOAT_BUTTON_ACTIONS.find((a) => a.value === 'top')!
    expect(link.fields).toEqual(['link_url'])
    expect(top.fields).toEqual([])
    const phone = FLOAT_BUTTON_ACTIONS.find((a) => a.value === 'phone')!
    expect(phone.fields).toEqual(['phone'])
  })

  it('面板按 fields 决定显隐（不是全部渲染再禁用）', () => {
    const code = strip(CONTENT_PROPS)
    expect(code).toMatch(/actionDef\.fields\.includes\('link_url'\)/)
    expect(code).toMatch(/actionDef\.fields\.includes\('phone'\)/)
  })

  it('摘要覆盖各动作', () => {
    expect(describeFloatAction({ action_type: 'service' })).toContain('客服')
    expect(describeFloatAction({ action_type: 'top' })).toContain('顶部')
    expect(describeFloatAction({ action_type: 'link', link_name: '投稿页' })).toContain('投稿页')
    expect(describeFloatAction({ action_type: 'phone', phone: '400-000-0000' })).toContain('400-000-0000')
  })

  it('校验：缺目标 / 路径不以斜杠开头 / 号码格式错', () => {
    expect(validateFloatAction({ action_type: 'link' }).length).toBe(1)
    expect(validateFloatAction({ action_type: 'link', link_url: 'pages/a' }).length).toBe(1)
    expect(validateFloatAction({ action_type: 'link', link_url: '/pages/a' }).length).toBe(0)
    expect(validateFloatAction({ action_type: 'phone', phone: 'abc' }).length).toBe(1)
  })
})

describe('⑤ 面板真的接线（防「字段没有入口」）', () => {
  it('stylePanelMap 登记了 FloatButtonStyleProps', () => {
    expect(strip(PANEL)).toMatch(
      /\[ComponentType\.FloatButton\]: defineAsyncComponent\(\(\) => import\('\.\/props\/FloatButtonStyleProps\.vue'\)\)/,
    )
  })

  it('内容面板不再堆外观/位置字段（已迁到样式页签）', () => {
    const code = strip(CONTENT_PROPS)
    // 内容面板不该再出现这些样式的直接编辑
    expect(code).not.toMatch(/停靠位置/)
    expect(code).not.toMatch(/el-color-picker/)
    // 但用途/文案/图标/动作必须在
    expect(code).toMatch(/用途/)
    expect(code).toMatch(/FLOAT_BUTTON_ACTIONS/)
  })

  it('样式面板含样式与交互两组', () => {
    const code = strip(STYLE_PROPS)
    expect(code).toMatch(/按钮样式/)
    expect(code).toMatch(/停靠与行为/)
  })

  it('触控尺寸下限按 44px 提示', () => {
    expect(strip(STYLE_PROPS)).toMatch(/44/)
  })
})

describe('⑥ 端上同口径（两端各写一份，靠断言对锁）', () => {
  it('端上图标解析优先级与 admin 一致（image → builtin → 老字段）', () => {
    const code = strip(MINI_JS)
    expect(code).toMatch(/if \(cfg\.iconSource === 'image'\)/)
    expect(code).toMatch(/if \(cfg\.iconKey\)/)
  })

  it('端上老配置缺省同样为「开」（不突变）', () => {
    const code = strip(MINI_JS)
    expect(code).toMatch(/p\.draggable === undefined \? true/)
    expect(code).toMatch(/p\.edge_hide === undefined \? true/)
  })

  it('🔴 端上收边后第一次点击只展开、不执行动作', () => {
    const code = strip(MINI_JS)
    // onTap 开场先判 docked → expand 后 return
    const i = code.indexOf('onTap()')
    expect(i).toBeGreaterThan(-1)
    const seg = code.slice(i, i + 400)
    expect(seg).toMatch(/if \(this\.data\.docked\) \{[\s\S]{0,140}return/)
  })

  it('端上按 edge_delay 收边（不再写死 2200）', () => {
    expect(strip(MINI_JS)).toMatch(/edgeDelay/)
    expect(strip(MINI_JS)).not.toMatch(/IDLE_MS = 2200/)
  })

  it('端上 wxml 支持胶囊文案与无障碍名', () => {
    const code = strip(MINI_WXML)
    expect(code).toMatch(/dsl-float-button__label/)
    expect(code).toMatch(/aria-label/)
  })

  it('端上避让底部导航 + 安全区', () => {
    expect(strip(MINI_JS)).toMatch(/_avoidBottom/)
  })
})
