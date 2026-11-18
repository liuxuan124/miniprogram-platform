/**
 * 我的页「页面样式」契约与行为测试（2026-10-07）
 * ============================================================================
 *
 * ## 这个测试防什么
 *
 * 页面样式（版式）是**端侧渲染**的：admin 面板 → `system_config.minePageConfig.template`
 * → 端侧 `services/system.js` 归一化 → `mine.wxml` 三分支 → `mine.wxss`。
 * 链路上任何一环漏了都表现为「面板选了版式、真机没变」，而且**完全不报错**。
 *
 * 与 `searchTemplates.spec.ts` / `theme.spec.ts` 同一个错误家族：两端各写一遍
 * （小程序端不能 require TS），只能靠测试锁住。
 *
 * ## 四条硬约束（都是踩过的坑）
 *
 * 1. **键集合与回落必须逐字一致** —— 不一致 = 面板显示的默认状态与真机不一样
 * 2. **固定模块的原因文案必须逐字一致** —— 面板置灰的理由要和端侧真渲染对上
 * 3. **缺省不得冒充「用户选过」** —— `template` 缺失时线上确实按 classic 渲染，
 *    但那是回落，不是用户的选择；面板 key 必须为 null
 * 4. **结构建模必须对齐 wxml 实际分支，不是注释** —— 端上有两处注释
 *    声称「simple 有内联数据条」「simple 无会员卡 / creator 换权益网格」，
 *    但 wxml 里根本没有；照注释建模会让面板与真机各说各话
 *
 * @author 2026-10-07
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  MINE_PAGE_STYLES,
  MINE_PAGE_STYLE_KEYS,
  MINE_PAGE_STYLE_DEFAULT,
  normalizeMinePageStyle,
  resolveMinePageStyleSelection,
  getMinePageStyle,
  collectMineStyleConflicts,
  applyMinePageStyle,
  describeMineStyleApply,
  MINE_STYLE_KEEP_FIELDS,
} from './minePageStyles'
import { DEFAULT_MINE_MODULES } from '@/types/miniapp'
import type { MinePageConfig } from '@/types/miniapp'

const require = createRequire(import.meta.url)
const __dirname = dirname(fileURLToPath(import.meta.url))
// 端侧是 CommonJS，直接 require 真实文件（不是 mock）
const sys = require(join(__dirname, '../../../../miniapp/services/system.js'))
const PROJECT_ROOT = join(__dirname, '../../../..')
const WXML = readFileSync(join(PROJECT_ROOT, 'miniapp/pages/mine/mine.wxml'), 'utf8')

/** 造一份「用户改过不少东西」的配置，用来验证切换时到底动了什么 */
function richConfig(): MinePageConfig {
  return {
    loginTitle: '登录看内容',
    loginSubtitle: '同步收藏',
    loginButtonText: '登录',
    memberCardTitle: '我的会员卡',
    menuItems: [
      { id: 'm1', icon: 'line:star', title: '我的收藏', url: '/pkg-user/favorites/favorites', enabled: true, group: '内容与订单', visibleOn: 'login' },
      { id: 'm2', icon: 'line:bell', title: '消息通知', url: '/pkg-user/notices/notices', enabled: false, group: '内容与订单', visibleOn: 'member' },
    ],
    orderQuickAccess: {
      showOrderTabs: true,
      tabLabels: { pending: '待付款', shipped: '待发货', received: '待收货', done: '已完成' },
    } as never,
    userProfile: {
      showAvatar: true, showNickname: true, showMemberLevel: false,
      allowEditProfile: true, memberLevelLabel: '常读者',
    },
    themeSource: 'page',
    themeColor: '#002FA7',
    themeColorSecondary: '#1A4BBF',
    pageBackgroundColor: '#F7F5F1',
    headerStyle: 'gradient',
    cardStyle: 'shadow',
    themeCode: 'warm',
    modules: { ...DEFAULT_MINE_MODULES },
  }
}

describe('我的页页面样式（版式）', () => {
  /* ══════════════════════════════════════════════════════════════════════
   * ① 跨端契约
   * ══════════════════════════════════════════════════════════════════════ */
  describe('① 与端上 system.js 逐字一致', () => {
    it('admin 的三套版式端侧都认（不认 = 选了静默回落 classic）', () => {
      for (const key of MINE_PAGE_STYLE_KEYS) {
        expect(sys.normalizeMineTemplate(key), `端侧不认 ${key}`).toBe(key)
      }
    })

    it('🔴 未知值/缺省一律回落 classic，且两端一致', () => {
      const cases: unknown[] = [undefined, null, '', '  ', 'nope', 'dark', 'minimal', 'CLASSIC', 123, {}]
      for (const c of cases) {
        expect(normalizeMinePageStyle(c)).toBe(MINE_PAGE_STYLE_DEFAULT)
        expect(sys.normalizeMineTemplate(c)).toBe(MINE_PAGE_STYLE_DEFAULT)
      }
    })

    it('大小写不敏感（端侧 toLowerCase，admin 必须同规则）', () => {
      expect(normalizeMinePageStyle('CREATOR')).toBe('creator')
      expect(sys.normalizeMineTemplate('CREATOR')).toBe('creator')
      expect(normalizeMinePageStyle(' Simple ')).toBe('simple')
    })

    it('🔴 fixedModules 的 key 与原因文案必须逐字一致', () => {
      for (const key of MINE_PAGE_STYLE_KEYS) {
        expect(getMinePageStyle(key).fixedModules).toEqual(sys.mineTemplateFixedModules(key))
      }
    })

    it('端侧 normalizeMinePageConfig 会下发 template 与 fixedModules', () => {
      const norm = sys.normalizeMinePageConfig({ template: 'creator' })
      expect(norm.template).toBe('creator')
      expect(norm.fixedModules).toEqual(getMinePageStyle('creator').fixedModules)
    })

    it('没配 template 的老配置：端侧回落 classic，admin 也认 classic', () => {
      const norm = sys.normalizeMinePageConfig({ loginTitle: 'x' })
      expect(norm.template).toBe('classic')
      expect(normalizeMinePageStyle(norm.template)).toBe('classic')
    })
  })

  /* ══════════════════════════════════════════════════════════════════════
   * ② 选择判定：不把「回落」说成「用户选过」
   * ══════════════════════════════════════════════════════════════════════ */
  describe('② 当前样式判定（禁止错误选中默认样式）', () => {
    it('显式配了合法值 → 正常高亮，source=explicit', () => {
      for (const key of MINE_PAGE_STYLE_KEYS) {
        const sel = resolveMinePageStyleSelection({ template: key } as MinePageConfig)
        expect(sel.key).toBe(key)
        expect(sel.source).toBe('explicit')
        expect(sel.effective).toBe(key)
        expect(sel.label).toContain(getMinePageStyle(key).name)
      }
    })

    it('🔴 没配 template → key 为 null（不选中任何卡片），但 effective 是 classic', () => {
      const sel = resolveMinePageStyleSelection({} as MinePageConfig)
      expect(sel.key).toBeNull()
      expect(sel.source).toBe('default')
      expect(sel.effective).toBe('classic')
      // 文案要说明「生效但没选过」，不能说成「当前使用」
      expect(sel.label).toContain('当前生效')
      expect(sel.label).not.toContain('当前使用')
    })

    it('🔴 值不可识别 → 显示自定义且不选卡片，effective 仍回落 classic', () => {
      const sel = resolveMinePageStyleSelection({ template: 'weird' } as MinePageConfig)
      expect(sel.key).toBeNull()
      expect(sel.source).toBe('unknown')
      expect(sel.effective).toBe('classic')
      expect(sel.label).toContain('自定义')
    })

    it('入参为 null/undefined 不炸', () => {
      expect(resolveMinePageStyleSelection(null).key).toBeNull()
      expect(resolveMinePageStyleSelection(undefined).source).toBe('default')
    })
  })

  /* ══════════════════════════════════════════════════════════════════════
   * ③ 切换：保留什么、冲突什么
   * ══════════════════════════════════════════════════════════════════════ */
  describe('③ 切换版式的保留与冲突', () => {
    it('🔴 菜单 / 文案 / 可见性 / 主题一律原样带过去', () => {
      const mine = richConfig()
      const { next } = applyMinePageStyle(mine, 'creator')
      expect(next.menuItems).toEqual(mine.menuItems)
      expect(next.loginTitle).toBe(mine.loginTitle)
      expect(next.loginSubtitle).toBe(mine.loginSubtitle)
      expect(next.memberCardTitle).toBe(mine.memberCardTitle)
      expect(next.orderQuickAccess).toEqual(mine.orderQuickAccess)
      expect(next.userProfile).toEqual(mine.userProfile)
      expect(next.themeSource).toBe('page')
      expect(next.themeColor).toBe('#002FA7')
      expect(next.themeCode).toBe('warm')
      expect(next.headerStyle).toBe('gradient')
      expect(next.cardStyle).toBe('shadow')
      expect(next.template).toBe('creator')
    })

    it('🔴 不修改入参（纯函数，预览与已保存配置不能互相污染）', () => {
      const mine = richConfig()
      const snapshot = JSON.stringify(mine)
      applyMinePageStyle(mine, 'simple')
      expect(JSON.stringify(mine)).toBe(snapshot)
    })

    it('只把该版式「必需模块」恢复显示，其余模块开关不动', () => {
      const mine = richConfig()
      mine.modules = { ...DEFAULT_MINE_MODULES, userHeader: false, stats: false, myPlanet: false }
      const { next, restoredModules } = applyMinePageStyle(mine, 'creator')
      expect(next.modules!.userHeader).toBe(true)
      expect(next.modules!.stats).toBe(true)
      // 非必需项不得被顺手打开
      expect(next.modules!.myPlanet).toBe(false)
      expect(restoredModules.map((m) => m.key).sort()).toEqual(['stats', 'userHeader'])
      expect(restoredModules.every((m) => !!m.reason)).toBe(true)
    })

    it('simple：数据条当前不渲染 → 必须提前告知，且配置保留可逆', () => {
      const mine = richConfig()
      const conflicts = collectMineStyleConflicts(mine, 'simple')
      const hit = conflicts.find((c) => c.id === 'stats.notRendered')
      expect(hit, '切到 simple 却没提示数据条不渲染').toBeTruthy()
      expect(hit!.resolution).toContain('保留')
      expect(hit!.reversible).toBe(true)

      // 真的应用了：开关保留为 true（可逆），只是当前版式不渲染
      const { next } = applyMinePageStyle(mine, 'simple')
      expect(next.modules!.stats).toBe(true)
    })

    it('classic 与现状一致 → 无冲突', () => {
      const mine = richConfig()
      expect(collectMineStyleConflicts(mine, 'classic')).toEqual([])
    })

    it('已关闭的必需模块会被列为冲突（并说明处理方式）', () => {
      const mine = richConfig()
      mine.modules = { ...DEFAULT_MINE_MODULES, userHeader: false }
      const conflicts = collectMineStyleConflicts(mine, 'simple')
      const hit = conflicts.find((c) => c.id === 'fixed.userHeader')
      expect(hit).toBeTruthy()
      expect(hit!.label).toContain('用户头部')
      expect(hit!.resolution).toContain('恢复显示')
    })

    it('应用结果摘要说清楚「哪些没动」', () => {
      const mine = richConfig()
      const result = applyMinePageStyle(mine, 'creator')
      const text = describeMineStyleApply('creator', result)
      expect(text).toContain('创作者版式')
      expect(text).toContain('菜单')
      expect(text).toContain('未改动')
    })

    it('保留项清单非空且覆盖需求四要求的五类', () => {
      const keys = MINE_STYLE_KEEP_FIELDS.map((f) => f.key)
      for (const k of ['copy', 'menuItems', 'menuOrder', 'modules', 'visibleOn']) {
        expect(keys, `保留项清单缺 ${k}`).toContain(k)
      }
    })
  })

  /* ══════════════════════════════════════════════════════════════════════
   * ④ 结构建模：以 wxml 实际渲染为准，不以注释为准
   * ══════════════════════════════════════════════════════════════════════ */
  describe('④ 结构建模对齐 wxml 实际分支', () => {
    it('classic 数据条是「头部外独立成条」', () => {
      expect(getMinePageStyle('classic').structure.stats).toBe('bar')
      // 🔴 2026-10-11：数据条同时受 isLoggedIn 约束 —— 未登录时整条不渲染
      //    （改前渲染成四个「—」，占一整条卡片，首屏像坏掉）
      expect(WXML).toContain("modules.stats && isLoggedIn && mineTemplate === 'classic'")
    })

    it('🔴 未登录不渲染空统计（classic 与 creator 两个落点都要有 isLoggedIn 守卫）', () => {
      // classic：头部外独立条
      expect(WXML).toContain("modules.stats && isLoggedIn && mineTemplate === 'classic'")
      // creator：头卡内嵌条
      expect(WXML).toContain('wx:if="{{modules.stats && isLoggedIn}}"')
      // 不得再有「只判 modules.stats」的裸数据条（会漏出空统计）
      expect(WXML).not.toMatch(/wx:if="\{\{modules\.stats\}\}"/)
    })

    it('creator 数据条是「头卡内嵌」，且 wxml 里确实在 creator 分支内', () => {
      expect(getMinePageStyle('creator').structure.stats).toBe('hero-inline')
      expect(WXML).toContain('mn-st--inline')
      // 内嵌条必须位于 creator 分支（elif）之后、classic 分支（else）之前
      const creatorIdx = WXML.indexOf("mineTemplate === 'creator'")
      const inlineIdx = WXML.indexOf('mn-st--inline')
      const elseIdx = WXML.lastIndexOf('<!-- ③ 经典个人中心')
      expect(creatorIdx).toBeGreaterThan(-1)
      expect(inlineIdx).toBeGreaterThan(creatorIdx)
      expect(elseIdx).toBeGreaterThan(inlineIdx)
    })

    it('🔴 simple 当前不渲染数据条（注释说内联，但 wxml 没有）', () => {
      expect(getMinePageStyle('simple').structure.stats).toBe('none')
      // simple 分支体内不得出现任何 mn-st
      const simpleStart = WXML.indexOf("mineTemplate === 'simple'")
      const creatorStart = WXML.indexOf("mineTemplate === 'creator'")
      const simpleBlock = WXML.slice(simpleStart, creatorStart)
      expect(simpleBlock, 'simple 分支里出现了数据条 —— 建模需要更新').not.toContain('mn-st')
    })

    it('🔴 会员卡三种版式都一样（mn-vip 没有按模板分支）', () => {
      for (const key of MINE_PAGE_STYLE_KEYS) {
        expect(getMinePageStyle(key).structure.member).toBe('card')
      }
      // mn-vip 的 wx:if 里不得出现 mineTemplate
      const vipMatch = /<view class="mn-vip"[^>]*>/.exec(WXML)
      expect(vipMatch, '找不到 mn-vip').toBeTruthy()
      expect(vipMatch![0]).not.toContain('mineTemplate')
    })

    it('三种头部形态与 wxss 里的类名对得上', () => {
      const wxss = readFileSync(join(PROJECT_ROOT, 'miniapp/pages/mine/mine.wxss'), 'utf8')
      expect(wxss).toContain('.mn-hero--simple')
      expect(wxss).toContain('.mn-hero--creator')
      expect(getMinePageStyle('simple').structure.hero).toBe('compact')
      expect(getMinePageStyle('creator').structure.hero).toBe('bar')
      expect(getMinePageStyle('classic').structure.hero).toBe('gradient')
    })

    it('三套版式的名称与布局说明都非空（面板不能出现空卡片）', () => {
      expect(MINE_PAGE_STYLES).toHaveLength(3)
      for (const s of MINE_PAGE_STYLES) {
        expect(s.name.length).toBeGreaterThan(1)
        expect(s.desc.length).toBeGreaterThan(3)
        expect(s.layout.length).toBeGreaterThanOrEqual(2)
      }
    })
  })
})
