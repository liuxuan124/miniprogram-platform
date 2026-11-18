/**
 * ============================================================================
 * 预览上下文：身份 + 数据状态
 * ============================================================================
 *
 * ## 为什么要有这个
 *
 * 「游客看到什么 / 会员看到什么 / 没数据时长什么样」是发布前必须确认的三件事，
 * 但改造前预览页**一个都不能切** —— 只能看"管理员登录态下、真实数据"这一种情况。
 * 于是最常见的线上事故是：付费墙配好了，游客进去看到的是"已解锁"；
 * 或者列表页上线后才发现空数据态根本没配。
 *
 * ## 🔴 本文件存在的根本理由：身份枚举在仓里有两套，且不兼容
 *
 * 实测（2026-10-07 grep 全仓）：
 *   · `dsl-paywall.ts`      PaywallPreviewIdentity = 'guest' | 'logged_unpaid' | 'unlocked'
 *   · `PlanetHeroRenderer`  内部硬编码              = 'guest' | 'member'
 *
 * 两套都直接读 `component.props.preview_identity`，而这两个渲染器
 * 对同一个值 `'unlocked'` / `'member'` 的解释完全不同：
 *   · 付费墙认 `unlocked`（= 已解锁，隐藏付费墙）
 *   · 星球头部认 `member`（= 已开通，显示"续费"按钮）
 *
 * 于是如果 UI 上直接给一个 `preview_identity` 下拉，
 * 选「会员」时**星球头部会亮、付费墙不会消失** —— 用户以为功能坏了。
 *
 * ## 结论：全局身份是一层「语义」，不是某一个组件的枚举
 *
 * 本文件定义 `PreviewIdentity`（用户视角的三档），
 * 再由 `toPaywallIdentity` / `toPlanetIdentity` **显式映射**到各组件的枚举。
 * 映射表是**唯一真相源**：加新渲染器时在这里加一行，
 * 而不是让每个渲染器各自猜 `'unlocked'` 是什么意思。
 *
 * @author 2026-10-07
 */

/* ============================================================================
 * 身份
 * ========================================================================== */

/**
 * 全局预览身份（用户视角）。
 *
 * 🔴 刻意**不叫** guest/member：那两个词已经在两处被用成不同含义，
 * 再复用只会加深混乱。这里用业务语义命名。
 */
export type PreviewIdentity = 'visitor' | 'signed_in' | 'paid_member'

/** UI 展示口径。label 是给人看的，desc 解释"你会看到什么差别" */
export const PREVIEW_IDENTITIES: Array<{
  key: PreviewIdentity
  label: string
  desc: string
}> = [
  {
    key: 'visitor',
    label: '游客',
    desc: '未登录。付费墙应展示、星球显示加入按钮、我的页显示登录引导',
  },
  {
    key: 'signed_in',
    label: '已登录',
    desc: '已登录未开通会员。内容解锁入口可见、星球仍显示加入',
  },
  {
    key: 'paid_member',
    label: '已开通会员',
    desc: '已付费。付费墙应隐藏或降级为横幅、星球显示续费与到期提醒',
  },
]

export const DEFAULT_PREVIEW_IDENTITY: PreviewIdentity = 'visitor'

/**
 * 身份 → 付费墙枚举。
 *
 * ⚠️ `paid_member` 映射到 `'unlocked'` 而不是 `'member'`：
 * 付费墙的语义是「这篇能不能看」，不是「这人是不是会员」。
 * 一个会员也可能没买这一篇（unlocked_behavior='banner' 就是这个场景）。
 * 写成 `'member'` 会让类型检查直接失败 —— 这正是我们要的：
 * 用错词应该在编译期炸，而不是页面上"看起来对但会员看不到付费墙"。
 */
export function toPaywallIdentity(identity: PreviewIdentity): 'guest' | 'logged_unpaid' | 'unlocked' {
  switch (identity) {
    case 'visitor':
      return 'guest'
    case 'signed_in':
      return 'logged_unpaid'
    case 'paid_member':
      return 'unlocked'
    default:
      return 'guest'
  }
}

/** 身份 → 星球头部枚举。它只有 guest/member 两档，没有中间态 */
export function toPlanetIdentity(identity: PreviewIdentity): 'guest' | 'member' {
  return identity === 'paid_member' ? 'member' : 'guest'
}

/**
 * 反解：从组件里存的 `preview_identity` 猜回全局身份。
 *
 * 用途：打开页面时如果**组件自己已经设了** preview_identity，
 * 全局切换器要能反映出来，而不是永远显示「游客」——
 * 否则会出现"切到已登录，付费墙还是按游客渲染"的割裂感。
 *
 * ⚠️ 两套枚举有歧义（'member' 一定是 paid_member；'unlocked' 也一定是 paid_member；
 *    'logged_unpaid' 一定是 signed_in），但 'guest' 两套共用 → 只能回 visitor。
 *    所以反解**不可逆**，这是有意的：宁可回到游客，也不能猜错身份。
 */
export function fromComponentIdentity(raw: unknown): PreviewIdentity {
  if (raw === 'unlocked' || raw === 'member') return 'paid_member'
  if (raw === 'logged_unpaid') return 'signed_in'
  return 'visitor'
}

/* ============================================================================
 * 数据状态
 * ========================================================================== */

/**
 * 数据状态。
 *
 * 🔴 为什么必须有 empty：
 *   真实的预览永远有数据（你自己刚建了几条），所以"零条时长什么样"
 *   是**唯一一种上线后才第一次看到**的界面 ——
 *   而它恰恰是用户第一次打开小程序最可能遇到的（冷启动、新号、空分类）。
 *   需求原文：「提供空状态与异常状态的预览」。
 */
export type PreviewDataState = 'normal' | 'empty' | 'loading'

export const PREVIEW_DATA_STATES: Array<{
  key: PreviewDataState
  label: string
  desc: string
}> = [
  { key: 'normal', label: '正常', desc: '按真实接口数据渲染' },
  { key: 'empty', label: '空数据', desc: '所有列表清零，检查空状态与文案' },
  { key: 'loading', label: '加载中', desc: '骨架屏，检查是否有加载反馈' },
]

export const DEFAULT_PREVIEW_DATA_STATE: PreviewDataState = 'normal'

/* ============================================================================
 * 校验 / 归一化
 * ========================================================================== */

function isIdentity(v: unknown): v is PreviewIdentity {
  return v === 'visitor' || v === 'signed_in' || v === 'paid_member'
}

function isDataState(v: unknown): v is PreviewDataState {
  return v === 'normal' || v === 'empty' || v === 'loading'
}

/**
 * 从 URL query 读上下文。
 *
 * 🔴 **任何非法值都回落到默认值，绝不抛错、绝不透传**。
 * 原因：这些值来自 URL，用户可以手改；一个手改出来的 `?identity=admin`
 * 如果被原样塞进 props，渲染器会走 else 分支静默按游客渲染，
 * 用户看到"我明明选了会员怎么没变"却查不出原因。
 */
export function readPreviewContext(query: Record<string, unknown>): {
  identity: PreviewIdentity
  dataState: PreviewDataState
} {
  const rawId = query.identity
  const rawState = query.dataState
  return {
    identity: isIdentity(rawId) ? rawId : DEFAULT_PREVIEW_IDENTITY,
    dataState: isDataState(rawState) ? rawState : DEFAULT_PREVIEW_DATA_STATE,
  }
}

/**
 * 🔴 **本文件刻意不提供** `applyPreviewIdentity(props, identity)` 这类工具。
 *
 * 写测试时试过，发现它必然是错的：一个 props 对象**无法知道自己属于哪套枚举**。
 * 付费墙要 `'unlocked'`、星球要 `'member'`，而函数签名里只有 props，
 * 只能瞎猜或让调用方在外面先转换一遍 —— 那等于把映射规则复制成两份。
 *
 * 真正做这件事的地方是 `miniapp-full-preview.vue` 的 `withPreviewIdentity()`，
 * 它有一张 `IDENTITY_AWARE_COMPONENTS: Map<组件类型, 枚举口径>` 表，
 * 按组件类型决定写哪个词。**那张表是唯一真相源**，别在这里另起一份。
 */

/** 展示用：全局身份 → 两个组件枚举，用于在切换器下方显示"实际会写成什么" */
export function describeMapping(identity: PreviewIdentity): {
  paywall: string
  planet: string
} {
  return {
    paywall: toPaywallIdentity(identity),
    planet: toPlanetIdentity(identity),
  }
}
