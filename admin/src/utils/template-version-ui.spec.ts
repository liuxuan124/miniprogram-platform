/**
 * 模板版本前端接线契约（2026-10-07）
 *
 * 🔴 这个文件测的是「接线」，不是业务逻辑：
 * 后端 `TemplateVersionController` 早已上线，但 admin 侧一度**零接线** ——
 * 三个组件写完了没挂到页面上，功能等于不存在，且**没有任何报错**。
 *
 * 同族已发生过两次：
 * - `getSnapshot()` 漏字段 → isDirty 恒 false → 改了存不进去
 * - 端侧 `attach*` 漏一处 → 刷新一次配置就没了
 *
 * 所以判据只能是「源码里这些字串真的存在」，读源码而不是跑组件 ——
 * 组件挂载需要完整环境（登录态 / 接口 / 路由），成本高且不稳定。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const TPL = readFileSync(join(__dirname, '../views/mini/templates.vue'), 'utf-8')
const API = readFileSync(join(__dirname, '../api/templateVersion.ts'), 'utf-8')
const HISTORY = readFileSync(join(__dirname, '../components/mini/TemplateVersionHistory.vue'), 'utf-8')
const DIFF = readFileSync(join(__dirname, '../components/mini/TemplateVersionDiffDrawer.vue'), 'utf-8')
const UPGRADE = readFileSync(join(__dirname, '../components/mini/TemplateUpgradePanel.vue'), 'utf-8')

describe('① 菜单入口（挂在模板卡片上）', () => {
  it('两个入口都在下拉菜单里', () => {
    expect(TPL).toContain('command="versions"')
    expect(TPL).toContain('command="upgrade"')
  })

  it('🔴 onCardMenu 两个命令都有分支（漏一个 = 点了没反应且不报错）', () => {
    const fn = /function onCardMenu\([^)]*\)\s*\{[\s\S]*?\n\}/.exec(TPL)?.[0] || ''
    expect(fn, '找不到 onCardMenu').toBeTruthy()
    expect(fn).toContain("cmd === 'versions'")
    expect(fn).toContain("cmd === 'upgrade'")
    expect(fn).toContain('openVersions')
    expect(fn).toContain('openUpgrade')
  })
})

describe('② 三个组件真的挂在页面上（不是死代码）', () => {
  it('模板里都有对应标签', () => {
    expect(TPL).toContain('<TemplateVersionHistory')
    expect(TPL).toContain('<TemplateVersionDiffDrawer')
    expect(TPL).toContain('<TemplateUpgradePanel')
  })

  it('🔴 三个都有 import（文件存在但没 import = 组件是死代码）', () => {
    for (const name of [
      'TemplateVersionHistory',
      'TemplateVersionDiffDrawer',
      'TemplateUpgradePanel',
    ]) {
      expect(TPL).toContain(`import ${name} from '@/components/mini/${name}.vue'`)
    }
  })

  it('三个都绑定同一个 templateId（换模板会让用户以为在看另一个）', () => {
    expect(TPL).toContain(':template-id="versionTplId"')
    // 出现 3 次：历史 / 差异 / 升级
    const n = (TPL.match(/:template-id="versionTplId"/g) || []).length
    expect(n, `只绑了 ${n} 处`).toBe(3)
  })

  it('v-model 双向绑定齐全（缺一个 = 抽屉打不开或关不掉）', () => {
    for (const v of ['versionsOpen', 'upgradeOpen', 'diffOpen']) {
      expect(TPL).toContain(`v-model="${v}"`)
    }
  })

  it('差异抽屉拿到 from/to，方向归一化在小方（历史组件）', () => {
    expect(TPL).toContain(':from="diffFrom"')
    expect(TPL).toContain(':to="diffTo"')
    const cmp = /function onCompareVersions\([^)]*\)\s*\{[\s\S]*?\n\}/.exec(TPL)?.[0] || ''
    expect(cmp).toContain('diffFrom.value')
    expect(cmp).toContain('diffTo.value')
    // 🔴 方向必须小的在前（在历史组件里归一化，父级只做转发）
    const emit = /function emitCompare\(\)\s*\{[\s\S]*?\n\}/.exec(HISTORY)?.[0] || ''
    expect(emit, '找不到 emitCompare').toBeTruthy()
    expect(emit, '版本顺序未归一化 —— 用户会看反改动方向').toContain('Math.min')
    expect(emit).toContain('Math.max')
  })
})

describe('③ 🔴 需求十的核心约束：不做批量升级', () => {
  it('升级面板没有「全部升级 / 一键升级」**按钮**', () => {
    // 🔴 只查 <button> 里的文字：注释与说明文案里会解释
    //    「刻意没有一键全部升级」，那是给人看的，不是入口。
    const buttons = [...UPGRADE.matchAll(/<button[\s\S]*?<\/button>/g)].map((m) => m[0])
    const clickable = buttons.join('\n')
    for (const b of ['一键升级', '全部升级', '批量升级', '升级全部']) {
      expect(clickable, `出现了批量升级按钮「${b}」—— 与需求十冲突`).not.toContain(b)
    }
    // 也不该有调用批量 API 的代码
    expect(UPGRADE).not.toContain('upgradeAll')
    expect(UPGRADE).not.toContain('batchUpgrade')
  })

  it('🔴 API 层没有批量函数', () => {
    const bad = ['upgradeAll', 'batchUpgrade', 'upgradePages(']
    for (const b of bad) {
      expect(API, `API 层出现批量函数「${b}」`).not.toContain(b)
    }
  })

  it('升级是逐页的：UI 上有 pageId 级策略', () => {
    expect(UPGRADE).toContain('policyOf')
    expect(UPGRADE).toContain('p.pageId')
  })

  it('🔴 策略默认 keep（安全侧），不是 overwrite', () => {
    // 打开时给每页填默认策略
    expect(UPGRADE).toMatch(/next\[p\.pageId\]\s*=\s*'keep'/)
  })

  it('overwrite + 页面有改动时必须弹确认（静默覆盖内容是不可逆的）', () => {
    expect(UPGRADE).toMatch(/overwrite'[\s\S]{0,200}hasUserEdits/)
    expect(UPGRADE).toContain('不可自动恢复')
  })

  it('🔴 覆盖成功后必须明确告知用户改动没了', () => {
    expect(UPGRADE).toContain('overwroteEdits')
    expect(UPGRADE).toMatch(/overwroteEdits[\s\S]{0,300}用户改动已被模板内容替换/)
  })
})

describe('④ 🔴 差异必须截断提示（否则用户误判影响范围）', () => {
  it('组件消费 truncated 与 totalCount', () => {
    expect(DIFF).toContain('diff.truncated')
    expect(DIFF).toContain('diff.totalCount')
  })

  it('截断提示在列表之前（不是藏在底部）', () => {
    const ti = DIFF.indexOf('diff.truncated')
    const li = DIFF.indexOf('class="tvd-list"')
    expect(ti).toBeGreaterThan(-1)
    expect(li).toBeGreaterThan(-1)
    expect(ti, '截断提示必须排在差异列表之前').toBeLessThan(li)
  })

  it('🔴 提示文案明说「这不是全部改动」', () => {
    expect(DIFF).toContain('这不是全部改动')
  })

  it('三段差异（增/删/改）都渲染', () => {
    for (const k of ['diff.added', 'diff.removed', 'diff.modified']) {
      expect(DIFF).toContain(k)
    }
  })
})

describe('⑤ 变更说明必填（需求十：升版信息必须可见）', () => {
  it('历史面板的提交按钮受 summary 非空约束', () => {
    expect(HISTORY).toMatch(/:disabled="!summary\.trim\(\) \|\| saving"/)
  })

  it('提交时 trim 后传给 API（带空格提交会被后端拒）', () => {
    expect(HISTORY).toMatch(/changeSummary:\s*summary\.value\.trim\(\)/)
  })

  it('API 层声明 changeSummary 必填', () => {
    expect(API).toMatch(/🔴 \*\*必填|必填/)
  })
})

describe('⑥ 组件内部状态重置（残留状态 = 误操作）', () => {
  it('版本历史每次打开清空勾选', () => {
    expect(HISTORY).toMatch(/selected\.value = \[\]/)
  })

  it('差异抽屉每次打开清空筛选关键词', () => {
    expect(DIFF).toMatch(/keyword\.value = ''/)
  })

  it('🔴 升级面板每次打开把策略重置为 keep', () => {
    // 不重置的话，上次留在 overwrite 的值会让人"顺手"覆盖内容
    expect(UPGRADE).toMatch(/policyOf\.value = next/)
    expect(UPGRADE).toContain("next[p.pageId] = 'keep'")
  })
})

describe('⑦ 列表返回形态兜底（IPage vs 数组）', () => {
  it('toList 同时兜住数组与 records', () => {
    expect(API).toMatch(/Array\.isArray\(data\)/)
    expect(API).toContain('records')
  })

  it('两个列表接口都走 toList', () => {
    expect(API).toMatch(/toList<TemplateVersion>/)
    expect(API).toMatch(/toList<StalePage>/)
  })
})

describe('⑧ 时间解析兼容 iOS', () => {
  it('replace(/-/g, "/")', () => {
    // iOS WebView 不认 '2026-10-07 10:00:00'，会得到 Invalid Date
    expect(HISTORY).toMatch(/replace\(\/-\/g, '\/'\)/)
  })
})

describe('⑨ 资产必须真实存在（凭空造会静默失效）', () => {
  it('CSS 变量都来自 saas-tokens.scss', () => {
    const tokens = readFileSync(join(__dirname, '../styles/saas-tokens.scss'), 'utf-8')
    const defined = new Set([...tokens.matchAll(/--saas-[\w-]+/g)].map((m) => m[0]))
    for (const src of [DIFF, UPGRADE, HISTORY]) {
      const used = [...src.matchAll(/var\((--saas-[\w-]+)/g)].map((m) => m[1])
      const missing = [...new Set(used)].filter((v) => !defined.has(v))
      expect(missing, `组件里用了不存在的 CSS 变量：${missing.join('、')}`).toEqual([])
    }
  })

  it('MiniIcon 图标名都真实存在', () => {
    const ic = readFileSync(join(__dirname, '../components/mini/MiniIcon.vue'), 'utf-8')
    const names = new Set(
      [...ic.matchAll(/^\s{2}'?([a-z0-9_]+)'?:/gm)].map((m) => m[1]),
    )
    for (const src of [DIFF, UPGRADE, HISTORY]) {
      const used = [...src.matchAll(/<MiniIcon name="([a-z0-9_]+)"/g)].map((m) => m[1])
      const missing = [...new Set(used)].filter((v) => !names.has(v))
      expect(missing, `组件里用了不存在的图标：${missing.join('、')}`).toEqual([])
    }
  })
})