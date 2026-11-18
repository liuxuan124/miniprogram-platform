/**
 * 「我的」页 —— **页面样式（结构层）** 单一真相源
 * ============================================================================
 *
 * 2026-10-07 需求：「系统页必须增加『页面样式选择』和『主题筛选』，
 * 不能只提供颜色编辑器」。
 *
 * ## 三组概念必须严格区分（需求明令，混了就会做错）
 *
 * | 概念 | 编码位置 | 取值 | 决定什么 |
 * |--|--|--|--|
 * | **页面样式**（本文件） | `minePageConfig.template` | classic / simple / creator | **结构**：头部形态、统计条、会员卡 |
 * | **视觉主题** | `mp_global_theme`（3 行真实数据） | warm / simple / business | **颜色 + 圆角 + 字号 + 密度** |
 * | **整页方案** | `mineTemplates.ts`（6 套预置） | 暖阁纸感 / 经典蓝 / … | 菜单组合 + 文案 + 开关，**整块覆盖** |
 *
 * ⚠️ **三个同名 `simple` 不是一回事**，面板文案必须写清层级：
 *   · 样式 `simple` = 布局（无 hero 大头图、统计内联、无会员卡）
 *   · 主题 `simple` = 配色（冷灰蓝 #1D4ED8）
 *   · 配色皮肤（`templateStyle`）里**没有** simple，是 warm / basic / member
 *
 * ## 与端上的契约（改一侧必须同步另一侧）
 *
 * 取值、缺省回落、`fixedModules` 文案，必须与
 * `miniapp/services/system.js` 的 `normalizeMineTemplate` /
 * `mineTemplateFixedModules` **逐字一致**。
 * 不一致 → 面板显示的默认状态与真机不一样，用户会以为「改了没反应」。
 * `minePageStyles.spec.ts` 会直接读端上源码做交叉校验，别绕过它。
 */

import { MINE_MODULE_LABELS, resolveMineModules } from '@/types/miniapp'
import type { MineModuleKey, MinePageConfig } from '@/types/miniapp'

/* ============================================================================
 * 一、类型与常量
 * ========================================================================== */

export type MinePageStyleKey = 'classic' | 'simple' | 'creator'

/** 缺省样式：与端上 `normalizeMineTemplate` 的回落值一致（= 改造前线上结构） */
export const MINE_PAGE_STYLE_DEFAULT: MinePageStyleKey = 'classic'

export const MINE_PAGE_STYLE_KEYS: readonly MinePageStyleKey[] = [
  'classic',
  'simple',
  'creator',
] as const

/** 缩略图绘制用的结构描述（组件据此画真实版式，不是几个色块） */
export interface MinePageStyleStructure {
  /** 头部形态：gradient=渐变大头图 / compact=紧凑单行（透明、头像更小）/ bar=带边框横向头卡 */
  hero: 'gradient' | 'compact' | 'bar'
  /**
   * 数据条渲染位置：
   *   bar          = 头部下方独立成条（classic）
   *   hero-inline  = 内嵌在头卡内，带分隔线（creator）
   *   none         = **当前不渲染**（simple）
   */
  stats: 'bar' | 'hero-inline' | 'none'
  /**
   * 会员卡形态。
   * ⚠️ 三种版式当前**都是标准会员卡** —— 端上 `mine.wxml` 的 `mn-vip`
   *    没有按 `mineTemplate` 分支（`system.js` 注释里说的「simple 无会员卡 /
   *    creator 换权益网格」在真机上并未实现）。这里如实建模，不按注释美化。
   */
  member: 'card'
}

export interface MinePageStylePreset {
  key: MinePageStyleKey
  /** 真实名称（面板卡片标题） */
  name: string
  /** 一句话用途（卡片副标） */
  desc: string
  /** 布局特点，逐条列出（需求二要求「简要说明布局特点」） */
  layout: string[]
  structure: MinePageStyleStructure
  /**
   * 该样式下**不可隐藏**的模块 + 原因。
   * 🔴 必须与端上 `mineTemplateFixedModules` 的 key 与原因文案逐字一致。
   */
  fixedModules: Partial<Record<MineModuleKey, string>>
}

/* ============================================================================
 * 二、三种真实页面样式
 *
 * 名称刻意用「版式」而不是「皮肤 / 模板」—— 避免与前两组概念在文案上撞车。
 *
 * 🔴 `layout` 与 `structure` **全部以端上 wxml/wxss 的实际渲染为准**，
 *    不是照抄注释。实测（2026-10-07 逐行核对 `mine.wxml`）：
 *
 * | 版式 | 头部 | 数据条 | 会员卡 |
 * |--|--|--|--|
 * | classic | `mn-hero`（渐变大头图） | hero **外**的 `.mn-st` 独立条 | `mn-vip` 标准卡 |
 * | simple  | `mn-hero--simple`（透明、紧凑单行、头像 96rpx） | **无**（hero 内外都没有） | `mn-vip` 标准卡 |
 * | creator | `mn-hero--creator`（边框 + 圆角 + 阴影的横卡） | hero **内**的 `.mn-st--inline` | `mn-vip` 标准卡 |
 *
 * ⚠️ 两处「注释与实现不一致」，已如实建模而非按注释美化：
 *    1. `mine.wxml:111-113` 注释称「simple / creator 都已把数据条放进头部」，
 *       但 simple 分支（41-54 行）里没有任何数据条 → **simple 当前不渲染数据条**。
 *    2. `system.js` 注释称「simple 无会员卡 / creator 换权益网格」，
 *       但 `mn-vip`（123 行）没有按模板分支 → **三种版式会员卡完全相同**。
 *    处理方式见 `collectMineStyleConflicts`：不隐藏这两个事实，切到 simple 时
 *    会明确提示「数据条当前不渲染、配置保留」，而不是假装它还在。
 * ========================================================================== */

export const MINE_PAGE_STYLES: readonly MinePageStylePreset[] = [
  {
    key: 'classic',
    name: '经典版式',
    desc: '渐变大头图 + 独立数据条 + 会员卡',
    layout: ['渐变大头图', '数据条在头部下方独立成条', '会员卡卡片'],
    structure: { hero: 'gradient', stats: 'bar', member: 'card' },
    fixedModules: { userHeader: '个人中心的账号信息不可隐藏' },
  },
  {
    key: 'simple',
    name: '简约版式',
    desc: '紧凑单行头、无大头图；当前不渲染数据条',
    layout: ['紧凑单行头（无大头图，头像更小）', '当前不渲染数据条', '会员卡与其它版式相同'],
    structure: { hero: 'compact', stats: 'none', member: 'card' },
    fixedModules: { userHeader: '个人中心的账号信息不可隐藏' },
  },
  {
    key: 'creator',
    name: '创作者版式',
    desc: '带边框的横向头卡，数据条内嵌在卡内',
    layout: ['带边框横向头卡（圆角 + 阴影）', '数据条内嵌在头卡内', '会员卡与其它版式相同'],
    structure: { hero: 'bar', stats: 'hero-inline', member: 'card' },
    fixedModules: {
      userHeader: '创作者中心的身份信息不可隐藏',
      stats: '创作者数据概览不可隐藏',
    },
  },
] as const

export function getMinePageStyle(key?: string | null): MinePageStylePreset {
  const t = normalizeMinePageStyle(key)
  return MINE_PAGE_STYLES.find((s) => s.key === t) || MINE_PAGE_STYLES[0]
}

/* ============================================================================
 * 三、归一化与「当前在用哪套」判定
 * ========================================================================== */

/**
 * 样式键归一化 —— 与端上 `normalizeMineTemplate` 同规则。
 * ⚠️ 未知值一律回落 classic（端上就是这么渲染的，面板不能显示别的）。
 */
export function normalizeMinePageStyle(raw?: unknown): MinePageStyleKey {
  const s = String(raw ?? '').trim().toLowerCase()
  if (s === 'simple' || s === 'creator') return s
  return MINE_PAGE_STYLE_DEFAULT
}

/** 当前样式的来源：显式选择过 / 缺省回落 / 值不可识别 */
export type MinePageStyleSource = 'explicit' | 'default' | 'unknown'

export interface MinePageStyleSelection {
  /**
   * 面板要选中的卡片。
   * 🔴 `null` = 无法识别 → UI 显示「自定义」且**不选中任何卡片**
   *    （需求二：不要错误选中默认样式）。
   */
  key: MinePageStyleKey | null
  /** 端上实际按哪个版式渲染（unknown 时仍回落 classic，因为端上就是这么做的） */
  effective: MinePageStyleKey
  source: MinePageStyleSource
  /** 直接可用的状态文案 */
  label: string
}

/**
 * 判定当前配置用的是哪套页面样式。
 *
 * 三种结果（缺一不可）：
 *   · `template` 是三个合法值之一 → `explicit`，卡片正常高亮
 *   · `template` 缺失/空 → `default`：**线上确实按经典版式渲染**，
 *     但用户从没选过，所以文案要写「当前生效（未显式选择）」而不是「当前使用」，
 *     否则等于替用户宣称了一个他没做过的选择。
 *   · `template` 有值但不认识 → `unknown`：面板显示「自定义」，不选卡片。
 */
export function resolveMinePageStyleSelection(
  mine?: Pick<MinePageConfig, 'template'> | null,
): MinePageStyleSelection {
  const raw = mine?.template
  const s = String(raw ?? '').trim().toLowerCase()
  const effective = normalizeMinePageStyle(s)

  if (s === 'classic' || s === 'simple' || s === 'creator') {
    return { key: effective, effective, source: 'explicit', label: `当前使用：${getMinePageStyle(effective).name}` }
  }
  if (s === '') {
    // 端上缺省即 classic，所以「生效」是确定的，只是没被显式选择过
    return {
      key: null,
      effective,
      source: 'default',
      label: `当前生效：${getMinePageStyle(effective).name}（未显式选择样式）`,
    }
  }
  return {
    key: null,
    effective,
    source: 'unknown',
    label: `自定义（样式值「${s}」不可识别，端上按${getMinePageStyle(effective).name}渲染）`,
  }
}

/* ============================================================================
 * 四、切换样式：保留什么 / 冲突什么
 * ========================================================================== */

/** 切换页面样式时**必然保留**的内容（需求四列举，用于弹窗里说清「这些不会动」） */
export const MINE_STYLE_KEEP_FIELDS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'brand', label: '品牌信息（名称 / Logo / 品牌介绍，在品牌步骤维护）' },
  { key: 'copy', label: '文案（登录标题、副标题、按钮文字、会员卡名）' },
  { key: 'menuItems', label: '菜单名称与跳转目标' },
  { key: 'menuOrder', label: '菜单分组与排序' },
  { key: 'modules', label: '模块开关与排序（除该版式强制项）' },
  { key: 'visibleOn', label: '登录 / 会员可见性配置' },
  { key: 'theme', label: '当前视觉主题与配色来源' },
  { key: 'userProfile', label: '资料区细项（头像 / 昵称 / 等级 / 编辑资料）' },
]

/** 一条「不兼容项及其处理方式」 */
export interface MineStyleConflict {
  /** 稳定标识，UI key 用 */
  id: string
  /** 这条是什么 */
  label: string
  /** 会怎么处理（必须写清楚，不能只说「不兼容」） */
  resolution: string
  /** 处理后可恢复（切回原样式能回到用户原样） */
  reversible: boolean
}

/**
 * 计算「切到目标样式」会影响到的现有配置。
 *
 * 🔴 **不静默丢弃**：这里只**报告**，实际改动由 `applyMinePageStyle` 按
 * 同一份结果执行 —— 展示与执行同源，不会出现「弹窗说保留、实际覆盖了」。
 *
 * 判据只两种（都是端上真实结构决定的）：
 *  1. 目标样式的 `fixedModules` 里有、而用户当前关掉了 → 会被恢复显示
 *  2. 目标样式 `structure.stats === 'none'`（simple 现状）而用户开着数据条
 *     → 不渲染但配置保留
 */
export function collectMineStyleConflicts(
  mine: MinePageConfig | null | undefined,
  target: MinePageStyleKey,
): MineStyleConflict[] {
  const preset = getMinePageStyle(target)
  const modules = resolveMineModules(mine?.modules)
  const out: MineStyleConflict[] = []

  for (const [key, reason] of Object.entries(preset.fixedModules) as Array<[MineModuleKey, string]>) {
    if (modules[key] === false) {
      out.push({
        id: `fixed.${key}`,
        label: `「${MINE_MODULE_LABELS[key]}」当前已关闭`,
        resolution: `该版式必需，应用后将恢复显示（原因：${reason}）`,
        reversible: true,
      })
    }
  }

  // 🔴 真机现状：「数据条」在三种版式里落点不同 —— 独立条只给 classic，
  //    内嵌条只在 creator 的 hero 里，simple 分支没有任何数据条。
  //    切到 simple 等于「数据条不显示了」，必须提前讲清楚，
  //    而不是等用户切完发现少了一块再来问。
  if (preset.structure.stats === 'none' && modules.stats !== false) {
    out.push({
      id: 'stats.notRendered',
      label: '「收藏/笔记/关注/暖豆 统计」当前已开启',
      resolution: '该版式当前不渲染数据条；开关与配置会完整保留，切回其它版式后自动恢复',
      reversible: true,
    })
  }

  return out
}

export interface MineStyleApplyResult {
  /** 新的配置对象（不修改入参） */
  next: MinePageConfig
  conflicts: MineStyleConflict[]
  /** 本次被恢复显示的模块（用于结果提示，例如「已恢复 1 个必需模块」） */
  restoredModules: Array<{ key: MineModuleKey; label: string; reason: string }>
}

/**
 * 应用页面样式。
 *
 * 只做两件事：
 *   1. 写入 `template`
 *   2. 把该版式**必需**的模块置回显示（否则端上页面会塌陷）
 *
 * 其余一律不动 —— 菜单、文案、可见性、主题、资料区全部原样带过去。
 */
export function applyMinePageStyle(
  mine: MinePageConfig | null | undefined,
  target: MinePageStyleKey,
): MineStyleApplyResult {
  const base = (mine && typeof mine === 'object' ? mine : {}) as MinePageConfig
  const preset = getMinePageStyle(target)
  const conflicts = collectMineStyleConflicts(base, target)

  const modules = { ...resolveMineModules(base.modules) }
  const restoredModules: MineStyleApplyResult['restoredModules'] = []
  for (const [key, reason] of Object.entries(preset.fixedModules) as Array<[MineModuleKey, string]>) {
    if (modules[key] === false) {
      modules[key] = true
      restoredModules.push({ key, label: MINE_MODULE_LABELS[key], reason })
    }
  }

  return {
    next: { ...base, template: target, modules },
    conflicts,
    restoredModules,
  }
}

/**
 * 应用结果摘要（需求三要求「应用成功后给出具体结果」）。
 * 没有冲突时不啰嗦，只报实际发生的事。
 */
export function describeMineStyleApply(
  target: MinePageStyleKey,
  result: Pick<MineStyleApplyResult, 'restoredModules' | 'conflicts'>,
): string {
  const preset = getMinePageStyle(target)
  const parts: string[] = [`已切换到${preset.name}`]
  if (result.restoredModules.length) {
    parts.push(`恢复 ${result.restoredModules.length} 个该版式必需模块（${result.restoredModules.map((m) => m.label).join('、')}）`)
  }
  const soft = result.conflicts.filter((c) => !result.restoredModules.some((m) => c.id === `fixed.${m.key}`))
  if (soft.length) parts.push(`${soft.length} 项仅提示（配置已保留）`)
  parts.push('菜单、文案、可见性与主题均未改动')
  return parts.join(' · ')
}
