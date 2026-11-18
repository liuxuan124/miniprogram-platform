/**
 * 侧栏 / 命令面板的菜单门控（模块开关 + 角色 + 权限码）。
 *
 * 🔴 为什么单独抽成纯函数：
 *   2026-11-18「商业变现首次进入只剩 2 项、F5 才出 7 项」的根因就在这里——
 *   `allowMenuItem` 直接问 `featureModulesStore.isEnabled(...)`，而模块开关是**异步**
 *   从 `/admin/system/configs` 拉的。开关没回来（或那一次请求失败）时，
 *   `DEFAULT_MODULES` 里 `product: false`，于是「商业变现」下 5 个带
 *   `featureModule: 'product'` 的入口全被过滤，只剩不带门控的「卡券中心」「增长数据」。
 *   抽出来后「未就绪 = 不过滤」这条规则可以被单测锁住，不会再被人改回 fail-closed。
 */

export interface MenuGateItem {
  featureModule?: string
  roles?: string[]
  permissions?: string[]
}

export interface MenuGateContext {
  /**
   * 模块开关是否已从后端取回。
   * false = **未知**，此时一律不按模块过滤（fail-open），
   * 因为「不知道」不能当成「全部关闭」——那会把整块业务菜单吃掉。
   */
  modulesLoaded: boolean
  isModuleEnabled: (key: string) => boolean
  roles: string[]
  hasAnyPerm: (perms: string[]) => boolean
}

/**
 * 单个菜单项是否可见。
 *
 * 三条规则，任何一条不满足即隐藏：
 * 1. 模块开关：**仅在开关已知时**生效（未知 → 放行）；
 * 2. 角色：配置了 roles 就要求命中其一（未知角色列表时同样会隐藏，这是有意的：
 *    角色随登录接口一次性返回，不存在「渐进加载」）；
 * 3. 权限码：配置了 permissions 就要求 hasAnyPerm 命中其一。
 */
export function allowMenuItem(item: MenuGateItem, ctx: MenuGateContext): boolean {
  if (item.featureModule && ctx.modulesLoaded && !ctx.isModuleEnabled(item.featureModule)) {
    return false
  }
  if (item.roles?.length && !item.roles.some((role) => ctx.roles.includes(role))) {
    return false
  }
  if (!item.permissions?.length) return true
  return ctx.hasAnyPerm(item.permissions)
}
