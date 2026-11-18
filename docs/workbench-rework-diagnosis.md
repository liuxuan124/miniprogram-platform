# 搭建工作台改造 · 现状诊断报告

> 2026-10-07 · 生产环境实测 + 源码核对
> 生产域名：https://example.com/mini/workbench
> 结论均附证据（SQL 实测 / 接口实测 / 文件行号），未凭猜测

---

## 零、结论速览

你列的 10 个现象**全部复现**，根因集中在 **4 类**：

| # | 现象 | 根因 | 性质 |
|---|---|---|---|
| 1 | 品牌已有 Logo，检查却说「未上传品牌 Logo」 | **品牌有两个数据源**：`mp_system_config.miniappBrandConfig`（真实）vs `site_builder_draft.miniappBrandConfig`（过期副本）。检查读后者，工作台表单读前者 | 🔴 双真相源 |
| 2 | 「搭页面」点进去是页面管理，不是系统页 | 步骤定义里 `to: '/mini/pages'`（跳模块） | 设计问题 |
| 3 | 顺序是「方案→搭页面→配品牌→导航与功能」 | STEPS 硬编码顺序 | 设计问题 |
| 4 | 方案卡片没选中却显示「已完成」 | `solutionApplied` 由 `pages.length > 0` 推断，不是"已应用方案"的事实 | 🔴 判据错 |
| 5 | 品牌名已有内容，仍提示「还没改过默认小程序名」 | 完成判据是 `appName !== 默认值`，即"必须改过才算完成" | 🔴 判据错 |
| 6 | 「检查发布」跳到 `/mini/versions` | 步骤 `to: '/mini/versions'` | 设计问题 |
| 7 | 开关文案把「开启能力」和「自动出现导航入口」混在一起 | `featureMeta.effect` 写成「开启后底部导航出现会员入口」 | 文案/语义 |
| 8 | 导航目标混入大量 AI 候选页 | `bindablePages` 无任何过滤 | 🔴 缺过滤 |
| 9 | 常驻预览只反映品牌/导航外壳 | 预览是 `LiveSimulator`（站点外壳），不随步骤切 | 设计问题 |
| 10 | 我的页已有独立配置 | `/page-builder/mine` → `MinePageConfig.vue`（`v-model` + `globalTheme`，**可直接复用**） | 可复用资产 |

**另发现一个未在清单里、但会导致数据丢失的问题**（见第 3 节）。

---

## 一、品牌「双真相源」——现象 1 的真根因

### 实测证据（生产库）

同一个字段，两处存的值不一样：

| 键 | logoUrl 实际值 |
|---|---|
| `mp_system_config.miniappBrandConfig` | `https://api.example.com/uploads/2026-10-02/b65a7af1688c4b92ba08cfc1bda6b047.png` |
| `mp_system_config.site_builder_draft` → `miniappBrandConfig` | `""`（空串） |

```sql
-- 实际执行结果
miniappBrandConfig  {"appName":"跨境墨太白","logoUrl":"https://api.example.com/uploads/...png", ...}
site_builder_draft  {"miniappBrandConfig":{"appName":"跨境墨太白","logoUrl":"", "loginStyleKey":"classic"}, ...}
```

注意 `loginStyleKey` 也不一致：真实配置是 `warm`，草稿副本是 `classic` —— 说明**草稿副本是一份旧快照**。

### 代码链路

```
读侧（检查）：
  useBuildWorkbench.ts:393   const logo = str(brand.logoUrl || brand.logo)
                             ← brand 来自 facts.site
  MiniSiteVO.brand  ← MiniSiteServiceImpl.fillBrand(effective)
                     effective = live(mp_system_config) + site_builder_draft 覆盖层
                     → 被过期副本覆盖 → logoUrl = ""

读侧（工作台表单）：
  appearance-hub.vue:480     readBrand(configMap.value)
                             ← configMap 来自 getConfigsSilent()
                             → 读 miniappBrandConfig（真实，有 Logo）

写侧：
  工作台保存品牌 → updateConfigs(['miniappBrandConfig'])
                   → 只写 mp_system_config，**不动 site_builder_draft**
```

**两个写入通道 + 覆盖层优先** → 漂移永久存在。

### 影响面（比"假告警"更严重）

`SystemConfigServiceImpl.promoteSiteBuilderDraft()`（发布时调用）会把草稿覆盖层的**每个键**整份拷进真实配置（第 368-392 行），包括 `miniappBrandConfig`。

🔴 **即：如果现在发布，草稿里 `logoUrl: ""` 会把线上真实 Logo 覆盖掉 —— 数据丢失。**

这解释了为什么「配了 Logo 却一直提示没配」：检查读到的确实是空值，而且是**会把 Logo 抹掉的那个空值**。

### 修复方向

1. **检查与表单读同一份**（前端，立即生效、零风险）：`judgeBrand` 改为以 `configMap.miniappBrandConfig` 为首选，`site.brand` 仅作兜底。
2. **两个写入通道收敛**（后端）：品牌经 `updateConfigs` 写入时，同步刷新草稿覆盖层中的同名键，避免"覆盖层留着旧副本"。这是防止发布抹掉数据的关键。

---

## 二、导航目标混入 AI 候选页——现象 8 的真根因

### 实测证据（生产，共 40 页）

```
pageGroup 分布: {'ai': 19, None: 21}
displayStatus: {'draft': 22, 'pending': 6, 'live': 12}
archived: 全部 0        isTest: 全部 0
```

19 个 AI 候选页长这样：

```json
{ "id": "60",
  "name": "针对装修页「墨太白-内容」（当前编辑",
  "path": "/pages/custom/ai-1a10b24ce5b",
  "status": 0,
  "pageGroup": "ai",
  "description": "AI 流水线草稿，缺口见生成报告" }
```

### 代码链路

```js
// appearance-hub.vue:398
const bindablePages = computed(() =>
  pages.value.filter((p) => !isBuiltinShellPath(p.path) && p.path),
)
```

**零过滤** → 19 个 AI 候选页 + 测试页（`[测试] 页面搭建发布回归-0927`）+ 模板页（`会员权益页模板-69ke`）全部进了下拉。

### 判别字段是现成的

| 字段 | 用途 |
|---|---|
| `pageGroup === 'ai'` | AI 流水线候选页 → 必须排除 |
| `archived === 1` | 已归档 → 必须排除 |
| `isTest === 1` | 测试页 → 排除（当前全 0，字段已备） |
| `status === 0` | 草稿未发布 → **允许绑定但必须标注**（需求明确要求） |

### 修复方向

按上述四档过滤；`status === 0` 的正式页保留并加「未发布」标记 + 提示"需与本次配置一起发布"。

---

## 三、其余现象的代码定位

| 现象 | 位置 | 现状 |
|---|---|---|
| 2/3/6 步骤顺序与跳转 | `appearance-hub.vue:78-85` STEPS | ②`to:'/mini/pages'`、⑥`to:'/mini/versions'` |
| 4 方案选中态 | `appearance-hub.vue:127,141` | `solutionApplied = pages.length > 0`，非"已应用方案" |
| 5 品牌完成态 | `appearance-hub.vue:109` | `appName !== DEFAULT_MINIAPP_BRAND_CONFIG.appName` —— 要求"必须改过" |
| 7 开关文案 | `constants/featureMeta.ts:73,80,87` | 「开启后底部导航出现会员入口」等 |
| 9 预览不随步骤 | `appearance-hub.vue:1549` | 右栏固定 `LiveSimulator`（站点外壳） |
| 10 可复用资产 | `components/miniapp-builder/MinePageConfig.vue:403` | `modelValue: MinePageConfig` + `globalTheme` prop，**可直接内嵌** |
| | `components/miniapp-builder/MinePagePreview.vue:391` | `mineConfig` + `theme` + 身份态 |
| | `components/miniapp-builder/LoginPageConfig.vue` | 同上 |

---

## 四、可复用的现有能力（不重造）

| 能力 | 资产 | 复用方式 |
|---|---|---|
| 我的页配置 | `MinePageConfig.vue` | `v-model` 直接内嵌 |
| 我的页预览 | `MinePagePreview.vue` | 传 `mineConfig` + `theme` |
| 登录页配置/预览 | `LoginPageConfig.vue` / `LoginPagePreview.vue` | 同上 |
| 配置读写 | `useMiniappConfig()` | 工厂函数；工作台与独立页各一份实例，**读写同一批 `system_config` 键** → 天然同源 |
| 功能开关口径 | `constants/featureMeta.ts` | `parseFeatureFlags` 已有兜底 |
| 预览检查 | `usePreviewCheck()` + `useBuildWorkbench` | 工作台与预览页**共用**，不另写判定 |
| 身份/数据状态预览 | `PreviewContextSwitch.vue` + `previewContext.ts` | 上一轮已建，直接接 |
| 导航规范化/限制 | `utils/tabbar.ts`（`TABBAR_MIN/MAX`、`normalizeTabBarItems`） | 已处理"我的"末位等平台限制 |

---

## 五、平台与数据兼容要点

1. **品牌**：实际生效源 = `mp_system_config.miniappBrandConfig`
   - 端上小程序读 `/mp/system/config` → 该键 → 已实测含真实 Logo
   - 结论：**以它为准**，`mini_site.brand` 属派生态（且当前被过期覆盖层污染）
2. **导航**：`tabbarItems`（mp_system_config）为真实值；草稿覆盖层另有 `tabBar.items`（方案套用写的）
   - 两者结构不同（`tabbarItems` 是数组，`tabBar` 是 `{items,source}`）
   - 现状：`getSite` 读的是 `tabbarItems`，所以草稿 `tabBar` 实际不生效 —— 方案套用的导航**可能从未真正进过预览**，需在改造中核对
3. **平台限制**（沿用现有，不擅自改）：`TABBAR_MIN/MAX`、"我的"固定末位、内置页仅写 path 不写 id
4. **历史脏数据**：19 个 AI 候选页不删除（只从可绑定列表中排除），避免破坏已有引用

---

## 六、改造范围声明（本次执行）

- ✅ 改：检查口径、导航过滤、步骤顺序与完成态、开关文案、预览随步骤、系统页内嵌、发布步骤就地化
- ⛔ 不改：真实线上业务配置；不执行生产发布
- ⚠️ 后端：仅做**必要的收敛改动**（防止发布抹掉 Logo），控制接口范围、兼容既有配置

## 七、本次未完成的（如实说明）

见交付说明末尾「仍存在的具体限制」。
