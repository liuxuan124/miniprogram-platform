/**
 * 悬浮按钮 —— **单一真相源**（Schema / 预设 / 图标解析 / 动作摘要 / 兼容归一）
 * ============================================================================
 *
 * ## 为什么要抽这一层
 *
 * 重构前的问题（实测）：
 * ① 面板、渲染器、端上**各写一份图标解析**：
 *    - 面板选中态只看 `props.icon`（`iconPresets` 里匹配 key，否则兜底 'service'）；
 *    - 渲染器 `displayEmoji` **优先读 `icon_emoji`**（`miniapp` 同）；
 *    于是配置里 `{icon_emoji:'✍️'}`（没有 `icon`）时 → **面板显示「客服」选中、画布显示写作图标**。
 * ② 外观/位置/动作全塞在内容页签：`stylePanelMap` **没有登记 FloatButton**
 *    → 样式页签对它完全空白，运营只能在内容页签里滚。
 * ③ 没有"用途"概念：图标/文案/动作三处要手配，且切换时会互相覆盖。
 *
 * ## 契约
 *
 * - **图标只有一份解析**：`resolveFloatIcon()` —— 面板预览、画布、端上（镜像）都用它。
 * - **"未设置"用空串/null 表达**（⛔ 不用魔法值），归一化只做白名单重建 + 旧字段搬迁。
 * - **旧字段一律保留可读**：`icon` / `icon_emoji` / `icon_image` / `draggable` / `edge_hide`
 *   继续被识别，老配置打开面板 **不会被改写**。
 */
import { NAV_FLAT_ICONS, findNavFlatIcon, navIconDisplaySrc } from '../navIconSet'

/* ────────────────────────── 类型 ────────────────────────── */

export type FloatActionType = 'link' | 'service' | 'top' | 'phone' | 'none'
export type FloatShape = 'circle' | 'pill'
export type FloatDock = 'right_bottom' | 'left_bottom' | 'right_middle' | 'left_middle'
export type FloatIconSource = 'builtin' | 'image'

export interface FloatButtonFields {
  /* 内容 */
  purpose: string
  name: string
  label: string
  aria_label: string
  icon_source: FloatIconSource
  icon_key: string
  icon_image: string
  action_type: FloatActionType
  link_url: string
  phone: string
  link_name: string
  /* 样式 */
  shape: FloatShape
  size: number
  opacity: number
  color: string
  icon_color: string
  text_color: string
  shadow: 'none' | 'soft' | 'strong'
  /* 交互 */
  dock: FloatDock
  offset_x: number
  offset_y: number
  avoid_nav: boolean
  draggable: boolean
  edge_hide: boolean
  edge_delay: number
  show_after_scroll: boolean
  scroll_threshold: number
  /* 旧字段（只读兼容，不再由面板写入） */
  icon?: string
  icon_emoji?: string
  position?: string
}

/* ────────────────────────── 用途预设 ────────────────────────── */

export interface FloatPurpose {
  key: string
  label: string
  desc: string
  /** 只写与用途相关的字段；**不含** icon_image / link_url（切换时保留用户已配的素材与目标） */
  patch: Partial<FloatButtonFields>
}

/**
 * 用途预设：选一个就带出合理的图标 + 文案 + 动作，用户仍可逐项改。
 * 🔴 刻意**不写** `icon_image` 与 `link_url` —— 那两项是用户资产（已上传的图、已选的目标页），
 *    切换用途时静默清掉是最招骂的一类 bug。
 */
export const FLOAT_BUTTON_PURPOSES: FloatPurpose[] = [
  {
    key: 'service',
    label: '联系客服',
    desc: '点击打开客服会话',
    patch: { icon_source: 'builtin', icon_key: 'phone', label: '在线客服', shape: 'pill', action_type: 'service' },
  },
  {
    key: 'contribute',
    label: '我要投稿',
    desc: '点击进入投稿页',
    patch: { icon_source: 'builtin', icon_key: 'pack', label: '我要投稿', shape: 'pill', action_type: 'link', link_url: '/pkg-content/contribute/contribute' },
  },
  {
    key: 'top',
    label: '回到顶部',
    desc: '滚动一屏后出现，点击回顶',
    patch: { icon_source: 'builtin', icon_key: 'rocket', label: '', shape: 'circle', action_type: 'top', show_after_scroll: true },
  },
  {
    key: 'phone',
    label: '拨打电话',
    desc: '点击拨打指定号码',
    patch: { icon_source: 'builtin', icon_key: 'phone', label: '', shape: 'circle', action_type: 'phone' },
  },
  {
    key: 'custom',
    label: '自定义',
    desc: '自己配动作与外观',
    patch: {},
  },
]

export function getFloatPurpose(key: string): FloatPurpose | undefined {
  return FLOAT_BUTTON_PURPOSES.find((p) => p.key === key)
}

/** 反推当前配置最接近哪个用途（仅用于面板高亮，不改任何值） */
export function resolveFloatPurpose(props: Partial<FloatButtonFields>): string {
  const saved = String(props.purpose || '').trim()
  if (saved && getFloatPurpose(saved)) return saved
  const a = normalizeActionType(props.action_type)
  if (a === 'service') return 'service'
  if (a === 'top') return 'top'
  if (a === 'phone') return 'phone'
  if (a === 'link' && String(props.link_url || '').includes('contribute')) return 'contribute'
  return 'custom'
}

/* ────────────────────────── 动作 ────────────────────────── */

export interface FloatActionDef {
  value: FloatActionType
  label: string
  desc: string
  /** 该动作**需要**的字段 —— 面板只显示这些，其余隐藏（不再展示"当前动作不需要"的字段） */
  fields: Array<'link_url' | 'phone'>
}

export const FLOAT_BUTTON_ACTIONS: FloatActionDef[] = [
  { value: 'link', label: '跳转页面', desc: '打开小程序内的某个页面', fields: ['link_url'] },
  { value: 'service', label: '打开客服', desc: '进入客服会话（无需配置）', fields: [] },
  { value: 'top', label: '回到顶部', desc: '把页面滚回顶部', fields: [] },
  { value: 'phone', label: '拨打电话', desc: '调起系统拨号', fields: ['phone'] },
  { value: 'none', label: '不做动作', desc: '只展示，不响应点击', fields: [] },
]

/** 旧值 → 新值（`ai` 就是"打开客服"） */
export function normalizeActionType(raw?: unknown): FloatActionType {
  const s = String(raw ?? '').trim().toLowerCase()
  if (s === 'ai' || s === 'service' || s === 'chat') return 'service'
  if (s === 'top' || s === 'scroll_top') return 'top'
  if (s === 'phone' || s === 'tel') return 'phone'
  if (s === 'none') return 'none'
  if (s === 'url' || s === 'webview') return 'link'
  return 'link'
}

/** 动作结果摘要（面板显示「点击后：打开投稿页」） */
export function describeFloatAction(props: Partial<FloatButtonFields>): string {
  const t = normalizeActionType(props.action_type)
  if (t === 'service') return '打开客服会话'
  if (t === 'top') return '回到页面顶部'
  if (t === 'none') return '不响应点击'
  if (t === 'phone') {
    const p = String(props.phone || '').trim()
    return p ? `拨打 ${p}` : '拨打电话（未填号码）'
  }
  const name = String(props.link_name || '').trim()
  if (name) return `打开「${name}」`
  const url = String(props.link_url || '').trim()
  return url ? `打开 ${url}` : '跳转页面（未选目标页）'
}

/** 就地校验：返回需要提示的问题（空数组 = 没问题） */
export function validateFloatAction(props: Partial<FloatButtonFields>): string[] {
  const out: string[] = []
  const t = normalizeActionType(props.action_type)
  if (t === 'link') {
    const url = String(props.link_url || '').trim()
    if (!url) out.push('还没选目标页面 —— 点击后将不会有反应')
    else if (!url.startsWith('/')) out.push('页面路径应以 / 开头（如 /pages/index/index）')
  }
  if (t === 'phone') {
    const p = String(props.phone || '').trim()
    if (!p) out.push('还没填电话号码')
    else if (!/^[\d+\-\s()]{5,20}$/.test(p)) out.push('电话号码格式看起来不对（只支持数字与 + - 空格括号）')
  }
  return out
}

/* ────────────────────────── 图标（唯一解析） ────────────────────────── */

export interface ResolvedFloatIcon {
  source: FloatIconSource
  /** 内置图标的键（`NAV_FLAT_ICONS` 里的 id） */
  key: string
  /** 可直接用于 <img src> 的地址（内置图标或自定义图片） */
  src: string
  /** 只有 emoji 可用（老配置 `icon_emoji`）时的兜底字符 */
  emoji: string
}

/**
 * 🔴 **图标解析唯一口径** —— 面板、画布、端上（镜像）都必须走这里。
 *
 * 优先级（明确、不再"看谁非空"）：
 *   1. `icon_source === 'image'` 且 `icon_image` 有值 → 自定义图片
 *   2. `icon_source === 'builtin'`（缺省）→ `icon_key` 查内置图标库
 *   3. 老配置兼容：`icon_image` 有值 → 图片；`icon_emoji` 有值 → emoji；`icon` 是 emoji → emoji
 *   4. 都没有 → 客服图标（与旧默认一致）
 */
export function resolveFloatIcon(props: Partial<FloatButtonFields>): ResolvedFloatIcon {
  const source: FloatIconSource = props.icon_source === 'image' ? 'image' : 'builtin'

  if (source === 'image') {
    const url = String(props.icon_image || '').trim()
    return { source: 'image', key: '', src: url, emoji: '' }
  }

  const key = String(props.icon_key || '').trim()
  const hit = key ? findNavFlatIcon(key) : undefined
  if (hit) return { source: 'builtin', key, src: navIconDisplaySrc(key), emoji: '' }

  // 老配置兼容：icon_image / icon_emoji / icon(emoji or 路径)
  const legacyImg = String(props.icon_image || '').trim()
  if (legacyImg) return { source: 'image', key: '', src: legacyImg, emoji: '' }
  const legacyEmoji = String(props.icon_emoji || '').trim()
  if (legacyEmoji) return { source: 'builtin', key: '', src: '', emoji: legacyEmoji }
  const legacyIcon = String(props.icon || '').trim()
  if (legacyIcon && !/^[a-z_]+$/i.test(legacyIcon)) {
    return { source: 'builtin', key: '', src: '', emoji: legacyIcon }
  }
  return { source: 'builtin', key: '', src: '', emoji: '💬' }
}

/** 面板里的「内置图标」候选（= 项目统一图标库，不另造一套） */
export const FLOAT_BUILTIN_ICONS = NAV_FLAT_ICONS

/* ────────────────────────── 归一化 ────────────────────────── */

const SHAPES: FloatShape[] = ['circle', 'pill']
const DOCKS: FloatDock[] = ['right_bottom', 'left_bottom', 'right_middle', 'left_middle']
const SHADOWS: Array<FloatButtonFields['shadow']> = ['none', 'soft', 'strong']

function num(v: unknown, fallback: number, min: number, max: number): number {
  if (v === undefined || v === null || v === '') return fallback
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function bool(v: unknown, fallback: boolean): boolean {
  if (v === true || v === 'true') return true
  if (v === false || v === 'false') return false
  return fallback
}

/** 旧 `position` → 新 `dock` */
function normalizeDock(raw?: unknown, legacy?: unknown): FloatDock {
  const s = String(raw ?? legacy ?? '').trim().replace(/-/g, '_')
  if (s === 'bottom_left' || s === 'left_bottom') return 'left_bottom'
  if (s === 'right_middle' || s === 'right_center') return 'right_middle'
  if (s === 'left_middle' || s === 'left_center') return 'left_middle'
  return 'right_bottom'
}

/**
 * 白名单重建 + **旧字段搬迁**。
 * 🔴 迁移原则：**只补缺，不覆盖** —— 老配置里已有值的字段原样保留，
 *    所以「打开面板」不会改写任何既有配置（用户要求：不因打开面板就覆盖原值）。
 */
export function normalizeFloatButtonProps(raw?: Record<string, unknown> | null): FloatButtonFields {
  const p = (raw || {}) as Record<string, unknown>
  const hasNew = (k: string) => p[k] !== undefined && p[k] !== null && p[k] !== ''

  // 老配置没有 shape/icon_source 等新字段 → 由旧字段推断出"等价的默认"，不制造行为变化
  const legacyIconImage = String(p.icon_image ?? '').trim()
  const shape: FloatShape = hasNew('shape')
    ? (SHAPES.includes(p.shape as FloatShape) ? (p.shape as FloatShape) : 'circle')
    : (String(p.label ?? '').trim() ? 'pill' : 'circle')

  const iconSource: FloatIconSource = hasNew('icon_source')
    ? (p.icon_source === 'image' ? 'image' : 'builtin')
    : (legacyIconImage ? 'image' : 'builtin')

  return {
    purpose: String(p.purpose ?? ''),
    name: String(p.name ?? p.title ?? '悬浮按钮'),
    label: String(p.label ?? ''),
    aria_label: String(p.aria_label ?? p.label ?? p.title ?? ''),
    icon_source: iconSource,
    icon_key: String(p.icon_key ?? ''),
    icon_image: legacyIconImage,
    action_type: normalizeActionType(p.action_type),
    link_url: String(p.link_url ?? ''),
    phone: String(p.phone ?? ''),
    link_name: String(p.link_name ?? ''),
    shape,
    size: num(p.size, 52, 40, 72),
    opacity: num(p.opacity, 100, 40, 100),
    color: String(p.color ?? p.button_color ?? '#002FA7'),
    // 🔴 留空 = 保持图标原色（内置彩色 PNG 不该被默认反白）
    icon_color: String(p.icon_color ?? ''),
    text_color: String(p.text_color ?? '#FFFFFF'),
    shadow: SHADOWS.includes(p.shadow as FloatButtonFields['shadow'])
      ? (p.shadow as FloatButtonFields['shadow'])
      : (hasNew('shadow') ? 'soft' : 'soft'),
    dock: normalizeDock(p.dock, p.position),
    offset_x: num(p.offset_x, 16, 0, 80),
    offset_y: num(p.offset_y, 100, 0, 400),
    avoid_nav: bool(p.avoid_nav, true),
    // 🔴 拖动 / 收边：**缺省沿用旧行为（开）** —— 老配置里根本没有这两个字段时不能突变；
    //    新建组件由 componentRegistry 显式写入 false（= 固定停靠）。
    draggable: p.allow_drag === true ? true : (p.draggable === undefined ? true : p.draggable === true),
    edge_hide: p.edge_hide === undefined ? true : p.edge_hide === true,
    edge_delay: num(p.edge_delay, 3000, 800, 10000),
    show_after_scroll: bool(p.show_after_scroll, false),
    scroll_threshold: num(p.scroll_threshold, 400, 100, 3000),
    // 旧字段原样带上，供端上/旧渲染路径继续读
    ...(p.icon !== undefined ? { icon: String(p.icon) } : {}),
    ...(p.icon_emoji !== undefined ? { icon_emoji: String(p.icon_emoji) } : {}),
    ...(p.position !== undefined ? { position: String(p.position) } : {}),
  }
}

/** 应用用途预设：**只写该用途声明的字段**，保留素材（icon_image）与目标（link_url） —— 除非预设自身要改它 */
export function applyFloatPurpose(
  props: Record<string, unknown>,
  purposeKey: string,
): Record<string, unknown> {
  const preset = getFloatPurpose(purposeKey)
  const patch: Record<string, unknown> = { purpose: purposeKey }
  if (preset) Object.assign(patch, preset.patch)
  // 切换用途时清掉"上一次用途留下的动作残留"，避免 phantom 字段
  const nextAction = normalizeActionType(patch.action_type ?? props.action_type)
  if (nextAction !== 'phone') patch.phone = ''
  if (nextAction !== 'link' && 'link_url' in patch) patch.link_name = ''
  return patch
}
