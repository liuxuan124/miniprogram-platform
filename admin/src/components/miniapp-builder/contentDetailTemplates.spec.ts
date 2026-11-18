/**
 * 内容详情页模板跨端一致性（2026-10-07）
 * ============================================================================
 *
 * 与 `theme.spec.ts` / `searchTemplates.spec.ts` 同一个错误家族：
 * 端侧不能 require TS，两端各写一份归一化，必须靠测试锁住。
 *
 * 本文件额外交inga一条**架构约束**：
 * 🔴 **配置里不得出现 `showComment`**。
 *    `commentEnabled` 来自全局功能开关（`getCommentEnabledSync()`），
 *    本页再加一个开关就是两个真相源 —— 关掉一个另一个还开着，
 *    用户无法预测，排查时也说不清是哪层生效。
 *
 * @author 2026-10-07
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  CONTENT_DETAIL_TEMPLATES,
  DEFAULT_CONTENT_DETAIL_CONFIG,
  resolveContentDetailTemplateKey,
  getContentDetailTemplate,
  buildContentDetailTemplateConfig,
  inertSwitchesForDetail,
} from './contentDetailTemplates'

const require = createRequire(import.meta.url)
const __dirname = dirname(fileURLToPath(import.meta.url))
const core = require(join(__dirname, '../../../../miniapp/services/system.js'))
const WXML = readFileSync(
  join(__dirname, '../../../../miniapp/pkg-content/content-detail/content-detail.wxml'),
  'utf-8',
)

describe('内容详情页模板跨端一致性', () => {
  describe('① 模板键两端一致', () => {
    it('admin 的三套模板端侧都认', () => {
      for (const t of CONTENT_DETAIL_TEMPLATES) {
        expect(core.normalizeContentDetailTemplate(t.key), `端侧不认识 ${t.key}`).toBe(t.key)
      }
    })

    it('两端对未知值都回落 classic', () => {
      expect(resolveContentDetailTemplateKey('nope')).toBe('classic')
      expect(core.normalizeContentDetailTemplate('nope')).toBe('classic')
      expect(core.normalizeContentDetailTemplate(null)).toBe('classic')
    })
  })

  describe('② 默认配置两端逐字一致', () => {
    it('DEFAULT_CONTENT_DETAIL_CONFIG == 端侧 normalize(null)', () => {
      const a = DEFAULT_CONTENT_DETAIL_CONFIG
      const b = core.normalizeContentDetailConfig(null)
      for (const k of Object.keys(a) as Array<keyof typeof a>) {
        expect(b[k], `默认配置字段 ${k} 两端不一致`).toBe(a[k])
      }
    })

    it('🔴 缺省必须 classic（存量详情页零变化）', () => {
      expect(DEFAULT_CONTENT_DETAIL_CONFIG.template).toBe('classic')
    })

    it('🔴 缺省六个开关全为 true（=改造前区块全渲染）', () => {
      const b = core.normalizeContentDetailConfig(null)
      for (const k of [
        'showAuthorCard', 'showTags', 'showReadProgress',
        'showRelatedReads', 'showRelatedProducts', 'showRecommend',
      ]) {
        expect(b[k], `${k} 缺省应为 true`).toBe(true)
      }
    })
  })

  describe('③ 评论开关不得出现在本页（避免两个真相源）', () => {
    it('🔴 归一化结果里没有 showComment / commentEnabled', () => {
      const b = core.normalizeContentDetailConfig(null) as unknown as Record<string, unknown>
      expect(b, '本页配置不该含评论开关').not.toHaveProperty('showComment')
      expect(b, '本页配置不该含 commentEnabled').not.toHaveProperty('commentEnabled')
    })

    it('🔴 构造出的配置里也没有', () => {
      for (const t of CONTENT_DETAIL_TEMPLATES) {
        const built = buildContentDetailTemplateConfig(t.key) as unknown as Record<string, unknown>
        expect(built, `模板 ${t.key} 不该产出评论开关`).not.toHaveProperty('showComment')
      }
    })

    it('wxml 里的评论区仍由全局 commentEnabled 控制（没被模板接管）', () => {
      // 反向验证：如果哪天有人把 wx:if 改成 detailCfg.showComment，
      // 这条会失败 —— 那就制造了两个真相源
      expect(WXML).toContain('commentEnabled')
      expect(WXML, 'wxml 不该出现 detailCfg.showComment').not.toContain('detailCfg.showComment')
    })
  })

  describe('④ wxml 每个开关都真的被消费', () => {
    it('六个开关在 wxml 里都有 wx:if 引用', () => {
      for (const k of [
        'showAuthorCard', 'showTags', 'showReadProgress',
        'showRelatedReads', 'showRelatedProducts', 'showRecommend',
      ]) {
        expect(WXML, `content-detail.wxml 未消费 ${k}`).toContain(`detailCfg.${k}`)
      }
    })

    it('🔴 相关阅读的 3 个区块（分隔线/标题/列表）都受同一个开关控制', () => {
      // 只关其中一处 → 分隔线或标题还在，页面上留一条孤儿线
      for (const cls of ['warm-sep', 'rel-hd', 'rel']) {
        const re = new RegExp(`class="${cls}"[^>]*detailCfg\\.showRelatedReads`)
        expect(re.test(WXML), `${cls} 未受 showRelatedReads 控制`).toBe(true)
      }
    })

    it('模板键在根节点绑了 class（供 wxss 变体生效）', () => {
      expect(WXML).toContain("detailCfg.template === 'simple'")
      expect(WXML).toContain("detailCfg.template === 'reading'")
    })
  })

  describe('⑤ 不可隐藏模块与无效开关', () => {
    it('每套模板固定模块键两端一致且带原因', () => {
      for (const t of CONTENT_DETAIL_TEMPLATES) {
        const mini = core.contentDetailTemplateFixedModules(t.key)
        expect(Object.keys(mini).sort(), `${t.key} 两端固定模块键不一致`)
          .toEqual(Object.keys(t.fixedModules).sort())
        for (const why of Object.values(t.fixedModules)) {
          expect(why).toContain('不可隐藏')
        }
      }
    })

    it('simple 下六个开关全部无效，reading 下两个无效', () => {
      expect(Object.keys(inertSwitchesForDetail('simple')).length).toBe(6)
      expect(Object.keys(inertSwitchesForDetail('reading')).sort())
        .toEqual(['showRelatedProducts', 'showRelatedReads'])
      expect(inertSwitchesForDetail('classic')).toEqual({})
    })

    it('无效开关的原因要具体（不能只写「无效」）', () => {
      for (const why of Object.values(inertSwitchesForDetail('simple'))) {
        expect(why).toContain('极简正文模板不显示')
      }
    })
  })

  describe('⑥ build 与端侧归一化兼容', () => {
    it('admin 构造的配置喂端侧归一化，字段不变', () => {
      for (const t of CONTENT_DETAIL_TEMPLATES) {
        const built = buildContentDetailTemplateConfig(t.key)
        const normalized = core.normalizeContentDetailConfig(built as any)
        expect(normalized.template).toBe(t.key)
        expect(normalized.showRelatedReads).toBe(built.showRelatedReads)
        expect(normalized.showRecommend).toBe(built.showRecommend)
      }
    })

    it('🔴 构造结果不共享同一对象', () => {
      const a = buildContentDetailTemplateConfig('classic')
      const b = buildContentDetailTemplateConfig('classic')
      a.showTags = false
      expect(b.showTags).toBe(true)
    })

    it('未知键回落 classic 而不是第一套（simple）', () => {
      expect(buildContentDetailTemplateConfig('nope').template).toBe('classic')
      expect(getContentDetailTemplate('nope')).toBeUndefined()
    })
  })
})