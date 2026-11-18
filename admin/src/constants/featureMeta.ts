/**
 * 小程序功能开关的中文元数据（单一真相源）
 *
 * ============================ 为什么需要这个文件 ============================
 * 2026-10-06 线上问题：系统配置页 12 个功能名称全部显示 "[object Object]"。
 *
 * 根因：`plugins` 配置项的真实结构是**对象数组** `[{ key, enabled }]`
 * （端上 miniapp/services/system.js:617 就是这么读的：
 *    `const hit = list.find((p) => p && p.key === key)`）。
 * 而当时的代码按字符串数组解析，写的是 `label: String(k)`，
 * 对一个对象做 String() 必然得到 "[object Object]"——12 个全中。
 *
 * 修法不是把 String() 换掉就完事：光有 key 也没法显示中文名。
 * 所以把「key → 中文名 / 说明 / 默认态」集中在这里，
 * 页面只负责渲染。以后加功能开关只改这一处。
 *
 * 默认态（enabled）与 stores/feature-modules.ts 的 DEFAULT_MODULES 保持一致，
 * 那边是路由与菜单显隐的判定源，两处不一致会出现
 * 「菜单里没有入口但开关显示已启用」这类矛盾。
 */

export type FeatureMeta = {
  key: string
  label: string
  desc: string
  /** 未在 plugins 配置里出现时的默认态。与 feature-modules.ts 对齐 */
  defaultEnabled: boolean
  /**
   * 该开关**真正控制的能力**（不是入口）。
   *
   * 🔴 2026-10-07 文案修正：原来写成「开启后底部导航出现会员入口」——
   *    把「能力是否可用」和「是否自动加导航入口」混为一谈。
   *    实际开关**不会**自动增删导航入口（导航由第④步「配导航」自己选）。
   *    这种文案会让用户以为"开了会员就自动有入口"，
   *    开了发现导航没变，又去别处找原因。
   */
  effect: string
  /**
   * 该功能对应的入口**在哪里配**（讲清归属，避免用户在这里找入口）。
   * 这是文案层的分工说明，不参与任何逻辑判断。
   */
  entryHint?: string
}

export const FEATURE_META: FeatureMeta[] = [
  {
    key: 'content',
    label: '内容',
    desc: '长文、笔记等内容的投稿与展示',
    defaultEnabled: true,
    effect: '关闭后内容类页面与内容组件不可用',
    entryHint: '首页/内容入口在「配导航」里选，本开关不自动增删',
  },
  {
    key: 'comment',
    label: '评论',
    desc: '内容与动态下的评论互动',
    defaultEnabled: true,
    effect: '关闭后内容与动态下不再显示评论区',
  },
  {
    key: 'activity',
    label: '活动',
    desc: '活动与专题页的展示入口',
    defaultEnabled: true,
    effect: '关闭后活动与专题页不可用',
    entryHint: '活动入口在「配导航」或首页组件里放',
  },
  {
    key: 'appointment',
    label: '预约',
    desc: '可预约时段与预约记录',
    defaultEnabled: true,
    effect: '关闭后预约能力不可用',
    entryHint: '预约入口在「配导航」里选',
  },
  {
    key: 'agent',
    label: 'AI 助手',
    desc: '小程序内的智能问答能力',
    defaultEnabled: true,
    effect: '关闭后智能问答能力不可用',
    entryHint: 'AI 入口在「配导航」里选',
  },
  {
    key: 'member',
    label: '会员',
    desc: '会员中心与会员权益',
    defaultEnabled: false,
    effect: '开启后会员中心与会员权益可用',
    entryHint: '会员入口需自行加到「配导航」；本开关不会自动加',
  },
  {
    key: 'planet',
    label: '星球',
    desc: '知识星球社区（圈子/帖子）',
    defaultEnabled: false,
    effect: '开启后星球社区（圈子/帖子）可用',
    entryHint: '星球入口需自行加到「配导航」；本开关不会自动加',
  },
  {
    key: 'product',
    label: '商品',
    desc: '商品与知识商城的交易能力',
    defaultEnabled: false,
    effect: '开启后商品与知识商城交易能力可用',
    entryHint: '商城入口需自行加到「配导航」；本开关不会自动加',
  },
  {
    key: 'order',
    label: '订单',
    desc: '下单与订单管理',
    defaultEnabled: false,
    effect: '开启后下单与订单管理可用',
    entryHint: '订单入口在「我的页」的快捷入口里配，或加到「配导航」',
  },
  {
    key: 'coupon',
    label: '卡券',
    desc: '优惠券领取与核销',
    defaultEnabled: false,
    effect: '开启后卡券领取与核销可用',
    entryHint: '卡券入口在「我的页」的功能菜单里配',
  },
  {
    key: 'form',
    label: '表单',
    desc: '自定义表单收集',
    defaultEnabled: false,
    effect: '开启后支持表单类组件',
  },
  {
    key: 'qa',
    label: '问答',
    desc: '提问与回答',
    defaultEnabled: false,
    effect: '开启后支持问答类组件',
  },
]

const META_MAP = new Map(FEATURE_META.map((m) => [m.key, m]))

export function featureMeta(key: string): FeatureMeta | null {
  return META_MAP.get(String(key)) || null
}

/** 未知 key 的兜底：至少显示真实 key，不能显示 [object Object] */
export function featureLabel(key: string): string {
  return META_MAP.get(String(key))?.label || String(key || '未命名')
}

export type ParsedFeature = {
  key: string
  label: string
  desc: string
  effect: string
  /**
   * 该功能对应入口**在哪里配**。
   * 与 effect 分开：effect 讲"能力"，entryHint 讲"入口归属"。
   */
  entryHint?: string
  on: boolean
  /** true = 配置里显式出现过；false = 用的默认态 */
  explicit: boolean
}

/**
 * 解析 plugins 配置 → 带中文名的开关列表。
 *
 * 兼容三种历史形态（都真实存在过，不能只认一种）：
 *  1. [{ key, enabled }]                  ← 当前与端上一致
 *  2. { key: true, ... }                   ← map 形态
 *  3. ['content', 'member']               ← 早期纯字符串数组（视为全部启用）
 * 认不出来时返回 null，让页面显示「读不到」，**不返回空数组冒充成功**。
 */
export function parseFeatureFlags(raw: unknown): ParsedFeature[] | null {
  // 形态 1/3：数组（纯字符串 或 [{key,enabled}] / [{key,on}]）
  if (Array.isArray(raw)) {
    /*
     * 🔴 2026-10-07 修复：原来这里**只取 key、硬编码 `on: true`**，
     *    完全忽略条目上的显式状态。
     *
     * 生产实测的后果（`mp_system_config.plugins` 真实值）：
     *   `[{"key":"product","enabled":true},{"key":"member","enabled":false},…]`
     *   → `member` / `form` 明明已关闭，后台却显示为**已开启**；
     *   → 用户在工作台关掉某个能力后重新进入，开关又变回开启
     *     （写回的是 `{key,on:false}`，读的时候又被无条件当成 true）——
     *     等于**能力开关整体失效**，用户改不动。
     *
     * 现在两种字段名都认：`on`（工作台/本文件写回时用的）与 `enabled`
     * （历史与端上用的）。两者都缺省时才按 true 处理
     * —— 保持"纯字符串数组 = 全部开启"的老语义不变。
     */
    const items = raw
      .map((k) => (typeof k === 'string' ? { key: k } : (k as Record<string, unknown> | null)))
      .filter((o): o is Record<string, unknown> => !!o && typeof o.key === 'string' && !!o.key)
    if (!items.length) return null
    return items.map((o) => {
      const k = String(o.key)
      const meta = featureMeta(k)
      const rawState = o.on !== undefined ? o.on : o.enabled
      return {
        key: k,
        label: meta?.label || k,
        desc: meta?.desc || '未登记的功能开关',
        effect: meta?.effect || '（缺少元数据，实际影响未知）',
        entryHint: meta?.entryHint,
        on: rawState === undefined ? true : rawState !== false,
        explicit: rawState !== undefined,
      }
    })
  }

  // 形态 2：map
  if (raw && typeof raw === 'object') {
    const entries = Object.entries(raw as Record<string, unknown>)
    if (!entries.length) return null
    return entries.map(([k, v]) => {
      const meta = featureMeta(k)
      const on = v === true || (typeof v === 'object' && v !== null && (v as any).enabled === true)
      return {
        key: k,
        label: meta?.label || k,
        desc: meta?.desc || '未登记的功能开关',
        effect: meta?.effect || '（缺少元数据，实际影响未知）',
        entryHint: meta?.entryHint,
        on,
        explicit: true,
      }
    })
  }

  return null
}
