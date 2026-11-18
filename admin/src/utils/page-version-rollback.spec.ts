/**
 * 页面历史版本回滚接线契约（2026-10-07）
 *
 * 🔴 这个文件是在「差点重复造轮子」之后写的。
 *
 * 原本以为「历史快照恢复」是缺口，准备新写一个回滚抽屉；
 * 结果 `views/page-builder/version.vue` **早已完整实现**：
 * 回滚按钮 + 确认弹窗 + 回滚后引导「去装修器上线」。
 * 差点做出第二个回滚入口（工具栏里加了一个才发现 `handleHistory` 已跳该页）。
 *
 * 所以本文件的作用不是"测新功能"，而是**锁住既有实现的关键约束**，
 * 并盯住一个真实缺陷：回滚的异常被空 catch 吞掉。
 *
 * ## 真实缺陷：请求失败与用户取消表现完全一样
 * ```js
 * try { await ElMessageBox.confirm(...); await rollbackVersion(...) }
 * catch { /* 用户取消或请求失败 *\/ }
 * ```
 * 用户点「确定回滚」后如果接口失败（网络、500、无权限），
 * 界面上**什么都不发生**，和主动取消一模一样。
 * 用户会以为按钮坏了 —— 这正是「点击没反应」家族的一个实例。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const VUE = readFileSync(join(__dirname, '../views/page-builder/version.vue'), 'utf-8')
const API = readFileSync(join(__dirname, '../api/page.ts'), 'utf-8')
const EDITOR = readFileSync(join(__dirname, '../views/page-builder/editor.vue'), 'utf-8')

function fnBody(name: string, src = VUE): string {
  // 🔴 不能用 `[\s\S]*?\n\}` —— 函数体里的嵌套 `}` 会让它在第一个
  //    缩进闭合处截断（实测只拿到前两个 catch，后面的全丢）。
  //    改成按大括号配平扫描。
  const start = src.indexOf(`function ${name}(`)
  if (start < 0) return ''
  const open = src.indexOf('{', start)
  let depth = 0
  for (let i = open; i < src.length; i += 1) {
    const ch = src[i]
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return src.slice(start, i + 1)
    }
  }
  return ''
}

describe('① 回滚入口已存在（别再造第二个）', () => {
  it('版本页有回滚按钮', () => {
    expect(VUE).toContain('handleRollback')
    expect(VUE).toMatch(/@click="handleRollback\(row\)"/)
  })

  it('装修器菜单有「历史版本」入口，且跳到版本页', () => {
    expect(EDITOR).toContain('@click="handleHistory"')
    const h = fnBody('handleHistory', EDITOR)
    expect(h).toBeTruthy()
    expect(h).toContain('PageBuilderVersion')
  })

  it('🔴 工具栏没有第二个历史版本按钮（重复入口 = 用户不知道该点哪个）', () => {
    // 我曾加过一个 toolbar 按钮，撤销了。
    // 🔴 窗口必须够小：`toolbar-actions` 之后 3000 字符里还有「更多」下拉菜单，
    //    那里本来就有合法的 `handleHistory`（紧凑模式才显示），
    //    用大窗口会把这个合法入口误判成"重复"。
    const start = EDITOR.indexOf('<div class="toolbar-group toolbar-actions">')
    expect(start).toBeGreaterThan(-1)
    const seg = EDITOR.slice(start, start + 1200)
    expect(seg).not.toContain('历史版本')
    expect(seg).not.toContain('handleHistory')
  })
})

describe('② 🔴 回滚语义：写回草稿，不是直接生效', () => {
  it('确认弹窗明说「回到草稿状态」', () => {
    const f = fnBody('handleRollback')
    expect(f).toContain('草稿状态')
    expect(f).toContain('重新上线')
  })

  it('回滚后引导去装修器发布（只提示不引导 = 用户以为已生效）', () => {
    const f = fnBody('handleRollback')
    expect(f).toContain('去装修器上线')
    expect(f).toContain('PageBuilderEditor')
  })

  it('回滚完刷新列表', () => {
    expect(fnBody('handleRollback')).toContain('fetchVersions')
  })
})

describe('③ API 路径与后端一致', () => {
  it('路径是 /pages/{id}/versions/{version}/rollback', () => {
    expect(API).toMatch(/\/versions\/\$\{version\}\/rollback/)
  })

  it('列表路径是 /pages/{id}/versions', () => {
    expect(API).toMatch(/\/pages\/\$\{id\}\/versions/)
  })

  it('🔴 没有前端自造的 dsl 端点（后端 PageVersionController 只有 2 个端点）', () => {
    // 后端只有 GET /{id}/versions 与 POST .../rollback；
    // 写一个不存在的 /versions/{v}/dsl 调用 = 点了直接 404 且无法排查
    expect(API).not.toMatch(/\/versions\/\$\{version\}\/dsl/)
  })
})

describe('④ 🔴 真实缺陷：回滚失败被空 catch 吞掉', () => {
  it('已修复：不再有"什么都吞掉"的空 catch', () => {
    // 🔴 必须先剥掉注释：我修的这段注释里就写了 `catch {}` 字样，
    //    不剥离会把注释当成代码，判据永远为真。
    const code = fnBody('handleRollback')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
    const swallows = /catch\s*\{\s*\}/.test(code)
    expect(swallows, '又出现了空 catch —— 回滚失败会再次静默').toBe(false)
    // 且必须有真实的失败提示
    expect(code).toMatch(/catch[\s\S]{0,200}ElMessage\.error/)
  })

  it('catch 里区分「用户取消」与「请求失败」', () => {
    const f = fnBody('handleRollback')
    // 取消分支静默回退（单独 try，只包 confirm）
    expect(f).toMatch(/catch\s*\{[\s\S]{0,120}取消[\s\S]{0,80}return/)
    // 请求失败分支必须提示用户
    expect(f).toMatch(/rollbackVersion[\s\S]{0,300}catch[\s\S]{0,200}ElMessage\.error/)
  })
})

describe('⑤ 时间与数据形态的既有坑', () => {
  it('版本列表兜住 PageResult.records（后端返回分页对象不是数组）', () => {
    // getVersionList 直接声明 VersionRecord[]，若后端返回 {records} 就会空列表
    const f = fnBody('fetchVersions')
    expect(f).toBeTruthy()
    const robust = /\.records|Array\.isArray/.test(f)
    expect(robust, '未兜住 records 形态 → 列表空白且不报错').toBe(true)
  })
})