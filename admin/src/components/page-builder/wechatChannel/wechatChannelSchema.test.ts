import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  WECHAT_CHANNEL_DEFAULT_PROPS,
  WECHAT_CHANNEL_DEFAULT_STYLE,
  isValidFinderUserName,
  normalizeWeChatChannelProps,
  parseChannelsLink,
  validateWeChatChannelProps,
} from './wechatChannelSchema'

/** 端上组件源码（跨端镜像对锁，沿用 noteFeedCoverType.test.ts 范式） */
const __dirname = dirname(fileURLToPath(import.meta.url))
/** admin/src/components/page-builder/wechatChannel → 项目根 → miniapp */
const MINIAPP_JS = readFileSync(
  join(__dirname, '../../../../../miniapp/components/dsl-wechat-channel/dsl-wechat-channel.js'),
  'utf-8',
)

describe('normalizeWeChatChannelProps', () => {
  it('空入参回落全默认', () => {
    const p = normalizeWeChatChannelProps(undefined)
    expect(p.mode).toBe('embed')
    expect(p.finderUserName).toBe('')
    expect(p.objectFit).toBe('contain')
    expect(p.card_radius).toBe(12)
    expect(p.autoplay).toBe(false)
  })

  it('mode 非法值回落 embed（不透传脏数据）', () => {
    expect(normalizeWeChatChannelProps({ mode: 'auto' }).mode).toBe('embed')
    expect(normalizeWeChatChannelProps({ mode: 'jump' }).mode).toBe('jump')
    expect(normalizeWeChatChannelProps({ mode: 'profile' }).mode).toBe('profile')
  })

  it('objectFit 非法回落 contain', () => {
    expect(normalizeWeChatChannelProps({ objectFit: 'stretch' }).objectFit).toBe('contain')
    expect(normalizeWeChatChannelProps({ objectFit: 'cover' }).objectFit).toBe('cover')
  })

  it('字符串字段 trim（sph id 带空白不静默保留）', () => {
    const p = normalizeWeChatChannelProps({ finderUserName: ' sphAbc123 ', feedId: ' export/X1 ' })
    expect(p.finderUserName).toBe('sphAbc123')
    expect(p.feedId).toBe('export/X1')
  })

  it('card_radius：非法回落 12，越界夹紧 0-32，正常取整', () => {
    expect(normalizeWeChatChannelProps({ card_radius: 'abc' }).card_radius).toBe(12)
    expect(normalizeWeChatChannelProps({ card_radius: 99 }).card_radius).toBe(12)
    expect(normalizeWeChatChannelProps({ card_radius: -3 }).card_radius).toBe(12)
    expect(normalizeWeChatChannelProps({ card_radius: 0 }).card_radius).toBe(0)
    expect(normalizeWeChatChannelProps({ card_radius: 20 }).card_radius).toBe(20)
  })

  it('boolean 字段仅 true 识别（字符串 "true" 不算）', () => {
    const p = normalizeWeChatChannelProps({ autoplay: 'true', loop: true, muted: 1 })
    expect(p.autoplay).toBe(false)
    expect(p.loop).toBe(true)
    expect(p.muted).toBe(false)
  })

  it('默认工厂与归一化口径一致', () => {
    // defaultProps 的产物必须能被 normalize 原样接受（否则新建组件首屏就"被改字段"）
    const d = normalizeWeChatChannelProps(WECHAT_CHANNEL_DEFAULT_PROPS())
    expect(d).toEqual(WECHAT_CHANNEL_DEFAULT_PROPS())
    expect(WECHAT_CHANNEL_DEFAULT_STYLE()).not.toHaveProperty('border_radius')
  })
})

describe('isValidFinderUserName', () => {
  it('仅认 sph 前缀 + 合法字符', () => {
    expect(isValidFinderUserName('sphAbc123')).toBe(true)
    expect(isValidFinderUserName('sph_cq-59')).toBe(true)
    expect(isValidFinderUserName('Abc123')).toBe(false)
    expect(isValidFinderUserName('sph')).toBe(false)
    expect(isValidFinderUserName('')).toBe(false)
  })
})

describe('parseChannelsLink', () => {
  it('标准 feed 链接提取 feedId', () => {
    expect(parseChannelsLink('https://channels.weixin.qq.com/web/pages/feed/export/UzF5AaGzCk92?x=1')).toBe('export')
  })

  it('域名对但无 feed 路径返回空串', () => {
    expect(parseChannelsLink('https://channels.weixin.qq.com/web/pages/home/xxx')).toBe('')
  })

  it('空串 / 非链接 / null 都返回空串', () => {
    expect(parseChannelsLink('')).toBe('')
    expect(parseChannelsLink('随便一段文字')).toBe('')
    expect(parseChannelsLink(null)).toBe('')
  })
})

describe('validateWeChatChannelProps', () => {
  const OK = {
    mode: 'embed',
    finderUserName: 'sphAbc123',
    feedId: 'export/X1',
    cover: 'https://cdn.example.com/a.jpg',
    title: 't',
  }

  it('完整配置零警告', () => {
    expect(validateWeChatChannelProps(OK)).toEqual([])
  })

  it('sph 缺失与 sph 格式错是两条独立警告', () => {
    expect(validateWeChatChannelProps({ ...OK, finderUserName: '' })).toEqual([
      '视频号 ID 为空，端上将渲染占位卡；请到「视频号助手 → 首页」复制 sph 开头的 ID',
    ])
    expect(validateWeChatChannelProps({ ...OK, finderUserName: 'Abc123' })).toEqual([
      '视频号 ID 格式有误：应以 sph 开头（视频号助手首页可查），且须与小程序同主体',
    ])
  })

  it('embed 缺 feedId 出警告', () => {
    const w = validateWeChatChannelProps({ ...OK, feedId: '' })
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('feedId')
  })

  it('jump 缺封面与缺 feedId 分别警告', () => {
    const w = validateWeChatChannelProps({ ...OK, mode: 'jump', feedId: '', cover: '' })
    expect(w).toHaveLength(2)
  })

  it('profile 缺名称警告，但 profile 模式不校验 feedId/封面', () => {
    const w = validateWeChatChannelProps({
      mode: 'profile',
      finderUserName: 'sphAbc123',
      profileName: '',
    })
    expect(w).toEqual(['主页入口模式未填视频号名称，卡片将显示占位名称'])
  })
})

describe('端上镜像对锁（dsl-wechat-channel.js ↔ wechatChannelSchema.ts）', () => {
  it('mode 白名单三值一致', () => {
    expect(MINIAPP_JS).toMatch(/const MODES = \['embed', 'jump', 'profile'\]/)
  })

  it('objectFit 白名单与回落一致', () => {
    expect(MINIAPP_JS).toMatch(/const FITS = \['contain', 'cover', 'fill'\]/)
    expect(MINIAPP_JS).toMatch(/FITS\.indexOf\(p\.objectFit\) >= 0 \? p\.objectFit : 'contain'/)
  })

  it('card_radius 夹紧区间与默认值同口径（0-32px / 默认 12px → 端上 ×2 折算 24rpx）', () => {
    expect(MINIAPP_JS).toMatch(/radius >= 0 && radius <= 32/)
    expect(MINIAPP_JS).toMatch(/\? Math\.round\(radius\) \* 2\s*\n?\s*: 24/)
  })

  it('feed-token 属 P2 通道，端上不消费（只校验 sph 通道参数）', () => {
    expect(MINIAPP_JS).toMatch(/finderUserName: c\.finderUserName,/)
    expect(MINIAPP_JS).not.toMatch(/feedToken/)
  })

  it('降级链完整：embed 失败 → 跳转卡；跳转失败 → toast', () => {
    expect(MINIAPP_JS).toMatch(/bind:error="onVideoError"|\bonVideoError/)
    expect(MINIAPP_JS).toMatch(/openChannelsActivity/)
    expect(MINIAPP_JS).toMatch(/openChannelsUserProfile/)
  })
})
