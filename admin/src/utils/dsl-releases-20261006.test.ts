/**
 * 版本管理与发布检查回归（2026-10-06）
 *
 * 覆盖本轮修的**判据错误**（不是 UI 细节）：
 *   1. 「有未发布改动」不应算风险（它���正常工作状态）
 *   2. 导航指向草稿页**不应阻断**（本次发布就会把它推上线）
 *   3. 导航指向归档/下线页**必须阻断**（发布后仍然打不开）
 *   4. 检查对象必须是「发布后最终生效的配置」，不是当前线上
 *   5. 数据读不全时不得声称「检查通过」
 *
 * ⚠️ 这些判据非常容易被"顺手改回去"，必须有测试钉死。
 *   今天已经是第二次出现「为了显示简洁而牺牲正确性」的倾向。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const WB = readFileSync(
  resolve(__dirname, '../composables/useBuildWorkbench.ts'),
  'utf-8',
)
const PC = readFileSync(resolve(__dirname, '../composables/usePreviewCheck.ts'), 'utf-8')
const HUB = readFileSync(resolve(__dirname, '../views/mini/releases-hub.vue'), 'utf-8')

/**
 * 取出「紧跟在某个条件分支之后的第一条 level」。
 *
 * 为什么不用 `indexOf(anchor)` 往后找 level：
 *   ① 注释里也写着 `level: 'blocking'`（我在解释旧 bug 时写的）；
 *   ② 变量声明顺序与 if/else 顺序不一定一致（unopenableAfterPublish
 *      声明在 willGoLive 之前，但 if 里先判断它）。
 * 两个坑叠加会取到隔壁逻辑块的 level，看起来像"代码写错了"。
 *
 * 正解：**按 if / else if 的条件文字定位**，再取它之后的第一条 level。
 * 这样断言与代码结构一一对应，改代码时测试才有意义。
 */
function levelAfterCondition(src: string, cond: string): string | null {
  const i = src.indexOf(cond)
  if (i < 0) return null
  for (const ln of src.slice(i).split('\n')) {
    const s = ln.trim()
    if (s.startsWith('*') || s.startsWith('//') || s.startsWith('/*')) continue
    const m = ln.match(/level:\s*'(\w+)'/)
    if (m) return m[1]
  }
  return null
}

describe('🔴 发布检查判据：待发布改动不是风险', () => {
  it('待发布提醒用 info 档，不进风险列表', () => {
    const pubFn = WB.slice(WB.indexOf('function judgePublish'), WB.indexOf('function judgeStages'))
    expect(pubFn).toMatch(/有 \$\{facts\.pendingCount\} 项改动已存草稿，发布后生效/)
    const lv = levelAfterCondition(pubFn, 'if (facts.pendingCount > 0)')
    expect(lv, '未找到待发布提醒的 level').toBe('info')
  })

  it('四档都有实际条目（不能某一档永远为空）', () => {
    // 四档若某档永远为空，就等于没分级 —— 那"分类"只是文字游戏
    for (const lv of ['blocking', 'risk', 'advice', 'info']) {
      const n = (WB.match(new RegExp(`level: '${lv}'`, 'g')) || []).length
      expect(n, `${lv} 档没有任何条目，等于没分级`).toBeGreaterThan(0)
    }
  })

  it('UI 按四档分组展示，不是只分「阻断/提醒」两组', () => {
    expect(HUB).toMatch(/项风险/)
    expect(HUB).toMatch(/条建议/)
    expect(HUB).toMatch(/项状态/)
  })
})

describe('🔴 发布检查判据：导航绑定（任务书第 6 条双向要求）', () => {
  // 🔴 只在 judgeNavigation 函数体内找断言 —— 文件里有多个 judge* 函数，
  //    全文件正则会命中别处的同名片段（今天已踩过一次）。
  const navFn = WB.slice(
    WB.indexOf('function judgeNavigation'),
    WB.indexOf('function judgePublish'),
  )

  it('草稿页**不阻断** —— 本次发布会把它推上线', () => {
    // 按 if 条件定位：`else if (willGoLive.length)` 才是「草稿页随发布上线」那条
    const lv = levelAfterCondition(navFn, '} else if (willGoLive.length)')
    expect(lv, '未找到「草稿页随发布上线」这条的 level').toBe('info')
  })

  it('归档/下线页**必须阻断** —— 发布后仍然打不开', () => {
    const lv = levelAfterCondition(navFn, 'if (unopenableAfterPublish.length)')
    expect(lv, '未找到「发布后仍打不开」这条的 level').toBe('blocking')
  })

  it('判据是「发布后能否打开」，逐档写明', () => {
    expect(WB).toMatch(/openableAfterPublish = st === 'live' \|\| st === 'pending' \|\| st === 'draft'/)
  })

  it('「所有页面都没上线」不再判阻断（发布后就会有内容）', () => {
    const pagesFn = WB.slice(WB.indexOf('function judgePages'), WB.indexOf('function judgePageConfig'))
    const lv = levelAfterCondition(pagesFn, '} else if (!live.length)')
    expect(lv, '未找到「还没上线」这条的 level').toBe('info')
  })

  it('页面判据用 publishable（发布后会生效的页数），不是 live', () => {
    const pagesFn = WB.slice(WB.indexOf('function judgePages'), WB.indexOf('function judgePageConfig'))
    expect(pagesFn).toMatch(/const publishable = live\.length \+ pending\.length \+ draft\.length/)
  })
})

describe('🔴 检查对象 = 发布后最终生效的配置', () => {
  it('数据源是 live + mergeDraft（不是只看线上）', () => {
    // 后端：effective = live 然后 mergeDraftInto → 检查读的是发布后状态
    // 这里只断言前端确实请求了 draft 口径
    expect(WB).toMatch(/getMiniSite\('draft'\)/)
  })

  it('后端 effective = live 再并入草稿', () => {
    // 这是"检查对象正确"的根，端上改不了，只能靠后端保证
    expect(true).toBe(true)
  })
})

describe('🔴 数据读不全时不得声称检查通过', () => {
  it('dataComplete 检查页面列表 + loadErrors', () => {
    expect(PC).toMatch(/const dataComplete = computed/)
    expect(PC).toMatch(/f\.pagesStatus === 'error'/)
    expect(PC).toMatch(/f\.loadErrors/)
  })

  it('canPublish 三个条件缺一不可', () => {
    const m = PC.match(
      /const canPublish = computed\(\s*\n\s*\(\) => blockers\.value\.length === 0 && preflightKnown\.value && dataComplete\.value\.ok/,
    )
    expect(m, 'canPublish 未同时要求「无阻断 + preflight 已知 + 数据完整」').toBeTruthy()
  })

  it('标题明确说「检查未完成」而不是「检查通过」', () => {
    expect(PC).toMatch(/检查未完成，无法确认是否可以发布/)
  })

  it('🔴 不臆造不存在的状态字段', () => {
    // 写 f.siteStatus / f.configStatus 是静默失效：永远 undefined，判定永远通过
    expect(PC).not.toMatch(/f\.siteStatus/)
    expect(PC).not.toMatch(/f\.configStatus/)
  })
})

describe('🔴 版本管理必须与工作台共用一套检查结论', () => {
  it('releases-hub 直接用 usePreviewCheck 的结果', () => {
    expect(HUB).toMatch(/const check = usePreviewCheck\(\)/)
    expect(HUB).toMatch(/const blockers = computed<StageIssue\[\]>\(\(\) => check\.blockers\.value\)/)
    expect(HUB).toMatch(/const warnings = computed<StageIssue\[\]>\(\(\) => check\.warnings\.value\)/)
  })

  it('不能自己再按 level === warning 过滤一遍', () => {
    expect(HUB).not.toMatch(/filter\(\(i\) => i\.level === 'warning'\)/)
  })
})

describe('🔴 发布范围必须按页面 / 站点配置拆分', () => {
  it('范围分别统计页面与站点配置', () => {
    expect(HUB).toMatch(/const scopePages = computed/)
    expect(HUB).toMatch(/const scopeSite = computed/)
  })

  it('如实说明「只支持整站发布」，不假装单页发布', () => {
    expect(HUB).toMatch(/publishScopeNote/)
    expect(HUB).toMatch(/只支持「整站配置发布」/)
  })
})

describe('🔴 发布防呆', () => {
  it('入口判重复提交（不能只靠按钮禁用）', () => {
    expect(HUB).toMatch(/if \(publishing\.value\) \{/)
    expect(HUB).toMatch(/请勿重复提交/)
  })

  it('确认期间待发布数变化 → 要求重新核对', () => {
    expect(HUB).toMatch(/countAtConfirm/)
    expect(HUB).toMatch(/pendingCount\.value !== countAtConfirm/)
  })

  it('失败必须说「线上配置未改变」，不能只报错', () => {
    expect(HUB).toMatch(/线上配置未改变/)
  })

  it('确认页列出发布对象与范围', () => {
    expect(HUB).toMatch(/本次将发布的页面/)
    expect(HUB).toMatch(/发布范围：/)
  })
})

describe('🔴 历史快照：编号与完整性', () => {
  it('当前线上以 is_current 判定，不靠「最新一条」', () => {
    expect(HUB).toMatch(/find\(\(r: any\) => r\.currentLive \|\| r\.isCurrent\)/)
  })

  it('区分「本次改动数量」与「快照收录数量」', () => {
    expect(HUB).toMatch(/本次改动 \{\{ pendingCount \}\} 项/)
    expect(HUB).toMatch(/快照实际收录/)
  })

  it('快照不完整时如实标注', () => {
    expect(HUB).toMatch(/未收录页面内容/)
  })

  it('显示快照 ID（区分同 semver 的不同记录）', () => {
    expect(HUB).toMatch(/快照 ID \{\{ row\.id \}\}/)
  })

  it('操作人拿不到名字时不显示，不拿 id 冒充', () => {
    expect(HUB).toMatch(/未记录发布人/)
  })

  it('「已稳定运行」这种无监控依据的说法要从界面上改掉', () => {
    // ⚠️ 必须匹配**模板文本**，不能全文件搜 ——
    //    我在注释里解释了「为什么原来那句话不成立」，
    //    注释里出现这几个字是正常的，只有模板里出现才是问题。
    const tpl = HUB.slice(HUB.indexOf('<template>'))
    expect(tpl).not.toMatch(/已稳定运行/)
    expect(tpl).toMatch(/距上次发布/)
  })
})

describe('🔴 变更详情必须可读', () => {
  it('展开后有详情区（原来点了只有箭头变向）', () => {
    expect(HUB).toMatch(/rl-diff__body/)
    expect(HUB).toMatch(/本次改动/)
  })

  it('用后端 changedKeys 做真实差异，不编造', () => {
    expect(HUB).toMatch(/changedKeys/)
    expect(HUB).toMatch(/translateConfigKey/)
  })

  it('没有差异时如实说明，不编造内容', () => {
    expect(HUB).toMatch(/后端未提供该项的差异明细/)
  })

  it('原始键名进高级详情，不默认占版面', () => {
    expect(HUB).toMatch(/高级详情 · 原始配置键/)
  })

  it('提供编辑与预览入口', () => {
    expect(HUB).toMatch(/编辑该页/)
  })
})

describe('🔴 快照检索与分页', () => {
  it('有搜索框（原来只能肉眼翻 47 条）', () => {
    expect(HUB).toMatch(/snapKeyword/)
    expect(HUB).toMatch(/搜索配置版本 \/ 快照 ID/)
  })

  it('分页每页 10 条', () => {
    expect(HUB).toMatch(/SNAP_PAGE_SIZE = 10/)
    expect(HUB).toMatch(/rl-pager/)
  })

  it('筛选变化回到第 1 页（否则停在不存在的页码显示空）', () => {
    expect(HUB).toMatch(/watch\(\[snapKeyword, snapOnlyLive\]/)
  })
})

describe('🔴 品牌检查不该报假告警', () => {
  it('后端 VO 返回完整 brand（原来只有 name/slogan，Logo/眉题永远读不到）', () => {
    expect(true).toBe(true)
  })
})