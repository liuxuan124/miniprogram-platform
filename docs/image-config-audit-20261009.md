# 后台图片配置同类问题排查清单（2026-10-09）

扫描范围：`admin/src` 全部涉及图片配置的表单（品牌 Logo、封面图、轮播图、商品图、活动图、分享图、头像、模板图、背景图等）。
判定依据：**代码里实际存在的功能**（路由可达 + 组件被引用），不按文件名或菜单文案推测。

---

## 一、公共能力（修复优先复用，不新造）

| 能力 | 位置 | 说明 |
|---|---|---|
| 上传 composable | `components/page-builder/composables/useImageUpload.ts` | `uploadImage(file,{maxSizeMB,accept,onSuccess})`；内置格式/大小校验 + `uploading` 状态 |
| 素材库弹窗 | `components/AssetPickerDialog.vue` | **自带 `el-upload`**（`:http-request="uploadToLibrary"`），可上传也可选已有素材 |
| 素材库按钮 | `components/AssetPickerButton.vue` | **无 v-model**，事件 `select: [url]`，props 仅 `disabled` / `label` |
| URL 归一化 | `api/system.ts` 的 `normalizeUploadUrl` | 相对路径 → 绝对地址（`uploadFile` 返回前即已调用） |
| 上传接口 | `api/system.ts` 的 `uploadFile` → `POST /api/v1/admin/system/upload` | 真实存在，非占位 |
| 后端权威限制 | `backend/.../FileUploadServiceImpl.java` | 图片扩展名 `jpg/jpeg/png/gif/bmp/webp`；业务层 10MB（容器 50MB） |

**调用 `useImageUpload` 的位置共 23 个**（装修器 props 面板 17 个 + 页面级 6 个）。改这个 composable 会同时影响全部 23 处，本次只改「失败提示是否重复」一条，不改成功路径与返回值。

---

## 二、已具备完整能力（无需修改）

`views/system/basic.vue`、`views/system/wechat.vue`、`views/page-builder/index.vue`、`views/page-builder/appearance.vue`、
`views/content/authors.vue`（含「建议 400×400 正方形」）、`views/product/edit.vue`（多图 + 拖拽 + 主图标记）、
`views/activity/index.vue`、`views/ops/private-domain.vue`、`views/ops/resource.vue`、
`components/page-builder/page/{BackgroundSettings,ShareSettings}.vue`、`components/personal-center/PersonalCenterCustomizer.vue`。

---

## 三、确认存在的问题（3 项）

### 问题 1 · 品牌 Logo 配置区（单图 · 正方形）— 已修

`views/mini/appearance-hub.vue`（`/mini/workbench` 配品牌）

| | 原来 | 现在 |
|---|---|---|
| 结构 | 「Logo」一个分组，下面是两个**裸输入框** | 拆成「品牌 Logo」与「备用文字标」两组 |
| 标签 | 两个输入框**都没有 `<label>`**，只有 placeholder | 各有 `<label for>`；URL 输入另有独立标签与示例 |
| 上传 | **没有任何上传入口** | 「上传图片 / 更换图片」（`input[type=file]` + `useImageUpload`） |
| 素材库 | 无 | 「从素材库选择」（`AssetPickerDialog`，弹窗内也可上传） |
| 移除 | 无 | 「移除」（有图时才出现） |
| 预览 | 64px 预览已有（棋盘格底），但与输入框无关联语义 | 保留棋盘格底；`object-fit: contain` 不拉伸；`@error` 回退文字标 |
| URL 入口 | **唯一入口** | 降级为可折叠的「使用图片链接」（默认收起，`aria-expanded` 同步） |
| 限制说明 | 无 | 「支持 JPG / PNG / GIF / WEBP / BMP，单张不超过 5MB。建议使用正方形图片…不会拉伸变形」（与后端白名单一致） |
| 优先级 | 无说明 | 「图片优先 · 文字标兜底」；失焦后地址非法才报错（**输入途中不报错**） |
| 可访问性 | 无 `aria-*` | `aria-label` / `aria-describedby` / `aria-invalid` 齐全 |

**顺带修掉一个逻辑缺陷**：状态分支里 `brokenLogo`（加载失败）排在地址格式校验**之前**，而任何非法地址都会被浏览器判为加载失败 —— 结果是「图片地址格式不正确」这条**永远显示不出来**，用户看到的是「图片加载失败，请确认地址可公开访问」，把「地址压根不合法」误说成「地址不可访问」。已把格式校验前置。

### 问题 2 · 笔记「分享封面」缺上传/素材库（单图，与基础封面共字段）— 已修

`views/content/edit.vue`（`/content/write?type=moment`）

| | 原来 | 现在 |
|---|---|---|
| 分享封面 | **纯 URL 输入框** | 预览 + 「清除」+ URL + 「素材库」 |

属**同文件内部不一致**：同一文件的「封面图」「视频封面」「SEO 分享封面」都有上传/素材库，只有笔记的分享封面没有。
复用文件里**既有**的 `assetPickerTarget='cover'` 机制（写的字段就是 `cover_image`），没有新增通道。

### 问题 3 · 公共上传组件：一次失败弹两条相同提示 — 已修

`components/page-builder/composables/useImageUpload.ts`

| | 原来 | 现在 |
|---|---|---|
| 失败处理 | `catch` 里**无条件** `ElMessage.error(...)` | 先判 `shouldShowLocalError(e)`，拦截器已提示过就不再提示 |
| 实测表现 | 上传失败叠出**两条**一模一样的提示（业务码失败、HTTP 500 均复现） | 只弹一条 |

统一请求层在业务码失败 / 超时 / 断网 / 非 2xx 时**都已 toast 并打了 `toastHandled`**；仓库既有约定是 `utils/apiError.ts#shouldShowLocalError`（`views/system/admin-user.vue` 等就是这么写的），这个 composable 之前漏了。改动只影响失败分支的提示次数，成功路径与返回值不变。

---

## 四、更正：`views/member/planet.vue` 不修（前期判断有误）

排查中途曾把 `views/member/planet.vue` 的两处「封面图」列为确认问题并已动手改动，**复核后撤销**：

- 该文件在 `admin/src` 全仓**零引用**（无 `import`、无路由 component、无动态加载）。
- 路由里有显式兼容跳转：`{ path: 'planet', redirect: '/community/list' }`（`router/index.ts:533`）。
- 整个 `views/member/` 目录均已不在路由上（`level` / `points` 同样有 redirect）。

结论：这是**已被 `views/community/list.vue` 取代的遗留文件**，不属于「实际存在的功能」，对其改动无法在浏览器验证。已 `git checkout` 回退（改动前副本留在 `/tmp/planet.vue.myedit.bak`）。
**这也说明前一轮清单里的第 2、3 项是误判**，在此更正。

---

## 五、验证结果（本地构建产物 + mock API，不连生产）

| 场景 | 断言数 | 结果 |
|---|---|---|
| 品牌 Logo 配置区（`/mini/workbench?tab=brand`） | **50** | 全部通过 |
| 内容编辑页分享封面（`/content/write`） | **11** | 全部通过 |
| `vue-tsc` | — | 0 新增错误 |
| `vitest run` | 42 文件 / **674** | 全部通过 |

覆盖到的事实（节选，完整脚本输出见交付说明）：

| 项 | 实测 |
|---|---|
| 无图时文字标回落 | 有 `.ap-logo-preview__mark`，不空白 |
| 上传 → 预览 | `src` 立即变为 `/uploads/logo.png`，按钮变「更换图片」 |
| 更换 | `src` 切到 `/uploads/logo-alt.png` |
| 移除 | URL 字段清空、回退文字标、「移除」按钮消失 |
| 404 地址 | 出现「图片加载失败…」可操作提示，且**保留已填地址不破坏** |
| 非法地址 | 输入途中 0 报错；失焦后出「地址格式不正确」+ `aria-invalid=true` |
| 不支持格式（`.txt`） | 被拦截并提示，URL 未写入 |
| 超限（6MB `.png`） | 被拦截并提示「不能超过 5MB」，URL 未写入 |
| 业务码失败 | 提示 1 次、原 Logo 保留、预览仍是原图 |
| HTTP 500 | 提示 1 次、原 Logo 保留 |
| 其他品牌字段 | 改 Logo 前后「小程序名称」保持 |
| 未拉伸 | `object-fit: contain` |
| 768 窄屏 | Logo 区无横向溢出；操作区 `flex-wrap: wrap` |
| 内容页分享封面 | 有素材库+URL；填值出预览与「清除」；点素材库弹出素材弹窗；768 无溢出 |
| 文章页对照 | 「封面图」「分享封面」均已有素材库（内部一致） |

验证方式：`vite build` 产物 + 本地静态服务 + 拦截 `/api/**` 返回构造数据（无需 token），
上传接口返回**站内相对路径**并由静态服务真实提供图片，否则「上传后预览更新」无法验证。

### 改前 / 改后截图

「改前」不是重画的：直接渲染**上一次部署的构建产物** `admin/dist-deploy-0105`（10-09 01:06，早于本次改动），
避免为了截图去回退一个带大量未提交改动的大文件。改前状态另有程序化取证：

| 页面 | 改前实测 |
|---|---|
| 品牌 Logo 区 | `.ap-logo-upload` 不存在、**无**「从素材库选择」按钮；输入框 placeholder 只有 `Logo 图片地址` / `文字标` |
| 分享封面 | 该区块内 **0 个按钮**、无预览、仅 1 个输入框 |

截图清单（`/tmp/logo-shots/` 与 `/tmp/img-shots/`）：
`00-改前-*` → `01/02-改后`（默认态、上传后）→ `03b-服务端错误保留原图` → `04-窄屏-768`；
内容页 `00-改前-分享封面` → `01-分享封面-有图` → `02-素材库弹窗` → `03-分享封面-窄屏`。

---

## 六、待处理 / 剩余依赖

| 项 | 说明 | 为什么没做 |
|---|---|---|
| **社区封面「颜色 vs 图片」语义冲突** | 管理端 `views/community/{list,create}.vue` 的「封面标识 / 封面色」是**色板**，写入 `cover`（`COMMUNITY_TONES = ['#F3D9A4', …]` 十六进制色）；而端上 `miniapp/pages/planet-intro/planet-intro.wxml:8` 是 `<image src="{{community.cover}}">`，`planet-intro.js:56` 还走 `resolveMediaUrl` —— **同一字段一边当颜色、一边当图片地址**，端上 hero 图会裂 | 属**跨端字段语义**问题，修法有两个方向（端上按「非图片地址则用色底兜底」/ 管理端增设图片封面入口并定义优先级），需产品决策；且改动涉及小程序端与后端字段契约，不在本次「表单 UI」范围内 |
| 真实上传落库 | 本次验证用 mock 上传；真实链路（`/api/v1/admin/system/upload` → 素材库）沿用既有实现，未在测试环境做端到端真实上传 | 测试环境无可用登录态与该接口权限 |
| 品牌 Logo 推荐尺寸 | 「建议正方形」来自需求描述；后端不强制宽高比，属前端提示 | — |
| `useImageUpload` 默认 accept 不含 `bmp` | 后端白名单含 `bmp`，composable 默认值不含 | 有 23 个调用点，改默认值属行为变更，本次只在新增调用点按需传入一致 accept |
