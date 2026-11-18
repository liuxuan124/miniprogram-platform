/**
 * 搜索页配置**全链路**接线守卫（2026-10-07）
 * ============================================================================
 *
 * ## 为什么还要一个链路测试（已有 searchTemplates.spec 锁跨端字段）
 *
 * 字段一致 ≠ 链路通。实测本轮最容易出的三个静默故障：
 *
 *  1. `getSnapshot()` 漏了 searchPageConfig
 *     → isDirty 恒 false → 改了不脏 → handleSave 跳过 → **配了永远存不进去**
 *  2. 保存 payload 漏了 CONFIG_KEYS.SEARCH_PAGE_CONFIG
 *     → 同上，且连「表单里改的值」都不会落库
 *  3. 加载时不读回来
 *     → 保存成功了，刷新页面又变回默认（用户以为没保存成功，反复点）
 *
 * 这三个都不报错、都不抛异常，界面上表现为「保存了但没用」——
 * 是这类配置页最常见的故障，也是最难自查的。
 *
 * 本测试直接读源文件断言这三个点，比跑起来点按钮更快更稳。
 * 断言用**行数/结构**而不是行为，是为了在单测环境里不依赖 DOM 与接口。
 *
 * @author 2026-10-07
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const read = (rel: string) =>
  readFileSync(join(__dirname, '..', rel), 'utf-8')

const FORM = read('components/miniapp-builder/composables/useMiniappConfig.ts')
const TYPES = read('types/miniapp.ts')
const ROUTER = read('router/index.ts')
const VIEW = read('views/page-builder/search-config.vue')
const MINI_SYS = read('../../miniapp/services/system.js')
const DETAIL_WXML = read('../../miniapp/pkg-content/content-detail/content-detail.wxml')
const DETAIL_JS = read('../../miniapp/pkg-content/content-detail/content-detail.js')

describe('搜索页配置全链路接线', () => {
  describe('① 快照（漏了它 = 改了不脏 = 存不进去）', () => {
    it('getSnapshot 里含 searchPageConfig', () => {
      const snap = /function getSnapshot\(\)[\s\S]*?\n  \}/.exec(FORM)?.[0] || ''
      expect(snap, '找不到 getSnapshot 函数体').toContain('searchPageConfig')
    })

    it('🔴 快照字段数与 form 初始字段数一致（漏一个字段就静默失效）', () => {
      const formInit = /const form = reactive<MiniappForm>\(\{([\s\S]*?)\n  \}\)/.exec(FORM)?.[1] || ''
      // 取形如 `xxx:` 的顶层键
      const formKeys = new Set(
        [...formInit.matchAll(/^    ([a-zA-Z]\w*):/gm)].map((m) => m[1]),
      )
      const snap = /function getSnapshot\(\)[\s\S]*?\n  \}/.exec(FORM)?.[0] || ''
      const snapKeys = new Set(
        [...snap.matchAll(/^      ([a-zA-Z]\w*):/gm)].map((m) => m[1]),
      )
      const missing = [...formKeys].filter((k) => !snapKeys.has(k))
      expect(missing, `这些字段在 form 里有、快照里没有 → 改它们不会标脏：${missing.join('、')}`).toEqual([])
    })
  })

  describe('② 保存 payload', () => {
    it('写入 CONFIG_KEYS.SEARCH_PAGE_CONFIG', () => {
      expect(FORM).toContain('[CONFIG_KEYS.SEARCH_PAGE_CONFIG]: JSON.stringify(form.searchPageConfig)')
    })

    it('CONFIG_KEYS 里定义了 SEARCH_PAGE_CONFIG', () => {
      expect(TYPES).toMatch(/SEARCH_PAGE_CONFIG:\s*'searchPageConfig'/)
    })

    it('🔴 保存 payload 里的 mineConfig/loginPageConfig/searchPageConfig 三个都写', () => {
      // 只写两个会漏掉第三个，而漏的那个「保存成功但没存」
      for (const key of ['MINE_PAGE_CONFIG', 'LOGIN_PAGE_CONFIG', 'SEARCH_PAGE_CONFIG']) {
        expect(FORM, `保存 payload 缺 ${key}`).toContain(`[CONFIG_KEYS.${key}]`)
      }
    })
  })

  describe('③ 加载回读', () => {
    it('从 configMap[SEARCH_PAGE_CONFIG] 读回并写进 form', () => {
      expect(FORM).toMatch(/configMap\[CONFIG_KEYS\.SEARCH_PAGE_CONFIG\]/)
      expect(FORM).toMatch(/form\.searchPageConfig\s*=/)
    })

    it('🔴 读取有 try/catch 兜底（坏 JSON 不应让整页加载失败）', () => {
      const block = /if \(configMap\[CONFIG_KEYS\.SEARCH_PAGE_CONFIG\]\)[\s\S]*?\n      \}/.exec(FORM)?.[0] || ''
      expect(block, '找不到 searchPageConfig 读取块').toContain('catch')
    })
  })

  describe('④ 端侧消费同一个配置键', () => {
    it('🔴 端侧读 search_page_config / searchPageConfig（键名与 admin 一致）', () => {
      // 两边键名不同 = admin 存了、端侧读不到，面板配了永远不生效
      expect(MINI_SYS).toContain('config.search_page_config || config.searchPageConfig')
    })

    it('端侧把它挂成 config.searchPageConfig（页面按这个名字取）', () => {
      expect(MINI_SYS).toMatch(/config\.searchPageConfig\s*=/)
    })

    it('🔴 端侧三个取配置的入口都调用了 attachSearchConfig', () => {
      // 缓存命中 / 网络成功 / 陈旧回落 —— 漏一处就会出现
      // 「刷新一次配置就没了」或「首屏用的是缓存旧值」
      const nAttach = (MINI_SYS.match(/[^n]attachSearchConfig\(/g) || []).length - 1
      const nList = (MINI_SYS.match(/[^n]attachListConfigs\(/g) || []).length - 1
      expect(nAttach, '端侧 attachSearchConfig 调用点数与 attachListConfigs 不一致').toBe(nList)
      expect(nAttach).toBeGreaterThan(0)
    })
  })

  describe('⑤ 路由与页面', () => {
    it('注册了 search-config 路由（否则页面文件是死代码）', () => {
      expect(ROUTER).toMatch(/path:\s*'search-config'/)
      expect(ROUTER).toContain("@/views/page-builder/search-config.vue")
    })

    it('路由 hidden（侧栏仍只显示四个主入口）', () => {
      const block = /path:\s*'search-config'[\s\S]{0,400}?meta:\s*\{[^}]*\}/.exec(ROUTER)?.[0] || ''
      expect(block).toContain('hidden: true')
    })

    it('页面消费了每个可配开关与文案（配了不生效 = 假接线）', () => {
      for (const k of [
        'showHot', 'showHistory', 'showSuggest', 'showClearHistory',
        'placeholder', 'hotTitle', 'historyTitle', 'suggestTitle',
        'emptyTitle', 'emptyHint',
      ]) {
        expect(VIEW, `search-config.vue 未消费 ${k}`).toContain(k)
      }
    })

    it('🔴 页面把无效开关置灰（simple 模板下开关无意义）', () => {
      expect(VIEW).toContain('inertSwitches')
      expect(VIEW).toMatch(/:disabled="!!inertSwitches\[f\.key\]"/)
    })

    it('页面明写「保存 ≠ 生效」（用户最常见的误解）', () => {
      expect(VIEW).toContain('保存 ≠ 生效')
    })

    it('页面明写内容列表页不在这里（避免两处配同一件事）', () => {
      expect(VIEW).toContain('内容列表页不在这里')
    })
  })
})

/* ══════════════════════════════════════════════════════════════════
 * 内容详情页（需求六：内容详情也要有模板）
 * 复用上面①~④的同一套判据 —— 漏任一处都是「配了没反应且不报错」
 * ══════════════════════════════════════════════════════════════════ */
describe('内容详情页配置全链路接线', () => {
  it('🔴 快照含 contentDetailConfig（漏了 = 改了不脏 = 存不进去）', () => {
    const snap = /function getSnapshot\(\)[\s\S]*?\n  \}/.exec(FORM)?.[0] || ''
    expect(snap).toContain('contentDetailConfig')
  })

  it('🔴 通用门禁：form 初始键集合 ⊆ 快照键集合（自动覆盖新字段）', () => {
    const formInit = /const form = reactive<MiniappForm>\(\{([\s\S]*?)\n  \}\)/.exec(FORM)?.[1] || ''
    const formKeys = new Set(
      [...formInit.matchAll(/^    ([a-zA-Z]\w*):/gm)].map((m) => m[1]),
    )
    const snap = /function getSnapshot\(\)[\s\S]*?\n  \}/.exec(FORM)?.[0] || ''
    const snapKeys = new Set(
      [...snap.matchAll(/^      ([a-zA-Z]\w*):/gm)].map((m) => m[1]),
    )
    const missing = [...formKeys].filter((k) => !snapKeys.has(k))
    expect(missing, `这些字段在 form 里有、快照里没有：${missing.join('、')}`).toEqual([])
  })

  it('保存 payload 写入了 CONTENT_DETAIL_CONFIG', () => {
    expect(FORM).toContain('[CONFIG_KEYS.CONTENT_DETAIL_CONFIG]: JSON.stringify(form.contentDetailConfig)')
    expect(TYPES).toMatch(/CONTENT_DETAIL_CONFIG:\s*'contentDetailConfig'/)
  })

  it('加载时读回 configMap[CONTENT_DETAIL_CONFIG]', () => {
    expect(FORM).toMatch(/configMap\[CONFIG_KEYS\.CONTENT_DETAIL_CONFIG\]/)
    expect(FORM).toMatch(/form\.contentDetailConfig\s*=/)
  })

  it('🔴 端侧 attach 三处都接（漏一处 = 刷新一次配置就没了）', () => {
    const nDetail = (MINI_SYS.match(/[^n]attachContentDetailConfig\(/g) || []).length - 1
    const nList = (MINI_SYS.match(/[^n]attachListConfigs\(/g) || []).length - 1
    expect(nDetail, '端侧 attachContentDetailConfig 调用点数不一致').toBe(nList)
    expect(nDetail).toBeGreaterThan(0)
  })

  it('端侧页面拉取配置并透传到 data.detailCfg', () => {
    expect(DETAIL_JS).toContain('_loadDetailTemplateConfig')
    expect(DETAIL_JS).toMatch(/setData\(\{\s*detailCfg:/)
    // 失败必须静默兜底：详情页是核心页，不能因版式配置读不到就打不开
    expect(DETAIL_JS).toMatch(/_loadDetailTemplateConfig\(\)[\s\S]*?\.catch\(/)
  })

  it('🔴 详情页 data.detailCfg 缺省含全部六个开关（与服务层一致）', () => {
    const d = /detailCfg:\s*\{([\s\S]*?)\n    \}/.exec(DETAIL_JS)?.[1] || ''
    expect(d, '找不到 detailCfg 缺省块').toBeTruthy()
    for (const f of ['showAuthorCard', 'showTags', 'showReadProgress',
      'showRelatedReads', 'showRelatedProducts', 'showRecommend']) {
      expect(d, `detailCfg 缺省缺 ${f}`).toContain(`${f}: true`)
    }
    expect(d).toContain("template: 'classic'")
  })

  it('六个区块开关在 wxml 里都被消费', () => {
    for (const k of ['showAuthorCard', 'showTags', 'showReadProgress',
      'showRelatedReads', 'showRelatedProducts', 'showRecommend']) {
      expect(DETAIL_WXML, `content-detail.wxml 未消费 ${k}`).toContain(`detailCfg.${k}`)
    }
  })

  it('🔴 评论仍由全局 commentEnabled 控制（模板不得接管）', () => {
    expect(DETAIL_WXML).toContain('commentEnabled')
    expect(DETAIL_WXML, 'wxml 不该出现 detailCfg.showComment').not.toContain('detailCfg.showComment')
  })

  it('路由注册 detail-config（否则页面文件是死代码）', () => {
    expect(ROUTER).toMatch(/path:\s*'detail-config'/)
    expect(ROUTER).toContain("@/views/page-builder/detail-config.vue")
  })
})
