/**
 * wechat-channel 视频号组件
 * ============================================================================
 * 插入自家视频号内容（同主体通道）：三模式
 *   embed   —— 内嵌播放（channel-video 组件，基础库 2.25.1+，feed-id + finder-user-name）
 *   jump    —— 跳转观看（wx.openChannelsActivity，2.19.2+，无主体限制）
 *   profile —— 视频号主页入口卡（wx.openChannelsUserProfile，2.21.2+）
 *
 * 🔴 官方约束（2026-11 核实）：
 *   - 微信未开放「拉取视频号内容列表」API —— feedId 必须由运营从
 *     视频号助手（动态管理）人工复制；本组件不做任何"自动同步"的假象。
 *   - 同主体视频号可用 feed-id 且允许 autoplay；非同主体需 feed-token
 *     （P0 不支持，走 P2 通道）。
 *   - channel-video 不支持纯图片类视频号内容。
 *   - 开发者工具无法调试 channel-video，验收必须真机。
 *
 * 本文件是 props 的**单一真相源**：默认值 / 归一化 / 校验 / 链接解析
 * 都只在这里实现，面板 / 画布 / 注册表只读它（端上镜像见
 * miniapp/components/dsl-wechat-channel/dsl-wechat-channel.js）。
 */

/** 展示模式：内嵌播放 / 跳转观看 / 视频号主页入口 */
export type WeChatChannelMode = 'embed' | 'jump' | 'profile'

export const WECHAT_CHANNEL_MODES: WeChatChannelMode[] = ['embed', 'jump', 'profile']

export const WECHAT_CHANNEL_MODE_LABELS: Record<WeChatChannelMode, string> = {
  embed: '内嵌播放',
  jump: '跳转观看',
  profile: '主页入口',
}

/** object-fit 合法值（与端上 channel-video 组件属性对齐） */
export const WECHAT_CHANNEL_FITS = ['contain', 'cover', 'fill'] as const
export type WeChatChannelFit = (typeof WECHAT_CHANNEL_FITS)[number]

export interface WeChatChannelProps {
  /** 展示模式 */
  mode: WeChatChannelMode
  /** 视频号 ID（sph 开头，视频号助手首页可查；须与小程序同主体） */
  finderUserName: string
  /** 单条视频 feedId（embed / jump 模式必填；视频号助手 → 动态管理复制） */
  feedId: string
  /** 非同主体内嵌凭证（P2 通道，P0 仅占位不消费） */
  feedToken: string
  /** 封面图：画布预览 + 端上降级卡均依赖；profile 模式兼作卡片头像图 */
  cover: string
  /** 卡片标题（选填） */
  title: string
  /** 自动播放（仅同主体内嵌生效，端上强制约束） */
  autoplay: boolean
  loop: boolean
  muted: boolean
  objectFit: WeChatChannelFit
  /** 卡片圆角（px，存 props：stylePanelMap 无 style 通道，渲染器从 props 读） */
  card_radius: number
  /** 视频号名称（profile 模式卡片展示；单条卡片来源行也用它兜底） */
  profileName: string
  /** 视频号简介（profile 模式选填） */
  profileDesc: string
}

export const WECHAT_CHANNEL_DEFAULT_PROPS = (): Record<string, any> => ({
  mode: 'embed',
  finderUserName: '',
  feedId: '',
  feedToken: '',
  cover: '',
  title: '',
  autoplay: false,
  loop: false,
  muted: false,
  objectFit: 'contain',
  profileName: '',
  profileDesc: '',
  // 🔴 圆角存 props 而非 style.border_radius：样式面板只接 props 通道，
  // 若同时留 defaultStyle.border_radius 会变成两个真源互相覆盖。
  card_radius: 12,
})

export const WECHAT_CHANNEL_DEFAULT_STYLE = () => ({
  margin_top: 12,
  margin_bottom: 12,
  margin_left: 10,
  margin_right: 10,
})

/** sph 前缀格式校验（视频号 ID 官方格式） */
export function isValidFinderUserName(v: unknown): boolean {
  return /^sph[A-Za-z0-9_-]+$/.test(String(v ?? '').trim())
}

/**
 * 从视频号分享链接解析 feedId。
 * 已知格式：https://channels.weixin.qq.com/web/pages/feed/<feedId>/...
 * @returns 成功返回 feedId，失败返回空串
 */
export function parseChannelsLink(link: unknown): string {
  const s = String(link ?? '').trim()
  if (!s) return ''
  const m = s.match(/channels\.weixin\.qq\.com\/web\/pages\/feed\/([A-Za-z0-9_-]+)/)
  return m ? m[1] : ''
}

/**
 * 归一化：mode 白名单 / objectFit 回落 / 字符串 trim。
 * 🔴 归一化只做「数据形状」修正，不吞业务错误（校验留给 validate，
 * 否则运营填错 sph 前缀会被静默清掉而毫无感知）。
 */
export function normalizeWeChatChannelProps(raw: unknown): Record<string, any> {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>
  const mode = WECHAT_CHANNEL_MODES.includes(p.mode) ? (p.mode as WeChatChannelMode) : 'embed'
  const fit = WECHAT_CHANNEL_FITS.includes(p.objectFit) ? p.objectFit : 'contain'
  const radius = Number(p.card_radius)
  return {
    mode,
    finderUserName: String(p.finderUserName ?? '').trim(),
    feedId: String(p.feedId ?? '').trim(),
    feedToken: String(p.feedToken ?? '').trim(),
    cover: String(p.cover ?? '').trim(),
    title: String(p.title ?? '').trim(),
    autoplay: p.autoplay === true,
    loop: p.loop === true,
    muted: p.muted === true,
    objectFit: fit,
    profileName: String(p.profileName ?? '').trim(),
    profileDesc: String(p.profileDesc ?? '').trim(),
    // 数值字段缺失用默认 12，非法值回落 12（Number.isFinite 双保险）
    card_radius: Number.isFinite(radius) && radius >= 0 && radius <= 32 ? Math.round(radius) : 12,
  }
}

/** 保存前校验（警告不阻断，与项目 validate 惯例一致） */
export function validateWeChatChannelProps(props: Record<string, any>): string[] {
  const warnings: string[] = []
  const p = normalizeWeChatChannelProps(props)
  if (!p.finderUserName) {
    warnings.push('视频号 ID 为空，端上将渲染占位卡；请到「视频号助手 → 首页」复制 sph 开头的 ID')
  } else if (!isValidFinderUserName(p.finderUserName)) {
    warnings.push('视频号 ID 格式有误：应以 sph 开头（视频号助手首页可查），且须与小程序同主体')
  }
  if (p.mode === 'embed' || p.mode === 'jump') {
    if (!p.feedId) {
      warnings.push('视频 ID（feedId）为空，端上无法定位视频；请到「视频号助手 → 动态管理」复制 feedId')
    }
    if (!p.cover) {
      warnings.push(p.mode === 'embed'
        ? '封面图为空：画布预览与低版本降级卡都将显示占位图，建议上传封面'
        : '跳转模式未设封面图，卡片将显示占位图，建议上传封面')
    }
  }
  if (p.mode === 'profile' && !p.profileName) {
    warnings.push('主页入口模式未填视频号名称，卡片将显示占位名称')
  }
  if (p.mode === 'embed' && p.autoplay && !isValidFinderUserName(p.finderUserName)) {
    warnings.push('自动播放仅对同主体视频号生效，当前 ID 格式异常，自动播放可能不生效')
  }
  return warnings
}
