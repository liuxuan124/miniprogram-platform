/**
 * 「星球动态流」样式配置新增字段的契约锁（2026-10-11）
 * ============================================================================
 *
 * 本次给该组件补两件运营一直缺的东西：
 *   ① **整条标签栏背景** `tabStyle.bar_bg`（三态：未设置 / 透明 / 颜色）
 *   ② **列表外侧留白** `cardStyle.container_pad`（四向 + 联动）
 * 并修掉属性面板底部两处 96px 死留白。
 *
 * ## 这个测试防的是什么
 *
 * 1. **「未设置」被写成「透明」**：两者语义差很远 —— 未设置时吸顶条要用主题
 *    不透明底挡住滚上来的卡片；透明时内容直接从标签栏后面透出来。
 *    若归一化把空串兜底成 'transparent'，运营点「清除」会变成「透明」，
 *    而且分不清是配置还是 bug。
 * 2. **四向被洗平**：`container_pad` 默认是 `上0/右16/下0/左16`（非四向一致），
 *    归一化若「取 top 抹平四向」，默认值会被改成 0/0/0/0 → 卡片贴边。
 * 3. **双重留白**：横向留白从「写死在卡片 margin」搬到「容器 padding」，
 *    两边都留就是 容器 16 + 卡片 16 = 32。这条靠源级锁保证卡片 margin 已归零。
 * 4. **面板接线漏项**：字段加了但渲染器不读 = 「配了没反应」且不报错。
 *    面板 / 渲染器 / 端上三处都锁。
 * 5. **96px 死留白回归**：那两处 padding 是给早已改位置的悬浮层留的，
 *    同时出现会让面板底部空出近 190px。
 *
 * ## 为什么端侧用「读源码 + 正则」而不是 require
 *
 * `miniapp/components/dsl-planet-feed/dsl-planet-feed.js` 顶层调用 `Component({...})`，
 * Node 里 require 会因 `Component is not defined` 直接抛错。
 * 端侧也不能 require TS。所以行为锁放在后台（真函数），
 * 端侧只锁「同一规则/同一默认值/同一条接线」——两把锁合起来才是完整的。
 *
 * @author 2026-10-11
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  PLANET_BAR_BG_TRANSPARENT,
  PLANET_CONTAINER_PAD_DEFAULT,
  PLANET_CONTAINER_PAD_MAX,
  isPlanetSpacingUniform,
  normalizePlanetCardStyle,
  normalizePlanetTabStyle,
  planetSpacingCss,
} from './preview-planet'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FEED_DIR = join(__dirname, '../../../miniapp/components/dsl-planet-feed')
const feedJs = readFileSync(join(FEED_DIR, 'dsl-planet-feed.js'), 'utf8')
const feedWxml = readFileSync(join(FEED_DIR, 'dsl-planet-feed.wxml'), 'utf8')
const planetWxss = readFileSync(join(__dirname, '../../../miniapp/styles/planet-blocks.wxss'), 'utf8')
const renderer = readFileSync(
  join(__dirname, '../components/page-builder/renderers/PlanetFeedRenderer.vue'),
  'utf8',
)
const styleProps = readFileSync(
  join(__dirname, '../components/page-builder/props/PlanetFeedStyleProps.vue'),
  'utf8',
)
const propsPanel = readFileSync(
  join(__dirname, '../components/page-builder/PropsPanel.vue'),
  'utf8',
)

/* ======================= ① 标签栏背景 ======================= */

describe('星球动态流 · 标签栏背景 bar_bg', () => {
  it('未设置一律归一到空串，绝不兜底成 transparent', () => {
    expect(normalizePlanetTabStyle(undefined).bar_bg).toBe('')
    expect(normalizePlanetTabStyle({}).bar_bg).toBe('')
    expect(normalizePlanetTabStyle({ bar_bg: null }).bar_bg).toBe('')
    expect(normalizePlanetTabStyle({ bar_bg: undefined }).bar_bg).toBe('')
    // 全空白也算未设置（输入框清空后可能留空格）
    expect(normalizePlanetTabStyle({ bar_bg: '   ' }).bar_bg).toBe('')
  })

  it('显式透明与具体颜色都原样保留', () => {
    expect(normalizePlanetTabStyle({ bar_bg: 'transparent' }).bar_bg).toBe('transparent')
    expect(normalizePlanetTabStyle({ bar_bg: '#fff7ec' }).bar_bg).toBe('#fff7ec')
    expect(normalizePlanetTabStyle({ bar_bg: 'rgba(255,255,255,0.5)' }).bar_bg)
      .toBe('rgba(255,255,255,0.5)')
  })

  it('哨兵值就是 CSS 原生的 transparent（面板/渲染器/端上共用同一字面量）', () => {
    expect(PLANET_BAR_BG_TRANSPARENT).toBe('transparent')
  })

  it('旧配置（无该字段）其余字段完全不受影响', () => {
    const t = normalizePlanetTabStyle({
      variant: 'line', inherit_brand: true, active_bg: '#111',
      active_text: '#222', text: '#333', sticky: false,
      sticky_offset_mode: 'manual', sticky_offset: 88,
    })
    expect(t).toEqual({
      variant: 'line', inherit_brand: true, active_bg: '#111', active_text: '#222',
      text: '#333', bar_bg: '', sticky: false,
      sticky_offset_mode: 'manual', sticky_offset: 88,
    })
  })
})

/* ======================= ② 列表外侧留白 ======================= */

describe('星球动态流 · 列表外侧留白 container_pad', () => {
  it('未设置 → 上0/右16/下0/左16（= 改动前写死在卡片 margin 里的横向留白）', () => {
    expect(normalizePlanetCardStyle(undefined).container_pad).toEqual(PLANET_CONTAINER_PAD_DEFAULT)
    expect(PLANET_CONTAINER_PAD_DEFAULT).toEqual({ top: 0, right: 16, bottom: 0, left: 16 })
    // 配了别的卡字段也不影响它的默认
    expect(normalizePlanetCardStyle({ padding: 20, radius: 0 }).container_pad)
      .toEqual(PLANET_CONTAINER_PAD_DEFAULT)
  })

  it('部分设置只改那一边，不把四向洗平', () => {
    expect(normalizePlanetCardStyle({ container_pad: { top: 8 } }).container_pad)
      .toEqual({ top: 8, right: 16, bottom: 0, left: 16 })
    expect(normalizePlanetCardStyle({ container_pad: { right: 0, left: 0 } }).container_pad)
      .toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
    expect(normalizePlanetCardStyle({ container_pad: { top: 6, right: 6, bottom: 6, left: 6 } }).container_pad)
      .toEqual({ top: 6, right: 6, bottom: 6, left: 6 })
  })

  it('逐边夹到 0~40，脏值回落该边默认', () => {
    const c = normalizePlanetCardStyle({
      container_pad: { top: 999, right: -5, bottom: 'x', left: 12.6 },
    }).container_pad
    expect(c.top).toBe(PLANET_CONTAINER_PAD_MAX)
    expect(c.right).toBe(0)
    expect(c.bottom).toBe(0) // 非数字 → 该边默认 0
    expect(c.left).toBe(13) // 四舍五入
    // right 脏值回落的是 right 的默认 16，而不是 0
    expect(normalizePlanetCardStyle({ container_pad: { right: 'abc' } }).container_pad.right).toBe(16)
  })

  it('四向一致判定 + CSS 简写顺序为 上 右 下 左', () => {
    expect(isPlanetSpacingUniform({ top: 4, right: 4, bottom: 4, left: 4 })).toBe(true)
    expect(isPlanetSpacingUniform({ top: 4, right: 4, bottom: 4, left: 8 })).toBe(false)
    expect(isPlanetSpacingUniform(PLANET_CONTAINER_PAD_DEFAULT)).toBe(false)
    expect(planetSpacingCss({ top: 1, right: 2, bottom: 3, left: 4 })).toBe('1px 2px 3px 4px')
  })

  it('旧配置的其余卡片字段不受影响（兼容）', () => {
    const c = normalizePlanetCardStyle({
      margin_bottom: 20, padding: 8, radius: 8, shadow: 'medium', image_ratio: 'auto',
    })
    expect(c.margin_bottom).toBe(20)
    expect(c.padding).toBe(8)
    expect(c.radius).toBe(8)
    expect(c.shadow).toBe('medium')
    expect(c.image_ratio).toBe('auto')
  })
})

/* ======================= ③ 面板 / 渲染器接线 ======================= */

describe('星球动态流 · 后台接线（面板与渲染器）', () => {
  it('样式面板已提供两个新字段的控件', () => {
    expect(styleProps).toContain('bar_bg')
    expect(styleProps).toContain('isBarTransparent')
    expect(styleProps).toContain('onBarTransparentToggle')
    expect(styleProps).toContain('container_pad')
    expect(styleProps).toContain('CompactSpacingBox')
    // 四向分别设置时只 emit 变动的那一边 → 必须与当前值合并后整对象回写
    expect(styleProps).toContain('...cardStyle.value.container_pad')
  })

  it('渲染器读这两个字段并下发到正确节点', () => {
    // 标签栏底色：内联 background（内联优先级要能压过 CSS 兜底）
    expect(renderer).toContain('ts.value.bar_bg')
    expect(renderer).toMatch(/s\.background = bg/)
    // 列表外侧留白：落到卡片区容器
    expect(renderer).toContain('planetSpacingCss')
    expect(renderer).toContain('feedStyle')
  })

  it('吸顶判据由 [style] 属性选择器改为 is-offset 类（否则「只配底色」会被误判为下沉）', () => {
    expect(renderer).toContain('is-offset')
    expect(renderer).not.toContain('.is-sticky[style]')
    expect(renderer).not.toContain('is-sticky[style]')
  })

  it('横向留白不再写死在卡片上（否则容器 + 卡片双重留白）', () => {
    expect(renderer).not.toContain('margin: `0 16px ')
    expect(renderer).toMatch(/margin: `0 0 \$\{cardCfg\.value\.margin_bottom\}px`/)
  })
})

/* ======================= ④ 右栏面板死留白 ======================= */

describe('装修器右侧属性面板 · 底部死留白', () => {
  it('根容器不再吃掉 96px 高度', () => {
    expect(propsPanel).not.toContain('padding: 0 16px 96px')
  })

  it('滚动层不再在末尾留 96px', () => {
    expect(propsPanel).not.toContain('padding-bottom: 96px')
  })
})

/* ======================= ⑤ 跨端同规则（源级锁） ======================= */

describe('星球动态流 · 跨端同规则（源级锁）', () => {
  it('端侧 normalizeTabStyle 读取 bar_bg 且空值归一到空串（不兜底 transparent）', () => {
    expect(feedJs).toMatch(
      /barBg:\s*String\(o\.bar_bg == null \? '' : o\.bar_bg\)\.trim\(\)/,
    )
  })

  it('端侧四向默认值与上限和后台完全一致', () => {
    expect(feedJs).toMatch(/top:\s*clampNum\(o\.top,\s*0,/)
    expect(feedJs).toMatch(/right:\s*clampNum\(o\.right,\s*16,/)
    expect(feedJs).toMatch(/bottom:\s*clampNum\(o\.bottom,\s*0,/)
    expect(feedJs).toMatch(/left:\s*clampNum\(o\.left,\s*16,/)
    const m = feedJs.match(/CONTAINER_PAD_MAX\s*=\s*(\d+)/)
    expect(Number(m?.[1])).toBe(PLANET_CONTAINER_PAD_MAX)
  })

  it('端侧渲染链路已接线：行内样式预拼并落到 scroll-view 与卡片区容器', () => {
    expect(feedJs).toContain('segsStyleInline(')
    expect(feedJs).toContain('containerPadInline(')
    expect(feedWxml).toContain('style="{{segsStyle}}"')
    expect(feedWxml).toContain('style="{{feedStyle}}"')
    // 吸顶 top 必须走 segsStyle（不能留旧的 WXML 现拼）
    expect(feedWxml).not.toContain("top:' + stickyTop")
  })

  it('端侧横向留白已从卡片 margin 搬到容器 padding', () => {
    expect(planetWxss).toMatch(/\.pl-fd\s*\{[\s\S]*?margin:\s*0 0 24rpx;/)
    expect(planetWxss).not.toMatch(/\.pl-fd\s*\{[\s\S]*?margin:\s*0 32rpx 24rpx;/)
    expect(planetWxss).toMatch(/\.pl-feed-wrap\s*\{[\s\S]*?box-sizing:\s*border-box;/)
  })
})
