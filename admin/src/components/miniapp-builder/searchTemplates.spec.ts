/**
 * 搜索页模板跨端一致性（2026-10-07）
 * ============================================================================
 *
 * ## 这个测试防什么
 *
 * 搜索页模板是**端侧渲染**的（硬编码原生页，没有 DSL），
 * 所以配置从 admin 面板 → `system_config` → 端侧 `services/system.js` → wxml，
 * 一条链路上任何一环漏了都表现为「面板配了、真机没变」，而且**不报错**。
 *
 * 与 `theme.spec.ts` 同一个错误家族：两端各写一遍（小程序端不能 require TS），
 * 必须靠测试锁住。已有的 theme.spec 证明这个家族确实会漂移。
 *
 * 三条要锁的：
 * 1. **模板键集合一致** —— admin 有 simple/rich、端侧不认 = 配了回落 classic
 * 2. **默认配置逐字一致** —— 不一致 = 首屏闪一下旧文案再跳成新文案
 * 3. **不可隐藏模块的键一致** —— 面板置灰的开关要和端侧真渲染的模块对得上
 *
 * @author 2026-10-07
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  SEARCH_TEMPLATES,
  DEFAULT_SEARCH_PAGE_CONFIG,
  resolveSearchTemplateKey,
  getSearchTemplate,
  buildSearchTemplateConfig,
  inertSwitchesFor,
} from './searchTemplates'

const require = createRequire(import.meta.url)
const __dirname = dirname(fileURLToPath(import.meta.url))
// 端侧是 CommonJS，直接 require 真实文件（不是 mock）
const core = require(join(__dirname, '../../../../miniapp/services/system.js'))

describe('搜索页模板跨端一致性', () => {
  describe('① 模板键两端一致', () => {
    it('admin 的三套模板端侧都认（不认 = 配了静默回落 classic）', () => {
      for (const t of SEARCH_TEMPLATES) {
        expect(
          core.normalizeSearchTemplate(t.key),
          `端侧不认识模板键 ${t.key}`,
        ).toBe(t.key)
      }
    })

    it('端侧认识的模板 admin 都有（端侧加了新的，admin 面板配不到）', () => {
      for (const key of ['simple', 'classic', 'rich']) {
        expect(
          resolveSearchTemplateKey(key),
          `admin 不认识端侧的模板键 ${key}`,
        ).toBe(key)
      }
    })

    it('两端对未知值都回落 classic（不猜、不报错）', () => {
      expect(resolveSearchTemplateKey('whatever')).toBe('classic')
      expect(core.normalizeSearchTemplate('whatever')).toBe('classic')
      expect(resolveSearchTemplateKey(null)).toBe('classic')
      expect(core.normalizeSearchTemplate(null)).toBe('classic')
      expect(core.normalizeSearchTemplate(undefined)).toBe('classic')
    })

    it('大小写不敏感（面板传 Simple 与 simple 应等价）', () => {
      expect(resolveSearchTemplateKey('Simple')).toBe('simple')
      expect(core.normalizeSearchTemplate('RICH')).toBe('rich')
    })
  })

  describe('② 默认配置两端逐字一致', () => {
    it('admin 的 DEFAULT_SEARCH_PAGEConfig == 端侧 normalize(null)', () => {
      const a = DEFAULT_SEARCH_PAGE_CONFIG
      const b = core.normalizeSearchPageConfig(null)
      for (const k of Object.keys(a) as Array<keyof typeof a>) {
        expect(b[k], `默认配置字段 ${k} 两端不一致`).toBe(a[k])
      }
    })

    it('🔴 template 默认必须是 classic（存量页面零变化）', () => {
      // 换成别的值 = 所有没配过 template 的小程序上线后界面全变，
      // 直接违反需求十三「兼容既有页面」
      expect(DEFAULT_SEARCH_PAGE_CONFIG.template).toBe('classic')
      expect(core.normalizeSearchPageConfig(null).template).toBe('classic')
    })

    it('空状态文案默认留空（由端侧 || 兜底回原文案）', () => {
      // 配了默认值 = 所有存量小程序一上线就看到新文案，
      // 而用户根本没要求改文案
      expect(DEFAULT_SEARCH_PAGE_CONFIG.emptyTitle).toBe('')
      expect(DEFAULT_SEARCH_PAGE_CONFIG.emptyHint).toBe('')
    })
  })

  describe('③ 不可隐藏模块两端一致', () => {
    it('两端都把「搜索输入框」标为不可隐藏', () => {
      const admin = SEARCH_TEMPLATES[0].fixedModules
      const mini = core.searchTemplateFixedModules('simple')
      expect(Object.keys(admin)).toContain('searchBar')
      expect(Object.keys(mini)).toContain('searchBar')
    })

    it('每套模板都带原因说明（需求六要求说明为什么不可隐藏）', () => {
      for (const t of SEARCH_TEMPLATES) {
        for (const [k, why] of Object.entries(t.fixedModules)) {
          expect(why.trim(), `模板 ${t.key} 的 ${k} 缺少原因`).not.toBe('')
          expect(why, `模板 ${t.key} 的 ${k} 原因未写明`).toContain('不可隐藏')
        }
        const mini = core.searchTemplateFixedModules(t.key)
        expect(Object.keys(mini).sort(), `模板 ${t.key} 两端固定模块键不一致`)
          .toEqual(Object.keys(t.fixedModules).sort())
      }
    })
  })

  describe('④ 无效开关必须置灰（不能骗人）', () => {
    it('simple 模板下三个区块开关都标记为无效', () => {
      const inert = inertSwitchesFor('simple')
      expect(Object.keys(inert).sort()).toEqual(['showHistory', 'showHot', 'showSuggest'])
    })

    it('classic/rich 下没有无效开关', () => {
      expect(inertSwitchesFor('classic')).toEqual({})
      expect(inertSwitchesFor('rich')).toEqual({})
    })

    it('无效开关的原因文案要具体（不能只写「无效」）', () => {
      for (const why of Object.values(inertSwitchesFor('simple'))) {
        expect(why).toContain('极简搜索模板不显示')
      }
    })
  })

  describe('⑤ buildSearchTemplateConfig 与端侧归一化兼容', () => {
    it('admin 构造的配置喂给端侧归一化，字段不变（不丢不篡改）', () => {
      for (const t of SEARCH_TEMPLATES) {
        const built = buildSearchTemplateConfig(t.key)
        const normalized = core.normalizeSearchPageConfig(built as any)
        expect(normalized.template, `模板 ${t.key} 归一化后 template 变了`).toBe(t.key)
        expect(normalized.placeholder, `模板 ${t.key} 占位文案被改`).toBe(built.placeholder)
        expect(normalized.emptyTitle, `模板 ${t.key} 空状态主文案被改`).toBe(built.emptyTitle)
      }
    })

    it('未知键回落第二套（classic）而不是第一套', () => {
      // SEARCH_TEMPLATES[0] 是 simple；未知键必须落 classic
      const built = buildSearchTemplateConfig('nope')
      expect(built.template).toBe('classic')
      expect(getSearchTemplate('nope')).toBeUndefined()
    })

    it('🔴 构造结果不共享同一对象（改一套不影响另一套）', () => {
      const a = buildSearchTemplateConfig('classic')
      const b = buildSearchTemplateConfig('classic')
      a.emptyTitle = '我改了'
      expect(b.emptyTitle).not.toBe('我改了')
    })
  })
})
