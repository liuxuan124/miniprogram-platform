import { ComponentType } from '@/types/page'

/**
 * 组件样式能力登记表（2026-10-06 新增，样式面板的**单一真相源**）
 * ============================================================================
 *
 * 🔴 为什么要有这张表
 * 改造前 PropsPanel 里散落着 `isListComponent` / `hasSplitTextSize` 两个
 * 硬编码类型数组，用于决定「这个组件要不要显示列表间距 / 通用文字大小」。
 * 实测发现它们**与渲染器实际消费情况不符**，导致两类问题：
 *
 * ① **可编辑但不生效**（运营配了没反应，却不报错）
 *    - `padding_*`：面板写 `style.padding_*`，而 `BaseRenderer.surfaceStyle`
 *      四向硬编码 `0px`（外壳刻意透明，避免整块白外框）。
 *      真正读内边距的渲染器（Nav / SectionTitle）读的是 **`props.padding_top`**，
 *      是完全不同的字段。所以通用「内边距」对**所有**组件都是空转。
 *    - `item_gap`：`isListComponent` 含 FlashSale / ActivityList /
 *      MaterialList / QaList，但 grep 实测这 4 类的渲染器**从不读 item_gap**。
 *    - `shadow_*`：`--component-shadow` 注入到 `.component-render-inner`，
 *      但只有带卡片层的组件才看得出阴影；纯文字块加了也看不出来。
 *
 * ② **有能力却没入口**（字段在 Schema 里，界面配不了）
 *    - FeatureCards 渲染器读 `style.item_gap`（注意是 style 不是 props），
 *      但它既不在 isListComponent、也没有专属样式面板 → 完全配不了。
 *
 * 📌 本表只登记**已 grep 实测确认渲染器会读**的能力。
 *    新增组件时：先在渲染器里确认读了哪个字段，再来这里登记；
 *    **不要**为了「看起来完整」先登记能力后补渲染器 —— 那就是又造一个空转控件。
 *
 * 校验方式：`npm run qa:style-capability`（见 scripts/qa/check-style-capability.mjs），
 * 会拿本表与渲染器源码实际引用做交叉比对，不一致就报错。
 */

/** 单项能力的元信息 */
export interface StyleCapabilityMeta {
  /** 面板上显示的分组名（用于「没有可用配置的分组不显示」判断） */
  group: 'layout' | 'appearance' | 'text' | 'component'
  /** 面板上显示的名称，必须写明作用对象 */
  label: string
}

/**
 * 能力分组 → 面板分组标题。
 * 顺序即面板从上到下的顺序（高频在前）。
 */
export const STYLE_GROUP_TITLES: Record<string, string> = {
  layout: '布局与间距',
  appearance: '外观',
  text: '文字',
  component: '组件专属样式',
}

/* ============================================================================
 * 1. 布局与间距
 * ========================================================================== */

/**
 * 外边距 margin_*
 * ✅ 全组件有效：`BaseRenderer.marginStyle` 无条件读取并转成 marginTop/Right/...
 * 这是整个样式面板里唯一对所有组件都生效的间距能力。
 */
export const MARGIN_CAPABILITY: StyleCapabilityMeta = {
  group: 'layout',
  label: '外边距',
}

/**
 * 列表项间距 item_gap
 * ⚠️ 字段落在 `props` 上（FeatureCards 例外，读 `style.item_gap`）。
 * 🔴 名单来自 grep 实测渲染器确有 `item_gap` 引用：
 *    ArticleFeed / ArticleList / HotNews / MomentsFeed / NoteFeed / ProductList
 *    / BrandHeader(props) / FeatureCards(style)
 *    —— FlashSale / ActivityList / MaterialList / QaList 已从名单剔除
 *    （它们的渲染器从不读该字段，配了不生效）。
 */
export const ITEM_GAP_CAPABILITY: StyleCapabilityMeta = {
  group: 'layout',
  label: '列表项间距',
}

/* ============================================================================
 * 2. 外观
 * ========================================================================== */

/**
 * 组件背景 background_color
 * ✅ 真实消费方只有 4 个（grep `style?.background_color` 实测）：
 *    ImageTextRenderer / MemberCardRenderer / PlanetFeedRenderer / VideoRenderer
 *    —— 其余组件写了不生效，因此**只对这 4 类展示**。
 * 📌 命名用「组件背景」而非「背景色」：明确它作用在组件底板，
 *    与组件内部卡片自己的背景（如卡片背景 / 券底色）区分开。
 */
export const COMPONENT_BG_CAPABILITY: StyleCapabilityMeta = {
  group: 'appearance',
  label: '组件背景',
}

/**
 * 阴影 shadow_*
 * 消费链路：PropsPanel 写 style.shadow_* → BaseRenderer.innerStyle 合成
 * `--component-shadow` → `.component-render-inner { box-shadow: var(--component-shadow) }`。
 * ⚠️ 链路是通的，但**只有存在可见卡片层的组件才看得出效果**；
 *    纯文字/通栏类组件加阴影在画布上几乎无变化 → 只对卡片型开放。
 */
export const SHADOW_CAPABILITY: StyleCapabilityMeta = {
  group: 'appearance',
  label: '卡片阴影',
}

/* ============================================================================
 * 3. 文字
 * ========================================================================== */

/**
 * 文字颜色 text_color
 * 消费链路：style.text_color → `--component-text-color` →
 * componentTextStyle.scss 的 `.has-text-color:not(:has(.split-text-typography))`。
 * 🔴 那条 `:not(:has(.split-text-typography))` 意味着：**15 个自带分级字号的
 *    组件完全不吃通用文字色/字号**（它们有 title/subtitle 两级，由 props.*_font_size 控制）。
 *    对这些组件展示通用文字控件 = 配了不生效 → 必须排除。
 */
export const TEXT_COLOR_CAPABILITY: StyleCapabilityMeta = {
  group: 'text',
  label: '正文颜色',
}

export const FONT_SIZE_CAPABILITY: StyleCapabilityMeta = {
  group: 'text',
  label: '正文字号',
}

/* ============================================================================
 * 能力名单（按实测证据登记）
 * ========================================================================== */

/** 支持列表项间距的组件（渲染器实测读 item_gap） */
export const ITEM_GAP_TYPES: ComponentType[] = [
  ComponentType.ProductList,
  ComponentType.ArticleList,
  ComponentType.ArticleFeed,
  // 🔴 2026-10-07 移除 ComponentType.NoteFeed：
  //   NoteFeedRenderer 读的是 **props.item_gap**（专属面板「卡片间距」），
  //   通用项写的也是**同一个** props.item_gap —— 两条入口改同一个字段，
  //   但 **fallback 不同**：专属走 schema 的 ITEM_GAP.fallback=10，
  //   通用走 PropsPanel 的 itemGapFallback（非 BrandHeader = 8）。
  //   → 同一属性两个值来源，面板一处显示 10、另一处显示 11（用户实测现象）。
  //   现在只保留专属入口，fallback 单一。
  ComponentType.MomentsFeed,
  ComponentType.HotNews,
  ComponentType.BrandHeader,
  ComponentType.FeatureCards,
]

/** 支持「组件背景」的组件（渲染器实测读 style.background_color） */
export const COMPONENT_BG_TYPES: ComponentType[] = [
  ComponentType.ImageText,
  ComponentType.MemberCard,
  ComponentType.PlanetFeed,
  ComponentType.Video,
]

/**
 * 支持「卡片阴影」的组件。
 * 判据：渲染器里有**可见的卡片/条目容器**（阴影落在实体块上才看得见）。
 * 对齐 `--card-radius` 的消费方名单（14 个渲染器实测消费）——
 * 同一批组件既有卡片圆角面，自然也承载阴影。
 */
export const SHADOW_TYPES: ComponentType[] = [
  ComponentType.AppointmentService,
  ComponentType.Countdown,
  ComponentType.AIEntry,
  ComponentType.FormEntry,
  ComponentType.JoinGroup,
  ComponentType.ActivityEntry,
  ComponentType.ActivityList,
  ComponentType.ContactInfo,
  ComponentType.BrandIntro,
  ComponentType.NoticeBar,
  ComponentType.ProductList,
  ComponentType.ArticleList,
  ComponentType.ArticleFeed,
  ComponentType.CategoryNav,
]

/**
 * 支持通用「正文颜色 / 正文字号」的组件。
 * 🔴 排除项 = 带 `split-text-typography` 的 15 个渲染器
 *    （componentTextStyle.scss 对它们整条排除，通用文字样式被 !important 吞掉）。
 */
export const GENERIC_TEXT_TYPES: ComponentType[] = [
  // 注意：AppointmentService / Countdown / AIEntry / FormEntry / JoinGroup /
  // MemberCard / ImageText / Certificate / ActivityEntry / ContactInfo /
  // BrandIntro / ArticleList / ProductList / ArticleFeed / ActivityList
  // 全部带 split-text-typography，故**不在**本名单内。
  //
  // ⚠️ ComponentType.Image **要区分两件事**（这里差点判错）：
  //   它自己的 `ImageRenderer.vue` 确实不带 split-text-typography，
  //   而且有一个可见图注 `<em>{{ title }}</em>` → 通用文字项对它**有效**，应保留。
  //   但门禁按 `^ImageRenderer\.vue$` 精确匹配时曾经把它误判成 ImageText ——
  //   子串碰撞（Image ⊂ ImageText）。所以**判据必须按段精确，不能用 includes**。
  ComponentType.Image,
  // 🔴 2026-10-06 移除 ComponentType.Banner（原在下一行）：
  //   BannerRenderer 用**内联 style** 写死了标题/描述颜色（titleStyle/descStyle/ctaStyle），
  //   优先级高于 `--component-text-color` → 通用「正文颜色 / 正文字号」对轮播图
  //   **完全不生效**，留在名单里就是又一对「可编辑但不生效」的空转控件。
  //   轮播图自己的文字设置在 BannerStyleProps（标题 / 描述分字段、带字号颜色）。
  ComponentType.NoticeBar,
  ComponentType.SectionTitle,
  ComponentType.RichText,
  ComponentType.HotNews,
  // 🔴 2026-10-07 移除 ComponentType.NoteFeed：
  //   NoteFeedRenderer 根节点**不带 split-text-typography**（grep=0），
  //   全文**零读** `--component-text-color` → 通用「正文颜色/字号」对它是空转控件。
  //   它自己的文字在 NoteFeedStyleProps「卡片文本排版」（标题字号/正文色/辅助色分字段），
  //   比通用项精确。留在这里就是又一对「可编辑但不生效」。
  ComponentType.MomentsFeed,
  ComponentType.Search,
  ComponentType.CategoryNav,
  ComponentType.Coupon,
  ComponentType.FlashSale,
  ComponentType.PromoBanner,
  ComponentType.Video,
  ComponentType.Nav,
  ComponentType.QaList,
  ComponentType.MaterialList,
]

/* ============================================================================
 * 工具函数
 * ========================================================================== */

function toSet(list: ComponentType[]): Set<string> {
  return new Set(list.map((t) => String(t)))
}

const ITEM_GAP_SET = toSet(ITEM_GAP_TYPES)
const COMPONENT_BG_SET = toSet(COMPONENT_BG_TYPES)
const SHADOW_SET = toSet(SHADOW_TYPES)
const GENERIC_TEXT_SET = toSet(GENERIC_TEXT_TYPES)

export function supportsItemGap(type?: ComponentType | string): boolean {
  return !!type && ITEM_GAP_SET.has(String(type))
}

export function supportsComponentBg(type?: ComponentType | string): boolean {
  return !!type && COMPONENT_BG_SET.has(String(type))
}

export function supportsShadow(type?: ComponentType | string): boolean {
  return !!type && SHADOW_SET.has(String(type))
}

export function supportsGenericText(type?: ComponentType | string): boolean {
  return !!type && GENERIC_TEXT_SET.has(String(type))
}

/**
 * 品牌顶栏始终铺满屏幕并替代系统导航栏 → 外边距对它无意义
 * （与改造前 hideMarginEditor 同源，抽到这里便于与其他能力查询并列）。
 */
export function isFullWidthShell(type?: ComponentType | string): boolean {
  return type === ComponentType.BrandHeader
}
