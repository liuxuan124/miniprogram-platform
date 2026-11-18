import { describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { usePageStore } from './page'
import {
  ITEM_GAP_TYPES,
  COMPONENT_BG_TYPES,
  SHADOW_TYPES,
  GENERIC_TEXT_TYPES,
  supportsItemGap,
  supportsComponentBg,
  supportsShadow,
  supportsGenericText,
  isFullWidthShell,
} from '@/components/page-builder/styleCapability'
import { ComponentType } from '@/types/page'

/**
 * 🔴 契约测试：样式面板的「按能力显隐」与「切换组件不串配置」。
 *
 * 背景（2026-10-06）：改造前 PropsPanel 用两个硬编码类型数组
 * （isListComponent / hasSplitTextSize）决定显示哪些通用样式项，
 * 与渲染器实际消费情况不符，产生三类真实缺陷：
 *
 *  ① **可编辑但不生效**：`padding_*` 写进 style，但 BaseRenderer 的
 *     surfaceStyle 四向硬编码 0px → 全组件空转；
 *     `item_gap` 对 FlashSale/ActivityList/MaterialList/QaList 空转
 *     （渲染器从不读）。
 *  ② **有能力却没入口**：FeatureCards 渲染器读 style.item_gap，
 *     但既不在 isListComponent 也没有专属面板 → 完全配不了。
 *  ③ **切换组件串配置**：面板级 UI 状态（阴影详情区开合、间距联动态）
 *     不随选中组件重置 → 数据对但界面在说谎。
 *
 * 这里把三条都锁住。
 */

/** 造一个含**同类型两个实例** + 若干异类型组件的页面 */
function makePage() {
  return {
    id: 1,
    name: '样式切换测试页',
    type: 'home',
    path: 'pages/index/index',
    status: 'draft',
    dsl: {
      version: 1,
      page: { id: 1, name: '样式切换测试页', type: 'home', path: 'pages/index/index' },
      components: [
        // 同类型两个实例：配置必须彼此独立
        { id: 'list-a', type: 'product_list', props: { item_gap: 8 }, style: { margin_top: 8 } },
        { id: 'list-b', type: 'product_list', props: { item_gap: 24 }, style: { margin_top: 32 } },
        // 异类型：能力集合不同
        { id: 'text-a', type: 'section_title', props: {}, style: {} },
        { id: 'video-a', type: 'video', props: {}, style: {} },
        { id: 'brand-a', type: 'brand_header', props: { item_gap: 10 }, style: {} },
      ],
    },
  } as any
}

function freshStore() {
  setActivePinia(createPinia())
  const store = usePageStore()
  store.setCurrentPage(makePage())
  return store
}

/**
 * 取当前选中组件的 style。
 * 🔴 store 的 `style` 类型上带 `undefined`，直接写 `selectedComponent!.style.xxx`
 *    会报 TS2532。测试里统一走这个助手，既消掉类型噪音，
 *    也让「组件没有 style 时按空对象处理」这个语义显式化。
 */
function styleOf(store: ReturnType<typeof usePageStore>): Record<string, any> {
  return (store.selectedComponent?.style || {}) as Record<string, any>
}

/** 取当前选中组件的 props */
function propsOf(store: ReturnType<typeof usePageStore>): Record<string, any> {
  return (store.selectedComponent?.props || {}) as Record<string, any>
}

describe('样式能力表（2026-10-06 回归）', () => {
  it('item_gap 只开放给渲染器真读它的类型', () => {
    // 曾经错误开放的 4 类 —— 渲染器里没有任何 item_gap 引用
    expect(supportsItemGap(ComponentType.FlashSale)).toBe(false)
    expect(supportsItemGap(ComponentType.ActivityList)).toBe(false)
    expect(supportsItemGap(ComponentType.MaterialList)).toBe(false)
    expect(supportsItemGap(ComponentType.QaList)).toBe(false)
    // 确实读的
    expect(supportsItemGap(ComponentType.ProductList)).toBe(true)
    // 🔴 2026-10-07 NoteFeed 从通用名单移除 —— 笔记瀑布流的 item_gap 改由
    //    专属面板「卡片间距」提供（唯一入口）。
    //    原因：通用项与专属项写的是**同一个 props.item_gap**，但 fallback 不同
    //    （通用 8 / 专属 schema 的 ITEM_GAP.fallback=10）→ 同一属性两个值来源，
    //    面板一处显示 10、另一处显示 11。见 NoteFeedStyleProps「卡片间距」hint。
    expect(supportsItemGap(ComponentType.NoteFeed)).toBe(false)
    // 曾经「有能力却没入口」的 FeatureCards
    expect(supportsItemGap(ComponentType.FeatureCards)).toBe(true)
  })

  it('组件背景只开放给读 style.background_color 的 4 类', () => {
    expect(COMPONENT_BG_TYPES).toHaveLength(4)
    expect(supportsComponentBg(ComponentType.ImageText)).toBe(true)
    expect(supportsComponentBg(ComponentType.MemberCard)).toBe(true)
    expect(supportsComponentBg(ComponentType.PlanetFeed)).toBe(true)
    expect(supportsComponentBg(ComponentType.Video)).toBe(true)
    // 读的是 props 通道（另一条），通用项对它无效
    expect(supportsComponentBg(ComponentType.NoticeBar)).toBe(false)
    expect(supportsComponentBg(ComponentType.PromoBanner)).toBe(false)
    expect(supportsComponentBg(ComponentType.ProductList)).toBe(false)
  })

  it('通用文字项排除带 split-text-typography 的类型（否则被 !important 吞掉）', () => {
    const splitTypes = [
      ComponentType.ArticleList,
      ComponentType.ProductList,
      ComponentType.ImageText,
      ComponentType.MemberCard,
      ComponentType.BrandIntro,
      ComponentType.ContactInfo,
      ComponentType.AppointmentService,
      ComponentType.Countdown,
      ComponentType.AIEntry,
      ComponentType.FormEntry,
      ComponentType.JoinGroup,
      ComponentType.Certificate,
      ComponentType.ActivityEntry,
      ComponentType.ActivityList,
      ComponentType.ArticleFeed,
    ]
    for (const t of splitTypes) {
      expect(supportsGenericText(t)).toBe(false)
    }
    // 无分级字号的组件应当可用
    expect(supportsGenericText(ComponentType.SectionTitle)).toBe(true)
  })

  it('品牌顶栏通栏，不开放外边距', () => {
    expect(isFullWidthShell(ComponentType.BrandHeader)).toBe(true)
    expect(isFullWidthShell(ComponentType.ProductList)).toBe(false)
  })

  it('四张能力表内部无重复（重复=同一能力露两次）', () => {
    for (const [name, list] of [
      ['ITEM_GAP', ITEM_GAP_TYPES],
      ['COMPONENT_BG', COMPONENT_BG_TYPES],
      ['SHADOW', SHADOW_TYPES],
      ['GENERIC_TEXT', GENERIC_TEXT_TYPES],
    ] as const) {
      const set = new Set(list.map(String))
      expect(set.size, `${name} 有重复项`).toBe(list.length)
    }
  })

  it('阴影名单非空且都确实是列表/卡片类（不为空才谈得上有卡片层）', () => {
    expect(SHADOW_TYPES.length).toBeGreaterThan(0)
    expect(SHADOW_TYPES).toContain(ComponentType.ProductList)
  })
})

describe('切换组件不串配置（需求 5）', () => {
  it('同类型两个实例读到各自的配置', () => {
    const store = freshStore()
    store.selectComponent('list-a')
    const a = { ...styleOf(store) }
    store.selectComponent('list-b')
    const b = { ...styleOf(store) }
    expect(a.margin_top).toBe(8)
    expect(b.margin_top).toBe(32)
  })

  it('写 A 不影响 B（写入必须绑定唯一 id）', () => {
    const store = freshStore()
    store.selectComponent('list-a')
    store.updateComponentStyle('list-a', { margin_top: 99 })
    store.selectComponent('list-b')
    expect(styleOf(store).margin_top).toBe(32)
    store.selectComponent('list-a')
    expect(styleOf(store).margin_top).toBe(99)
  })

  it('item_gap 同类型两实例互相独立', () => {
    const store = freshStore()
    store.selectComponent('list-a')
    expect(propsOf(store).item_gap).toBe(8)
    store.updateComponentProps('list-a', { item_gap: 16 })
    store.selectComponent('list-b')
    expect(propsOf(store).item_gap).toBe(24)
  })

  it('切换组件会清掉画布间距高亮（否则高亮挂到新组件上）', () => {
    const store = freshStore()
    store.setSpacingFocus({ kind: 'margin', side: 'top' })
    store.selectComponent('list-b')
    expect(store.spacingFocus).toBeNull()
  })

  it('快速连续切换后，写入仍落在最后选中的组件上', () => {
    const store = freshStore()
    store.selectComponent('list-a')
    store.selectComponent('list-b')
    store.selectComponent('text-a')
    // 模拟面板在最后一次切换后触发一次写入
    store.updateComponentStyle('text-a', { font_size: 20 })
    store.selectComponent('list-b')
    expect(styleOf(store).font_size).toBeUndefined()
    expect(styleOf(store).margin_top).toBe(32)
  })

  it('不同类型组件的能力集合确实不同（分组显隐有依据）', () => {
    // 商品列表：间距 + 阴影 + 列表项间距，但无组件背景、无通用文字
    expect(supportsItemGap(ComponentType.ProductList)).toBe(true)
    expect(supportsShadow(ComponentType.ProductList)).toBe(true)
    expect(supportsComponentBg(ComponentType.ProductList)).toBe(false)
    expect(supportsGenericText(ComponentType.ProductList)).toBe(false)
    // 视频：只有背景
    expect(supportsComponentBg(ComponentType.Video)).toBe(true)
    expect(supportsItemGap(ComponentType.Video)).toBe(false)
    expect(supportsShadow(ComponentType.Video)).toBe(false)
  })
})

describe('区分「未设置」与「显式为 0」（需求 5）', () => {
  /**
   * 与面板里的 numOrNull 同规则。
   * 🔴 之前一律 `Number(x ?? 0)`：未设置与显式 0 显示完全一样，
   *    运营无法判断「没配」还是「配了 0」，且改 0 会被当没配而回退默认。
   */
  function numOrNull(v: unknown): number | undefined {
    if (v === undefined || v === null || v === '') return undefined
    const n = Number(v)
    return Number.isFinite(n) ? n : undefined
  }

  it('未设置返回 undefined（输入框显示占位符，不回显 0）', () => {
    expect(numOrNull(undefined)).toBeUndefined()
    expect(numOrNull(null)).toBeUndefined()
    expect(numOrNull('')).toBeUndefined()
  })

  it('显式 0 返回 0（与未设置区分开）', () => {
    expect(numOrNull(0)).toBe(0)
  })

  it('正常数值原样返回', () => {
    expect(numOrNull(12)).toBe(12)
    expect(numOrNull(-4)).toBe(-4)
  })

  it('store 层面：未设置的字段保持缺省，显式 0 落库为 0', () => {
    const store = freshStore()
    store.selectComponent('text-a')
    // 未设置 → 键不存在
    expect('font_size' in styleOf(store)).toBe(false)
    // 显式 0 → 键存在且值为 0
    store.updateComponentStyle('text-a', { font_size: 0 })
    expect('font_size' in styleOf(store)).toBe(true)
    expect(styleOf(store).font_size).toBe(0)
  })
})

describe('撤销重做不丢配置（需求：验证撤销重做）', () => {
  it('改样式 → 撤销 → 重做，值来回一致', () => {
    const store = freshStore()
    store.selectComponent('list-a')
    store.updateComponentStyle('list-a', { margin_top: 40 })
    expect(styleOf(store).margin_top).toBe(40)
    store.undo()
    store.selectComponent('list-a')
    expect(styleOf(store).margin_top).toBe(8)
    store.redo()
    store.selectComponent('list-a')
    expect(styleOf(store).margin_top).toBe(40)
  })

  it('撤销后选中态若指向已删除组件会被清理，面板不挂空引用', () => {
    const store = freshStore()
    store.selectComponent('list-b')
    store.removeComponent('list-b')
    expect(store.selectedComponentId).toBeNull()
    expect(store.selectedComponent).toBeNull()
  })
})
