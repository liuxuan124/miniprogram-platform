import { describe, it, expect } from 'vitest'
import { shouldRenderTitle, stripEllipsis } from './postTitle'

/**
 * 社区动态卡片「标题 / 正文」去重（2026-10-30）。
 *
 * 🔴 这个 Bug 的形态：同一句话一粗一细连排两遍。
 *    根因是 title 常由 textContent 截取而来，却被当成独立标题再渲染一次。
 */
describe('社区动态：标题是否独立渲染', () => {
  it('title 为空 → 不渲染标题', () => {
    expect(shouldRenderTitle('', '正文内容')).toBe(false)
    expect(shouldRenderTitle(null, '正文内容')).toBe(false)
    expect(shouldRenderTitle('   ', '正文内容')).toBe(false)
    expect(shouldRenderTitle(undefined, undefined)).toBe(false)
  })

  it('正文以 title 开头（典型截取场景）→ 不渲染标题', () => {
    const content = '今天在星球里分享一个跨境选品的方法论，主要讲三点'
    const title = '今天在星球里分享一个跨境选品的方法论'
    expect(content.startsWith(title)).toBe(true)
    expect(shouldRenderTitle(title, content)).toBe(false)
  })

  it('title 带省略号、正文不带 → 仍判定为重复', () => {
    const content = '今天在星球里分享一个跨境选品的方法论，主要讲三点'
    const title = '今天在星球里分享一个跨境选品的方法论…'
    expect(shouldRenderTitle(title, content)).toBe(false)
  })

  it('title 带 ... 与正文带 … 混用 → 仍判定为重复', () => {
    const title = '跨境财税知识库上线了...'
    const content = '跨境财税知识库上线了…（详细内容见正文）'
    expect(shouldRenderTitle(title, content)).toBe(false)
  })

  it('真正独立的标题 → 渲染（标题与正文语义不同）', () => {
    expect(shouldRenderTitle('本周选品复盘', '这周测试了 12 个品类，转化最好的是家居。')).toBe(true)
  })

  it('有标题但无正文 → 标题照常渲染', () => {
    expect(shouldRenderTitle('独立标题', '')).toBe(true)
    expect(shouldRenderTitle('独立标题', null)).toBe(true)
  })

  it('正文与标题完全相等 → 视为重复，不重复渲染', () => {
    expect(shouldRenderTitle('一样的话', '一样的话')).toBe(false)
  })

  it('只有前缀重合但正文并非截取（首句相同后分叉）→ 仍判重复（保守去重）', () => {
    // 这是刻意的保守取舍：宁可少显示一个标题，也不让同一句话出现两遍
    expect(shouldRenderTitle('开场白', '开场白之后是完全不同的内容')).toBe(false)
  })

  it('stripEllipsis 只剥首尾，不动中间', () => {
    expect(stripEllipsis('…标题…')).toBe('标题')
    expect(stripEllipsis('...标题...')).toBe('标题')
    expect(stripEllipsis('  标题  ')).toBe('标题')
    expect(stripEllipsis('前…后')).toBe('前…后')
  })

  it('空白差异不影响判定（首尾空格）', () => {
    expect(shouldRenderTitle('  标题  ', '  标题后面还有正文  ')).toBe(false)
  })
})
