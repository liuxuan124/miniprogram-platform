# 搭建工作台改造 · 交付说明

> 2026-10-07 · 配套诊断报告见 `workbench-rework-diagnosis.md`
> 状态：**代码完成 + 本地真机验证通过 + 已于 2026-10-07 04:39 部署生产**
> （入口 chunk `index-Ca7SH4i8.js`，工作台 chunk `appearance-hub-CR5JVmOD.js`，均本地=线上 sha256 一致）

---

## 一、改造后的实际流程

```
① 选基础业务方案 → ② 配品牌 → ③ 配功能与系统页 → ④ 配导航 → ⑤ 预览检查 → ⑥ 检查与发布
```

**六步全部留在 `/mini/workbench` 内切面板。** 布局：

| 区域 | 内容 |
|---|---|
| 顶部 | 标题 + 六步流程条（序号/状态/原因）+ 保存状态按钮 |
| 主区 | 当前步骤的配置内容 |
| 右侧 | **随步骤切换**的预览（系统页步骤→我的页/登录页；其余→站点外壳） |
| 底部 | 上一步 / 下一步 |

与原流程的关键差异：

| 步骤 | 改造前 | 改造后 |
|---|---|---|
| ② | 「搭页面」→ 跳 `/mini/pages` | 「配品牌」（品牌提前到第 2 步） |
| ③ | 「配品牌」 | **「配功能与系统页」**（内嵌我的页/登录页配置） |
| ④ | 「导航与功能」（一个 Tab 里塞两件事） | 「配导航」（功能已拆到第③步） |
| ⑥ | 「检查发布」→ 跳 `/mini/versions` | **「检查与发布」**（工作台内完成发布） |

老深链 `?tab=pages` / `flags` / `releases` **做映射不 404**（分别 → `system` / `system` / `publish`）。

---

## 二、修改的关键文件

| 文件 | 改动 |
|---|---|
| `admin/src/views/mini/appearance-hub.vue` | 六步重构、三档状态、内嵌系统页配置、导航过滤、发布面板、底部操作条、预览随步骤、检查项就地定位 |
| `admin/src/composables/useBuildWorkbench.ts` | `judgeBrand` 改为读 `miniappBrandConfig`（单一真相源） |
| `admin/src/utils/navTargets.ts`（**新增** 180 行） | 导航目标筛选 + 已绑定目标异常说明 |
| `admin/src/utils/navTargets.spec.ts`（**新增** 170 行） | 16 例，用生产真实数据形状 |
| `admin/src/utils/workbench-rework.spec.ts`（**新增** 263 行） | 35 例契约，锁需求里"不能回退"的点 |
| `admin/src/constants/featureMeta.ts` | 修 10 条 effect 文案 + 新增 `entryHint` |
| `admin/src/types/page.ts` | 补 `pageGroup` / `archived` / `displayStatus`（接口本来就返回，类型里没有） |
| `admin/src/components/mini/SolutionStepPanel.vue` | 区分「已应用」与「选中」+ 「沿用当前配置」出口 |
| `admin/vitest.config.ts` | 注册 3 个新测试文件 |
| `docs/workbench-rework-diagnosis.md`（**新增**） | 现状诊断报告（含实测证据） |

---

## 三、复用了哪些现有能力（没有重造）

| 能力 | 复用资产 | 方式 |
|---|---|---|
| 我的页配置 | `MinePageConfig.vue` | `v-model` + `globalTheme` 直接内嵌 |
| 登录页配置 | `LoginPageConfig.vue` | 同上 |
| 我的页预览 | `MinePagePreview.vue` | 传 `mineConfig` + `theme` |
| 登录页预览 | `LoginPagePreview.vue` | 传 `loginConfig` + `theme` |
| 配置状态模型 | `useMiniappConfig()` | **只用它的 form**（读写同一批 `system_config` 键） |
| 功能开关解析 | `constants/featureMeta.ts` | `parseFeatureFlags` 已有兜底，仅改文案 |
| 预览检查 | `usePreviewCheck()` + `useBuildWorkbench` | 工作台与预览页**共用**，未另写判定 |
| 导航规范化/平台限制 | `utils/tabbar.ts`（`TABBAR_MIN/MAX`、`normalizeTabBarItems`） | 沿用，未改平台限制 |
| 身份/数据状态预览 | `PreviewContextSwitch.vue` + `previewContext.ts` | 上轮已建，直接接 |

**同一份配置的保证**：工作台与 `/page-builder/mine`、`/page-builder/login` 读写的都是
`system_config` 的 `minePageConfig` / `loginPageConfig`。工作台保存走**窄存**（只写这两个键）。

⚠️ 刻意**没有**用「把入口链接改成 `/page-builder/mine`」的方式实现（需求明确禁止）。

---

## 四、数据兼容处理

1. **品牌**：以 `miniappBrandConfig` 为准；`site.brand` 降为兜底（兼容尚未落库的历史租户）。
   Logo 同时认 `logoUrl` 与 `logo` 两种历史键名，眉题同时认 `brandEyebrow` 与 `eyebrow`。
2. **AI 候选页**：**只从可绑定列表中排除，不删除数据**（生产 19 页仍完整保留），
   避免破坏已有引用。
3. **历史异常绑定**：保留原值 + 显示异常原因 + 允许重新绑定；**不静默清空**。
4. **未发布页**：保留可绑定，但标注「（未发布）」并提示需一起发布。
5. **深链**：老 `?tab=` 键做映射，已发出的链接不失效。
6. **无迁移、无表结构改动**。

---

## 五、验证结果

| 项 | 结果 |
|---|---|
| admin 单测 | **39 文件 579/579**（本轮 +3 文件 +51 例） |
| `vue-tsc` | 5 个错误**均为 pre-existing**；我引入 0 |
| 构建 | ✓（产物解码确认六步新文案 / 隐藏提示 / 系统页组件全部落地） |
| 部署守卫 `--check-only` | ✅ 可以部署，无新增 TS 错误 |
| 真机截图 | **6/6** |

真机验证方式：临时静态服务器 + 反向代理 `/api` 到生产（脚本与产物**不进仓库**），
puppeteer 跑本地构建产物、对真实后端取数。

关键实测结论：
- 导航下拉 **无 `ai-*` 候选页**；未发布页带「（未发布）」
- 第③步内嵌**真实**的我的页配置组件，右侧预览同步切到我的页
- 发布检查的风险项从「未上传品牌 Logo」变为 **0**（证明品牌修正生效）
- 六步标题与顺序与需求一致，全部就地切换

截图见 `present_files` 附带的 6 张（选基础业务方案 / 配品牌 / 功能与系统页 /
配导航 / 预览检查 / 检查与发布）。

---

## 六、仍存在的具体限制（如实说明）

1. ~~**未部署**。~~ **已于 2026-10-07 04:39 部署**（走 `deploy/scripts/deploy-admin-static.sh`，
   守卫通过、备份 `admin-static.bak-0438`、生产端到端验收 6/6）。后端经产物特征核查**无需重部**
   （jar 内 `PageBuilderComponentCatalog.class` entry 时间戳 == 源码 mtime，`TemplateVersion*`/`Solution*` 均在 jar 内）。
2. **发布链路里的覆盖层未收敛**（后端）。本轮修的是**读侧**（检查读对数据源），
   `site_builder_draft` 仍可能在方案套用时写入过期品牌副本；
   `promoteSiteBuilderDraft()` 发布时仍会把覆盖层整份拷进真实配置。
   建议后续**单独**做一次后端收敛（方案套用时不写/不覆盖 `miniappBrandConfig`），
   否则"发布抹掉 Logo"的风险仍在。**本轮未改后端发布链路**（需求要求控制接口改动范围）。
3. **第①步的方案预览是示意**，不是真实渲染的页面效果（沿用既有 `SolutionStepPanel` 的能力）。
4. **功能开关的依赖关系未做校验**（如"开商城但没开订单"）；需求提到"必要依赖"，
   本轮只改了文案，未加依赖校验逻辑。
5. **发布影响范围**目前展示"未发布改动 N 项"，**未列到具体页面/配置项清单**
   （需求要求"本次改动清单"，这部分依赖后端返回更细的 pending 明细）。
6. **工作台内的发布按钮是真发布**（带确认 + 幂等键）。本轮**未在生产点击验证**该按钮
   （需求要求不执行生产发布），因此"发布成功/失败/回滚"的真实链路未实测。
7. **`useMiniappConfig()` 在独立配置页仍会一次写 12 个键**（含导航/主题）。
   若用户在工作台改了导航未保存，又去 `/page-builder/mine` 保存，导航可能被旧值覆盖。
   这是**既有问题**，本轮未改（属于独立配置页的保存范围过大），已记录待办。
8. **搜索页 / 内容详情页**仍是独立配置页（不在本次改造范围），工作台里保持外链。
