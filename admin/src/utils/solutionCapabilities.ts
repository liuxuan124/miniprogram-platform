/**
 * 业务方案 → 业务能力：命名映射、状态判定与差异摘要
 * ============================================================================
 *
 * 2026-10-07「第一步布局与交互重构」的落点。要解决的是**三类混淆**：
 *
 *  1. **方案里的 key 与后台「能力」的 key 不是一一对应**
 *     方案 `plugin_plan` 用 `shop`，后台能力用 `product`；方案里的 `favorite`
 *     根本不是后台的一个「能力」（收藏是内容能力下的一个动作）。
 *     直接原样当成能力写进 `plugins` 会造出一个系统不认识的开关。
 *
 *  2. **`identity_rules` / `pendingItems` 把内部字段名直接显示给用户**
 *     用户看到的是 `login_prompt`、`exclusive_feed` 这种标识符。
 *
 *  3. **推荐 / 当前 / 本次变化 是三个不同的事实**，只用一个 ✓/× 表达必然混淆
 *     —— 而这正是需求点名的第 4 条问题。
 *
 * ⚠️ 本文件不判断「能力是否真生效」，只做**命名与差异**。
 *    实际生效规则仍归端上与 `featureMeta`（单一真相源）。
 */

import { FEATURE_META } from '@/constants/featureMeta'
import { impactOf } from '@/constants/capabilityDeps'

/**
 * 能力分组（展示层）。
 *
 * 🔴 从 `appearance-hub.vue` 的局部常量搬到这里，是为了让**两处用同一份分组**：
 *    第①步的「调整业务能力」与旧的业务功能面板都按它分组。
 *    留两份迟早会出现"这里叫内容互动、那里叫内容"。
 * ⚠️ 仍然不放进 `featureMeta.ts` —— 那个文件是「解析 + 兜底默认值」的单一真相源，
 *    分组会随改版调整，塞进去会让"改文案"和"改分组"互相污染。
 */
export const CAPABILITY_GROUP: Record<string, string> = {
  content: '内容互动',
  comment: '内容互动',
  activity: '内容互动',
  planet: '内容互动',
  member: '商业转化',
  product: '商业转化',
  order: '商业转化',
  coupon: '商业转化',
  appointment: '工具服务',
  agent: '工具服务',
  search: '工具服务',
  share: '工具服务',
}

/** 分组展示顺序 */
export const CAPABILITY_GROUP_ORDER = ['内容互动', '商业转化', '工具服务', '其他'] as const

export function capabilityGroupOf(key: string): string {
  return CAPABILITY_GROUP[key] || '其他'
}

/* ============================================================================
 * 一、方案 key → 后台能力 key
 * ========================================================================== */

/**
 * 方案 `plugin_plan` 的 key → 后台「能力」key。
 *
 * 只有**语义确实相同、只是叫法不同**的才做映射；映射表要短，多一条就多一个错译机会。
 */
const PLAN_KEY_TO_CAPABILITY: Record<string, string> = {
  // 方案说的是「商城」（面向业务的叫法），后台能力 key 是 `product`
  shop: 'product',
}

/**
 * 方案里有、但**不是**后台「能力」的 key。
 *
 * 🔴 必须显式登记而不是靠"映射表里没有就跳过"：
 *    后者会让新增的方案 key 静默消失，出了问题没人知道为什么少了一项。
 */
export const PLAN_KEYS_NOT_CAPABILITY: Record<string, string> = {
  favorite: '收藏（是「内容」能力下的功能，不是独立能力）',
}

/** 把方案的 plugin_plan key 解析成后台能力 key；解析不出来返回 null */
export function resolveCapabilityKey(planKey: string): string | null {
  const k = String(planKey || '').trim()
  if (!k) return null
  if (PLAN_KEYS_NOT_CAPABILITY[k]) return null
  const mapped = PLAN_KEY_TO_CAPABILITY[k] || k
  // 必须真的是后台已登记的能力，否则不认（避免造出系统不认识的开关）
  return FEATURE_META.some((m) => m.key === mapped) ? mapped : null
}

/** 能力 key → 业务名称（优先后台登记的中文名，取不到再回落 key 本身） */
export function capabilityLabel(key: string): string {
  return FEATURE_META.find((m) => m.key === key)?.label || key
}

/* ============================================================================
 * 二、内部字段 → 业务名称（需求九）
 * ========================================================================== */

/**
 * `identity_rules` / `pendingItems` 里的内部字段 → 面向用户的业务名称。
 *
 * 🔴 每一项都**对照 V127 种子的实际语义**确认过，不是按字面猜的：
 *   · `exclusive_feed` 出现在 member 组里 → 会员专属内容（不是"独家订阅流"）
 *   · `paid_intro` 出现在 guest 组里 → 未登录时对**付费内容**的说明
 *   · `member_price` 与 `member_discount` 是两个不同展示 → 会员价 / 会员折扣
 */
const FIELD_LABELS: Record<string, string> = {
  // 游客可见
  login_prompt: '登录引导',
  member_intro: '会员介绍',
  paid_intro: '付费内容说明',
  // 已登录可见
  favorites: '我的收藏',
  history: '浏览历史',
  my_appointments: '我的预约',
  my_courses: '我的课程',
  my_orders: '我的订单',
  cart: '购物车',
  my_address: '收货地址',
  // 会员可见
  member_center: '会员中心',
  exclusive_feed: '会员专属内容',
  member_card: '会员卡',
  exclusive_course: '专属课程',
  member_discount: '会员折扣',
  member_price: '会员价',
  member_service: '会员服务',
}

/** 认不出来时的统一回退文案 —— **绝不直接把内部标识抛给用户** */
export const UNKNOWN_FIELD_LABEL = '未登记的配置项'

/**
 * 字段 → 业务名称。
 * 认不出来时返回统一回退文案；原始 key 只通过第二个返回值提供给调用方
 * （用于开发排查，不直接渲染）。
 */
export function fieldLabel(raw: string): { label: string; resolved: boolean; raw: string } {
  const k = String(raw || '').trim()
  const hit = FIELD_LABELS[k]
  return hit
    ? { label: hit, resolved: true, raw: k }
    : { label: UNKNOWN_FIELD_LABEL, resolved: false, raw: k }
}

/* ============================================================================
 * 三、能力状态与差异
 * ========================================================================== */

/**
 * 能力行状态 —— 需求要求**只用明确文字**，不得用 ✓/× 表达。
 *
 * 五个取值与需求列的五个词一一对应，判定优先级：本次变化 > 当前状态 > 方案推荐 > 保持不变。
 */
export type CapabilityStatus =
  | 'will-enable'   // 本次将开启
  | 'will-disable'  // 本次将关闭
  | 'keep-on'       // 当前已开启（本次不动）
  | 'recommend-on'  // 推荐开启（方案推荐，但当前是关的、用户也没勾）
  | 'keep-off'      // 保留当前设置（关）

export interface CapabilityRow {
  /** 后台能力 key（已解析，非方案原始 key） */
  key: string
  /** 业务名称 */
  label: string
  /** 所属业务分组（需求四：按项目已有业务分类展示） */
  group: string
  /** 方案是否推荐开启 */
  recommended: boolean
  /** 当前（已保存配置）是否开启 */
  currentOn: boolean
  /** 本次应用后是否开启 */
  nextOn: boolean
  status: CapabilityStatus
  /** 该能力的实际作用（来自 featureMeta，不另编文案） */
  effect: string
  /** 关闭它会影响哪些已配置的入口（来自 capabilityDeps；空 = 无登记影响） */
  impacts: string[]
}

/** 用户在「调整业务能力」里对某个能力的显式改动（key → 期望值） */
export type CapabilityOverrides = Record<string, boolean>

/**
 * 组装「业务能力」列表。
 *
 * 🔴 覆盖**全部已登记能力**，不只是方案推荐的那几个：
 *    需求四要求「支持用户增减能力」。只列推荐项会让用户没法补充方案没推荐的能力
 *    （例如「会员社区」方案没推荐商城，但用户想加）—— 那是上一轮就存在的能力缺口。
 *
 * @param plan          方案推荐（key → 是否推荐开启）。key 可能是 shop 这种别名
 * @param currentOn     当前已保存配置里开启的能力 key 集合
 * @param overrides     用户在本地的显式调整（**未应用**）
 * @param planLabels    方案自己给的中文名（后端 featureLabel），仅作兜底
 */
export function buildCapabilityRows(
  plan: Record<string, unknown> | null | undefined,
  currentOn: Set<string>,
  overrides: CapabilityOverrides = {},
  planLabels: Record<string, string> = {},
): { rows: CapabilityRow[]; ignoredPlanKeys: string[]; unresolvedPlanKeys: string[] } {
  /** 能力 key → 方案是否推荐 */
  const recommended = new Map<string, boolean>()
  const ignoredPlanKeys: string[] = []
  const unresolvedPlanKeys: string[] = []

  for (const [planKey, v] of Object.entries(plan || {})) {
    const capKey = resolveCapabilityKey(planKey)
    if (!capKey) {
      // 区分"已登记为非能力"与"完全不认识"：前者是设计如此，后者要暴露出来
      if (PLAN_KEYS_NOT_CAPABILITY[planKey]) ignoredPlanKeys.push(planKey)
      else unresolvedPlanKeys.push(planKey)
      continue
    }
    // 同一能力被多个方案 key 指向时取「或」（shop=true 与 product=false → 推荐）
    recommended.set(capKey, (recommended.get(capKey) || false) || v === true)
  }

  // 全集 = 已登记能力 ∪ 方案提到的 ∪ 当前开着的（后两者理论上都在前者内，兜一手）
  const allKeys = new Set<string>([
    ...FEATURE_META.map((m) => m.key),
    ...recommended.keys(),
    ...currentOn,
  ])

  const rows: CapabilityRow[] = []
  for (const key of allKeys) {
    const isOn = currentOn.has(key)
    const overridden = Object.prototype.hasOwnProperty.call(overrides, key)
    const nextOn = overridden ? overrides[key] === true : isOn
    const base = {
      key,
      label: capabilityLabel(key) || planLabels[key] || key,
      group: capabilityGroupOf(key),
      recommended: recommended.get(key) === true,
      currentOn: isOn,
      nextOn,
      effect: FEATURE_META.find((m) => m.key === key)?.effect || '',
      impacts: impactsOf(key),
    }
    rows.push({ ...base, status: statusOf(base) })
  }

  // 排序：先按分组顺序，再按「推荐 → 已开启」，最后按名称稳定排序
  const groupRank = (g: string) => {
    const i = CAPABILITY_GROUP_ORDER.indexOf(g as never)
    return i < 0 ? CAPABILITY_GROUP_ORDER.length : i
  }
  rows.sort((a, b) => groupRank(a.group) - groupRank(b.group)
    || Number(b.recommended) - Number(a.recommended)
    || Number(b.currentOn) - Number(a.currentOn)
    || a.label.localeCompare(b.label, 'zh-Hans-CN'))

  return { rows, ignoredPlanKeys, unresolvedPlanKeys }
}

/** 按分组聚合（模板直接遍历，不要在模板里再写一遍分组逻辑） */
export function groupCapabilityRows(rows: CapabilityRow[]): Array<{ name: string; items: CapabilityRow[] }> {
  const map = new Map<string, CapabilityRow[]>()
  for (const r of rows) {
    if (!map.has(r.group)) map.set(r.group, [])
    map.get(r.group)!.push(r)
  }
  return CAPABILITY_GROUP_ORDER
    .filter((g) => map.has(g))
    .map((g) => ({ name: g, items: map.get(g)! }))
}

function statusOf(r: Omit<CapabilityRow, 'status'>): CapabilityStatus {
  if (r.currentOn !== r.nextOn) return r.nextOn ? 'will-enable' : 'will-disable'
  if (r.currentOn) return 'keep-on'
  if (r.recommended) return 'recommend-on'
  return 'keep-off'
}

/** 状态文案（唯一出处；模板里不要另写判断） */
export const CAPABILITY_STATUS_TEXT: Record<CapabilityStatus, string> = {
  'will-enable': '本次将开启',
  'will-disable': '本次将关闭',
  'keep-on': '当前已开启',
  'recommend-on': '推荐开启',
  'keep-off': '保留当前设置',
}

/** 关闭该能力会影响到什么（来自 capabilityDeps 的登记；没有登记就返回空） */
function impactsOf(capKey: string): string[] {
  const imp = impactOf(capKey)
  const out: string[] = []
  if (imp.modules.length) out.push(`${imp.modules.length} 个我的页模块`)
  if (imp.menuMatchers.length) out.push(`${imp.menuMatchers.length} 个我的页菜单`)
  if (imp.navMatchers.length) out.push(`${imp.navMatchers.length} 个底部导航入口`)
  return out
}

/* ============================================================================
 * 四、变化摘要（需求七：主操作旁边给出真实变化）
 * ========================================================================== */

export interface CapabilitySummary {
  enable: CapabilityRow[]
  disable: CapabilityRow[]
  keepOn: CapabilityRow[]
  /** 无任何变化 */
  unchanged: boolean
  /** 一句话摘要；无变化时明确写「业务能力保持不变」 */
  text: string
}

export function summarizeCapabilityChange(rows: CapabilityRow[]): CapabilitySummary {
  const enable = rows.filter((r) => r.status === 'will-enable')
  const disable = rows.filter((r) => r.status === 'will-disable')
  const keepOn = rows.filter((r) => r.status === 'keep-on')
  const unchanged = !enable.length && !disable.length

  const parts: string[] = []
  if (enable.length) parts.push(`将开启 ${enable.length} 项（${enable.map((r) => r.label).join('、')}）`)
  if (disable.length) parts.push(`将关闭 ${disable.length} 项（${disable.map((r) => r.label).join('、')}）`)
  if (keepOn.length) parts.push(`保留 ${keepOn.length} 项已开启`)

  return {
    enable,
    disable,
    keepOn,
    unchanged,
    text: unchanged
      ? (keepOn.length ? `业务能力保持不变（继续保留 ${keepOn.length} 项已开启能力）` : '业务能力保持不变')
      : parts.join(' · '),
  }
}

/** 关闭操作会影响到的现有入口（只在真要关闭时列出） */
export function disableImpactText(sum: CapabilitySummary): string {
  const hit = sum.disable.filter((r) => r.impacts.length)
  if (!hit.length) return ''
  return hit.map((r) => `${r.label}：影响 ${r.impacts.join('、')}`).join('；')
}
