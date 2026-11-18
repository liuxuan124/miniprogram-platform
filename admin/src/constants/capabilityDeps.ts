/**
 * 业务能力 → 受影响的「系统页模块 / 系统页菜单 / 底部导航入口」
 * ============================================================================
 *
 * 2026-10-07 第二轮改造：能力层与系统页层、导航层**必须独立**。
 * 但"独立"不等于"互不相关" —— 需求六要求能力变化时能**说清楚影响到什么**，
 * 并让用户点「去处理」就地跳过去处理。
 *
 * ## 这份表只登记**有代码证据**的映射
 *
 * 需求明令「复用项目现有方案和功能定义，不新增假功能」「现有数据无法判断来源时
 * 采用保守合并策略」。所以下面每一条都能指到现有实现，**没有推测出来的依赖**：
 *
 * | 能力 | 证据 |
 * |--|--|
 * | `member` | `stores/feature-modules.ts` 的 `isMemberEntry()`：id/url 含 `member-center` |
 * | `planet` | 同文件的 `isPlanet()`（`/pages/planet/planet`）与 `syncTabbarForPlanetModule()` |
 * | `product` | 同文件的 `isProductTabItem()`：tabRoute 含 `shop` / `knowledge-mall`，或第 4 槽位 |
 * | `order`  | `components/miniapp-builder/mineTemplates.ts` 菜单库真实路径 `/pkg-trade/order-list/order-list` |
 * | `coupon` | 同上，`/pkg-user/coupon-list/coupon-list` |
 *
 * ⚠️ 菜单/导航匹配一律用**路径片段**而不是中文标题：
 *    标题用户随时能改（「我的订单」→「订单」），改了就不该失去依赖关系。
 *
 * ⚠️ 能力未登记 ≠ 没有影响，只表示**当前代码里找不到可依赖的结构化证据**。
 *    这种一律不猜，面板也不会替它编影响范围。
 */

import type { MineModuleKey } from '@/types/miniapp'

export interface CapabilityImpact {
  /** 受影响的我的页模块（key 与 `MINE_MODULE_KEYS` 一致） */
  modules: MineModuleKey[]
  /** 受影响的系统页菜单：按 url / id **片段**匹配 */
  menuMatchers: string[]
  /** 受影响的底部导航入口：按 tabRoute / slotRoute / pagePath **片段**匹配 */
  navMatchers: string[]
}

/** 影响面登记表（缺省 = 无已登记影响） */
export const CAPABILITY_IMPACT: Record<string, CapabilityImpact> = {
  member: {
    modules: ['memberCard'],
    menuMatchers: ['member-center'],
    navMatchers: ['member-center'],
  },
  planet: {
    modules: ['myPlanet'],
    menuMatchers: ['/pages/planet/planet'],
    navMatchers: ['/pages/planet/planet'],
  },
  product: {
    modules: [],
    menuMatchers: [],
    navMatchers: ['shop', 'knowledge-mall'],
  },
  order: {
    modules: [],
    menuMatchers: ['/pkg-trade/order-list'],
    navMatchers: [],
  },
  coupon: {
    modules: [],
    menuMatchers: ['/pkg-user/coupon-list'],
    navMatchers: [],
  },
}

export function impactOf(capabilityKey: string): CapabilityImpact {
  return CAPABILITY_IMPACT[capabilityKey] || { modules: [], menuMatchers: [], navMatchers: [] }
}

/** 系统页菜单项是否受该能力影响（按真实路径/id 片段，不看中文标题） */
export function menuAffectedBy(
  item: { id?: unknown; url?: unknown; pagePath?: unknown },
  capabilityKey: string,
): boolean {
  const { menuMatchers } = impactOf(capabilityKey)
  if (!menuMatchers.length) return false
  const hay = `${String(item.id || '')} ${String(item.url || '')} ${String(item.pagePath || '')}`
  return menuMatchers.some((m) => hay.includes(m))
}

/** 导航项是否受该能力影响 */
export function navAffectedBy(
  item: { tabRoute?: unknown; slotRoute?: unknown; pagePath?: unknown; path?: unknown },
  capabilityKey: string,
): boolean {
  const { navMatchers } = impactOf(capabilityKey)
  if (!navMatchers.length) return false
  const hay = [
    String(item.tabRoute || ''),
    String(item.slotRoute || ''),
    String(item.pagePath || ''),
    String(item.path || ''),
  ].join(' ')
  return navMatchers.some((m) => hay.includes(m))
}
