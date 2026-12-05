import { describe, expect, it } from 'vitest'
import { mergeProductRecord, orderProductsByIds } from './product-cover'

describe('product-cover · 手动选品快照与真实商品合并', () => {
  it('saved 含「商品 50 / price:""」占位快照时，live 真数据必须覆盖它', () => {
    const saved = { id: '50', name: '商品 50', title: '商品 50', price: '', sales: 0, image: '' }
    const live = {
      id: 50,
      name: '跨境电商财税全链路工具包（124表+15份案例）',
      price: 9.9,
      sales: 12,
      mainImage: 'https://api.zfculture.site/uploads/product/2026-11-23/4f1e.png',
    }
    const ordered = orderProductsByIds(['50'], [saved], [live])
    expect(ordered).toHaveLength(1)
    expect(ordered[0].name).toBe('跨境电商财税全链路工具包（124表+15份案例）')
    expect(ordered[0].title).toBe('跨境电商财税全链路工具包（124表+15份案例）')
    expect(ordered[0].price).toBe(9.9)
    expect(ordered[0].sales).toBe(12)
    expect(ordered[0].image).toContain('4f1e.png')
  })

  it('即使 fresh 意外带回占位名或空价格，也不得覆盖已有的真实名称与价格', () => {
    const real = { id: '51', name: '跨境电商实战入门工具包（41份指南+9套Excel）', price: 9.9, sales: 8 }
    const placeholder = { id: '51', name: '商品 51', title: '商品 51', price: '', sales: 0, image: '' }
    const merged = mergeProductRecord(real, placeholder)!
    expect(merged.name).toBe('跨境电商实战入门工具包（41份指南+9套Excel）')
    expect(merged.title).toBe('跨境电商实战入门工具包（41份指南+9套Excel）')
    expect(merged.price).toBe(9.9)
  })
})
