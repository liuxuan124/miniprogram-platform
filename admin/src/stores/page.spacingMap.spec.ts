import { describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { usePageStore } from './page'

/**
 * 🔴 契约测试：间距（margin / padding）四向的读写映射。
 *
 * 背景（2026-10-06）：属性面板把整个 `style` 对象直接当
 * CompactSpacingBox 的 modelValue 传下去，而组件内部按
 * `top / right / bottom / left` 取值 —— 但 store 里存的是
 * `margin_top / margin_right / ...`（扁平键，前缀写在键名里）。
 *
 * 于是每次都读到 `undefined`，被 `num()` 兜底成 0：
 * **面板四向恒显 0**，且改任一值会把另外三向真的抹成同一个数。
 * 更隐蔽的是：用户「改左边」→ 代码把 top/right/bottom 也一起回写，
 * 于是「上8 右16 下8 左16」被压成四个 16，**数据被静默改坏**。
 *
 * 这里锁住三件事：
 *  ① 读映射：style 的扁平键能正确摊平成 { top, right, bottom, left }
 *  ② 写映射：局部 patch 只影响被改的那一向，其余三向原样保留
 *  ③ 切换组件会清掉间距高亮（否则高亮会挂到别的组件上）
 */

/** 造一个带**非对称**四向值的页面 —— 非对称才能测出「有没有误伤别向」 */
function makePage(margin: Record<string, number>, padding: Record<string, number> = {}) {
  return {
    id: 1,
    name: '间距测试页',
    type: 'home',
    path: 'pages/index/index',
    status: 'draft',
    dsl: {
      version: 1,
      page: { id: 1, name: '间距测试页', type: 'home', path: 'pages/index/index' },
      components: [
        {
          id: 'c1',
          type: 'note_feed',
          props: {},
          style: { ...margin, ...padding },
        },
      ],
    },
  } as any
}

function freshStore(page: any) {
  setActivePinia(createPinia())
  const store = usePageStore()
  store.setCurrentPage(page)
  store.selectComponent('c1')
  return store
}

/** 与 PropsPanel 中 spacingView() 相同的读映射（保持两边同规则） */
function spacingView(style: Record<string, unknown>, prefix: 'margin' | 'padding') {
  return {
    top: Number(style[`${prefix}_top`] ?? 0) || 0,
    right: Number(style[`${prefix}_right`] ?? 0) || 0,
    bottom: Number(style[`${prefix}_bottom`] ?? 0) || 0,
    left: Number(style[`${prefix}_left`] ?? 0) || 0,
  }
}

/** 与 PropsPanel 中 applySpacingPatch() 相同的写映射 */
function applySpacingPatch(
  style: Record<string, any>,
  prefix: 'margin' | 'padding',
  patch: Record<string, number | undefined>,
) {
  const next: Record<string, any> = { ...style }
  const SIDES = ['top', 'right', 'bottom', 'left'] as const
  SIDES.forEach((side) => {
    const v = patch[side]
    if (v === undefined) return
    next[`${prefix}_${side}`] = Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0
  })
  return next
}

describe('间距四向映射（2026-10-06 回归）', () => {
  it('读映射：扁平键能摊平成四向，非对称值不被抹平', () => {
    const style = { margin_top: 8, margin_right: 16, margin_bottom: 8, margin_left: 16 }
    expect(spacingView(style, 'margin')).toEqual({ top: 8, right: 16, bottom: 8, left: 16 })
  })

  it('读映射：缺字段按 0 处理，不产生 NaN / undefined', () => {
    const view = spacingView({ margin_top: 12 }, 'margin')
    expect(view).toEqual({ top: 12, right: 0, bottom: 0, left: 0 })
    Object.values(view).forEach((v) => expect(Number.isFinite(v)).toBe(true))
  })

  it('读映射：外边距的合法负值必须保留（负 margin 用于重叠）', () => {
    const style = { margin_top: -30, margin_bottom: -20, margin_left: 0, margin_right: 0 }
    const view = spacingView(style, 'margin')
    expect(view.top).toBe(-30)
    expect(view.bottom).toBe(-20)
  })

  it('写映射：只改一向时，另外三向原样保留（不整包回写）', () => {
    const style = { margin_top: 8, margin_right: 16, margin_bottom: 8, margin_left: 16 }
    const next = applySpacingPatch(style, 'margin', { left: 24 })
    expect(next).toEqual({
      margin_top: 8,
      margin_right: 16,
      margin_bottom: 8,
      margin_left: 24,
    })
  })

  it('写映射：patch 里带 undefined 的键不得删掉原值', () => {
    // 这是本次 Bug 的第二个面：updateComponentStyle 见到 undefined 会 delete 该键，
    // 整包回写就会把「用户没碰过的三向」当成清空删掉。
    const style = { margin_top: 8, margin_right: 16, margin_bottom: 8, margin_left: 16 }
    const next = applySpacingPatch(style, 'margin', { top: 0, right: undefined, bottom: undefined, left: undefined })
    expect(next.margin_top).toBe(0)
    expect(next.margin_right).toBe(16)
    expect(next.margin_bottom).toBe(8)
    expect(next.margin_left).toBe(16)
  })

  it('写映射：四向联动时四个键一起改', () => {
    const style = { margin_top: 8, margin_right: 16, margin_bottom: 8, margin_left: 16 }
    const next = applySpacingPatch(style, 'margin', { top: 20, right: 20, bottom: 20, left: 20 })
    expect(spacingView(next, 'margin')).toEqual({ top: 20, right: 20, bottom: 20, left: 20 })
  })

  it('内边距与外边距互不干扰（各自独立的前缀）', () => {
    const style = { margin_top: 8, padding_top: 12 }
    const next = applySpacingPatch(style, 'padding', { top: 4 })
    expect(next.margin_top).toBe(8)
    expect(next.padding_top).toBe(4)
  })

  it('端到端：store 上只改一向，其余三向存活（对照本次修复前的行为）', () => {
    const store = freshStore(makePage({ margin_top: 8, margin_right: 16, margin_bottom: 8, margin_left: 16 }))
    const style = (store.selectedComponent?.style || {}) as Record<string, any>
    store.updateComponentStyle('c1', applySpacingPatch(style, 'margin', { left: 24 }))
    expect(spacingView((store.selectedComponent?.style || {}) as Record<string, unknown>, 'margin')).toEqual({
      top: 8,
      right: 16,
      bottom: 8,
      left: 24,
    })
  })

  it('切换组件会清掉间距高亮，避免高亮挂到别的组件上', () => {
    const store = freshStore(makePage({ margin_top: 8 }))
    store.setSpacingFocus({ kind: 'margin', side: 'top' })
    expect(store.spacingFocus).toEqual({ kind: 'margin', side: 'top' })
    store.selectComponent('c2')
    expect(store.spacingFocus).toBeNull()
  })

  it('高亮信号不进 DSL，不影响保存与重载', () => {
    const store = freshStore(makePage({ margin_top: 8 }))
    store.setSpacingFocus({ kind: 'margin', side: 'bottom' })
    // 高亮是纯 UI 状态：DSL 里不能出现任何 spacingFocus 痕迹
    expect(JSON.stringify(store.dsl)).not.toContain('spacingFocus')
    // 取消后也要干净
    store.setSpacingFocus(null)
    expect(store.spacingFocus).toBeNull()
  })
})
