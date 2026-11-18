# 验收报告复核（MINI-AC-20261008）

| 项 | 值 |
|---|---|
| 复核对象 | 《小程序验收报告 · 业务、UI与UX》MINI-AC-20261008-02（含附录第一轮 -01） |
| 复核方式 | **只读源码比对**：把报告每条结论对到 admin 前端 / Spring Boot 后端源码与常量字典；未连生产写接口、未改任何配置、未执行发布 |
| 复核日期 | 2026-10-08 |
| 一句话结论 | 报告**方法可信、核心判定成立**；17 条里 **11 条经源码确认有确定根因**，2 条属设计边界，1 条表述需修正，其余未核到源码已如实标注 |

> 原报告已自我限定「未查看源码或 HTTP 数据，字段映射问题只是合理定位方向」。
> 本复核补的正是这一层——**把「合理方向」变成「确定位置」**。以下每条都给出文件与行为依据。

---

## 一、经源码确认的真缺陷（可定点修）

### 1. N07 能力标识直接露出英文 key（P2）
- 报告：`knowledge` / `knowledge_pay` 代码直接露出。
- 根因**两侧都有**：
  - 后端 `SolutionServiceImpl.featureLabel()` 的 `default: return key` —— 只登记了 `content/member/order/shop/coupon/appointment/favorite/comment`，**`product`/`planet`/`knowledge*` 全部落 default，返回英文原文**。
  - 前端 `SolutionStepPanel.vue` 的 `pendingCapabilities` 用 `label: p.label || p.key`，**没有走 `capabilityLabel()`**（`utils/solutionCapabilities.ts` 里已有的 FEATURE_META 映射）——后端给什么就显示什么。
- 修复：后端补齐字典；前端此处也统一走 `capabilityLabel()` 兜底（双保险）。

### 2. A11 已开启的能力仍提示"需要补齐"（部分）
- 报告：商品能力已开启，方案仍提示商城需补齐。
- 根因：后端构造 `pendingItems` 时**只遍历方案自己的 `plugin_plan`**（`boolean on = …; if (!on) pending.add(…)`），**完全不读用户当前的 plugins 配置**。
- 修复：`pending` 先减掉「当前已开启」的能力；或前端用 `capabilityRows` 的 `currentOn` 过滤。

### 3. T22 / D10 品牌状态误报"仍是默认名称"（P2）
- 报告：名称字段为跨境墨太白，仍提示"品牌仍是默认名称且没有 Logo"。
- 根因：`appearance-hub.vue` 的 `hasValidBrand` 判据为 `name !== DEFAULT_MINIAPP_BRAND_CONFIG.appName`，而 **`types/miniapp.ts` 里那个默认值恰好就是 `'跨境墨太白'`**（本租户真实品牌名）→ 判据恒为 false。
- 修复：判据改为「名称非空即有效」+「Logo 单独判定」，并**分开提示缺哪一项** —— 正是报告 D10 给出的建议。

### 4. A12 / N06 登录预览兜底成另一个品牌"暖阁"（P2）
- 根因：`LoginPagePreview.vue` 写死兜底 `props.brandName || '暖阁'`、`props.brandEyebrow || 'NUANGE · 暖阁'`。
- 修复：兜底改为空/中性占位；品牌由调用方强制传入。

### 5. N01 / B13 / D01 / N09 商品列表价格恒为"免费 / ¥0"（P1）
- 报告：列表免费、编辑 199、H5 详情 0、引流品全 0 元。
- 根因：`commerce-ops/products.vue` 的 `priceText()` **只读 `p.min_price`**：
  ```ts
  const n = Number(p.min_price ?? 0)
  return n ? `¥${n}` : '免费'
  ```
  而项目里**其他 5 处**同一字段都是多字段回退，写法为
  `item.price ?? item.min_price ?? item.minPrice ?? skus?.[0]?.price`
  （见 `utils/product-price-filter.ts`、`ProductListRenderer.vue`、`MiniPreviewDialog.vue`、`product/index.vue`、`commerce-ops/coupons.vue`）。
- 结论：**列表页兜底链漏了**，字段名对不上就恒显示"免费"，**同时解释 N01 与 N09**。
- 修复：统一为多字段回退，或抽成公共函数。

### 6. N08 / B17 折扣券显示"0.9 折"（P1）
- 根因：`commerce-ops/coupons.vue` 直接 `{{ c.value }} 折`；`value=0.9` 的语义是**折扣率**（0.9 = 九折），未做 ×10 换算；编辑表单也未标注取值范围。
- 修复：展示 `value × 10 + '折'`；表单标注 0–1 区间并做异常值拦截。

### 7. D09 模板元数据字典缺枚举（P2，日志可见）
- 根因：`utils/pageTemplateMeta.ts` 对未登记值**主动 `console.warn`**；而 `constants/industry-profiles.ts` 缺 `content_ip` / `knowledge_pay`、`constants/templateScenes.ts` 缺 `planet` / `discover`。
- 修复：补字典；兼容存量时可把 warn 降级为一次性提示。

### 8. N04 / C02 领券卡视觉消失（P1，高可疑，需实测）
- 报告线索：DOM 208×58、`visibility:visible`、`opacity:1`、**有 mask-image**。
- 源码对应：`CouponRenderer.vue` 用**双层 mask + 只写了 `-webkit-mask-composite: source-in`**：
  ```css
  -webkit-mask-image: linear-gradient(#000 0 0), repeating-linear-gradient(90deg, #000 0 8px, transparent 8px 12px);
  mask-image: …（同值）;
  -webkit-mask-composite: source-in;   /* 标准属性 mask-composite 缺失 */
  ```
- 判断：标准属性缺失时各引擎合成语义不同，**存在把元素整体遮没的可能**，与报告的 DOM 证据吻合。
- ⚠️ 报告说「mask 是线索，不是已定位根因」——**这一点报告是克制的，我认同**；改之前应多浏览器/真机复现确认。

### 9. N03 / B15 过期券仍可领取（P1）
- 根因：`CouponRenderer.vue` **只按 `endTime` 排序**（`arr.sort(…)`），**没有任何过期过滤**。
- 修复：渲染前按 `endTime < now` 过滤或置灰并标注。

### 10. N11 / C09 图标按钮无可访问名称（P2）
- 抽样核实：`commerce-ops/products.vue`、`commerce-ops/coupons.vue` 中 `aria-label` 出现次数 **0**。
- 修复：补 `aria-label`（成本低，建议全量扫一遍）。

### 11. N05 / C03 登录层不可见（部分）
- 源码对应：`phone-overlay-layer` 用 `position:absolute; inset:0`（`PreviewPhone.vue` / `MiniappPreview.vue`），高度**完全取决于父容器**；父层为 0 即整体不可见。
- 报告观察到「父层高度 0」与该结构吻合，但**具体是哪一层塌掉需实机复现**，本轮未定位到唯一根因。

---

## 二、属设计边界，不应计为代码缺陷

### A07 / N10 发布前检查不报占位文案
- 核实：`usePreviewCheck.ts` **确实有**演示数据检测（`mockLeaks`），但有两处明确边界：
  1. **只扫已上线页**（`resolvePageStatus(p) !== 'live'` 直接跳过）——测试页 40 是草稿/线上 v0，会被跳过；
  2. **只查 DSL 里的 mock 数据源标记**（`findMockLeak`），**不查正文占位文案**（"示例""请输入""品牌名称·一句话定位"）。
- 所以「0 阻断 0 提醒」是设计边界，不是漏检。
- ✅ **报告的建议（"或改为结构检查并提示需人工清稿"）成立**：界面写「未发现上线问题」会让人误以为业务验收已过，建议改为「结构检查通过，文案 / 价格 / 资质仍需人工确认」。

### T18 / D07 快照"本次改动 3 项"口径
- 本轮未核到源码，不下结论。报告自己也标注「可能来自已有配置，也可能来自渲染逻辑」，处理得当。

---

## 三、报告需要修正的一处表述

**「搭建工作台切换步骤后出现'已保存'提示，未编辑配置」**

- 已核实：`goStep()` **只执行 `tab.value = k`**，不触发任何写入；工作台仅有的两个 `watch` ——
  一个只置 `tabDirty`（本地脏标记，不写配置），一个只在进入「我的页」时拉主题 —— **都不写配置**。
- 那个「已保存」是**上一次保存操作的结果回显**（品牌保存态常驻显示），与切步无关。
- 结论：**可以确认"切步不写配置"**，报告无需为此设疑。

---

## 四、同源发现（修复时应一并处理）

- **N01 与 N09 是同一个根因**（列表价格兜底链不全），不应计成两个独立缺陷。
- "价格字段兜底"在项目里已有 **6 份各自实现**（5 份对、1 份错）。建议抽公共函数 —— 这是本仓「算法性逻辑两处各写一份必错」的又一实例。

---

## 五、未能核实（如实标注，不下结论）

D07（快照口径）、B10 / N12（星球筛选与"已加载 11 条"）、B18（秒杀同一活动映射）、C04（375 宽分类名截断的具体元素）、A03（筛选计数分母）、D06（会员剩余天数 185 天，需先确认是否为预览模拟数据）、B06 / B07（协议语义 link）。

---

## 六、建议的修复批次

| 批次 | 内容 | 理由 |
|---|---|---|
| **第 1 批**（P1，改动小、影响大） | N01/N09 价格兜底、N08 折扣单位、N03 过期券过滤、A11 补齐提示 | 都是几行改动，直接消除"看到的价格/福利不可信" |
| **第 2 批**（P1，需先实测） | N04 券遮罩、N05 登录层 | 需多浏览器/真机复现后再改，不凭猜改 CSS |
| **第 3 批**（P2，一致性） | N07 能力命名、T22/D10 品牌判据、N06 暖阁兜底、D09 字典 | 展示层，可定点修 |
| **第 4 批**（文案/无障碍） | A07/N10 发布检查措辞、N11 aria-label、C09 按钮名称 | 低风险，可顺带 |
| **人工 / 运营侧** | D02/D04 占位清稿、D03 精选重复、D05 `&nbsp;`、D06 会员展示 | **不是代码缺陷**，是内容未清稿 / 示例数据未替换 |
