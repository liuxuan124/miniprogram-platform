import { describe, expect, it } from 'vitest'
import { allowMenuItem } from './menuFilter'
import type { MenuGateContext } from './menuFilter'

function ctx(overrides: Partial<MenuGateContext> = {}): MenuGateContext {
  return {
    modulesLoaded: true,
    isModuleEnabled: () => true,
    roles: ['super_admin'],
    hasAnyPerm: () => true,
    ...overrides,
  }
}

/**
 * 2026-11-18「商业变现首次进入只剩 2 项、F5 才出 7 项」的回归锁。
 *
 * 根因是「模块开关未就绪」被当成「模块全关」：`DEFAULT_MODULES` 里 product=false，
 * 于是「商业变现」下 5 个带 featureModule:'product' 的入口第一次全被过滤，
 * 只剩没挂门控的「卡券中心」「增长数据」。
 */
describe('allowMenuItem · 模块开关未就绪必须 fail-open', () => {
  const gated = { title: '收入概览', featureModule: 'product' }

  it('开关未就绪 + 开关值为关闭 → 仍可见（未知 ≠ 关闭）', () => {
    const c = ctx({ modulesLoaded: false, isModuleEnabled: () => false })
    expect(allowMenuItem(gated, c)).toBe(true)
  })

  it('开关已就绪 + 该模块关闭 → 隐藏', () => {
    const c = ctx({ modulesLoaded: true, isModuleEnabled: () => false })
    expect(allowMenuItem(gated, c)).toBe(false)
  })

  it('开关已就绪 + 该模块开启 → 可见', () => {
    const c = ctx({ modulesLoaded: true, isModuleEnabled: () => true })
    expect(allowMenuItem(gated, c)).toBe(true)
  })

  it('未挂 featureModule 的项不受模块开关影响（卡券中心/增长数据）', () => {
    const c = ctx({ modulesLoaded: true, isModuleEnabled: () => false })
    expect(allowMenuItem({ title: '卡券中心' }, c)).toBe(true)
    expect(allowMenuItem({ title: '增长数据' }, c)).toBe(true)
  })

  it('5 个带 product 门的入口在未就绪时全部放行（= 用户看到的 7 项）', () => {
    const commerce = [
      { title: '收入概览', featureModule: 'product' },
      { title: '商品管理', featureModule: 'product' },
      { title: '订单管理', featureModule: 'product', permissions: ['order:list'] },
      { title: '卡券中心' },
      { title: '渠道管理', featureModule: 'product' },
      { title: '增长数据' },
      { title: '交易设置', featureModule: 'product' },
    ]
    const c = ctx({ modulesLoaded: false, isModuleEnabled: () => false })
    expect(commerce.filter((item) => allowMenuItem(item, c))).toHaveLength(7)
  })
})

describe('allowMenuItem · 角色与权限码', () => {
  it('角色不命中 → 隐藏（管理员账号仅超管可见）', () => {
    const item = { title: '管理员账号', roles: ['super_admin'] }
    expect(allowMenuItem(item, ctx({ roles: ['operator'] }))).toBe(false)
    expect(allowMenuItem(item, ctx({ roles: ['operator', 'super_admin'] }))).toBe(true)
  })

  it('权限码任一命中即可见', () => {
    const item = { title: '用户列表', permissions: ['user:list', 'member:list'] }
    const c = ctx({ hasAnyPerm: (perms) => perms.includes('user:list') })
    expect(allowMenuItem(item, c)).toBe(true)
  })

  it('权限码全不命中 → 隐藏', () => {
    const item = { title: '用户列表', permissions: ['user:list'] }
    expect(allowMenuItem(item, ctx({ hasAnyPerm: () => false }))).toBe(false)
  })
})
