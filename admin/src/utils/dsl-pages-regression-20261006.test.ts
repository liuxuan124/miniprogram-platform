/**
 * 页面管理回归测试（2026-10-06）
 *
 * 覆盖今天修的三类真bug，每一条都对应线上/用户可复现的现象：
 *   1. 批量工具栏与表格共用 v-if 链 → 勾选后表格消失
 *   2. hasUnpublishedChanges 只按版本号判断 → 假"有未发布修改"
 *   3. 选择态按 size 比较 → 全选判定错误 / 隐形对象被静默保留
 *
 * ⚠️ 原则（今天踩了两次）：
 *   · 测试里**绝不复制一份实现** —— 全部 import 真实模块。
 *     否则改了解法测试还在绿，等于没测。
 *   · 能用静态结构断言的（模板里有没有 v-else-if 链），
 *     直接读源文件断言，比跑组件更直接、也更难被绕过。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { resolvePageStatus, pageDirtyBasis } from '../utils/pageStatus'

const PAGES_HUB = resolve(__dirname, '../views/mini/pages-hub.vue')
const src = readFileSync(PAGES_HUB, 'utf-8')

describe('🔴 回归：勾选后表格消失（2026-10-06 真实 bug）', () => {
  it('批量工具栏与表格**不能**共用同一条 v-if 链', () => {
    // 原 bug：表格写成 `<div v-else-if="visibleRows.length">`，
    // 而批量栏是 `<div v-if="selectedIds.size > 0">` ——
    // 前一个分支占位后，表格在任何情况下都不渲染。
    // 修法是表格自己用独立 v-if。
    // ⚠️ 必须匹配「标签上的属性」（前面有 `<div `），否则会命中
    //    我在注释里写的说明文字 —— 那是描述 bug 的，不是 bug 本身。
    expect(src).not.toMatch(/<div[^>]*v-else-if="visibleRows\.length"/)
  })

  it('表格块自身用独立条件判断可见性', () => {
    expect(src).toMatch(/v-if="visibleRows\.length" class="saas-panel pg-tablewrap"/)
  })

  it('批量栏存在且与表格并列（不是二选一）', () => {
    expect(src).toMatch(/v-if="selectedIds\.size > 0" class="pg-batchbar"/)
    // 两者都在同一个父容器里，不是 if/else
    const batchIdx = src.indexOf('class="pg-batchbar"')
    const tableIdx = src.indexOf('class="saas-panel pg-tablewrap"')
    expect(batchIdx).toBeGreaterThan(-1)
    expect(tableIdx).toBeGreaterThan(batchIdx)
  })
})

describe('🔴 回归：「有未发布修改」不能只看版本号（2026-10-06）', () => {
  const base = { status: 1, currentVersion: 5 }

  it('后端明确说有改动 → 有未发布修改（可信）', () => {
    const st = resolvePageStatus({ ...base, latestVersion: 6, hasUnpublishedChanges: true })
    expect(st).toBe('pending')
    expect(pageDirtyBasis()).toBe('explicit')
  })

  it('🔴 后端明确说没改动 → 即使版本号更大也不报"有修改"', () => {
    // 这是关键：保存一次就 +1 版本，内容可能完全一样。
    // 原来 latest > current 会判成 pending → 假信号。
    const st = resolvePageStatus({ ...base, latestVersion: 9, hasUnpublishedChanges: false })
    expect(st).toBe('live')
    expect(pageDirtyBasis()).toBe('explicit')
  })

  it('后端没给标记 → 才用版本号推断，且标注为 inferred', () => {
    const st = resolvePageStatus({ ...base, latestVersion: 6 })
    expect(st).toBe('pending')
    // UI 必须能区分"确定有改动"与"可能是推断"
    expect(pageDirtyBasis()).toBe('inferred')
  })

  it('版本相同 → 一定不是 pending', () => {
    const st = resolvePageStatus({ ...base, latestVersion: 5 })
    expect(st).toBe('live')
    expect(pageDirtyBasis()).toBe(null)
  })

  it('从未发布 → draft（不因版本号被当成 pending）', () => {
    const st = resolvePageStatus({ status: 0, currentVersion: 0, latestVersion: 3 })
    expect(st).toBe('draft')
  })

  it('已下线优先于改动判断', () => {
    const st = resolvePageStatus({ status: 2, currentVersion: 5, latestVersion: 6 })
    expect(st).toBe('offline')
  })

  it('显式 displayStatus 最高优先', () => {
    expect(resolvePageStatus({ ...base, latestVersion: 9, displayStatus: 'archived' })).toBe('archived')
  })
})

describe('选择态：全选判定与隐形对象（2026-10-06）', () => {
  it('全选判定逐项检查，不用 size 比较', () => {
    // size 比较的缺陷：selectedIds 含不可见项时，size 可能恰好等于
    // visible.length → 误判为全选；或永远不等 → 全选按钮点了没反应。
    expect(src).toMatch(/every\(\(p\) => isSelected\(p\)\)/)
    expect(src).not.toMatch(/selectedIds\.value\.size === selectableRows\.value\.length/)
  })

  it('删除只作用于「当前可见且可选」的对象', () => {
    expect(src).toMatch(/const rows = selectedVisibleRows\.value/)
    expect(src).toMatch(/selectedVisibleRows = computed/)
  })

  it('不可见的已选对象会被显式提示，不静默保留', () => {
    expect(src).toMatch(/hiddenSelected/)
    expect(src).toMatch(/另有 \$\{skipped\} 项已选内容在当前视图不可见/)
  })

  it('筛选/搜索变化时清理不可见选择', () => {
    expect(src).toMatch(/watch\(\[scope, keyword, pubFilter, sourceFilter, groupFilter\]/)
    expect(src).toMatch(/function pruneSelection/)
  })

  it('系统原生页不可被勾选删除，且给出原因', () => {
    expect(src).toMatch(/:disabled="p\.isSystem"/)
    expect(src).toMatch(/系统页面不可删除/)
  })
})

describe('AI 候选 ≠ AI 来源（2026-10-06 口径修正）', () => {
  it('AI 候选只包含「未被采用」的页', () => {
    // 已发布 / 已下线 / 被导航引用 的 AI 页都不是候选 ——
    // 否则运营会把上线的 AI 页当成垃圾删掉。
    expect(src).toMatch(/function isAiCandidate/)
    expect(src).toMatch(/if \(Number\(p\.currentVersion \?\? 0\) > 0\) return false/)
    expect(src).toMatch(/if \(navRefs\(p\)\.length > 0\) return false/)
  })

  it('业务页面不无条件扣掉所有 ai- 前缀页', () => {
    expect(src).toMatch(/decoratePages\.value\.filter\(\(p\) => !isAiCandidate\(p\)\)/)
  })

  it('主视图互斥，不再有「草稿候选」这种混合维度 Tab', () => {
    expect(src).not.toMatch(/\{ k: 'draft', t: '草稿候选' \}/)
    expect(src).toMatch(/业务页面/)
    expect(src).toMatch(/AI 候选/)
    expect(src).toMatch(/已归档/)
  })

  it('🔴 归档页数据源必须是 allPages，不能是 decoratePages', () => {
    // decoratePages 里已经过滤掉了 archived，
    // 从它里面再筛归档 → 永远 0 条→「已归档」Tab 永远是空的。
    // （这个 bug 是 Playwright 用「有 archived 页但 Tab 显示 0」抓到的）
    const i = src.indexOf('const archivedPages')
    expect(i, 'archivedPages 定义未找到').toBeGreaterThan(-1)
    const body = src.slice(i, src.indexOf('\n)', i) + 2)
    expect(body).toMatch(/allPages\.value\.filter/)
    expect(body).not.toMatch(/decoratePages\.value\.filter/)
  })
})

describe('待发布数量口径（2026-10-06）', () => {
  it('页面级数量由列表真实状态算出，不读站点全站计数', () => {
    expect(src).toMatch(/const pendingPageCount = computed\(\(\) => pendingRows\.value\.length\)/)
  })

  it('站点配置部分单独表达', () => {
    expect(src).toMatch(/pendingSiteDelta/)
    expect(src).toMatch(/站点配置待发布/)
  })

  it('没有待发布时不显示徽标', () => {
    expect(src).toMatch(/v-if="pendingPageCount > 0 \|\| pendingSiteDelta > 0"/)
  })
})

describe('入口与引用：不得伪造「未使用」（2026-10-06）', () => {
  it('说明检测范围，不谎称无引用', () => {
    expect(src).toMatch(/尚未检测页面内容内部的跳转引用与组件引用/)
    // 不能再出现「未使用」这种断言
    expect(src).not.toMatch(/>未使用</)
  })

  it('标题改名为「入口与引用」', () => {
    expect(src).toMatch(/>入口与引用</)
  })
})

describe('返回列表恢复查询状态（2026-10-06）', () => {
  it('进编辑器时把视图状态写进 query', () => {
    expect(src).toMatch(/function currentViewQuery/)
    expect(src).toMatch(/q\.scope = scope\.value/)
    expect(src).toMatch(/q\.kw = keyword\.value/)
  })

  it('从 query 回填而不是重置为默认值', () => {
    expect(src).toMatch(/scope\.value = q\.scope as ScopeKey/)
    expect(src).toMatch(/keyword\.value = q\.kw/)
  })

  it('滚动位置独立恢复', () => {
    expect(src).toMatch(/pg:listScroll/)
    expect(src).toMatch(/window\.scrollTo/)
  })
})