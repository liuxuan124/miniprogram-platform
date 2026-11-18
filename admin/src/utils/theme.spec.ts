/**
 * 跨端主题解析一致性回归（需求七守卫）
 * ============================================================================
 *
 * 需求七原文：「后台编辑器、H5 预览和小程序端的解析规则必须一致」
 * 「配置不仅要能保存，还必须在实际渲染端生效」
 *
 * ## 这个测试防的是什么
 *
 * 改造前实测：20 个文件各自解析主题，兜底色三处不一致
 * （theme.js 的 #C2410C / dsl-note-feed 的 #ec2f55 / dsl-article-feed 的 #002FA7）。
 * 改品牌主色时 A 处变 B 处不变，运营无法预期。
 *
 * 这次把规则收进两个文件：
 *   · admin/src/utils/theme.ts        （TS）
 *   · miniapp/utils/theme-core.js     （JS，同规则）
 *
 * 两侧**各写一遍**是刻意的：小程序端不能 require TS 文件。
 * 代价是必须靠测试锁住一致性 —— 这个文件就是那把锁。
 *
 * @author 2026-10-07
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  resolveTheme,
  clearOverride,
  isBlank,
  isValidColor,
  pickColor,
  DEFAULT_THEME,
  contrastRatio,
  auditTheme,
  mapBrandVars,
  THEME_PRESETS,
  getThemePreset,
  diffThemes,
  type ThemeConfig,
} from './theme'

const require = createRequire(import.meta.url)
const __dirname = dirname(fileURLToPath(import.meta.url))
// 小程序端是 CommonJS，直接 require 真实文件（不是 mock）
const core = require(join(__dirname, '../../../miniapp/utils/theme-core.js'))

describe('跨端主题解析一致性', () => {
  describe('① 两端核心函数行为必须逐项一致', () => {
    it('resolveTheme：全局主题 → 8 个颜色字段全部生效', () => {
      const global: ThemeConfig = {
        primaryColor: '#1D4ED8', secondaryColor: '#3B82F6',
        pageBgColor: '#F8FAFC', surfaceColor: '#FFFFFF',
        textColor: '#0F172A', textSecondaryColor: '#64748B',
        borderColor: '#E2E8F0', tabBarActiveColor: '#1D4ED8',
      }
      const a = resolveTheme(global)
      const b = core.resolveTheme(global)
      for (const k of Object.keys(global)) {
        expect(a[k], `admin ${k}`).toBe(b.theme[k])
        expect(b.theme[k], `miniapp ${k}`).toBe(global[k as keyof ThemeConfig])
      }
    })

    it('resolveTheme：页面独立覆盖只影响被覆盖字段，其余跟随全局', () => {
      const global: ThemeConfig = { primaryColor: '#1D4ED8', pageBgColor: '#F8FAFC' }
      const override: ThemeConfig = { primaryColor: '#DC2626' }
      const a = resolveTheme(global, override)
      const b = core.resolveTheme(global, override)
      expect(a.primaryColor).toBe('#DC2626')
      expect(b.theme.primaryColor).toBe('#DC2626')
      // 未覆盖的必须继续跟随全局，不能被「空」顶掉
      expect(a.pageBgColor).toBe('#F8FAFC')
      expect(b.theme.pageBgColor).toBe('#F8FAFC')
      expect(a.hasOverride).toBe(true)
      expect(b.hasOverride).toBe(true)
    })

    it('两端兜底值一致（这是改造前的核心病灶：#C2410C / #ec2f55 / #002FA7 三处不同）', () => {
      const a = resolveTheme(null)
      const b = core.resolveTheme(null)
      expect(a.primaryColor).toBe('#C2410C')
      expect(b.theme.primaryColor).toBe('#C2410C')
      expect(a.primaryColor).toBe(DEFAULT_THEME.primaryColor)
      expect(b.theme.primaryColor).toBe(core.DEFAULT_PRIMARY)
    })

    it('来源标记一致：override / global / default 三态', () => {
      const global: ThemeConfig = { primaryColor: '#1D4ED8' }
      const override: ThemeConfig = { primaryColor: '#DC2626' }
      const a = resolveTheme(global, override)
      const b = core.resolveTheme(global, override)
      expect(a.sources.primaryColor).toBe('override')
      expect(b.sources.primaryColor).toBe('override')
      // 没配的字段：source 应该是 global（有全局值时）或 default
      expect(['global', 'default']).toContain(a.sources.pageBgColor)
      expect(a.sources.pageBgColor).toBe(b.sources.pageBgColor)
    })

    it('isBlank / isValidColor 两端判定一致', () => {
      const cases = ['', '  ', null, undefined, '#fff', '#FFFFFF', 'red', 'rgb(1,2,3)']
      for (const c of cases) {
        expect(isBlank(c as never), `admin isBlank(${String(c)})`).toBe(core.isBlank(c))
        expect(isValidColor(c as never), `admin isValidColor(${String(c)})`)
          .toBe(core.isValidColor(c))
      }
    })

    it('pickColor：非法色被跳过，取到第一个合法值（两端一致）', () => {
      const args = ['', 'not-a-color', '#123456', '#ABCDEF']
      expect(pickColor(...args)).toBe('#123456')
      expect(core.pickColor(...args)).toBe('#123456')
      expect(pickColor('', 'bad')).toBeUndefined()
      expect(core.pickColor('', 'bad')).toBeUndefined()
    })

    it('clearOverride：只清指定键，不整对象清空（两端一致）', () => {
      const override: ThemeConfig = { primaryColor: '#DC2626', surfaceColor: '#111111' }
      const a = clearOverride(override, ['primaryColor'])
      const b = core.clearOverride(override, ['primaryColor'])
      expect(a.primaryColor).toBeUndefined()
      expect(a.surfaceColor).toBe('#111111')
      expect(b.primaryColor).toBeUndefined()
      expect(b.surfaceColor).toBe('#111111')
    })

    it('shade：同输入同输出（两端一致）', () => {
      for (const c of ['#C2410C', '#1D4ED8', '#fff', '#000000']) {
        for (const amt of [-0.3, -0.18, 0.5, 0.9]) {
          const a = shadeRef(c, amt)
          const b = core.shade(c, amt)
          expect(a, `shade(${c}, ${amt})`).toBe(b)
        }
      }
    })
  })

  describe('② 需求八「区分默认/继承和显式 0」', () => {
    it('显式 #000000 是有效配置，不能被当成「没配」', () => {
      // 🔴 这是需求八点名的坑：用 || 判断空会把 '#000000' 误判成未配置
      const a = resolveTheme({ primaryColor: '#000000' })
      const b = core.resolveTheme({ primaryColor: '#000000' })
      expect(a.primaryColor).toBe('#000000')
      expect(b.theme.primaryColor).toBe('#000000')
      expect(a.sources.primaryColor).toBe('global')
    })

    it('显式 radiusBase=0 生效，不被当成「没配」', () => {
      const a = resolveTheme({ design: { radiusBase: 0 } })
      const b = core.resolveTheme({ design: { radiusBase: 0 } })
      expect(a.design.radiusBase).toBe(0)
      expect(b.theme.design.radiusBase).toBe(0)
    })

    it('空串 = 跟随上层，不产生「强制空」', () => {
      const a = resolveTheme({ primaryColor: '#1D4ED8' }, { primaryColor: '' })
      const b = core.resolveTheme({ primaryColor: '#1D4ED8' }, { primaryColor: '' })
      expect(a.primaryColor).toBe('#1D4ED8')
      expect(b.theme.primaryColor).toBe('#1D4ED8')
    })
  })

  describe('③ 需求七「不要开放渲染端无法支持的任意样式字段」', () => {
    it('非法颜色值不参与计算，回退到上一层而不是撑坏渲染', () => {
      const a = resolveTheme({ primaryColor: 'javascript:alert(1)' })
      const b = core.resolveTheme({ primaryColor: 'javascript:alert(1)' })
      expect(a.primaryColor).toBe('#C2410C')
      expect(b.theme.primaryColor).toBe('#C2410C')
      expect(a.sources.primaryColor).toBe('default')
    })
  })

  describe('④ 需求七「提供输入校验和必要的可读性检查」', () => {
    it('auditTheme 能指出具体不达标项，不是笼统说「对比度不足」', () => {
      // 白底 + 极浅灰字 = 必然不达标
      const bad = resolveTheme({ surfaceColor: '#FFFFFF', textColor: '#EEEEEE', pageBgColor: '#FFFFFF' })
      const report = auditTheme(bad)
      expect(report.length).toBeGreaterThan(0)
      const failed = report.filter((r) => !r.pass)
      expect(failed.length).toBeGreaterThan(0)
      // 每条都要有 label 与可执行 hint
      failed.forEach((r) => {
        expect(r.label).toBeTruthy()
        expect(r.hint).toBeTruthy()
      })
    })

    it('三套预设都通过正文对比度检查（AA 4.5:1）', () => {
      for (const p of THEME_PRESETS) {
        const t = resolveTheme(p.theme)
        const textOnSurface = auditTheme(t).find((r) => r.key === 'textOnSurface')
        expect(textOnSurface?.pass, `${p.name} 正文对比度 ${textOnSurface?.ratio}`).toBe(true)
      }
    })
  })

  describe('⑤ 需求九「两套模板并排比较」需要 diff', () => {
    it('diffThemes 返回有差异的字段名', () => {
      const d = diffThemes(
        { primaryColor: '#1D4ED8' },
        { primaryColor: '#DC2626' },
      )
      expect(d).toContain('primaryColor')
    })

    it('相同主题 diff 为空（模板比较视图据此显示「无差异」）', () => {
      expect(diffThemes({ primaryColor: '#1D4ED8' }, { primaryColor: '#1D4ED8' })).toEqual([])
    })

    it('设计 token 差异也能被检出', () => {
      const d = diffThemes(
        { design: { radiusBase: 12 } },
        { design: { radiusBase: 6 } },
      )
      expect(d).toContain('design.radiusBase')
    })
  })

  describe('⑥ CSS 变量串两端必须逐字节一致（mapBrandVars）', () => {
    /**
     * 🔴 这组测试补的是一个**真实的覆盖缺口**：`mapBrandVars` 是主题规则的**出口** ——
     * 所有 CSS 变量都由它生成，而改造前的 20 个用例只测了核心函数
     * （resolveTheme / shade / isBlank …），**一个都没碰出口**。
     *
     * 「两端各写一遍」的典型事故正是发生在出口：
     * 核心函数一致，但某一端在拼变量名/加后缀时多写了一个字符，
     * 两边核心函数测 100 个用例全绿，页面照样视觉不一致。
     * 所以这里比对的是**最终产物字符串**，不是函数返回值。
     */
    it('mapBrandVars：全局主题下的完整变量串两端一致', () => {
      const g: ThemeConfig = {
        primaryColor: '#1D4ED8', secondaryColor: '#3B82F6',
        pageBgColor: '#F8FAFC', surfaceColor: '#FFFFFF',
        textColor: '#0F172A', textSecondaryColor: '#64748B',
        borderColor: '#E2E8F0', tabBarActiveColor: '#1D4ED8',
        design: { radiusBase: 10, radiusScale: 'md', lineHeight: 1.6, density: 'normal' },
      }
      const a = mapBrandVars(resolveTheme(g))
      const b = core.mapBrandVars(core.resolveTheme(g).theme)
      expect(a, '两端 CSS 变量串必须完全相同').toBe(b)
    })

    it('三套预设的变量串两端一致（不是只测一套就以为都一致）', () => {
      for (const p of THEME_PRESETS) {
        const a = mapBrandVars(resolveTheme(p.theme))
        const b = core.mapBrandVars(core.resolveTheme(p.theme).theme)
        expect(a, `预设 ${p.code} 两端变量串不一致`).toBe(b)
      }
    })

    it('radiusScale 各档位与非法值两端一致', () => {
      // ⚠️ 含 null：resolveTheme 会把 null 归一成默认 'lg'，
      //    所以这条实际锁的是"归一化之后两端一致"，不是"radiusByScale 自己处理 null"。
      //    真正传 null 给 radiusByScale 的路径当前不存在（出口前一定经过 resolveTheme）。
      for (const s of ['sm', 'md', 'lg', 'xl', 'unknown', null, undefined]) {
        const g: ThemeConfig = { primaryColor: '#1D4ED8', design: { radiusBase: 12, radiusScale: s as never } }
        const a = mapBrandVars(resolveTheme(g))
        const b = core.mapBrandVars(core.resolveTheme(g).theme)
        expect(a, `radiusScale=${String(s)} 两端不一致`).toBe(b)
      }
      // 归一化结论本身也钉一下：null → 默认 lg，不是落到 else 分支的 1.2 倍
      const gNull: ThemeConfig = { primaryColor: '#1D4ED8', design: { radiusBase: 12, radiusScale: null } }
      expect(resolveTheme(gNull).design.radiusScale).toBe('lg')
      const sm = /--radius-sm:(\d+)px/.exec(mapBrandVars(resolveTheme(gNull)))?.[1]
      expect(Number(sm), 'null 刻度应按默认 lg(×0.5) = 6px').toBe(6)
    })

    it('显式 radiusBase=0 时两端仍一致，且 0 不是「没配」', () => {
      const g: ThemeConfig = { primaryColor: '#1D4ED8', design: { radiusBase: 0, radiusScale: 'md' } }
      const a = mapBrandVars(resolveTheme(g))
      const b = core.mapBrandVars(core.resolveTheme(g).theme)
      expect(a).toBe(b)
      expect(a).toContain('--radius-base:0px')
    })
  })

  describe('⑦ 预设与后端种子一致', () => {
    it('三套预设编码与后端 mp_global_theme 种子对齐', () => {
      expect(THEME_PRESETS.map((p) => p.code).sort()).toEqual(['business', 'simple', 'warm'])
    })

    it('每套预设的圆角/行高/密度真实不同（不能只是换颜色）', () => {
      const radius = THEME_PRESETS.map((p) => p.theme.design?.radiusBase)
      const lh = THEME_PRESETS.map((p) => p.theme.design?.lineHeight)
      const density = THEME_PRESETS.map((p) => p.theme.design?.density)
      expect(new Set(radius).size, '圆角基准应有差异').toBe(3)
      expect(new Set(lh).size, '行高应有差异').toBe(3)
      expect(new Set(density).size, '密度应有差异').toBe(3)
    })

    it('getThemePreset 找不到时返回 null 而不是伪造一个', () => {
      expect(getThemePreset('not-exist')).toBeNull()
      expect(getThemePreset('')).toBeNull()
      expect(getThemePreset(null)).toBeNull()
    })
  })
})

// admin 端 shade 的引用（theme.ts 已导出，这里直接 import 更清晰）
import { shade as shadeRef } from './theme'
