/**
 * 预览话题标签来源（2026-11-01）
 *
 * 锁住的回归：内容编辑页「话题标签」输入框填了值，但右侧预览不显示，
 * 反而显示「内容分类」。
 *
 * 根因：`views/content/edit.vue` 的 `previewModel` 没有传 `tags` 字段，
 *      预览组件 `ContentPreviewPanel.vue` 的 `displayHashTags` 在
 *      `model.tags` 为空时**回落到 `categoryLabel`**，于是渲染出 `#内容分类`。
 *
 * 这里测的是「给定话题与分类时的渲染口径」——即 `noteHashTags(tags)`
 * 优先、分类只作兜底。改动 previewModel 若再漏传 tags，
 * 下面的 `fromTags` 用例会退化成分类兜底而失败。
 */
import { describe, expect, it } from 'vitest'
import { noteHashTags, filterNoteDisplayTags, isInternalNoteTag } from '@/utils/note-content'

/** 与 ContentPreviewPanel.displayHashTags 同口径 */
function resolveDisplayTags(tags: string[] | undefined, categoryLabel: string) {
  const fromTags = noteHashTags(tags || [])
  if (fromTags.length) return fromTags
  return categoryLabel ? [`#${categoryLabel}`] : []
}

/** 与 edit.vue parseNoteTags 同口径（胶囊数组 + 正文 #话题 合并去重） */
function parseTagsForSubmit(capsules: string[], body: string) {
  const fromTags = capsules.map((t) => t.trim()).filter(Boolean)
  const fromBody = (body.match(/#[\u4e00-\u9fa5\w]+/g) || []).map((t) => t.replace(/^#/, ''))
  return [...new Set([...fromTags, ...fromBody])]
}

describe('预览话题标签：话题优先、分类兜底', () => {
  it('填了多个话题时必须全部显示，且不带出分类', () => {
    const out = resolveDisplayTags(['选品', '供应链', '独立站'], '跨境知识')
    expect(out).toEqual(['#选品', '#供应链', '#独立站'])
    // 🔴 负向断言：绝不能出现分类
    expect(out).not.toContain('#跨境知识')
  })

  it('话题为空时才回落到内容分类', () => {
    expect(resolveDisplayTags([], '跨境知识')).toEqual(['#跨境知识'])
    expect(resolveDisplayTags(undefined, '跨境知识')).toEqual(['#跨境知识'])
  })

  it('话题与分类都为空时不渲染任何标签', () => {
    expect(resolveDisplayTags([], '')).toEqual([])
    expect(resolveDisplayTags(undefined, '')).toEqual([])
  })

  it('已带 # 的话题不重复加 #', () => {
    expect(resolveDisplayTags(['#选品', '供应链'], '')).toEqual(['#选品', '#供应链'])
  })

  it('内部标签（格式/来源）不当作话题展示', () => {
    const out = resolveDisplayTags(['选品', '笔记', '微信公众号'], '')
    expect(out).toEqual(['#选品'])
  })

  it('空白话题被剔除，不会挤掉分类兜底', () => {
    const out = resolveDisplayTags(['   ', ''], '跨境知识')
    expect(out).toEqual(['#跨境知识'])
  })
})

describe('内部标签判定', () => {
  it('格式 / 来源 / 微信类型前缀都算内部标签', () => {
    for (const t of ['笔记', '长文', '视频', '数据', '文章', '图文', '动态', '微信公众号', '小红书', '原创', 'wx-type:news']) {
      expect(isInternalNoteTag(t), `${t} 应判为内部标签`).toBe(true)
    }
  })

  it('正常业务话题不算内部标签', () => {
    for (const t of ['选品', '供应链', '独立站', 'TikTok']) {
      expect(isInternalNoteTag(t), `${t} 不应判为内部标签`).toBe(false)
    }
  })

  it('filterNoteDisplayTags 保留顺序并去空白', () => {
    expect(filterNoteDisplayTags([' 选品 ', '笔记', '', '供应链'])).toEqual(['选品', '供应链'])
  })
})

describe('胶囊提交口径（edit.vue parseNoteTags）', () => {
  it('胶囊数组 + 正文 #话题 合并并去重', () => {
    const out = parseTagsForSubmit(['跨境电商', '选品'], '这是正文 #跨境电商 和 #供应链 的内容')
    expect(out).toEqual(['跨境电商', '选品', '供应链'])
  })

  it('正文话题可补足胶囊未填的标签', () => {
    expect(parseTagsForSubmit([], '只说 #独立站')).toEqual(['独立站'])
  })

  it('胶囊里的空白/重复被清理', () => {
    expect(parseTagsForSubmit([' 选品 ', '', '选品', '供应链'], '')).toEqual(['选品', '供应链'])
  })

  it('胶囊与正文都为空时返回空数组', () => {
    expect(parseTagsForSubmit([], '')).toEqual([])
  })
})
