/**
 * 路由守卫
 * - 登录验证
 * - 权限校验
 * - 动态路由注入
 * - NProgress 进度条
 */
import type { Router } from 'vue-router'
import NProgress from 'nprogress'
import 'nprogress/nprogress.css'
import { isAuthenticated } from '@/utils/auth'
import { useUserStore } from '@/stores/user'
import { usePermissionStore } from '@/stores/permission'
import { useFeatureModulesStore } from '@/stores/feature-modules'
import { clearChunkReloadFlag, setupChunkReloadHandlers } from '@/utils/chunkReload'

NProgress.configure({ showSpinner: false })

/** 白名单路由（无需登录） */
const whiteList = ['/login', '/h5/preview', '/h5/draft-preview', '/h5/miniapp-preview', '/h5/golden-parity']

/** 注册路由守卫 */
function resetMainScroll() {
  window.scrollTo(0, 0)
  document.querySelector('.main-container')?.scrollTo({ top: 0, left: 0 })
}

export function setupRouterGuards(router: Router) {
  setupChunkReloadHandlers(router)

  router.beforeEach(async (to, _from, next) => {
    NProgress.start()

    // 设置页面标题
    const appTitle = import.meta.env.VITE_APP_TITLE || '管理后台'
    document.title = to.meta.title ? `${to.meta.title} - ${appTitle}` : appTitle

    const authenticated = isAuthenticated()

    if (authenticated) {
      // 已登录访问登录页，重定向到首页
      if (to.path === '/login') {
        next({ path: '/' })
        NProgress.done()
        return
      }

      // 检查是否已获取用户信息
      const userStore = useUserStore()
      const permissionStore = usePermissionStore()
      const featureModulesStore = useFeatureModulesStore()
      // ensureLoaded：已就绪立即返回；失败过则冷却 3 秒后重试（见 store 注释）
      await featureModulesStore.ensureLoaded()
      const featureBlocked = to.matched.some((record) => {
        const key = record.meta?.featureModule as string | undefined
        return key ? !featureModulesStore.isEnabled(key) : false
      })
      if (featureBlocked) {
        next({ path: '/dashboard', replace: true })
        NProgress.done()
        return
      }
      if (userStore.userInfo) {
        // 恒定路由（如装修器）也按 meta 权限拦截
        if (!permissionStore.canAccessMeta(to.meta as Record<string, unknown>)) {
          next({ path: '/dashboard', replace: true })
          NProgress.done()
          return
        }
        next()
        return
      }

      try {
        // 获取用户信息（静默失败，避免登录页刷屏「拒绝访问」）
        const userInfo = await userStore.fetchUserInfo()

        // 根据角色生成动态路由
        permissionStore.setRolesAndPermissions(userInfo.roles, userInfo.permissions)
        const accessRoutes = permissionStore.generateRoutes(userInfo.roles)

        // 动态添加路由
        accessRoutes.forEach((route) => {
          if (!route.name || !router.hasRoute(route.name)) {
            router.addRoute(route)
          }
        })

        if (!permissionStore.canAccessMeta(to.meta as Record<string, unknown>)) {
          next({ path: '/dashboard', replace: true })
          NProgress.done()
          return
        }

        const featureBlockedLate = to.matched.some((record) => {
          const key = record.meta?.featureModule as string | undefined
          return key ? !featureModulesStore.isEnabled(key) : false
        })
        if (featureBlockedLate) {
          next({ path: '/dashboard', replace: true })
          NProgress.done()
          return
        }

        // 重新导航到目标路由（确保动态路由已注册）
        next({ ...to, replace: true })
      } catch (error) {
        // 获取用户信息失败，清除 Token 并跳转登录
        userStore.resetState()
        next(`/login?redirect=${to.path}`)
        NProgress.done()
      }
    } else {
      // 未登录
      // 🔴 换会话必须丢掉上一会话的模块开关快照：
      //    「登录过期 → 在同一 SPA 里重新登录」时 store 是复用的，若上一会话那次
      //    /admin/system/configs 失败过，`loaded` 会一直是 true（旧实现写在 finally 里），
      //    重新登录后守卫会跳过加载 → 侧栏继续按 DEFAULT（product:false）渲染，只能 F5。
      useFeatureModulesStore().reset()
      if (whiteList.includes(to.path)) {
        next()
      } else {
        next(`/login?redirect=${to.path}`)
        NProgress.done()
      }
    }
  })

  router.afterEach(() => {
    NProgress.done()
    clearChunkReloadFlag()
    resetMainScroll()
  })
}
