# 系统页「页面样式 + 视觉主题」交付说明

> 2026-10-07 · 对应补充需求「系统页必须增加页面样式选择和主题筛选，不能只提供颜色编辑器」
> 目标页：`/mini/workbench` 第③步「配功能与系统页」→ 我的页；独立入口 `/page-builder/mine`

---

## 一、先核查：项目里到底有哪几套东西（需求要求「确认真实样式、主题及对应关系」）

实测发现代码里存在**四类互相独立**的概念。之前容易混的正是这里：

| # | 概念 | 编码位置 | 取值 | 决定什么 |
|---|---|---|---|---|
| 1 | **页面样式**（版式） | `minePageConfig.template` | `classic` / `simple` / `creator` | **结构**：头部形态、数据条位置、会员卡 |
| 2 | **视觉主题** | 表 `mp_global_theme` | `warm` / `simple` / `business` | **颜色 + 圆角 + 字号 + 密度** |
| 3 | 配色皮肤 | `minePageConfig.templateStyle` | `warm` / `basic` / `member` | 只改主题色（3 个色板） |
| 4 | 整页方案 | `mineTemplates.ts` | 6 套预置 | 菜单组合 + 文案 + 开关，**整块覆盖** |

**⚠️ 三个同名 `simple` 不是一回事**（本轮最容易踩的坑）：

- 样式 `simple` = **布局**（无大头图、紧凑单行）
- 主题 `simple` = **配色**（冷灰蓝 `#1D4ED8`）
- 皮肤里**没有** simple（是 warm / basic / member）

面板文案因此统一带层级：「页面样式 / 视觉主题 / 整页方案」，且**不把 3 个配色皮肤当作 3 个页面样式**。

### 生产真实数据（不是设计稿里的数字）

直接查库确认，`mp_global_theme` **一共 3 行**：

| code | name | 主色 | 圆角 | 字号 | 密度 |
|---|---|---|---|---|---|
| `warm` | 温暖 | `#C2410C` | 12 / lg | normal | relaxed |
| `simple` | 简洁 | `#1D4ED8` | 6 / sm | compact | compact |
| `business` | 商务 | `#1E3A8A` | 8 / md | normal | normal |

面板主题卡片、**筛选分类与计数全部由接口返回值推导**，前端不写死任何主题与数量。
分类来自主题自身的真实字段（`radiusScale` + `density` 聚出的风格族），当前是
`全部 3 / 宽松圆润 1 / 紧凑利落 1 / 标准均衡 1`。

### 关于「样式 ↔ 主题」的对应关系：没有映射

5 个业务方案的 `page_plan` 里**没有 mine 槽位**，`theme_plan` 只是单值推荐，
即项目里**不存在**「某版式只能配某几套主题」的数据。原因是两者正交：
一个是结构、一个是视觉。因此面板实现为「选定版式后展示**全部**可用主题」，
不做虚构的推荐映射。

---

## 二、端上两处「注释与实现不一致」（如实建模，未按注释美化）

逐行核对 `miniapp/pages/mine/mine.wxml` + `mine.wxss` 后的**实际渲染**：

| 版式 | 头部 | 数据条 | 会员卡 |
|---|---|---|---|
| `classic` | `mn-hero`（渐变大头图） | 头部**外**的 `.mn-st` 独立条 | `mn-vip` 标准卡 |
| `simple` | `mn-hero--simple`（透明、紧凑单行、头像 96rpx） | **无** | `mn-vip` 标准卡 |
| `creator` | `mn-hero--creator`（边框 + 圆角 + 阴影横卡） | 头部**内**的 `.mn-st--inline` | `mn-vip` 标准卡 |

两处不一致（**未在本轮改动端上**，只如实建模并提示）：

1. `mine.wxml:111-113` 注释称「simple / creator 都已把数据条放进头部」，
   但 simple 分支（41-54 行）里没有任何数据条 → **simple 真机上数据条不显示**。
2. `services/system.js` 注释称「simple 无会员卡 / creator 换权益网格」，
   但 `mn-vip`（123 行）没有按 `mineTemplate` 分支 → **三种版式会员卡完全相同**。

处理方式：**不隐藏**。切到 `simple` 时确认框会明确列出
「数据条当前已开启 / 该版式当前不渲染数据条 / 开关与配置完整保留、切回自动恢复」，
而不是让用户切完发现少了一块再来问。

> 建议后续单独修端上（给 simple 补内联数据条、或按模板分支会员卡）。
> 本轮未改，因为小程序端上传需要 `WX_UPLOAD_KEY`，改了会让「面板 vs 真机」出现新分叉。

---

## 三、改了什么

### 新增文件

| 文件 | 作用 |
|---|---|
| `admin/src/components/miniapp-builder/minePageStyles.ts` | 三种页面样式的**单一真相源**：目录、归一化、当前样式判定、切换保留/冲突计算 |
| `admin/src/utils/themeCatalog.ts` | 主题目录：真实数据来源、分类推导、筛选（纯函数）、应用主题、已自定义判定、恢复默认 |
| `admin/src/components/miniapp-builder/MinePageThumb.vue` | **真实页面效果**缩略图（结构 + 配色，不是色块） |
| `admin/src/components/miniapp-builder/MineStyleCards.vue` | 样式选择卡（真实名称 / 布局特点 / 当前标识 / 待应用 / 冲突确认） |
| `admin/src/components/miniapp-builder/MineThemePicker.vue` | 主题卡 + 分类筛选 + 先预览后应用 + 恢复默认 |
| `admin/src/components/miniapp-builder/minePageStyles.spec.ts` | 24 条测试（跨端契约 + 判定 + 保留 + 结构对齐 wxml） |
| `admin/src/utils/themeCatalog.spec.ts` | 29 条测试（不虚构数据 + 纯函数 + 应用隔离 + 自定义判定） |

### 修改文件

| 文件 | 改动 |
|---|---|
| `admin/src/types/miniapp.ts` | `MinePageConfig` 增加 `template`（版式键）与 `themeCode`（已应用主题），并写明与 `templateStyle` 的区别 |
| `admin/src/views/mini/appearance-hub.vue` | 第③步我的页按「系统页 → 页面样式 → 主题 → 模块内容」排布；`saveSystemPages` 支持静默保存并返回真实结果；预览改用「已保存配置 + 本地 pending」 |
| `admin/src/views/page-builder/mine-config.vue` | 同序接入（工作台与独立入口一致）；套用整页方案时保留 `template` / `themeCode` |
| `admin/src/components/miniapp-builder/MinePagePreview.vue` | 真实预览支持三种版式结构（数据条落点、头部形态、文字色随浅底切换） |
| `admin/src/components/miniapp-builder/mineTemplates.ts` | 明确为「整页方案」，标注三个维度；保留项清单补 `template` / `themeCode` |
| `admin/vitest.config.ts` | 登记两个新测试文件（白名单，不登记会静默跳过） |

### 复用（未新造轮子）

- 主题数据走既有 `listSolutionThemes()`（`/api/v1/admin/solutions/themes`）
- 保存走既有窄存 `saveSystemPages`（只写 `minePageConfig` / `loginPageConfig`）
- 预览用既有 `MinePagePreview`，系统页配置用既有 `MinePageConfig`
- 脏态/草稿/发布沿用既有机制，未新增通道

---

## 四、验证结果（全部实测）

| 项 | 结果 |
|---|---|
| admin 单测 | **41 文件 632 通过**（本轮 +2 文件 +53 条） |
| `vue-tsc` | 5 个既有错误，**本轮新增 0** |
| 构建 | `vite build` 通过 |
| 真机验证（本地 harness + `/api` 代理生产 + 真 token） | **38/38，连跑 3 次稳定** |

真机验证覆盖的验收项：

1. 工作台第③步直接看到三种真实页面样式（`经典版式 / 简约版式 / 创作者版式`）
2. 主题列表 = **生产真实 3 套**（`温暖 / 简洁 / 商务`），分类计数来自数据
3. **筛选不产生任何配置写入**（`writes=0`）
4. **点击主题只预览**（`writes=0`），出现「待应用」提示
5. **应用主题不重置菜单与业务内容**：保存体里 `menuItems=12`、登录文案在、模块开关仍 6 项
6. 应用主题**不写版式键**（两个维度互不干扰），并记录 `themeCode`
7. 应用版式：弹确认列出不兼容项 → **取消不写入** → 确认后 `template="simple"` 落库，菜单仍 12 项
8. 预览**真的换了结构**（计算样式断言）：简约版头部 `rgba(0,0,0,0)`、创作者版头部白卡 16px 圆角
9. 独立入口 `/page-builder/mine` 与工作台样式/主题列表一致
10. 「整页方案」单独命名，不与主题混淆
11. 无未预期控制台报错

> 🔴 写入探针：验证脚本先发一次必然被拦的写请求，证明「不写配置」的断言不是恒真（假绿）。
> harness **显式拦截**一切对生产 `system/configs` 的写入，验证过程**未改动线上配置**。

---

## 五、仍存在的具体限制（如实说明）

1. **端上两处注释与实现不一致未修**（见第二节）。面板已按真实行为建模并提示，
   但真机上 `simple` 的数据条仍不显示、会员卡在三种版式下仍相同。
2. **主题的圆角 / 字号 / 密度未下发到我的页**。端上 `theme.js` 只从**全局主题**
   （`miniappThemeConfig`）取设计 token，我的页没有 per-page token 通道。
   所以「应用主题」目前落在我的页可配置的两个非颜色旋钮上：
   `headerStyle`（头部配色）、`cardStyle`（卡片样式），由主题真实 token 推导。
   要让圆角/密度也跟随主题，需要端上新增我的页级 token 通道（本轮未做）。
3. **主题分类为 1 类 1 个**。这是真实数据（3 套主题）的结果，不是分类设计有问题；
   主题增多后筛选才有区分度。未为了让筛选「看起来有用」而虚增分类。
4. **应用主题在「继承品牌色」下只改装饰**。这是按需求五实现的（保留继承/覆盖的选择），
   面板会明确提示「要改用主题配色请到下方『配色来源』切换」。
5. **发布链路未在生产点击验证**（本轮未改动发布开关，也未执行生产发布）。
6. 本轮**已部署 2026-10-07 21:40**（admin 静态，入口 chunk `index-DwlU6jSu.js`）。

---

## 六、数据兼容

- `template` / `themeCode` 是**新增可选字段**，老配置没有 → 端上 `normalizeMineTemplate`
  回落 `classic`（= 改造前线上结构），**外观零变化**。
- 后端 `minePageConfig` 是整对象 JSON 存取（`SystemConfigServiceImpl.batchUpdateConfigs`），
  内部无字段级白名单 → 新字段可正常往返，**不需要后端改动**。
- 面板对「没显式选过版式」的老配置显示「当前生效：经典版式（未显式选择样式）」，
  **不会谎称用户选过**，也不预选任何卡片。
