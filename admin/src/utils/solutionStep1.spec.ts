/**
 * 第①步「业务方案与能力」重构契约（2026-10-07）
 * ============================================================================
 *
 * 需求点名的 8 个问题里，有 5 个是**展示层错了但不会报错**的类型：
 *   · 内部字段名直接显示给用户（login_prompt / exclusive_feed）
 *   · 只用 ✓/× 表达状态，推荐 / 当前 / 本次变化糊成一个
 *   · 主操作旁边没有真实变化摘要，用户得点一个「查看影响范围」才知道后果
 *   · 第一步还绑着主题/页面/导航的覆盖选项，超出「选方案与能力」的职责
 *   · 常驻手机预览不随方案变化，反而让人以为"就是这个效果"
 *
 * 静态可判的部分在这里锁死；真机行为由浏览器验证脚本覆盖。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  CAPABILITY_STATUS_TEXT,
  PLAN_KEYS_NOT_CAPABILITY,
  UNKNOWN_FIELD_LABEL,
  buildCapabilityRows,
  disableImpactText,
  fieldLabel,
  groupCapabilityRows,
  resolveCapabilityKey,
  summarizeCapabilityChange,
} from './solutionCapabilities'
import { FEATURE_META } from '../constants/featureMeta'

const HUB = readFileSync(join(__dirname, '../views/mini/appearance-hub.vue'), 'utf-8')
const SOL = readFileSync(join(__dirname, '../components/mini/SolutionStepPanel.vue'), 'utf-8')
const FLOW = readFileSync(join(__dirname, '../composables/useSolutionFlow.ts'), 'utf-8')

const CAPS = (plan: Record<string, unknown>, on: string[], ov: Record<string, boolean> = {}) =>
  buildCapabilityRows(plan, new Set(on), ov)

/**
 * 剥注释再断言。
 * 🔴 必须这么做：这些文件里**注释本身在解释被禁掉的旧行为**
 *    （例如「调用参数里 withPages/withNav/withTheme 固定 false」）。
 *    不剥的话「不允许出现 withTheme」会被注释命中而永远失败。
 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\/\/[^\n]*/g, '')
}

describe('第①步重构 · 一、能力命名与映射', () => {
  it('方案 key 解析：shop → product；favorite 不是能力', () => {
    expect(resolveCapabilityKey('shop')).toBe('product')
    expect(resolveCapabilityKey('member')).toBe('member')
    // favorite 是「内容」下的功能，不是独立能力 —— 不能原样写进 plugins
    expect(resolveCapabilityKey('favorite')).toBeNull()
    expect(Object.keys(PLAN_KEYS_NOT_CAPABILITY)).toContain('favorite')
    // 完全不认识的 key 也不能被当成能力
    expect(resolveCapabilityKey('not_a_real_capability')).toBeNull()
  })

  it('🔴 内部字段全部有业务名称（需求九列的 5 个必须有）', () => {
    const required: Record<string, string> = {
      login_prompt: '登录引导',
      favorites: '我的收藏',
      history: '浏览历史',
      member_center: '会员中心',
      exclusive_feed: '会员专属内容',
    }
    for (const [k, want] of Object.entries(required)) {
      const r = fieldLabel(k)
      expect(r.resolved, `${k} 没有业务名称`).toBe(true)
      expect(r.label).toBe(want)
    }
  })

  it('🔴 未识别字段用回退文案，**不直接把内部标识抛给用户**', () => {
    const r = fieldLabel('some_internal_flag_xyz')
    expect(r.resolved).toBe(false)
    expect(r.label).toBe(UNKNOWN_FIELD_LABEL)
    expect(r.label).not.toContain('some_internal_flag_xyz')
    // 原始 key 只在返回值里给出，供开发排查
    expect(r.raw).toBe('some_internal_flag_xyz')
  })

  it('能力名一律取后台登记的中文名', () => {
    for (const m of FEATURE_META) {
      const rows = CAPS({ [m.key]: true }, []).rows
      expect(rows.find((r) => r.key === m.key)?.label).toBe(m.label)
    }
  })
})

describe('第①步重构 · 二、状态用明确文字（不得只用 ✓/×）', () => {
  it('五个状态文案与需求用词一致', () => {
    expect(CAPABILITY_STATUS_TEXT['recommend-on']).toBe('推荐开启')
    expect(CAPABILITY_STATUS_TEXT['keep-on']).toBe('当前已开启')
    expect(CAPABILITY_STATUS_TEXT['will-enable']).toBe('本次将开启')
    expect(CAPABILITY_STATUS_TEXT['will-disable']).toBe('本次将关闭')
    expect(CAPABILITY_STATUS_TEXT['keep-off']).toBe('保留当前设置')
  })

  it('状态判定优先级：本次变化 > 当前已开启 > 方案推荐 > 保持不变', () => {
    // 当前关 + 方案推荐 + 用户没动 → 推荐开启
    let rows = CAPS({ member: true }, []).rows
    expect(rows.find((r) => r.key === 'member')!.status).toBe('recommend-on')
    // 当前开 + 方案没推荐 → 当前已开启（不能被标成"推荐"）
    rows = CAPS({}, ['member']).rows
    expect(rows.find((r) => r.key === 'member')!.status).toBe('keep-on')
    // 用户手动关掉当前开着的 → 本次将关闭
    rows = CAPS({}, ['member'], { member: false }).rows
    expect(rows.find((r) => r.key === 'member')!.status).toBe('will-disable')
    // 用户手动开启当前关着的 → 本次将开启
    rows = CAPS({}, [], { product: true }).rows
    expect(rows.find((r) => r.key === 'product')!.status).toBe('will-enable')
    // 当前关 + 方案也没推荐 + 用户没动 → 保留当前设置
    rows = CAPS({}, []).rows
    expect(rows.find((r) => r.key === 'coupon')!.status).toBe('keep-off')
  })

  it('🔴 区分「推荐」与「当前」：同一能力两个事实都要能看出来', () => {
    const rows = CAPS({ member: true, content: false }, ['content']).rows
    const member = rows.find((r) => r.key === 'member')!
    const content = rows.find((r) => r.key === 'content')!
    expect([member.recommended, member.currentOn]).toEqual([true, false])
    expect([content.recommended, content.currentOn]).toEqual([false, true])
  })

  it('🔴 覆盖全部已登记能力（否则用户没法补充方案没推荐的能力）', () => {
    const rows = CAPS({}, []).rows
    for (const m of FEATURE_META) {
      expect(rows.some((r) => r.key === m.key), `缺少能力 ${m.key}`).toBe(true)
    }
  })

  it('按业务分组，且分组名来自单一出处', () => {
    const groups = groupCapabilityRows(CAPS({}, []).rows)
    const names = groups.map((g) => g.name)
    expect(names).toContain('内容互动')
    expect(names).toContain('商业转化')
    expect(names).toContain('工具服务')
    // 每个能力只出现一次
    const flat = groups.flatMap((g) => g.items.map((i) => i.key))
    expect(new Set(flat).size).toBe(flat.length)
  })

  it('方案里解不出来的 key 会被暴露出来，不静默消失', () => {
    const model = buildCapabilityRows({ favorite: true, mystery_key: true }, new Set())
    expect(model.ignoredPlanKeys).toEqual(['favorite'])
    expect(model.unresolvedPlanKeys).toEqual(['mystery_key'])
  })
})

describe('第①步重构 · 三、变化摘要（需求七）', () => {
  it('无变化时明确说「业务能力保持不变」', () => {
    const sum = summarizeCapabilityChange(CAPS({}, ['member']).rows)
    expect(sum.unchanged).toBe(true)
    expect(sum.text).toContain('业务能力保持不变')
  })

  it('开关都关着且无变化时也说保持不变（不能显示空白）', () => {
    const sum = summarizeCapabilityChange(CAPS({}, []).rows)
    expect(sum.unchanged).toBe(true)
    expect(sum.text).toContain('业务能力保持不变')
  })

  it('有变化时逐项说清将开启 / 将关闭 / 保留', () => {
    const sum = summarizeCapabilityChange(CAPS({}, ['content'], { member: true, content: false }).rows)
    expect(sum.unchanged).toBe(false)
    expect(sum.enable.map((r) => r.key)).toEqual(['member'])
    expect(sum.disable.map((r) => r.key)).toEqual(['content'])
    expect(sum.text).toContain('将开启 1 项')
    expect(sum.text).toContain('将关闭 1 项')
  })

  it('关闭有登记影响的能力时，摘要里给出受影响的入口', () => {
    const rows = CAPS({}, ['member'], { member: false }).rows
    expect(rows.find((r) => r.key === 'member')!.impacts.length).toBeGreaterThan(0)
    const txt = disableImpactText(summarizeCapabilityChange(rows))
    expect(txt).toContain('会员')
    expect(txt).toContain('影响')
  })
})

describe('第①步重构 · 四、布局与交互契约（静态）', () => {
  it('两栏布局 + 窄屏改纵向，不硬挤两栏', () => {
    expect(SOL).toContain('sol-cols')
    expect(SOL).toMatch(/grid-template-columns:\s*minmax\(240px,\s*300px\)/)
    expect(SOL).toContain('@media (max-width: 1100px)')
  })

  it('底部统一操作：沿用当前配置（次）/ 应用方案并继续（主）', () => {
    expect(SOL).toContain('data-test="sol-foot"')
    expect(SOL).toContain('data-test="sol-adopt"')
    expect(SOL).toContain('data-test="sol-apply"')
    expect(SOL).toContain('沿用当前配置')
    expect(SOL).toContain('应用方案并继续')
  })

  it('🔴 沿用当前配置时若有未应用的能力调整，必须先确认（不静默丢弃）', () => {
    expect(SOL).toContain('ElMessageBox.confirm')
    expect(SOL).toMatch(/尚未应用/)
    expect(SOL).toContain('resetCapabilityOverrides')
  })

  it('🔴 第一步不再渲染常驻手机预览（需求八），但其它步骤的预览保留', () => {
    expect(HUB).toContain(':tabs="tabs"')
    // 第一步隐藏：aside 上有 tab !== 'solution' 条件
    expect(HUB).toMatch(/<aside v-if="tab !== 'solution'"/)
    // 其它步骤的预览能力必须还在（品牌/系统页/导航/预览检查）
    expect(HUB).toContain('<LiveSimulator')
    expect(HUB).toContain('<MinePagePreview')
    expect(HUB).toContain('<LoginPagePreview')
  })

  it('🔴 第一步不覆盖品牌 / 页面 / 导航：范围常量全 false 且不再有相关选项', () => {
    const scope = /STEP1_SCOPE = \{([\s\S]*?)\}/.exec(FLOW)?.[1] || ''
    expect(scope).toContain('withPages: false')
    expect(scope).toContain('withNav: false')
    expect(scope).toContain('withTheme: false')
    // 前端不再暴露这些选项（剥注释后断言：注释里会解释"范围固定 false"）
    const solCode = stripComments(SOL)
    expect(solCode, '第①步又出现"套用主题"这类选项了').not.toContain('withTheme')
    expect(solCode, '第①步又出现"是否重建导航"这类选项了').not.toContain('withNav')
    expect(solCode).not.toContain('conflictPolicy') // 覆盖策略属于页面操作，不在本步
  })

  it('点击方案只更新选中与详情，不写配置', () => {
    const fn = /function onSelect\([\s\S]*?\n\}/.exec(SOL)?.[0] || ''
    expect(fn, '找不到 onSelect').toBeTruthy()
    expect(fn).toContain('flow.select')
    // 选中动作里绝不能出现任何写接口
    expect(fn).not.toContain('updateConfigs')
    expect(fn).not.toContain('applySolution')
    expect(fn).not.toContain('apply(')
  })

  it('切换方案保留用户的能力调整，且给出说明', () => {
    expect(FLOW).toMatch(/lastOverrideCountOnSwitch/)
    expect(SOL).toContain('overrideKeptNotice')
    expect(SOL).toMatch(/已保留你在上一个方案上调整的/)
  })

  it('推荐能力摘要按「方案名推荐：A、B」格式，无推荐时明说', () => {
    expect(SOL).toMatch(/推荐：\$\{labels\.join\('、'\)\}/)
    expect(SOL).toMatch(/未推荐任何业务能力/)
  })

  it('后续配置建议标注「尚未应用」，且不执行覆盖', () => {
    expect(SOL).toContain('sol-tag--muted')
    expect(SOL).toContain('尚未应用')
    expect(SOL).toMatch(/不会<\/b>在本步执行|不会<b>在本步执行/)
  })
})
