import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  NOTE_FEED_DEFAULT_PROPS,
  coverTypeSummary,
  isCoverOverrideEmpty,
  normalizeCoverByType,
  normalizeNoteCoverType,
  normalizeNoteContentTypeKey,
  normalizeNoteFeedProps,
  noteCoverBoxStyle,
  noteCoverImgStyle,
  resolveNoteCover,
  type NoteFeedProps,
} from './noteFeedSchema'

/**
 * 「笔记瀑布流 · 按内容类型覆盖封面」契约测试（2026-10-11）
 * ============================================================================
 *
 * ## 需求
 * 封面比例 / 显示方式 / 裁切焦点原本**只有组件全局一套**。
 * 笔记（竖图）、长文（横图）、好物（方图）混在一个「全部」页签时互相牵制。
 * 现在：每种内容类型可独立覆盖，未覆盖的字段继承全局；
 * **每张卡片按自身内容类型解析**（不是套用当前页签的类型）。
 *
 * ## 这次最容易踩的两个坑（测试就防它回来）
 *  ① **`null` 不能当「未覆盖」以外的意思**：0 是合法焦点（贴左/贴上），
 *     用它当哨兵会让「焦点设为 0」被当成「没配」。故焦点用 `null` 表未覆盖。
 *  ② **全继承的条目不该落库**：否则「旧页面有没有配过类型级封面」
 *     就没法用「cover_by_type 里有没有这个键」判定（旧页面零变化失去判据）。
 *
 * ## 为什么有源级锁
 * 小程序端不能 require TS（端上是 `Component({...})` + 纯 JS），
 * 两端只能各写一份实现 —— 一旦漂移就是「后台改了、真机没变」。
 * 这里对端上源码做**规则级对锁**（同样的优先级 / 同样的比例数值 /
 * 同样的「没配过封面就走历史分支」兼容）。
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
/** 端上笔记流实现（admin/src/components/page-builder/noteFeed → 项目根 → miniapp） */
const MINIAPP_DIR = join(__dirname, '../../../../../miniapp/components/dsl-note-feed')
const MINIAPP_JS = readFileSync(join(MINIAPP_DIR, 'dsl-note-feed.js'), 'utf8')
const MINIAPP_WXML = readFileSync(join(MINIAPP_DIR, 'dsl-note-feed.wxml'), 'utf8')

function norm(props: Record<string, unknown>): NoteFeedProps {
  return normalizeNoteFeedProps(props)
}

/* ================= ① 归一化与兼容 ================= */

describe('noteFeed 封面 · 类型级覆盖归一化', () => {
  it('默认不覆盖任何类型；全局封面默认值不变（旧页面零变化）', () => {
    const c = norm({})
    expect(c.cover_by_type).toEqual({})
    expect(c.cover_aspect).toBe('4:5')
    expect(c.cover_fit).toBe('cover')
    expect(c.cover_focus_x).toBe(0.5)
    expect(c.cover_focus_y).toBe(0.5)
    expect(NOTE_FEED_DEFAULT_PROPS.cover_by_type).toEqual({})
  })

  it('合法覆盖项落库；只覆盖一个字段也算（字段级独立继承）', () => {
    const c = norm({ cover_by_type: { article: { cover_aspect: '16:9' } } })
    expect(c.cover_by_type.article).toEqual({
      cover_aspect: '16:9',
      cover_fit: '',
      cover_focus_x: null,
      cover_focus_y: null,
    })
  })

  it('🔴 四项全「未覆盖」的条目**不落库**（否则旧页面判据不干净）', () => {
    expect(normalizeCoverByType({ note: {} })).toEqual({})
    expect(normalizeCoverByType({ note: { cover_aspect: '', cover_fit: '', cover_focus_x: null, cover_focus_y: null } })).toEqual({})
    expect(normalizeCoverByType({ note: { cover_aspect: '不存在' } })).toEqual({})
  })

  it('🔴 焦点 0 是合法值，不能被当成「未覆盖」', () => {
    const c = norm({ cover_by_type: { product: { cover_focus_x: 0, cover_focus_y: 1 } } })
    expect(c.cover_by_type.product?.cover_focus_x).toBe(0)
    expect(c.cover_by_type.product?.cover_focus_y).toBe(1)
    // 空/null 才算未覆盖
    expect(normalizeNoteCoverType({ cover_focus_x: '' }).cover_focus_x).toBeNull()
    expect(normalizeNoteCoverType({ cover_focus_x: null }).cover_focus_x).toBeNull()
    expect(normalizeNoteCoverType({ cover_focus_x: 'abc' }).cover_focus_x).toBeNull()
  })

  it('非法结构与脏值被剔除（不产出脏枚举 / NaN）', () => {
    const c = norm({
      cover_by_type: {
        note: { cover_aspect: 'nope', cover_fit: 'nope', cover_focus_x: 'nope' },
        article: 'string-not-object',
        moment: null,
        product: { cover_fit: 'contain', cover_aspect: '1:1' },
        // 非内容类型的键必须被丢掉
        乱七八糟: { cover_aspect: '1:1' },
      },
    })
    expect(c.cover_by_type.note).toBeUndefined()
    expect(c.cover_by_type.article).toBeUndefined()
    expect(c.cover_by_type.moment).toBeUndefined()
    expect(c.cover_by_type.product).toEqual({
      cover_aspect: '1:1',
      cover_fit: 'contain',
      cover_focus_x: null,
      cover_focus_y: null,
    })
    expect(Object.keys(c.cover_by_type)).toEqual(['product'])
    // 焦点越界夹紧
    expect(normalizeNoteCoverType({ cover_focus_x: 9 }).cover_focus_x).toBe(1)
    expect(normalizeNoteCoverType({ cover_focus_x: -3 }).cover_focus_x).toBe(0)
  })

  it('isCoverOverrideEmpty 判定四项', () => {
    expect(isCoverOverrideEmpty({ cover_aspect: '', cover_fit: '', cover_focus_x: null, cover_focus_y: null })).toBe(true)
    expect(isCoverOverrideEmpty({ cover_aspect: '1:1', cover_fit: '', cover_focus_x: null, cover_focus_y: null })).toBe(false)
    expect(isCoverOverrideEmpty({ cover_aspect: '', cover_fit: '', cover_focus_x: 0, cover_focus_y: null })).toBe(false)
  })

  it('归一化不修改传入对象', () => {
    const raw = { cover_by_type: { note: { cover_aspect: '3:4' } } }
    const snap = JSON.stringify(raw)
    normalizeNoteFeedProps(raw)
    expect(JSON.stringify(raw)).toBe(snap)
  })
})

/* ================= ② 解析：类型级 > 全局，字段级独立继承 ================= */

describe('noteFeed 封面 · resolveNoteCover 优先级', () => {
  it('未覆盖 → 完全取全局', () => {
    const c = norm({ cover_aspect: '16:9', cover_fit: 'contain', cover_focus_x: 0.2, cover_focus_y: 0.8 })
    expect(resolveNoteCover(c, 'note')).toEqual({
      cover_aspect: '16:9',
      cover_fit: 'contain',
      cover_focus_x: 0.2,
      cover_focus_y: 0.8,
    })
  })

  it('部分覆盖：只覆盖比例的卡片，其它字段仍取全局', () => {
    const c = norm({
      cover_aspect: '4:5',
      cover_fit: 'cover',
      cover_focus_x: 0.3,
      cover_focus_y: 0.7,
      cover_by_type: { article: { cover_aspect: '16:9' } },
    })
    expect(resolveNoteCover(c, 'article')).toEqual({
      cover_aspect: '16:9',
      cover_fit: 'cover', // 继承全局
      cover_focus_x: 0.3, // 继承全局
      cover_focus_y: 0.7, // 继承全局
    })
  })

  it('🔴 混合页签：同一份配置下三种类型各拿各的（验收示例）', () => {
    const c = norm({
      cover_aspect: '4:5',
      cover_fit: 'cover',
      cover_by_type: {
        note: { cover_aspect: '3:4', cover_fit: 'cover' },
        article: { cover_aspect: '16:9' },
        product: { cover_aspect: '1:1' },
      },
    })
    expect(resolveNoteCover(c, 'note').cover_aspect).toBe('3:4')
    expect(noteCoverBoxStyle(resolveNoteCover(c, 'note')).paddingTop).toBe('133.3333%')
    expect(resolveNoteCover(c, 'article').cover_aspect).toBe('16:9')
    expect(noteCoverBoxStyle(resolveNoteCover(c, 'article')).paddingTop).toBe('56.25%')
    expect(resolveNoteCover(c, 'product').cover_aspect).toBe('1:1')
    expect(noteCoverBoxStyle(resolveNoteCover(c, 'product')).paddingTop).toBe('100%')
    // 没配过覆盖的类型（动态）走全局
    expect(resolveNoteCover(c, 'moment').cover_aspect).toBe('4:5')
  })

  it('未知/空内容类型 → 只取全局（不误命中某个类型）', () => {
    const c = norm({ cover_by_type: { note: { cover_aspect: '3:4' } } })
    for (const bad of ['', null, undefined, 'video', '新闻', 'NOTE ' /* 带空格的会被 trim */]) {
      const got = resolveNoteCover(c, bad)
      // 'NOTE ' → trim+lower 后是合法 note，会命中覆盖；其余都取全局
      const isNote = String(bad ?? '').trim().toLowerCase() === 'note'
      expect(got.cover_aspect).toBe(isNote ? '3:4' : '4:5')
    }
    expect(normalizeNoteContentTypeKey('ARTICLE')).toBe('article')
    expect(normalizeNoteContentTypeKey('video')).toBe('')
  })

  it('类型级可覆盖显示方式与焦点（不依赖全局）', () => {
    const c = norm({
      cover_fit: 'cover',
      cover_focus_x: 0.5,
      cover_focus_y: 0.5,
      cover_by_type: { moment: { cover_fit: 'contain', cover_focus_x: 0.1 } },
    })
    const r = resolveNoteCover(c, 'moment')
    expect(r.cover_fit).toBe('contain')
    expect(r.cover_focus_x).toBe(0.1)
    expect(r.cover_focus_y).toBe(0.5) // 继承
  })
})

/* ================= ③ 样式生成（两端同规则） ================= */

describe('noteFeed 封面 · 样式生成', () => {
  it('cover / contain → padding-top 比例盒 + object-position 焦点', () => {
    const box = noteCoverBoxStyle({ cover_aspect: '3:4', cover_fit: 'cover', cover_focus_x: 0, cover_focus_y: 1 })
    expect(box.paddingTop).toBe('133.3333%')
    const img = noteCoverImgStyle({ cover_aspect: '3:4', cover_fit: 'cover', cover_focus_x: 0, cover_focus_y: 1 })
    expect(img.objectFit).toBe('cover')
    expect(img.objectPosition).toBe('0% 100%')

    const containImg = noteCoverImgStyle({ cover_aspect: '16:9', cover_fit: 'contain', cover_focus_x: 0.5, cover_focus_y: 0.5 })
    expect(containImg.objectFit).toBe('contain')
    expect(containImg.objectPosition).toBe('50% 50%')
  })

  it('auto → 容器不撑高、图片按自身比例（与旧「已知比例」分支等价）', () => {
    const cfg = { cover_aspect: 'auto' as const, cover_fit: 'auto' as const, cover_focus_x: 0.5, cover_focus_y: 0.5 }
    expect(noteCoverBoxStyle(cfg)).toEqual({ paddingTop: '0', height: 'auto' })
    expect(noteCoverImgStyle(cfg)).toEqual({
      position: 'static',
      height: 'auto',
      objectFit: 'contain',
      width: '100%',
    })
  })
})

/* ================= ④ 折叠摘要 ================= */

describe('noteFeed 封面 · 折叠摘要', () => {
  it('未覆盖 → 「全部继承全局」；有覆盖 → 列出生效项', () => {
    const c = norm({})
    expect(coverTypeSummary(undefined, c)).toBe('全部继承全局')
    expect(coverTypeSummary(c.cover_by_type.note, c)).toBe('全部继承全局')

    const c2 = norm({ cover_by_type: { article: { cover_aspect: '16:9', cover_fit: 'contain' } } })
    const s = coverTypeSummary(c2.cover_by_type.article, c2)
    expect(s).toContain('完整显示')
    expect(s).toContain('16:9')
  })
})

/* ================= ⑤ 跨端对锁（源级） ================= */

describe('noteFeed 封面 · 两端规则对锁', () => {
  it('端上比例数值与后台 coverAspectCss 一致', () => {
    // 后台
    expect(noteCoverBoxStyle({ cover_aspect: '4:5', cover_fit: 'cover', cover_focus_x: 0.5, cover_focus_y: 0.5 }).paddingTop).toBe('125%')
    expect(noteCoverBoxStyle({ cover_aspect: '16:9', cover_fit: 'cover', cover_focus_x: 0.5, cover_focus_y: 0.5 }).paddingTop).toBe('56.25%')
    // 端上：同一张表
    expect(MINIAPP_JS).toMatch(/COVER_ASPECT_PCT\s*=\s*\{\s*'4:5':\s*125,\s*'1:1':\s*100,\s*'3:4':\s*133\.3333,\s*'16:9':\s*56\.25\s*\}/)
  })

  it('端上同样实现「类型级 > 全局」且读卡片自身 content_type', () => {
    expect(MINIAPP_JS).toMatch(/function resolveItemCover/)
    // 按卡片类型取覆盖项（cover_by_type[key]）
    expect(MINIAPP_JS).toMatch(/const byType = \(c\.cover_by_type[^\n]*\n?\s*\? c\.cover_by_type : \{\}/)
    expect(MINIAPP_JS).toMatch(/const ov = \(key && byType\[key\]/)
    expect(MINIAPP_JS).toMatch(/const fit = ovFit \|\| String\(c\.cover_fit \|\| 'cover'\)/)
    expect(MINIAPP_JS).toMatch(/const aspect = ovAspect \|\| String\(c\.cover_aspect \|\| '4:5'\)/)
    // 卡片类型来自 normalize 出来的 content_type（内容项 + 商品项都要有）
    expect(MINIAPP_JS).toMatch(/content_type: String\(item\.contentType \|\| item\.content_type \|\| 'note'\)/)
    expect(MINIAPP_JS).toMatch(/content_type: 'product'/)
  })

  it('端上保留「未配置过封面 → 走历史按原图比例分支」的兼容判定', () => {
    expect(MINIAPP_JS).toMatch(/function coverConfigured/)
    expect(MINIAPP_JS).toMatch(/if \(!hasOverride && !coverConfigured\(c\)\) return null/)
  })

  it('🔴 混排/商品页签也要装饰封面字段（不止 applyListEnhancements 一条路）', () => {
    // 三个写 displayData 的出口都要装饰
    expect(MINIAPP_JS).toMatch(/function decorateCovers/)
    expect((MINIAPP_JS.match(/decorateCovers\(/g) || []).length).toBeGreaterThanOrEqual(4)
    expect(MINIAPP_JS).toMatch(/_commitPage\(data, reset, nextPage, pageSize, mapped\) \{[\s\S]*?decorateCovers\(mapped, cfg\)/)
    expect(MINIAPP_JS).toMatch(/_sliceLocal\(reset, nextPage, pageSize\) \{[\s\S]*?decorateCovers\(/)
  })

  it('wxml：配置过走 per-item 字段，没配置过走历史 cover_ratio_known 分支', () => {
    expect(MINIAPP_WXML).toMatch(/item\.cover_configured \? item\.cover_art_style : \(item\.cover_ratio_known \? 'padding-top:0' : ''\)/)
    expect(MINIAPP_WXML).toMatch(/mode="\{\{item\.cover_configured \? item\.cover_img_mode : \(item\.cover_ratio_known \? 'widthFix' : 'aspectFill'\)\}\}"/)
    // 旧的失败回退必须还在
    expect(MINIAPP_WXML).toMatch(/binderror="onCoverError"/)
  })
})
