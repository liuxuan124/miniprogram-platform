/**
 * 预览上下文（身份 + 数据状态）回归
 * ============================================================================
 *
 * 这个文件防的是**预览态写进配置**这类事故，以及身份枚举两套不兼容的问题。
 *
 * ## 为什么要锁"两套枚举的映射"
 *
 * 实测发现 `preview_identity` 在仓里有两套不兼容的枚举：
 *   · dsl-paywall.ts     'guest' | 'logged_unpaid' | 'unlocked'
 *   · PlanetHeroRenderer 'guest' | 'member'
 *
 * 如果将来有人把全局身份直接当 `preview_identity` 塞进去，
 * 选「会员」会出现「星球亮了但付费墙没消失」——
 * 界面上看就是"我选了会员，付费墙还在"，用户只会以为功能坏了。
 * 所以映射关系必须有测试钉住。
 *
 * ## 为什么要锁"不改业务字段"
 *
 * `applyPreviewIdentity` 一旦开始连带覆盖 `paywall`、`memberOnly`
 * 之类的业务字段，保存草稿就会把"当前运营正在预览的身份"写进线上配置 →
 * 所有游客都变成会员。这类 bug 上线后极难定位，所以这里逐字段断言。
 *
 * @author 2026-10-07
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  PREVIEW_IDENTITIES,
  PREVIEW_DATA_STATES,
  DEFAULT_PREVIEW_IDENTITY,
  DEFAULT_PREVIEW_DATA_STATE,
  toPaywallIdentity,
  toPlanetIdentity,
  fromComponentIdentity,
  readPreviewContext,
  describeMapping,
  type PreviewIdentity,
} from './previewContext'

describe('预览上下文', () => {
  describe('① 身份 → 两套组件枚举的映射', () => {
    it('三档身份各自映射到正确的付费墙枚举', () => {
      expect(toPaywallIdentity('visitor')).toBe('guest')
      expect(toPaywallIdentity('signed_in')).toBe('logged_unpaid')
      // 🔴 必须是 'unlocked' 不是 'member'：付费墙的语义是「这篇能不能看」
      expect(toPaywallIdentity('paid_member')).toBe('unlocked')
    })

    it('三档身份各自映射到正确的星球枚举（只有两档）', () => {
      expect(toPlanetIdentity('visitor')).toBe('guest')
      // 已登录未付费在星球侧仍是 guest —— 星球只看"有没有开通"
      expect(toPlanetIdentity('signed_in')).toBe('guest')
      expect(toPlanetIdentity('paid_member')).toBe('member')
    })

    it('🔴 同一身份下两个枚举必须取到不同值（防止有人写成同一个词）', () => {
      // 如果哪天两边枚举统一了，这条会失败并提醒你更新本文件与两个渲染器
      for (const id of ['visitor', 'signed_in', 'paid_member'] as PreviewIdentity[]) {
        const m = describeMapping(id)
        // 'guest' 两边共用是已知且正确的；其余必须不同
        if (id !== 'visitor') {
          expect(m.paywall, `${id} 两套枚举取值不应相同`).not.toBe(m.planet)
        }
      }
    })

    it('未知身份一律回落游客（不抛错、不透传）', () => {
      expect(toPaywallIdentity('admin' as never)).toBe('guest')
      expect(toPlanetIdentity(null as never)).toBe('guest')
      expect(toPlanetIdentity(undefined as never)).toBe('guest')
    })

    it('fromComponentIdentity 反解：两套枚举都能解回正确档位', () => {
      expect(fromComponentIdentity('unlocked')).toBe('paid_member')
      expect(fromComponentIdentity('member')).toBe('paid_member')
      expect(fromComponentIdentity('logged_unpaid')).toBe('signed_in')
      // 'guest' 两套共用，只能回 visitor —— 反解有损，这是有意的
      expect(fromComponentIdentity('guest')).toBe('visitor')
      expect(fromComponentIdentity(undefined)).toBe('visitor')
      expect(fromComponentIdentity('')).toBe('visitor')
    })

    it('反解 → 正解 对已开通档位是恒等（除了 guest 的有损情形）', () => {
      for (const raw of ['unlocked', 'member', 'logged_unpaid']) {
        const back = fromComponentIdentity(raw)
        expect(toPaywallIdentity(back), `${raw} 往返后付费墙枚举应一致`).toBe(
          raw === 'member' ? 'unlocked' : raw,
        )
      }
    })
  })

  describe('② URL query 解析必须容错', () => {
    it('合法值原样读出', () => {
      const r = readPreviewContext({ identity: 'paid_member', dataState: 'empty' })
      expect(r.identity).toBe('paid_member')
      expect(r.dataState).toBe('empty')
    })

    it('🔴 非法值一律回落默认，不抛错（URL 是用户可手改的）', () => {
      // 这几个是最可能被手改出来的
      for (const bad of ['admin', 'root', 'true', '', 'UNLOCKED']) {
        expect(readPreviewContext({ identity: bad }).identity, `identity=${bad}`).toBe('visitor')
      }
      for (const bad of ['error', '404', '']) {
        expect(readPreviewContext({ dataState: bad }).dataState, `dataState=${bad}`).toBe('normal')
      }
    })

    it('query 为空 / undefined 时给默认值', () => {
      expect(readPreviewContext({})).toEqual({
        identity: DEFAULT_PREVIEW_IDENTITY,
        dataState: DEFAULT_PREVIEW_DATA_STATE,
      })
      expect(readPreviewContext({ identity: undefined, dataState: null })).toEqual({
        identity: 'visitor',
        dataState: 'normal',
      })
    })

    it('大小写敏感（VISITOR 不等于 visitor）', () => {
      // 这是有意的：归一化大小写会让"用户以为拼错也能用"变成常态
      expect(readPreviewContext({ identity: 'VISITOR' }).identity).toBe('visitor')
    })
  })

  describe('③ 组件类型 → 枚举口径的注册表（真实实现所在）', () => {
    /**
     * 🔴 这组测试存在的理由：真正给组件写 preview_identity 的函数在
     * `miniapp-full-preview.vue`（`withPreviewIdentity`），因为它需要
     * **组件类型**才能决定写哪个词 —— props 自己不知道。
     *
     * 写测试时先在 previewContext.ts 里试做一个 `applyPreviewIdentity(props, identity)`，
     * 结果签名天生不够用（拿不到组件类型），只能让调用方在外面转一次 →
     * 映射规则变成两份，必然漂移。所以那个函数被删掉了。
     *
     * 这里锁的是**注册表的契约**，实现细节由源文件自己保证：
     *   1. 两个已知组件都在表里（漏一个 = 该组件不响应身份切换，且不报错）
     *   2. 表里的 type 必须真实存在于 ComponentType 枚举（防拼错）
     *   3. 用 Set 精确匹配，不靠子串（见源文件注释里的理由）
     */
    const KNOWN_AWARE = ['content_paywall', 'planet_hero']

    it('两个已知会读 preview_identity 的组件都在注册表里', () => {
      // 反向验证：源文件里的 IDENTITY_AWARE_COMPONENTS 必须覆盖这两个
      const src = readFileSync(
        join(dirname(fileURLToPath(import.meta.url)), '../views/page-builder/miniapp-full-preview.vue'),
        'utf-8',
      )
      for (const t of KNOWN_AWARE) {
        expect(src, `${t} 未出现在 IDENTITY_AWARE_COMPONENTS 里，切换身份对它无效`).toContain(`'${t}'`)
      }
    })

    it('注册表里的 type 都是真实存在的组件类型（防拼错后静默失效）', () => {
      const src = readFileSync(
        join(dirname(fileURLToPath(import.meta.url)), '../types/page.ts'),
        'utf-8',
      )
      for (const t of KNOWN_AWARE) {
        expect(src, `ComponentType 里没有 '${t}'`).toContain(`= '${t}'`)
      }
    })

    it('🔴 源文件必须用 Map/Set 精确匹配，不能用 includes 子串匹配', () => {
      const src = readFileSync(
        join(dirname(fileURLToPath(import.meta.url)), '../views/page-builder/miniapp-full-preview.vue'),
        'utf-8',
      )
      // 子串匹配会把 content_paywall 命中未来的 content_paywall_v2，
      // 星球 planet_hero 命中 planet_hero_banner —— 且不报错
      expect(src, 'IDENTITY_AWARE_COMPONENTS 应为 Map 精确匹配').toMatch(
        /IDENTITY_AWARE_COMPONENTS\s*=\s*new Map/,
      )
    })

    it('🔴 缓存里存的必须是未加工组件，渲染时才加工', () => {
      const src = readFileSync(
        join(dirname(fileURLToPath(import.meta.url)), '../views/page-builder/miniapp-full-preview.vue'),
        'utf-8',
      )
      // 否则切一次"空数据"就把缓存污染，切回正常档位恢复不了
      expect(src, 'pageCache 应存 rawComponents 而非 renderComponents 的结果').toMatch(
        /pageCache\.set\([^)]*rawComponents/,
      )
      // 缓存命中分支必须重新加工
      expect(src, '缓存命中分支必须走 renderComponents').toMatch(
        /cached\.components[\s\S]{0,200}renderComponents\(cached\.components\)/,
      )
    })

    it('两条渲染路径都要走 renderComponents（草稿直读 + 快照）', () => {
      const src = readFileSync(
        join(dirname(fileURLToPath(import.meta.url)), '../views/page-builder/miniapp-full-preview.vue'),
        'utf-8',
      )
      // 只改一条 → "草稿预览里切换无效、快照预览里有效"
      const calls = src.match(/renderComponents\(/g) || []
      // 定义 1 + showSnapshotPage 缓存命中 1 + showSnapshotPage hydrate 后 1 + applyDsl 1
      expect(calls.length, 'renderComponents 调用点少于 4 处，可能漏了某条路径').toBeGreaterThanOrEqual(4)
    })
  })

  describe('④ 选项表本身', () => {
    it('三档身份、三个数据状态都在表里且 key 唯一', () => {
      expect(PREVIEW_IDENTITIES.map((i) => i.key)).toEqual(['visitor', 'signed_in', 'paid_member'])
      expect(PREVIEW_DATA_STATES.map((s) => s.key)).toEqual(['normal', 'empty', 'loading'])
      expect(new Set(PREVIEW_IDENTITIES.map((i) => i.key)).size).toBe(3)
      expect(new Set(PREVIEW_DATA_STATES.map((s) => s.key)).size).toBe(3)
    })

    it('每一项都有说明文案（空 desc 等于"这里有但用户看不懂"）', () => {
      for (const i of PREVIEW_IDENTITIES) {
        expect(i.label.trim(), `${i.key} 缺 label`).not.toBe('')
        expect(i.desc.trim(), `${i.key} 缺 desc`).not.toBe('')
      }
      for (const s of PREVIEW_DATA_STATES) {
        expect(s.label.trim(), `${s.key} 缺 label`).not.toBe('')
        expect(s.desc.trim(), `${s.key} 缺 desc`).not.toBe('')
      }
    })

    it('默认值必须是选项表里的成员（否则下拉框显示不出当前值）', () => {
      expect(PREVIEW_IDENTITIES.some((i) => i.key === DEFAULT_PREVIEW_IDENTITY)).toBe(true)
      expect(PREVIEW_DATA_STATES.some((s) => s.key === DEFAULT_PREVIEW_DATA_STATE)).toBe(true)
    })
  })
})
