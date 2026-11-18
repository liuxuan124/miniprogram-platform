/**
 * 视觉主题目录契约与行为测试（2026-10-07）
 * ============================================================================
 *
 * ## 这个测试防什么
 *
 * 需求三：「分类来自实际主题数据，**不虚构**分类和主题数量」＋「筛选只改变列表，
 * 不修改当前配置」＋「点击主题先预览，点应用才更新草稿」。
 *
 * 这三条都是**静默失败**型：主题数写死、筛选顺手改了配置、预览把草稿写了 ——
 * 全都不会报错，只会在运营手里变成「我没点应用它怎么变了」。
 *
 * ## 五条要锁的
 *
 * 1. `fetchThemes` 在接口空/失败时返回**空数组**，绝不返回内置假主题
 * 2. 分类由**主题自身的真实字段**推导；筛选项数量与计数来自数据
 * 3. `filterThemes` 是纯函数，不碰配置
 * 4. `applyThemeToMine` 只写视觉字段；`inherit` 时**跳过颜色**
 * 5. `resolveMineThemeSelection` 认不出就返回 `null`（UI 显示「自定义」），不硬套默认主题
 *
 * @author 2026-10-07
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// 避免测试真的发请求（也顺便验证「接口失败不给假数据」）
vi.mock('@/api/solution', () => ({
  listSolutionThemes: vi.fn(),
}))

import { listSolutionThemes } from '@/api/solution'
import {
  normalizeTheme,
  fetchThemes,
  resolveThemeCategory,
  buildThemeFacets,
  filterThemes,
  themeVisualTraits,
  themePalette,
  deriveDecorations,
  applyThemeToMine,
  resolveMineThemeSelection,
  resetThemeOverrides,
  THEME_CATEGORY_ALL,
} from './themeCatalog'
import type { ThemeRecord } from './themeCatalog'
import { DEFAULT_MINE_MODULES } from '@/types/miniapp'
import type { MinePageConfig } from '@/types/miniapp'

/* 生产实测的三行（2026-10-07 直接查库），测试用同一份形状，不额外造数据 */
const PROD_ROWS = [
  {
    code: 'warm', name: '温暖', description: '橙棕主色 + 大圆角 + 宽松行高',
    primaryColor: '#C2410C', secondaryColor: '#EA580C', pageBgColor: '#FDF6EC',
    surfaceColor: '#FFFFFF', textColor: '#2A1F17', textSecondaryColor: '#7A6A5C',
    borderColor: '#E8DFD3', tabBarActiveColor: '#C2410C',
    radiusBase: 12, radiusScale: 'lg', fontScale: 'normal', lineHeight: 1.65,
    spacingScale: 'relaxed', iconStyle: 'line', density: 'relaxed',
    tokens: { shadowCard: '0 2px 10px rgba(42,31,23,.06)' },
  },
  {
    code: 'simple', name: '简洁', description: '冷灰蓝 + 小圆角 + 紧凑',
    primaryColor: '#1D4ED8', secondaryColor: '#3B82F6', pageBgColor: '#F8FAFC',
    surfaceColor: '#FFFFFF', textColor: '#0F172A', textSecondaryColor: '#64748B',
    borderColor: '#E2E8F0', tabBarActiveColor: '#1D4ED8',
    radiusBase: 6, radiusScale: 'sm', fontScale: 'compact', lineHeight: 1.5,
    spacingScale: 'compact', iconStyle: 'round', density: 'compact',
    tokens: {},
  },
  {
    code: 'business', name: '商务', description: '深靛 + 中圆角 + 标准',
    primaryColor: '#1E3A8A', secondaryColor: '#3B82F6', pageBgColor: '#F1F5F9',
    surfaceColor: '#FFFFFF', textColor: '#0F172A', textSecondaryColor: '#475569',
    borderColor: '#CBD5E1', tabBarActiveColor: '#1E3A8A',
    radiusBase: 8, radiusScale: 'md', fontScale: 'normal', lineHeight: 1.6,
    spacingScale: 'normal', iconStyle: 'filled', density: 'normal',
    tokens: {},
  },
]

function themes(): ThemeRecord[] {
  return PROD_ROWS.map((r) => normalizeTheme(r as never)!).filter(Boolean)
}

function richConfig(): MinePageConfig {
  return {
    loginTitle: '登录看内容',
    loginSubtitle: '同步收藏',
    loginButtonText: '登录',
    memberCardTitle: '我的会员卡',
    menuItems: [
      { id: 'm1', icon: 'line:star', title: '我的收藏', url: '/x', enabled: true, group: 'g', visibleOn: 'login' },
    ],
    orderQuickAccess: {
      showOrderTabs: true,
      tabLabels: { pending: '待付款', shipped: '待发货', received: '待收货', done: '已完成' },
    } as never,
    userProfile: {
      showAvatar: true, showNickname: true, showMemberLevel: true,
      allowEditProfile: true, memberLevelLabel: '会员等级',
    },
    modules: { ...DEFAULT_MINE_MODULES },
    template: 'creator',
    themeSource: 'page',
    themeColor: '#111111',
    themeColorSecondary: '#222222',
    pageBackgroundColor: '#333333',
    headerStyle: 'gradient',
    cardStyle: 'shadow',
  }
}

beforeEach(() => {
  vi.mocked(listSolutionThemes).mockReset()
})

describe('视觉主题目录', () => {
  /* ══════════════════════════════════════════════════════════════════════ */
  describe('① 字段收口与「不虚构」', () => {
    it('驼峰字段正确收口', () => {
      const t = normalizeTheme({ code: 'warm', name: '温暖', primaryColor: '#C2410C', radiusBase: 12 } as never)
      expect(t).not.toBeNull()
      expect(t!.code).toBe('warm')
      expect(t!.primaryColor).toBe('#C2410C')
      expect(t!.radiusBase).toBe(12)
    })

    it('下划线字段也认（后端返回形状可能不同）', () => {
      const t = normalizeTheme({
        code: 'warm', name: '温暖', primary_color: '#C2410C',
        page_bg_color: '#FDF6EC', radius_base: '12', font_scale: 'normal',
      } as never)
      expect(t!.primaryColor).toBe('#C2410C')
      expect(t!.pageBgColor).toBe('#FDF6EC')
      expect(t!.radiusBase).toBe(12)
    })

    it('tokens 是 JSON 字符串时能解析；脏字符串不炸', () => {
      expect(normalizeTheme({ code: 'a', tokens: '{"x":1}' } as never)!.tokens).toEqual({ x: 1 })
      expect(normalizeTheme({ code: 'a', tokens: '{bad' } as never)!.tokens).toEqual({})
      expect(normalizeTheme({ code: 'a', tokens: null } as never)!.tokens).toEqual({})
    })

    it('没有 code 的行直接丢弃（不产生无名主题）', () => {
      expect(normalizeTheme({ name: '无编码' } as never)).toBeNull()
      expect(normalizeTheme({ code: '   ' } as never)).toBeNull()
    })

    it('🔴 接口返回空 → 空数组；接口抛错 → 也是空数组（绝不返回内置假主题）', async () => {
      vi.mocked(listSolutionThemes).mockResolvedValue([])
      expect(await fetchThemes()).toEqual([])

      vi.mocked(listSolutionThemes).mockRejectedValue(new Error('boom'))
      expect(await fetchThemes()).toEqual([])

      vi.mocked(listSolutionThemes).mockResolvedValue(null as never)
      expect(await fetchThemes()).toEqual([])
    })

    it('正常返回几行就是几个主题（数量来自数据）', async () => {
      vi.mocked(listSolutionThemes).mockResolvedValue(PROD_ROWS as never)
      const got = await fetchThemes()
      expect(got).toHaveLength(PROD_ROWS.length)
      expect(got.map((t) => t.code)).toEqual(['warm', 'simple', 'business'])
    })
  })

  /* ══════════════════════════════════════════════════════════════════════ */
  describe('② 分类由真实字段推导', () => {
    it('宽松圆润 / 紧凑利落 / 标准均衡', () => {
      const [warm, simple, business] = themes()
      expect(resolveThemeCategory(warm).label).toBe('宽松圆润')
      expect(resolveThemeCategory(simple).label).toBe('紧凑利落')
      expect(resolveThemeCategory(business).label).toBe('标准均衡')
    })

    it('主题自带 category 时优先用它（后端将来补字段即可生效）', () => {
      const t = { ...themes()[0], tokens: { category: '自定义类' } }
      expect(resolveThemeCategory(t).key).toBe('自定义类')
      expect(resolveThemeCategory(t).label).toBe('自定义类')
    })

    it('筛选项 = 全部 + 实际出现的分类，计数来自数据', () => {
      const facets = buildThemeFacets(themes())
      expect(facets[0].key).toBe(THEME_CATEGORY_ALL)
      expect(facets[0].count).toBe(3)
      expect(facets.slice(1).map((f) => f.count).reduce((a, b) => a + b, 0)).toBe(3)
      expect(facets.slice(1).map((f) => f.label)).toEqual(['宽松圆润', '紧凑利落', '标准均衡'])
    })

    it('空列表 → 只有「全部 0」，不凭空造分类', () => {
      const facets = buildThemeFacets([])
      expect(facets).toEqual([{ key: THEME_CATEGORY_ALL, label: '全部', count: 0 }])
    })

    it('同一分类下的主题会被合并计数', () => {
      const ts = themes()
      const a = { ...ts[0] }
      const b = { ...ts[1], tokens: {}, density: 'relaxed', radiusScale: 'lg' }
      const facets = buildThemeFacets([a, b])
      expect(facets.find((f) => f.label === '宽松圆润')?.count).toBe(2)
    })
  })

  /* ══════════════════════════════════════════════════════════════════════ */
  describe('③ 筛选是纯函数：只改列表', () => {
    it('全部 → 原样；某类 → 子集；不存在的类 → 空', () => {
      const ts = themes()
      expect(filterThemes(ts, THEME_CATEGORY_ALL)).toHaveLength(3)
      expect(filterThemes(ts, 'compact').map((t) => t.code)).toEqual(['simple'])
      expect(filterThemes(ts, 'nope')).toEqual([])
      expect(filterThemes(ts, '')).toHaveLength(3)
    })

    it('🔴 筛选不修改入参（筛选绝不能顺手改配置或数据）', () => {
      const ts = themes()
      const snapshot = JSON.stringify(ts)
      filterThemes(ts, 'compact')
      expect(JSON.stringify(ts)).toBe(snapshot)
    })
  })

  /* ══════════════════════════════════════════════════════════════════════ */
  describe('④ 卡片展示信息只取真实字段', () => {
    it('视觉特点只列真的有的项', () => {
      const [warm] = themes()
      const traits = themeVisualTraits(warm)
      expect(traits).toContain('主色 #C2410C')
      expect(traits).toContain('大圆角')
      expect(traits).toContain('宽松密度')
      expect(traits).toContain('标准字')
    })

    it('字段缺失时不多列（不编造「装饰图案」之类）', () => {
      const bare = normalizeTheme({ code: 'bare', name: '光板' } as never)!
      expect(themeVisualTraits(bare)).toEqual([])
    })

    it('缩略图配色直接取主题真实字段', () => {
      const [warm] = themes()
      const p = themePalette(warm)
      expect(p.primary).toBe('#C2410C')
      expect(p.bg).toBe('#FDF6EC')
      expect(p.radius).toBe(12)
    })
  })

  /* ══════════════════════════════════════════════════════════════════════ */
  describe('⑤ 装饰映射来自真实 token', () => {
    it('宽松 → 渐变头 + 阴影卡（= 线上现状）；紧凑 → 纯色头 + 无阴影；标准 → 描边卡', () => {
      const [warm, simple, business] = themes()
      expect(deriveDecorations(warm)).toEqual({ headerStyle: 'gradient', cardStyle: 'shadow' })
      expect(deriveDecorations(simple)).toEqual({ headerStyle: 'solid', cardStyle: 'flat' })
      expect(deriveDecorations(business)).toEqual({ headerStyle: 'solid', cardStyle: 'outline' })
    })
  })

  /* ══════════════════════════════════════════════════════════════════════ */
  describe('⑥ 应用主题：只写视觉字段', () => {
    it('「使用主题配色」时写入主色 / 辅色 / 页面背景', () => {
      const mine = richConfig()
      const { next, changed, colorsSkipped } = applyThemeToMine(mine, themes()[0])
      expect(colorsSkipped).toBe(false)
      expect(next.themeColor).toBe('#C2410C')
      expect(next.themeColorSecondary).toBe('#EA580C')
      expect(next.pageBackgroundColor).toBe('#FDF6EC')
      expect(next.headerStyle).toBe('gradient')
      expect(next.cardStyle).toBe('shadow')
      expect(next.themeCode).toBe('warm')
      expect(changed.map((c) => c.field)).toContain('themeColor')
    })

    it('🔴「继承品牌色」时跳过颜色，但仍应用非颜色装饰（需求五）', () => {
      const mine = richConfig()
      mine.themeSource = 'inherit'
      const { next, colorsSkipped, changed } = applyThemeToMine(mine, themes()[1])
      expect(colorsSkipped).toBe(true)
      // 品牌色原样不动
      expect(next.themeColor).toBe('#111111')
      expect(next.themeColorSecondary).toBe('#222222')
      expect(next.pageBackgroundColor).toBe('#333333')
      // 装饰照样应用
      expect(next.cardStyle).toBe('flat')
      expect(next.headerStyle).toBe('solid')
      expect(next.themeCode).toBe('simple')
      expect(changed.map((c) => c.field)).not.toContain('themeColor')
    })

    it('🔴 菜单 / 文案 / 模块 / 可见性 / 版式一律不动', () => {
      const mine = richConfig()
      const { next } = applyThemeToMine(mine, themes()[2])
      expect(next.menuItems).toEqual(mine.menuItems)
      expect(next.loginTitle).toBe(mine.loginTitle)
      expect(next.loginSubtitle).toBe(mine.loginSubtitle)
      expect(next.memberCardTitle).toBe(mine.memberCardTitle)
      expect(next.orderQuickAccess).toEqual(mine.orderQuickAccess)
      expect(next.userProfile).toEqual(mine.userProfile)
      expect(next.modules).toEqual(mine.modules)
      expect(next.template).toBe('creator')
    })

    it('不修改入参', () => {
      const mine = richConfig()
      const snapshot = JSON.stringify(mine)
      applyThemeToMine(mine, themes()[0])
      expect(JSON.stringify(mine)).toBe(snapshot)
    })
  })

  /* ══════════════════════════════════════════════════════════════════════ */
  describe('⑦ 当前主题 / 已自定义 / 无法识别', () => {
    it('应用后立刻判定 → 命中且未自定义（应用与判定同源）', () => {
      const ts = themes()
      const applied = applyThemeToMine(richConfig(), ts[0]).next
      const sel = resolveMineThemeSelection(applied, ts)
      expect(sel.theme?.code).toBe('warm')
      expect(sel.customized).toBe(false)
      expect(sel.label).toContain('当前主题')
      expect(sel.driftedFields).toEqual([])
    })

    it('应用后手动改了颜色 → 标记已自定义并列出漂移字段', () => {
      const ts = themes()
      const applied = applyThemeToMine(richConfig(), ts[0]).next
      applied.themeColor = '#000000'
      const sel = resolveMineThemeSelection(applied, ts)
      expect(sel.theme?.code).toBe('warm')
      expect(sel.customized).toBe(true)
      expect(sel.label).toContain('已自定义')
      expect(sel.driftedFields.map((f) => f.field)).toContain('themeColor')
    })

    it('没有 themeCode 但页面色唯一命中 → 按主色推断', () => {
      const ts = themes()
      const mine = richConfig()
      mine.themeColor = '#1E3A8A'
      mine.themeColorSecondary = '#3B82F6'
      mine.pageBackgroundColor = '#F1F5F9'
      mine.headerStyle = 'solid'
      mine.cardStyle = 'outline'
      const sel = resolveMineThemeSelection(mine, ts)
      expect(sel.theme?.code).toBe('business')
      expect(sel.label).toContain('推断')
    })

    it('🔴 认不出 → theme 为 null（UI 显示自定义，不硬套默认主题）', () => {
      const ts = themes()
      const mine = richConfig()
      mine.themeColor = '#ABCDEF'
      mine.themeColorSecondary = '#123456'
      const sel = resolveMineThemeSelection(mine, ts)
      expect(sel.theme).toBeNull()
      expect(sel.label).toContain('自定义')
    })

    it('继承品牌色且无记录 → 明说「继承品牌色、未应用主题」', () => {
      const mine = richConfig()
      mine.themeSource = 'inherit'
      const sel = resolveMineThemeSelection(mine, themes())
      expect(sel.theme).toBeNull()
      expect(sel.label).toContain('继承品牌色')
    })

    it('主色同时匹配多套主题 → 不猜，返回 null', () => {
      const ts = themes()
      const dup = { ...ts[0], code: 'warm2', primaryColor: ts[0].primaryColor }
      const mine = richConfig()
      mine.themeColor = ts[0].primaryColor
      const sel = resolveMineThemeSelection(mine, [...ts, dup])
      expect(sel.theme).toBeNull()
      expect(sel.label).toContain('无法确定')
    })
  })

  /* ══════════════════════════════════════════════════════════════════════ */
  describe('⑧ 恢复主题默认值', () => {
    it('把漂移字段拉回主题原值', () => {
      const ts = themes()
      const applied = applyThemeToMine(richConfig(), ts[0]).next
      applied.cardStyle = 'outline'
      const restored = resetThemeOverrides(applied, ts)
      expect(restored).not.toBeNull()
      expect(restored!.next.cardStyle).toBe('shadow')
      expect(restored!.changed.map((c) => c.field)).toContain('cardStyle')
    })

    it('没有记录任何主题时返回 null（UI 要禁用入口，不能静默什么都不做）', () => {
      const mine = richConfig()
      mine.themeColor = '#ABCDEF'
      expect(resetThemeOverrides(mine, themes())).toBeNull()
    })
  })
})
