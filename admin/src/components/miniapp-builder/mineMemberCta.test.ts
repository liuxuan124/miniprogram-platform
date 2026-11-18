import { describe, it, expect } from 'vitest'
import { MINE_TEMPLATES, getMineTemplate } from './mineTemplates'

/**
 * 「我的页」会员卡 CTA 文案解耦（2026-10-29）。
 *
 * 背景：`loginButtonText` 同时驱动顶部「用户头部」主登录按钮和下方「会员中心」
 * 卡片右侧按钮，未登录态上下相邻渲染出两个一模一样的实心橙色「登录」，
 * 主次不分、视觉层级冲突。现在新增独立字段 `memberCardButtonText`（缺省「去开通」）。
 *
 * 🔴 最关键的断言：**会员卡按钮绝不能等于登录按钮文案**（这就是那个 bug 本身）。
 */
describe('我的页 · 会员卡按钮文案解耦', () => {
  it('所有模板都有独立的 memberCardButtonText，缺省为「去开通」', () => {
    expect(MINE_TEMPLATES.length).toBeGreaterThan(0)
    for (const tpl of MINE_TEMPLATES) {
      expect(tpl.memberCardButtonText, `${tpl.key} 缺少 memberCardButtonText`).toBe('去开通')
    }
  })

  it('每个模板的会员卡按钮都不等于登录按钮（防回归核心断言）', () => {
    for (const tpl of MINE_TEMPLATES) {
      expect(
        tpl.memberCardButtonText,
        `${tpl.key}：会员卡按钮「${tpl.memberCardButtonText}」与登录按钮「${tpl.loginButtonText}」重复了`,
      ).not.toBe(tpl.loginButtonText)
    }
  })

  it('getMineTemplate 能取到带新字段的模板', () => {
    const warm = getMineTemplate('warm')
    expect(warm).toBeDefined()
    expect(warm!.loginButtonText).toBe('登录')
    expect(warm!.memberCardButtonText).toBe('去开通')
  })

  it('登录按钮文案在各模板之间保留差异（说明该字段没被误改）', () => {
    const labels = MINE_TEMPLATES.map((t) => t.loginButtonText)
    // 至少存在两种不同写法（warm=登录 / basic=立即登录 / ...）
    expect(new Set(labels).size).toBeGreaterThan(1)
  })
})
