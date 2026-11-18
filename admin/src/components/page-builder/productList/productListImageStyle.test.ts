import { describe, it, expect } from 'vitest'
import {
  PRODUCT_LIST_DEFAULT_PROPS,
  PRODUCT_IMAGE_ASPECT_OPTIONS,
  PRODUCT_IMAGE_FIT_OPTIONS,
  normalizeProductListProps,
  resolveImageAspectCss,
} from './productListSchema'

/**
 * 商品列表「图片比例 / 填充方式」（2026-10-29）。
 *
 * 背景：渲染器原先把网格图容器写死 `aspect-ratio: 16/9` + `object-fit: cover`，
 * 1:1 电商主图 / 带标题的竖版海报上下被裁（lx：「商品封面图展示不全、文字被切半」）。
 * 现在两个字段由运营在样式面板选，缺省 1:1 + contain。
 *
 * 🔴 重点覆盖「向后兼容」：存量草稿没有这两个键，必须落到 1:1 + contain。
 */
describe('商品列表图片设置', () => {
  it('默认值是 1:1 + contain（符合主流电商主图规范）', () => {
    expect(PRODUCT_LIST_DEFAULT_PROPS.image_aspect_ratio).toBe('1:1')
    expect(PRODUCT_LIST_DEFAULT_PROPS.image_fit).toBe('contain')
  })

  it('存量草稿（无两个新键）归一化后落到 1:1 + contain', () => {
    // 模拟线上已有的老 props：只有老字段
    const legacy = {
      layout: 'grid',
      columns: 2,
      item_gap: 8,
      image_border_radius: 0,
      title_font_size: 14,
    }
    const cfg = normalizeProductListProps(legacy)
    expect(cfg.image_aspect_ratio).toBe('1:1')
    expect(cfg.image_fit).toBe('contain')
  })

  it('显式配置会被保留', () => {
    const cfg = normalizeProductListProps({
      image_aspect_ratio: '3:4',
      image_fit: 'cover',
    })
    expect(cfg.image_aspect_ratio).toBe('3:4')
    expect(cfg.image_fit).toBe('cover')
  })

  it('非法值回落默认值（不能把脏数据透传到渲染器）', () => {
    const cfg = normalizeProductListProps({
      image_aspect_ratio: '7:3',
      image_fit: 'fill',
    })
    expect(cfg.image_aspect_ratio).toBe('1:1')
    expect(cfg.image_fit).toBe('contain')
  })

  it('resolveImageAspectCss 映射正确，auto 返回空串', () => {
    expect(resolveImageAspectCss('1:1')).toBe('1 / 1')
    expect(resolveImageAspectCss('4:3')).toBe('4 / 3')
    expect(resolveImageAspectCss('3:4')).toBe('3 / 4')
    expect(resolveImageAspectCss('16:9')).toBe('16 / 9')
    // auto = 不限制比例 → 空串，渲染器据此写 'auto' 让容器自然撑开
    expect(resolveImageAspectCss('auto')).toBe('')
  })

  it('选项清单一共 5 种比例 / 2 种填充，且与归一化白名单一致', () => {
    expect(PRODUCT_IMAGE_ASPECT_OPTIONS.map((o) => o.value)).toEqual([
      '1:1', '4:3', '3:4', '16:9', 'auto',
    ])
    expect(PRODUCT_IMAGE_FIT_OPTIONS.map((o) => o.value)).toEqual(['contain', 'cover'])
  })

  it('归一化是幂等的（跑两次结果一致）', () => {
    const once = normalizeProductListProps({ image_aspect_ratio: '4:3', image_fit: 'cover' })
    const twice = normalizeProductListProps(once as unknown as Record<string, unknown>)
    expect(twice.image_aspect_ratio).toBe(once.image_aspect_ratio)
    expect(twice.image_fit).toBe(once.image_fit)
  })
})
