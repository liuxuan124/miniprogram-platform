/**
 * 「笔记瀑布流 · 显示标签」开关修不好 的契约测试（2026-10-11）
 * ============================================================================
 *
 * ## 这次的根因（测试要防它回来）
 *
 * 症状：`/page-builder/editor/29` → 样式 → ⑤ 显示标签，点开关**永远显示「关」**，
 * `aria-checked` 恒 false，且它下面的「标签位置 / 筛选来源 / 四个文案」**整块从不出现**。
 *
 * 根因是**传参传错对象**，不是开关本身：
 *   `NoteFeedStyleProps.vue` 是 `const props = defineProps<{ props: Record<string, unknown> }>()`
 *   —— 模板里的 `props` 是**包装对象** `{ props: {…真配置…} }`；
 *   而它把 `SourceTagFields :props="props"` 传了下去 →
 *   SourceTagFields 里 `data.show_source_tag` 恒为 `undefined`
 *   → `:model-value="data.show_source_tag === true"` 恒 false（永远显示关）
 *   → `v-if="data.show_source_tag === true"` 恒 false（子区永不渲染）。
 *   必须传 `props.props`。兄弟实现 `ArticleListProps.vue` 写的是 `:props="data"`（data 就是真配置），所以那边正常。
 *
 * 另外补了一件：这 4 个字段此前**不在 note-feed 的 Schema 里**，
 * 而 `normalizeNoteFeedProps()` 是白名单式重建 → 它们被静默丢掉
 * （面板的 `cfg` 拿不到；与 ArticleFeed / ArticleList 的 Schema 不一致）。
 *
 * ## 断言分层
 *
 * · 行为锁：`normalizeNoteFeedProps()` 保留并归一化这 4 个字段；
 * · 源级锁：调用点必须传 `props.props`；面板写入的字段名必须 == 端上读取的字段名；
 * · 诚实锁：端上不消费 `source_tag_position` 时，面板**必须**给出说明（不许静默空转）。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { normalizeNoteFeedProps, NOTE_FEED_DEFAULT_PROPS } from './noteFeedSchema'

const __dirname = dirname(fileURLToPath(import.meta.url))

const read = (p: string) => readFileSync(join(__dirname, p), 'utf8')
const STYLE_PROPS = read('../props/NoteFeedStyleProps.vue')
const SOURCE_TAG_FIELDS = read('../props/SourceTagFields.vue')
const ARTICLE_LIST_PROPS = read('../props/ArticleListProps.vue')
/** 端上（CommonJS，不能 require，只能读源码） */
const MINIAPP_NOTE_FEED = read('../../../../../miniapp/components/dsl-note-feed/dsl-note-feed.js')

/** 剥注释：源码里留了「原来写的是什么」的取证注释，不剥会误报 */
function stripComments(src: string): string {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')
    .replace(/\/\/.*$/gm, '')
}

/* ================= ① 行为锁：Schema 保留并归一化这 4 个字段 ================= */

describe('note-feed Schema 必须保留「来源标签与筛选」字段', () => {
  const FIELDS = ['show_source_tag', 'source_filter', 'source_labels', 'source_tag_position'] as const

  it('归一化结果包含全部 4 个字段（白名单曾把它们丢掉）', () => {
    const c = normalizeNoteFeedProps({}) as unknown as Record<string, unknown>
    for (const f of FIELDS) expect(Object.prototype.hasOwnProperty.call(c, f), f).toBe(true)
  })

  it('默认值与端上口径一致（关 / 不筛选 / 无自定义文案 / 日期行）', () => {
    const c = normalizeNoteFeedProps({})
    expect(c.show_source_tag).toBe(false)
    expect(c.source_filter).toEqual([])
    expect(c.source_labels).toEqual({})
    expect(c.source_tag_position).toBe('meta')
    expect(NOTE_FEED_DEFAULT_PROPS.show_source_tag).toBe(false)
    expect(NOTE_FEED_DEFAULT_PROPS.source_filter).toEqual([])
  })

  it('入参里的值被保留（不再被静默丢弃）', () => {
    const c = normalizeNoteFeedProps({
      show_source_tag: true,
      source_filter: ['wechat_mp', 'xiaohongshu'],
      source_labels: { wechat_mp: '公众号' },
      source_tag_position: 'cover',
    })
    expect(c.show_source_tag).toBe(true)
    expect(c.source_filter).toEqual(['wechat_mp', 'xiaohongshu'])
    expect(c.source_labels).toEqual({ wechat_mp: '公众号' })
    expect(c.source_tag_position).toBe('cover')
  })

  it('脏值被收敛：布尔强转、数组剔除空项、非法位置回落 meta', () => {
    const c = normalizeNoteFeedProps({
      show_source_tag: 1,
      source_filter: ['a', '', null, 'b'],
      source_labels: { x: 3, y: '' },
      source_tag_position: '不存在的位置',
    })
    expect(c.show_source_tag).toBe(true)
    expect(c.source_filter).toEqual(['a', 'b'])
    // 空串文案不落库（免得端上把空标签当有效值）
    expect(c.source_labels).toEqual({ x: '3' })
    expect(c.source_tag_position).toBe('meta')
  })

  it('结构非法时不产出 NaN / undefined 值', () => {
    const c = normalizeNoteFeedProps({
      source_filter: 'not-an-array' as unknown as string[],
      source_labels: ['bad'] as unknown as Record<string, string>,
    })
    expect(Array.isArray(c.source_filter)).toBe(true)
    expect(c.source_filter).toEqual([])
    expect(c.source_labels).toEqual({})
    for (const v of Object.values(c.source_labels)) expect(typeof v).toBe('string')
  })

  it('不影响其它字段（回归）', () => {
    const c = normalizeNoteFeedProps({ show_source_tag: true, page_size: 9, item_gap: 4 })
    expect(c.page_size).toBe(9)
    expect(c.item_gap).toBe(4)
    expect(c.layout).toBe('masonry')
  })
})

/* ================= ② 源级锁：调用点必须传「真配置对象」 ================= */

describe('调用点参数（本次的真实根因）', () => {
  it('NoteFeedStyleProps 传的是 props.props，不是包装对象 props', () => {
    const code = stripComments(STYLE_PROPS)
    const m = code.match(/<SourceTagFields[^>]*:props="([^"]+)"/)
    expect(m, '未找到 SourceTagFields 的 :props 绑定').not.toBeNull()
    expect(m![1].trim()).toBe('props.props')
  })

  it('🔴 明确禁止 `:props="props"`（打开 file= 传包装对象 → 开关恒关）', () => {
    const code = stripComments(STYLE_PROPS)
    expect(code).not.toMatch(/<SourceTagFields[^>]*:props="props"/)
  })

  it('对照：ArticleListProps 传的是 data（真配置），保持正确', () => {
    const code = stripComments(ARTICLE_LIST_PROPS)
    const m = code.match(/<SourceTagFields[^>]*:props="([^"]+)"/)
    expect(m, 'ArticleListProps 也应有 SourceTagFields').not.toBeNull()
    expect(m![1].trim()).toBe('data')
  })
})

/* ================= ③ 跨端锁：写入与读取的字段名一致 ================= */

describe('字段名与端上一致（写=读）', () => {
  it('面板写的 3 个字段名 == 端上真正读取的字段名', () => {
    for (const f of ['show_source_tag', 'source_filter', 'source_labels']) {
      expect(SOURCE_TAG_FIELDS, `面板未写 ${f}`).toContain(f)
      expect(MINIAPP_NOTE_FEED, `端上未读 cfg.${f}`).toContain(`cfg.${f}`)
    }
  })

  it('端上以 `=== true` 判定开关（故面板必须存真布尔，不能存字符串）', () => {
    expect(MINIAPP_NOTE_FEED).toMatch(/cfg\.show_source_tag === true/)
  })

  it('Schema 归一化产出的是真布尔（不是 0/1 或字符串）', () => {
    expect(typeof normalizeNoteFeedProps({ show_source_tag: 1 }).show_source_tag).toBe('boolean')
    expect(normalizeNoteFeedProps({ show_source_tag: 'true' }).show_source_tag).toBe(true)
  })
})

/* ================= ④ 诚实锁：端上不消费的字段必须有说明 ================= */

describe('不许静默空转', () => {
  it('`source_tag_position` 确实没被端上消费（若将来消费了，这条会变红并提醒删掉说明）', () => {
    expect(MINIAPP_NOTE_FEED).not.toContain('source_tag_position')
  })

  it('既然端上不消费，面板就该在「标签位置」下给出说明（避免误判为已生效）', () => {
    const code = stripComments(SOURCE_TAG_FIELDS)
    const idx = code.indexOf('标签位置')
    expect(idx, '未找到「标签位置」').toBeGreaterThan(-1)
    const after = code.slice(idx, idx + 1200)
    expect(after, '「标签位置」下缺少“端上暂未消费”的说明').toMatch(/端上暂未消费|暂未消费该字段|未消费/)
  })

  it('笔记流 ⑤ 分组说明要写明「画布不显示来源标签」（画布确实不渲染）', () => {
    const code = stripComments(STYLE_PROPS)
    expect(code).toMatch(/画布[^<]{0,20}不显示来源标签/)
  })
})
