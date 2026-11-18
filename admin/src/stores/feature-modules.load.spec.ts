import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const getConfigsSilent = vi.fn()

vi.mock('@/api/system', () => ({
  getConfigsSilent: () => getConfigsSilent(),
  updateConfigs: vi.fn(),
}))

import { useFeatureModulesStore } from './feature-modules'

const PLUGINS_ON = [
  { key: 'product', enabled: true },
  { key: 'member', enabled: true },
  { key: 'planet', enabled: true },
  { key: 'order', enabled: true },
  { key: 'content', enabled: true },
  { key: 'comment', enabled: true },
  { key: 'activity', enabled: true },
  { key: 'form', enabled: false },
  { key: 'qa', enabled: true },
  { key: 'appointment', enabled: false },
  { key: 'coupon', enabled: true },
  { key: 'agent', enabled: true },
]

function okResponse() {
  return { data: [{ configKey: 'plugins', configValue: JSON.stringify(PLUGINS_ON) }] }
}

/**
 * 2026-11-18：`load()` 原来把 `loaded = true` 写在 finally 里，
 * 一次失败（401 / 后端重启 / 超时）就把整个会话钉死在 DEFAULT_MODULES（product:false），
 * 侧栏「商业变现」永久只剩 2 项，只能 F5 换新 store 实例才恢复。
 */
describe('featureModules store · 加载失败不得当作已就绪', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    getConfigsSilent.mockReset()
  })

  it('成功：modules 按服务端值生效，loaded=true', async () => {
    getConfigsSilent.mockResolvedValue(okResponse())
    const store = useFeatureModulesStore()
    await store.load()
    expect(store.loaded).toBe(true)
    expect(store.isEnabled('product')).toBe(true)
    expect(store.isEnabled('form')).toBe(false)
  })

  it('失败：loaded 保持 false（旧实现会变 true 并永不重试）', async () => {
    getConfigsSilent.mockRejectedValue(new Error('401'))
    const store = useFeatureModulesStore()
    await store.load()
    expect(store.loaded).toBe(false)
    // 仍然是默认值（product 关闭），但因为 loaded=false，菜单会 fail-open
    expect(store.isEnabled('product')).toBe(false)
  })

  it('失败后再次 ensureLoaded 会重试并恢复', async () => {
    getConfigsSilent.mockRejectedValueOnce(new Error('network'))
    const store = useFeatureModulesStore()
    await store.ensureLoaded()
    expect(store.loaded).toBe(false)

    // 冷却期内不重复打接口
    await store.ensureLoaded()
    expect(getConfigsSilent).toHaveBeenCalledTimes(1)

    // 绕过冷却（reset 会清冷却计时）后重试成功
    store.reset()
    getConfigsSilent.mockResolvedValue(okResponse())
    await store.ensureLoaded()
    expect(getConfigsSilent).toHaveBeenCalledTimes(2)
    expect(store.loaded).toBe(true)
    expect(store.isEnabled('product')).toBe(true)
  })

  it('并发调用只发一次请求（守卫 + 侧栏同时触发）', async () => {
    getConfigsSilent.mockResolvedValue(okResponse())
    const store = useFeatureModulesStore()
    await Promise.all([store.ensureLoaded(), store.ensureLoaded(), store.load()])
    expect(getConfigsSilent).toHaveBeenCalledTimes(1)
  })

  it('reset：换会话后回到未就绪，强制重新读取', async () => {
    getConfigsSilent.mockResolvedValue(okResponse())
    const store = useFeatureModulesStore()
    await store.load()
    expect(store.loaded).toBe(true)

    store.reset()
    expect(store.loaded).toBe(false)
    expect(store.isEnabled('product')).toBe(false)

    await store.ensureLoaded()
    expect(getConfigsSilent).toHaveBeenCalledTimes(2)
    expect(store.isEnabled('product')).toBe(true)
  })

  it('配置里没有 plugins 行 → 视为已就绪 + 用默认值（新装库语义）', async () => {
    getConfigsSilent.mockResolvedValue({ data: [] })
    const store = useFeatureModulesStore()
    await store.load()
    expect(store.loaded).toBe(true)
    expect(store.isEnabled('product')).toBe(false)
  })
})
