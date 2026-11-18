import { describe, it, expect } from 'vitest'
import { normalizeCouponProps, COUPON_DEFAULT_PROPS } from './couponSchema'

/**
 * 锁「优惠券字号改了没反应」的回归（2026-11-17）。
 *
 * 根因：样式面板 CouponStyleForm 按**新字段名**写（title_size / amount_size /
 * desc_size），而 normalizeCouponProps 只读**旧字段名**（title_font_size /
 * amount_font_size / desc_font_size）→ 面板写进去的键被归一化忽略，恒回落默认值，
 * 表现为「拖了字号滑块马上跳回默认」「面额字号改不了」。
 *
 * 修法：归一化**双名兼容**（新名优先、旧名兜底），端上 coupon-props.js 同规则。
 */
describe('优惠券字号双名兼容（面板写新名 / 老 DSL 存旧名）', () => {
  it('读新字段名：title_size / amount_size / desc_size', () => {
    const cfg = normalizeCouponProps({ title_size: 18, amount_size: 30, desc_size: 14 })
    expect(cfg.title_size).toBe(18)
    expect(cfg.amount_size).toBe(30)
    expect(cfg.desc_size).toBe(14)
  })

  it('读旧字段名：title_font_size / amount_font_size / desc_font_size（向后兼容）', () => {
    const cfg = normalizeCouponProps({
      title_font_size: 18,
      amount_font_size: 30,
      desc_font_size: 14,
    })
    expect(cfg.title_size).toBe(18)
    expect(cfg.amount_size).toBe(30)
    expect(cfg.desc_size).toBe(14)
  })

  it('新名与旧名同时存在时，新名优先', () => {
    const cfg = normalizeCouponProps({ amount_size: 30, amount_font_size: 20 })
    expect(cfg.amount_size).toBe(30)
  })

  it('desc 旧别名 subtitle_font_size 仍被识别', () => {
    const cfg = normalizeCouponProps({ subtitle_font_size: 14 })
    expect(cfg.desc_size).toBe(14)
  })

  it('都缺失时回落默认值（不清空输入框后卡在最小值）', () => {
    const cfg = normalizeCouponProps({})
    expect(cfg.title_size).toBe(COUPON_DEFAULT_PROPS.title_size)
    expect(cfg.amount_size).toBe(COUPON_DEFAULT_PROPS.amount_size)
    expect(cfg.desc_size).toBe(COUPON_DEFAULT_PROPS.desc_size)
  })

  it('非法值 / 越界值被夹紧到区间', () => {
    const cfg = normalizeCouponProps({ amount_size: 999, title_size: 'abc' })
    expect(cfg.amount_size).toBe(36) // AMOUNT_SIZE.max
    expect(cfg.title_size).toBe(COUPON_DEFAULT_PROPS.title_size) // 非法回落
  })
})
