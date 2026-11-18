/**
 * 搭建工作台改造契约（2026-10-07）
 *
 * 这个文件锁的是**需求文档里那些"不能回退"的点**，不是业务细节。
 * 每一条都对应一个真实缺陷或明确要求，理由写在断言旁。
 *
 * 为什么用读源码而不是挂组件：
 *   工作台挂载需要登录态 + 站点接口 + 页面清单 + 预检，链路长且慢；
 *   而这里要防的回归都是"接线断了/顺序错了/文案回流"，
 *   静态可判。真机行为由 scripts/verify-prod-shots.mjs 覆盖。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const HUB = readFileSync(join(__dirname, '../views/mini/appearance-hub.vue'), 'utf-8')
const WB = readFileSync(join(__dirname, '../composables/useBuildWorkbench.ts'), 'utf-8')
const NAV = readFileSync(join(__dirname, './navTargets.ts'), 'utf-8')
const SOL = readFileSync(join(__dirname, '../components/mini/SolutionStepPanel.vue'), 'utf-8')
const META = readFileSync(join(__dirname, '../constants/featureMeta.ts'), 'utf-8')
const FLOW = readFileSync(join(__dirname, '../composables/useSolutionFlow.ts'), 'utf-8')

// 能力 → 影响面（真实函数，不是读源码字符串）
import { impactOf, menuAffectedBy, navAffectedBy } from '../constants/capabilityDeps'
import { parseFeatureFlags } from '../constants/featureMeta'

/**
 * 剥掉注释再断言。
 *
 * 🔴 必须这么做：这些文件里**注释本身在解释旧行为**
 * （例如「旧文案是『还没改过默认小程序名』，读起来像命令用户改名」）。
 * 不剥注释的话，"断言旧文案已消失"会被注释命中而永远失败 ——
 * 于是要么误判成回归，要么被迫删掉有价值的说明注释。
 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\/\/[^\n]*/g, '')
}

describe('① 六步顺序必须是需求指定的那六步', () => {
  it('顺序：选业务方案与能力 → 配品牌 → 配系统页 → 配导航 → 预览检查 → 检查与发布', () => {
    const block = /const STEPS = \[([\s\S]*?)\] as const/.exec(HUB)?.[1] || ''
    expect(block, '找不到 STEPS').toBeTruthy()
    const keys = [...block.matchAll(/k: '([a-z_]+)'/g)].map((m) => m[1])
    expect(keys).toEqual(['solution', 'brand', 'system', 'nav', 'preview', 'publish'])
  })

  it('🔴 没有任何一步带 `to`（全部留在工作台内）', () => {
    const block = /const STEPS = \[([\s\S]*?)\] as const/.exec(HUB)?.[1] || ''
    expect(block, '还有步骤在跳路由 —— 需求要求六步都留在工作台').not.toMatch(/to: '/)
  })

  it('🔴 不再把「搭页面」当步骤（它已被「配系统页」取代）', () => {
    const block = /const STEPS = \[([\s\S]*?)\] as const/.exec(HUB)?.[1] || ''
    expect(block).not.toContain('搭页面')
    expect(block).not.toContain("k: 'pages'")
  })

  it('goStep 不再 router.push', () => {
    const fn = /function goStep\([\s\S]*?\n\}/.exec(HUB)?.[0] || ''
    expect(fn).toBeTruthy()
    expect(fn, 'goStep 里又出现跳转 —— 会丢掉工作台上下文').not.toContain('router.push')
  })
})

describe('② 老深链必须还能进（不做 404）', () => {
  it('?tab=pages / flags / releases 都有映射', () => {
    // 🔴 文件里有**两份** LEGACY 映射（initTab 与 goIssueTarget）。
    //    只断言"存在一处正确"会被另一处正确写法满足 —— 实测注入错误时漏判过。
    //    所以这里要求：没有任何一处映射到旧目标，且两份都指向新目标。
    const code = stripComments(HUB)
    expect(code, 'flags 还映射到 system —— 老「系统功能」深链会落到一个不再负责功能开关的步骤')
      .not.toMatch(/flags:\s*'system'/)
    expect((code.match(/flags:\s*'solution'/g) || []).length, '两份 LEGACY 都要指向 solution').toBe(2)
    expect((code.match(/pages:\s*'system'/g) || []).length).toBe(2)
    expect(code).toMatch(/releases:\s*'publish'/)
  })

  it('initTab 不再 replace 到 /mini/pages 或 /mini/versions', () => {
    const fn = /async function initTab\([\s\S]*?\n\}/.exec(HUB)?.[0] || ''
    expect(fn).toBeTruthy()
    expect(fn).not.toContain("replace('/mini/pages')")
    expect(fn).not.toContain("replace('/mini/versions')")
  })
})

describe('③ 第①步：选中 ≠ 已应用', () => {
  it('🔴 两个状态分开存（appliedKey 是事实，selectedId 是操作）', () => {
    expect(HUB).toContain('appliedSolutionKey')
    expect(HUB).toContain('adoptedExisting')
    expect(SOL).toContain('appliedKey')
  })

  it('卡片上有「已应用」标记，与"选中勾"分开', () => {
    // 2026-10-07 第一步重构：卡片类名从 sol-card__applied 改为 sol-item__flag--applied
    expect(SOL).toContain('sol-item__flag--applied')
    expect(SOL).toContain('当前已应用')
  })

  it('🔴 步骤完成态读 appliedKey/adoptedExisting，不再看 pages.length 当唯一依据', () => {
    const fn = /function stepState\([\s\S]*?\n\}/.exec(HUB)?.[0] || ''
    expect(fn).toBeTruthy()
    expect(fn).toMatch(/case 'solution':\s*return solutionApplied\.value/)
  })

  it('提供「沿用当前配置」出口（不强迫已有用户套预设）', () => {
    expect(HUB).toContain('adoptExisting')
    expect(SOL).toContain("emit('adopt-existing')")
    expect(SOL).toContain('沿用当前配置')
  })
})

describe('④ 第②步：品牌完成态不再要求"改过默认名"', () => {
  it('🔴 判据是字段有效性（有 Logo 或名称非默认）', () => {
    const fn = /const hasValidBrand = computed\([\s\S]*?\n\}\)/.exec(HUB)?.[0] || ''
    expect(fn, '找不到 hasValidBrand').toBeTruthy()
    expect(fn).toContain('logoUrl')
    expect(fn).toContain('appName')
  })

  it('旧文案「还没改过默认小程序名」已消失（它读起来像命令用户改名）', () => {
    expect(stripComments(HUB)).not.toContain('还没改过默认小程序名')
  })

  it('🔴 品牌检查读 system_config.miniappBrandConfig（与表单/端上同源）', () => {
    expect(WB).toContain("configJson(cfg, 'miniappBrandConfig')")
  })

  it('品牌 Logo 兼容 logoUrl 与 logo 两种历史键名', () => {
    expect(WB).toMatch(/pick\('logoUrl'\) \|\| pick\('logo'\)/)
  })
})

describe('⑤ 第③步：配系统页（复用既有系统页组件）', () => {
  it('🔴 内嵌既有系统页配置组件（不是第二套模型）', () => {
    expect(HUB).toContain('<MinePageConfig')
    expect(HUB).toContain('<LoginPageConfig')
    expect(HUB).toMatch(/import MinePageConfig from '@\/components\/miniapp-builder\/MinePageConfig\.vue'/)
    expect(HUB).toMatch(/import LoginPageConfig from '@\/components\/miniapp-builder\/LoginPageConfig\.vue'/)
  })

  it('🔴 不是靠"把链接改成 /page-builder/mine"实现的（需求明确禁止）', () => {
    // 「固定页版式」里我的页/登录页必须走 goSystemPage，而不是 router.push 到独立页
    expect(HUB).toContain("goSystemPage('mine')")
    expect(HUB).toContain("goSystemPage('login')")
    expect(stripComments(HUB)).not.toContain("router.push('/page-builder/mine')")
    expect(stripComments(HUB)).not.toContain("router.push('/page-builder/login')")
  })

  it('🔴 保存是窄存：只写 minePageConfig / loginPageConfig', () => {
    const fn = /async function saveSystemPages\([\s\S]*?\n\}/.exec(HUB)?.[0] || ''
    expect(fn).toBeTruthy()
    expect(fn).toContain('minePageConfig')
    expect(fn).toContain('loginPageConfig')
    // 绝不能调 useMiniappConfig 的 handleSave —— 它会连带写 tabbarItems/主题/模板
    expect(fn, 'saveSystemPages 用了 handleSave，会覆盖导航与主题').not.toContain('handleSave')
  })

  it('脏态只看本页负责的两个键（不用整个 form 的快照）', () => {
    const fn = /function sysFingerprint\([\s\S]*?\n\}/.exec(HUB)?.[0] || ''
    expect(fn).toBeTruthy()
    expect(fn).toContain('mineConfig')
    expect(fn).toContain('loginPageConfig')
    expect(stripComments(HUB)).not.toContain('sys.isDirty')
  })
})

describe('⑥ 第④步：导航目标过滤', () => {
  it('🔴 走 navTargets 而不是裸 filter（裸 filter 会放进 AI 候选页）', () => {
    expect(HUB).toContain('partitionNavTargets')
    const m = /const bindablePages = computed\(([\s\S]*?)\n\)/.exec(HUB)?.[0] || HUB
    expect(m).toContain('navTargets')
    expect(m, '又出现裸 filter 了').not.toMatch(/pages\.value\.filter\(\(p\) => !isBuiltinShellPath/)
  })

  it('排除项有原因说明（AI 候选 / 归档 / 测试）', () => {
    expect(NAV).toContain('ai_candidate')
    expect(NAV).toContain('archived')
    expect(NAV).toContain('test')
  })

  it('🔴 未发布页保留但带说明（需求允许绑定但要求标注）', () => {
    expect(NAV).toContain('未发布')
    expect(HUB).toContain('（未发布）')
  })

  it('历史绑定异常只报不改（不静默清空）', () => {
    expect(HUB).toContain('describeBoundTargetProblem')
    expect(NAV).toMatch(/需求要求「保留原值并显示异常原因/)
  })

  it('告诉用户"隐藏了多少个 AI 候选页"', () => {
    expect(HUB).toContain('excludedAi')
    expect(HUB).toContain('AI 生成的候选页')
  })
})

describe('⑦ 第⑥步：发布留在工作台 + 检查项就地定位', () => {
  it('有独立的 publish 面板', () => {
    expect(HUB).toMatch(/tab === 'publish'/)
    expect(HUB).toContain('发布检查')
  })

  it('🔴 不再从步骤跳 /mini/versions', () => {
    const block = /const STEPS = \[([\s\S]*?)\] as const/.exec(HUB)?.[1] || ''
    expect(block).not.toContain('/mini/versions')
  })

  it('🔴 检查项「去处理」走 goIssueTarget（工作台内定位）', () => {
    expect(HUB).toContain('goIssueTarget')
    // 不该再有直接 push 检查项目标的写法
    expect(stripComments(HUB), '又出现直接 push action.to').not.toContain('router.push(b.action.to)')
    expect(stripComments(HUB), '又出现直接 push action.to').not.toContain('router.push(w.action.to)')
  })

  it('goIssueTarget 对 /mini/workbench 深链做就地切换', () => {
    const fn = /function goIssueTarget\([\s\S]*?\n\}/.exec(HUB)?.[0] || ''
    expect(fn).toBeTruthy()
    expect(fn).toContain('/mini/workbench')
    expect(fn).toContain('goStep')
  })

  it('发布前有确认（不静默直发）', () => {
    const fn = /async function goPublish\([\s\S]*?\n\}/.exec(HUB)?.[0] || ''
    expect(fn).toBeTruthy()
    expect(fn).toContain('ElMessageBox.confirm')
    expect(fn).toContain('clientRequestId')
  })
})

describe('⑧ 布局：顶部步骤 / 右侧预览 / 底部操作', () => {
  it('有底部「上一步 / 下一步」操作条', () => {
    expect(HUB).toContain('ap-foot')
    expect(HUB).toContain('goPrev')
    expect(HUB).toContain('goNext')
  })

  it('步骤条用三档状态（未配置 / 已配置 / 需处理）', () => {
    expect(HUB).toContain('STEP_STATE_LABEL')
    expect(HUB).toMatch(/todo: '未配置'/)
    expect(HUB).toMatch(/done: '已配置'/)
    expect(HUB).toMatch(/attention: '需处理'/)
  })

  it('🔴 未完成不拦点击（只显示原因）', () => {
    const fn = /function goStep\([\s\S]*?\n\}/.exec(HUB)?.[0] || ''
    expect(fn, 'goStep 里出现 disabled 式拦截').not.toContain('disabled')
    expect(fn).not.toContain('stepReason')
  })

  it('🔴 预览随步骤切换（原来只有品牌/导航外壳）', () => {
    expect(HUB).toContain('previewHintText')
    expect(HUB).toMatch(/tab === 'system'[\s\S]{0,400}MinePagePreview/)
    expect(HUB).toContain('LoginPagePreview')
  })
})

describe('⑨ 功能开关文案：能力 ≠ 自动加导航入口', () => {
  it('🔴 不再出现「开启后底部导航出现…入口」这种把能力当入口的写法', () => {
    const code = stripComments(META)
    expect(code).not.toContain('开启后底部导航出现会员入口')
    expect(code).not.toContain('开启后底部导航出现星球入口')
    expect(code).not.toContain('开启后底部导航出现商城入口')
  })

  it('新增 entryHint 说明入口归属', () => {
    expect(META).toContain('entryHint')
    // 至少要有几条带"不会自动加"的说明
    expect(META).toContain('不会自动加')
  })

  it('工作台渲染 entryHint', () => {
    expect(HUB).toContain('ap-flag__hint')
    expect(HUB).toContain('f.entryHint')
  })
})

/* ══════════════════════════════════════════════════════════════════════════
 * 第二轮改造（2026-10-07）：业务能力 / 系统页 / 导航 三层解耦
 *
 * 需求要点：
 *   1. 六步改为「选业务方案与能力 → 配品牌 → 配系统页 → 配导航 → 预览检查 → 检查与发布」
 *   2. 删除合并步骤「配功能与系统页」：能力移到第①步，第③步只配系统页
 *   3. 三层独立：开能力不加导航、隐藏模块不关能力、删导航不关能力
 * ══════════════════════════════════════════════════════════════════════════ */
describe('⑨ 第二轮：三层职责解耦', () => {
  /** 用「模板上唯一的 v-if 条件串」定位两个面板的先后位置 */
  const SOL_AT = HUB.indexOf("!loading && tab === 'solution'")
  const SYS_AT = HUB.indexOf("!loading && tab === 'system'")

  it('步骤①/③ 名称正确，旧名不再出现', () => {
    const block = /const STEPS = \[([\s\S]*?)\] as const/.exec(HUB)?.[1] || ''
    expect(block).toContain("t: '选业务方案与能力'")
    expect(block).toContain("t: '配系统页'")
    expect(block).not.toContain('功能与系统页')
    expect(block).not.toContain('选基础业务方案')
  })

  it('🔴 第①步面板是唯一的能力入口，本页不再自带一套能力开关', () => {
    expect(SOL_AT, '找不到第①步面板').toBeGreaterThan(-1)
    expect(SYS_AT, '找不到第③步面板').toBeGreaterThan(SOL_AT)
    // 🔴 2026-10-07 第三步：能力开关**只在方案面板里**。
    //    本页再放一套会变成"同一步两套开关、两套保存语义"（一个即时存、一个应用时存）。
    expect(HUB, 'appearance-hub 又出现能力开关了').not.toContain('@change="toggleFeature(')
    expect(HUB).not.toContain('data-test="capability-panel"')
    expect(HUB).toContain('<SolutionStepPanel')
  })

  it('🔴 能力开关只渲染一处（在方案面板里，是搬走不是复制）', () => {
    const n = (SOL.match(/@change="onToggle\(/g) || []).length
    expect(n, `方案面板里能力开关渲染了 ${n} 处，应当只有折叠区一处`).toBe(1)
  })

  it('🔴 能力清单默认收起（第一步不能一屏全是开关）', () => {
    expect(SOL).toContain('const capsExpanded = ref(false)')
    expect(SOL).toContain('data-test="sol-caps-toggle"')
  })

  it('🔴 第③步完成态不再由功能开关决定（能力层与系统页层解耦）', () => {
    const fn = /case 'system':([\s\S]*?)case 'nav':/.exec(HUB)?.[1] || ''
    expect(fn, '找不到 system 分支').toBeTruthy()
    expect(fn, '第③步又读 features 了 —— 两层又混在一起').not.toContain('features.value')
    expect(fn).toContain('hasSystemPageConfig')
  })

  it('🔴 「一个功能都没开」的黄点挂在第①步，不在第③步', () => {
    const fn = /function tabBadge\([\s\S]*?\n\}/.exec(HUB)?.[0] || ''
    expect(fn).toContain("k === 'solution'")
    expect(fn, '第③步又出现能力黄点了').not.toContain("k === 'system' && features.value")
  })

  it('🔴 第①步的应用范围只有「方案 + 能力」：不建页、不动导航、不动主题', () => {
    // 范围是常量而不是散在调用处 —— 散着写迟早"预览按 A 范围、应用按 B 范围"
    const scope = /STEP1_SCOPE = \{([\s\S]*?)\}/.exec(FLOW)?.[1] || ''
    expect(scope, '找不到 STEP1_SCOPE').toBeTruthy()
    expect(scope).toContain('withPages: false')
    expect(scope).toContain('withNav: false')
    expect(scope).toContain('withTheme: false')

    // apply 走同一份范围，并只带能力清单
    const fn = /async function apply\([\s\S]*?\n  \}/.exec(FLOW)?.[0] || ''
    expect(fn, '找不到 apply').toBeTruthy()
    expect(fn).toContain('...STEP1_SCOPE')
    expect(fn).toContain('enableCapabilities')
    expect(fn).toContain('disableCapabilities')
    // ⛔ 不许出现页面/导航/主题的写入参数
    expect(fn, '第①步又去建页了').not.toContain('slots')
  })

  it('第③步：依赖未开启能力的模块给出原因 + 「返回业务能力配置」入口', () => {
    expect(HUB).toContain('sysCapabilityWarnings')
    expect(HUB).toContain('data-test="sys-capability-warn"')
    expect(HUB).toContain('data-test="back-to-caps"')
    expect(HUB, '没说清配置会被保留').toContain('配置已保留，不会自动删除')
  })

  it('第①步：推荐能力、变化摘要、后续建议三块齐全且都在工作台内', () => {
    expect(SOL).toContain('data-test="sol-change-summary"')
    expect(SOL).toContain('data-test="sol-foot"')
    // 变化摘要用真实计算（能力差异），不是让用户点一个「查看影响范围」才知道
    expect(SOL).toContain('flow.capabilitySummary')
    // 后续建议必须标注「尚未应用」
    expect(SOL).toContain('尚未应用')
    // 内部字段不得直接输出
    expect(SOL).toContain('fieldLabel')
  })

  it('🔴 老深链映射已修正：flags → 第①步、pages → 第③步', () => {
    expect(HUB).toContain("pages: 'system'")
    expect(HUB).toContain("flags: 'solution'")
    expect(HUB).toContain("releases: 'publish'")
  })

  it('旧步骤名不再出现在任何用户可见位置（剥注释后断言）', () => {
    const visible = stripComments(HUB)
    expect(visible).not.toContain('配功能与系统页')
    expect(visible).not.toContain('选基础业务方案')
  })

  it('其它入口同步：方案面板文案 + 工作台阶段清单', () => {
    expect(SOL).not.toContain('去配功能与系统页')
    expect(SOL).toContain('去配系统页')
    // ⚠️ 必须剥注释：WB 的注释里会解释「再写 ?tab=flags 只能靠老深链兜底」，
    //    不剥的话断言会被注释命中（本文件的老坑）。
    const wbCode = stripComments(WB)
    expect(wbCode, '阶段清单还指向 tab=flags（那里已经没有功能开关了）').not.toContain('tab=flags')
    expect(wbCode).toContain("title: '系统页配置'")
  })
})

describe('⑩ 能力 → 影响面映射（只登记有代码证据的）', () => {
  it('未登记的能力返回空影响（保守，不猜）', () => {
    expect(impactOf('not-a-capability')).toEqual({ modules: [], menuMatchers: [], navMatchers: [] })
  })

  it('member / planet 的影响面与 feature-modules.ts 的真实匹配口径一致', () => {
    expect(impactOf('member').modules).toContain('memberCard')
    expect(menuAffectedBy({ url: '/pkg-user/member-center/member-center' }, 'member')).toBe(true)
    expect(impactOf('planet').modules).toContain('myPlanet')
    expect(navAffectedBy({ tabRoute: '/pages/planet/planet' }, 'planet')).toBe(true)
  })

  it('🔴 按路径片段匹配，不看中文标题（用户改标题不该丢依赖）', () => {
    // 显式转成函数签名：这里要构造的就是「有中文标题但没有匹配路径」的项
    const titleOnly = { title: '我的订单', url: '/x' } as { id?: unknown; url?: unknown; pagePath?: unknown }
    expect(menuAffectedBy(titleOnly, 'order')).toBe(false)
    expect(menuAffectedBy({ url: '/pkg-trade/order-list/order-list' }, 'order')).toBe(true)
  })
})

/* ══════════════════════════════════════════════════════════════════════════
 * ⑪ 能力开关读写一致性 —— 生产实测到的真实缺陷回归
 *
 * 生产 `mp_system_config.plugins` 的真实值是 `[{key,enabled}]`，
 * 而 `parseFeatureFlags` 的数组分支原来**只取 key、硬编码 `on: true`** →
 * `member` / `form` 明明关闭却显示为开启，用户关掉后重进又变回开启，
 * 等于**能力开关整体失效**。
 *
 * 这一节锁住修复，防止再被简化回去。
 * ══════════════════════════════════════════════════════════════════════════ */
describe('⑪ 能力开关读写一致性', () => {
  it('🔴 数组形态必须读显式状态（`enabled`），不能硬编码 on: true', () => {
    const parsed = parseFeatureFlags([
      { key: 'member', enabled: false },
      { key: 'content', enabled: true },
      { key: 'planet' },
    ])
    expect(parsed).toBeTruthy()
    expect(parsed!.find((f) => f.key === 'member')!.on, '关闭的能力被当成开启').toBe(false)
    expect(parsed!.find((f) => f.key === 'content')!.on).toBe(true)
    expect(parsed!.find((f) => f.key === 'planet')!.on, '缺状态时应保持"默认开"').toBe(true)
  })

  it('`on` 与 `enabled` 两种字段名都认（工作台写 on，历史/端上用 enabled）', () => {
    expect(parseFeatureFlags([{ key: 'member', on: false }])![0].on).toBe(false)
    expect(parseFeatureFlags([{ key: 'member', enabled: false }])![0].on).toBe(false)
    expect(parseFeatureFlags([{ key: 'member', on: true, enabled: false }])![0].on, 'on 优先').toBe(true)
  })

  it('纯字符串数组仍是全开（不回退老语义）', () => {
    const parsed = parseFeatureFlags(['member', 'content'])
    expect(parsed).toBeTruthy()
    expect(parsed!.every((f) => f.on)).toBe(true)
  })

  it('🔴 能力写回同时保留 on 与 enabled 两种字段名（双写由后端承担，前端不再单写）', () => {
    // 前端不再自己写 plugins（能力随「应用方案并继续」一起落库），
    // 所以这条约束落在 flow 的 apply 载荷上：只发能力清单，由后端合并写回。
    expect(FLOW).toContain('enableCapabilities')
    expect(FLOW).toContain('disableCapabilities')
    expect(FLOW, '第①步不应再直接写 plugins').not.toContain("configKey: 'plugins'")
  })
})
