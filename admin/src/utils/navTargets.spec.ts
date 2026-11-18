/**
 * 导航绑定目标筛选（2026-10-07）
 *
 * 用**生产环境的真实数据形状**做用例 —— 这份清单是从线上接口拉下来抄进来的，
 * 不是编的。缺陷就是被这些数据触发的：40 页里有 19 页是 AI 候选页。
 */
import { describe, it, expect } from 'vitest'
import { partitionNavTargets, describeBoundTargetProblem } from './navTargets'

/** 判定内置壳页（真实实现来自 usePageCatalog，这里用等价的简化版） */
const SHELL = new Set([
  'pages/index/index',
  'pages/discover/discover',
  'pages/planet/planet',
  'pages/shop/shop',
  'pages/mine/mine',
])
const isShell = (p: unknown) => SHELL.has(String(p || '').replace(/^\//, ''))

/** 生产实测样本（2026-10-07，/api/v1/admin/pages） */
type Fixture = {
  id: number
  name: string
  path: string
  status: number
  pageGroup?: string | null
  archived?: number | boolean | null
  isTest?: number | boolean | null
  is_test?: number | boolean | null
  description?: string
}
const P = (o: Partial<Fixture> & { id: number }): Fixture => ({
  name: '',
  path: '',
  status: 0,
  ...o,
})

const FIXTURES = [
  // 已发布正式页
  P({ id: 29, name: '墨太白-内容', path: '/pages/custom/motai-content', status: 1 }),
  P({ id: 32, name: '墨太白-星球', path: '/pages/custom/motai-planet', status: 1 }),
  P({ id: 28, name: '跨境墨太白首页', path: '/pages/custom/motai-home', status: 1 }),
  // 内置壳页（应由「系统原生页」分组提供）
  P({ id: 1, name: '出海笔记首页', path: '/pages/index/index', status: 1 }),
  // AI 候选页（19 个中的 4 个代表）
  P({
    id: 60,
    name: '针对装修页「墨太白-内容」（当前编辑',
    path: '/pages/custom/ai-1a10b24ce5b',
    status: 0,
    pageGroup: 'ai',
    description: 'AI 流水线草稿，缺口见生成报告',
  }),
  P({ id: 59, name: '针对装修页「未命名页面」', path: '/pages/custom/ai-1a10b2071f0', status: 0, pageGroup: 'ai' }),
  P({ id: 47, name: '针对装修页「墨太白-内容」', path: '/pages/custom/ai-1a1085bd7e7', status: 0, pageGroup: 'ai' }),
  // 非 AI 的草稿页（测试/模板）—— 允许绑但需标注
  P({ id: 40, name: '[测试] 页面搭建发布回归-0927', path: '/pages/custom/qa-page-flow-0927', status: 0 }),
  P({ id: 26, name: '会员权益页模板-69ke', path: '/pages/custom/tpl-mue8ppl69ke', status: 0 }),
]

describe('① AI 候选页必须被排除（本次缺陷的核心）', () => {
  it('pageGroup==="ai" 的页不进候选列表', () => {
    const r = partitionNavTargets(FIXTURES, isShell)
    const paths = r.candidates.map((c) => c.page.path)
    expect(paths.some((p) => p.includes('/custom/ai-'))).toBe(false)
  })

  it('排除原因归到 ai_candidate，而不是与其他原因混在一起', () => {
    const r = partitionNavTargets(FIXTURES, isShell)
    const ai = r.excluded.filter((e) => e.reason === 'ai_candidate')
    expect(ai).toHaveLength(3)
    expect(ai[0].note).toContain('候选页')
  })

  it('计数可用于"排除了 N 个"的提示文案', () => {
    const r = partitionNavTargets(FIXTURES, isShell)
    expect(r.counts.excludedAi).toBe(3)
  })

  it('🔴 不靠路径前缀判断：pageGroup 为 ai 但路径不规则的页同样要被排除', () => {
    const weird = [P({ id: 999, name: 'AI 页', path: '/pages/custom/whatever-x', status: 0, pageGroup: 'ai' })]
    const r = partitionNavTargets(weird, isShell)
    expect(r.candidates).toHaveLength(0)
    expect(r.excluded[0].reason).toBe('ai_candidate')
  })
})

describe('② 内置壳页不进候选（由「系统原生页」分组负责）', () => {
  it('首页/我的等壳页被剔除，且不计入"排除项"（不是异常）', () => {
    const r = partitionNavTargets(FIXTURES, isShell)
    expect(r.candidates.some((c) => c.page.path === '/pages/index/index')).toBe(false)
    expect(r.excluded.some((e) => e.page.path === '/pages/index/index')).toBe(false)
  })
})

describe('③ 未发布页保留但必须标注', () => {
  it('status=0 的正式页进候选，kind=draft', () => {
    const r = partitionNavTargets(FIXTURES, isShell)
    const test = r.candidates.find((c) => c.page.name === '[测试] 页面搭建发布回归-0927')
    expect(test, '未发布页应保留（需求要求可绑定）').toBeTruthy()
    expect(test!.kind).toBe('draft')
  })

  it('未发布页带 note，说明需一起发布', () => {
    const r = partitionNavTargets(FIXTURES, isShell)
    const test = r.candidates.find((c) => c.page.name === '[测试] 页面搭建发布回归-0927')!
    expect(test.note).toContain('未发布')
    expect(test.note).toContain('发布')
  })

  it('已发布页没有 note（避免噪音）', () => {
    const r = partitionNavTargets(FIXTURES, isShell)
    const live = r.candidates.find((c) => c.page.name === '墨太白-内容')!
    expect(live.kind).toBe('published')
    expect(live.note).toBe('')
  })
})

describe('④ 归档 / 测试 / 缺路径', () => {
  it('archived=1 排除', () => {
    const r = partitionNavTargets([P({ id: 1, name: 'A', path: '/p/a', status: 1, archived: 1 })], isShell)
    expect(r.candidates).toHaveLength(0)
    expect(r.excluded[0].reason).toBe('archived')
    expect(r.counts.excludedArchived).toBe(1)
  })

  it('isTest=1 排除（snake_case 的 is_test 也认）', () => {
    const a = partitionNavTargets([P({ id: 1, name: 'A', path: '/p/a', isTest: 1 })], isShell)
    const b = partitionNavTargets([P({ id: 1, name: 'A', path: '/p/a', is_test: 1 })], isShell)
    expect(a.excluded[0].reason).toBe('test')
    expect(b.excluded[0].reason).toBe('test')
  })

  it('无 path 排除（绑了也跳不了）', () => {
    const r = partitionNavTargets([P({ id: 1, name: 'A', path: '' })], isShell)
    expect(r.excluded[0].reason).toBe('missing_path')
  })

  it('🔴 排除优先级：AI 候选 优先于 未发布（用户最需要知道它是 AI 页）', () => {
    const r = partitionNavTargets(
      [P({ id: 1, name: 'A', path: '/p/a', status: 0, pageGroup: 'ai', archived: 1 })],
      isShell,
    )
    expect(r.excluded[0].reason).toBe('ai_candidate')
  })
})

describe('⑤ 已绑定目标的异常说明（历史上可能绑过 AI 页）', () => {
  it('绑到 AI 候选页 → 报出问题', () => {
    const note = describeBoundTargetProblem(P({ id: 1, name: 'A', path: '/p/a', pageGroup: 'ai' }))
    expect(note).toContain('AI 候选页')
  })

  it('绑到归档/测试页 → 报出问题', () => {
    expect(describeBoundTargetProblem(P({ id: 1, path: '/p/a', archived: 1 }))).toContain('归档')
    expect(describeBoundTargetProblem(P({ id: 1, path: '/p/a', isTest: 1 }))).toContain('测试')
  })

  it('正常页 / 空值 → 空串（不产生假告警）', () => {
    expect(describeBoundTargetProblem(P({ id: 1, path: '/p/a', status: 1 }))).toBe('')
    expect(describeBoundTargetProblem(null)).toBe('')
    expect(describeBoundTargetProblem(undefined)).toBe('')
  })

  it('🔴 只报不改：函数不返回任何"清空"指令（需求要求不静默清空）', () => {
    const note = describeBoundTargetProblem(P({ id: 1, path: '/p/a', pageGroup: 'ai' }))
    expect(typeof note).toBe('string')
  })
})
