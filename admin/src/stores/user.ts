/**
 * 用户状态管理
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { loginApi, getUserInfoApi, logoutApi } from '@/api/auth'
import { put } from '@/api/request'
import { getToken, setToken, setRefreshToken, removeToken } from '@/utils/auth'
import { useFeatureModulesStore } from '@/stores/feature-modules'
import { useTenantStore } from '@/stores/tenant'
import { useIndustryProfileStore } from '@/stores/industry-profile'
import { usePermissionStore } from '@/stores/permission'
import { useAppStore } from '@/stores/app'
import type { UserInfo, LoginParams } from '@/types/global'

export const useUserStore = defineStore('user', () => {
  /** 用户信息 */
  const userInfo = ref<UserInfo | null>(null)
  /** 是否已登录 */
  const isLoggedIn = ref(!!getToken())
  /** 是否需要强制改密 */
  const mustChangePassword = ref(sessionStorage.getItem('mustChangePassword') === '1')

  /** 登录 */
  async function login(params: LoginParams) {
    const res = await loginApi(params)
    const { accessToken, token, refreshToken } = res.data
    const loginToken = accessToken || token
    if (!loginToken) {
      throw new Error('登录响应缺少访问令牌')
    }
    setToken(loginToken)
    setRefreshToken(refreshToken)
    isLoggedIn.value = true
    mustChangePassword.value = !!res.data.mustChangePassword
    sessionStorage.setItem('mustChangePassword', mustChangePassword.value ? '1' : '0')
    return !!res.data.mustChangePassword
  }

  /** 修改密码 */
  async function changePassword(oldPassword: string, newPassword: string) {
    await put('/api/v1/admin/auth/password', { oldPassword, newPassword })
    mustChangePassword.value = false
    sessionStorage.removeItem('mustChangePassword')
  }

  /** 获取用户信息 */
  async function fetchUserInfo() {
    const res = await getUserInfoApi()
    const raw = res.data as any
    const normalized: UserInfo = {
      id: raw.id,
      username: raw.username,
      nickname: raw.nickname || raw.realName || raw.username,
      avatar: raw.avatar || raw.avatarUrl || '',
      roles: raw.roles || [raw.roleCode || 'admin'],
      permissions: raw.permissions || [],
    }
    userInfo.value = normalized
    return normalized
  }

  /** 集中重置会话级 Store 状态，避免同一 SPA 切换账号串状态 */
  function clearSessionStores() {
    useFeatureModulesStore().reset()
    useTenantStore().reset()
    useIndustryProfileStore().reset()
    usePermissionStore().resetPermission()
    useAppStore().resetVisitedViews()
  }

  /** 登出 */
  async function logout() {
    try {
      await logoutApi()
    } catch {
      // 即使接口失败也要清理本地状态
    } finally {
      userInfo.value = null
      isLoggedIn.value = false
      mustChangePassword.value = false
      sessionStorage.removeItem('mustChangePassword')
      removeToken()
      clearSessionStores()
      try { localStorage.removeItem('mp_active_tenant_id') } catch { /* ignore */ }
    }
  }

  /** 重置状态 */
  function resetState() {
    userInfo.value = null
    isLoggedIn.value = false
    mustChangePassword.value = false
    sessionStorage.removeItem('mustChangePassword')
    removeToken()
    clearSessionStores()
  }

  return {
    userInfo,
    isLoggedIn,
    mustChangePassword,
    login,
    fetchUserInfo,
    logout,
    changePassword,
    resetState,
  }
})
