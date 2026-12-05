# 微信小程序多场景搭建与运营系统（miniprogram-platform）

面向多场景微信小程序的可视化搭建与运营平台，采用 **Spring Boot + Vue 3 + 原生微信小程序** 前后端分离架构，覆盖页面可视化装修、端上 DSL 实时渲染、内容/商品/会员交易运营闭环及自动化上线门禁。

## 核心特性

- **可视化装修工作台**：管理后台（`admin/`）提供拖拽式组件编排、属性/样式分区配置、实时画布预览与草稿预览链接，支持主题外观与多 Tab 导航配置。
- **端上 DSL 渲染引擎**：小程序端（`miniapp/`）按服务端下发的页面 DSL 与全局配置动态渲染组件，结合五向组件白名单校验与渲染一致性（Render Parity）检查，保证“所见即所得”。
- **全链路运营闭环**：内置内容管理、社群/圈子、商品与优惠券、会员权益、订单与退款状态机、微信支付/虚拟支付合规策略与数据看板。
- **工程与上线门禁**：GitHub Actions CI 覆盖后端单测与打包、后台 `vue-tsc` 零错误检查、Vitest 单元测试、样式能力门禁、小程序静态 lint/单测、数据库迁移脚本严格递增校验以及五向组件白名单同步检查；静态部署提供统一守卫脚本防并发覆盖。

## 技术栈

| 模块 | 核心技术与版本 |
|---|---|
| **后端服务（`backend/`）** | Java 17、Spring Boot 3.2.5、Spring Security、MyBatis-Plus 3.5.6、HikariCP、JWT (`jjwt` 0.12.5)、SpringDoc OpenAPI 2.5.0、Hutool 5.8.26 |
| **管理后台（`admin/`）** | Node.js 20、Vue 3.4、TypeScript 5.4、Vite 5.1、Element Plus 2.6、Pinia 2.1、Vue Router 4.3、ECharts 6、Swiper 11、Vitest / Playwright |
| **微信小程序（`miniapp/`）** | 微信原生小程序（主包 + `pkg-content` / `pkg-trade` / `pkg-user` 等分包）、`mp-html`、`tdesign-miniprogram`、`miniprogram-ci` / `miniprogram-automator` |
| **数据与部署（`deploy/`）** | MySQL 8.0、Redis 7 (Alpine)、Docker Compose、Nginx、Prometheus (`micrometer-registry-prometheus`) |

## 目录结构

```text
.
├── backend/                 # Spring Boot 3 后端服务与数据库迁移（db/migration/V*.sql）
├── admin/                   # Vue 3 + Vite 管理后台与可视化页面搭建工作台
├── miniapp/                 # 微信小程序原生源码与端上 DSL 渲染组件
├── deploy/                  # Docker Compose、Dockerfile、Nginx 配置与统一部署脚本
├── scripts/                 # 构建、预览推送、组件校验与小程序自动化验证脚本
├── docs/                    # 产品 PRD、实施计划、架构/运维交接文档与 CHANGELOG
├── agent-team/              # 跨端契约（contracts/）、协作规范与 QA 台账
├── tests/                   # 集成与回归测试用例
├── tools/                   # 辅助工具与连接器
├── assets/                  # 公共静态素材资源
├── .github/workflows/       # CI、渲染一致性与小程序预览推送工作流
├── AGENTS.md                # 协作者/Agent 工程规范与真相源入口
├── package.json             # 根目录小程序验证与预览脚本入口
└── README.md                # 项目总览与快速开始（本文件）
```

## 快速开始

### 环境要求

- **JDK**：17+（推荐 Temurin 17）与 Maven 3.8+
- **Node.js**：20+（npm）
- **数据库与缓存**：MySQL 8.0、Redis 7（也可直接通过 `deploy/docker-compose.yml` 启动）
- **小程序端**：微信开发者工具

### 1. 启动后端服务（默认端口 `8080`）

1. 准备 MySQL 数据库 `miniprogram_dev`（端口 `3306`）与 Redis（端口 `6379`），按版本顺序执行 `backend/src/main/resources/db/migration/V*.sql` 初始化表结构。
2. 设置必需的环境变量后启动（默认激活 `dev` profile）：

```bash
cd backend
export JWT_SECRET="replace-with-at-least-32-chars-dev-secret"
export DB_PASSWORD="your-mysql-password"   # application-dev.yml 默认 root / changeme
mvn spring-boot:run
```

启动后可访问：
- 后端 API：`http://localhost:8080`
- Swagger UI：`http://localhost:8080/swagger-ui.html`

> 也可使用 Docker Compose 一键编排：`cd deploy && docker compose up -d`（需先在 `deploy/.env` 中配置数据库、Redis 及业务密钥，详见 `deploy/docker-compose.yml`）。

### 2. 启动管理后台（默认端口 `3000`）

```bash
cd admin
npm ci
npm run dev
```

- 默认访问地址：`http://localhost:3000`
- Vite 开发代理默认将 `/api` 和 `/uploads` 转发至 `http://localhost:8080`（可通过 `VITE_API_TARGET` 和 `VITE_PORT` 覆盖）。

### 3. 运行微信小程序端

1. 复制本地联调配置模板并按需修改本地后端地址（`dev-config.js` 已加入 `.gitignore`，不会提交）：

```bash
cp miniapp/utils/dev-config.example.js miniapp/utils/dev-config.js
```

2. 使用**微信开发者工具**导入 `miniapp/` 目录，在详情中关闭本地合法域名校验即可连接 `http://127.0.0.1:8080` 联调。
3. 如需在根目录运行自动化校验或预览推送脚本：

```bash
npm ci
npm run verify:miniapp-runtime
npm run verify:miniapp-wxml
npm run verify:miniapp-login
```

### 常用质量门禁命令（与 CI 一致）

```bash
# 后端单测
cd backend && mvn -B test

# 管理后台类型检查、单测与生产构建
cd admin && npx vue-tsc --noEmit && npm run test:unit && npm run build

# 小程序静态 lint 与单元测试
cd miniapp && npm run test:unit

# 五向组件白名单同步检查
python3 scripts/check-component-whitelist.py
```

> 生产环境部署管理后台静态资源请务必走统一守卫脚本：`deploy/scripts/deploy-admin-static.sh`，详见 [AGENTS.md](AGENTS.md) 与 [deploy/DEPLOY-HANDOVER.md](deploy/DEPLOY-HANDOVER.md)。

## 核心文档索引

### 产品与设计
- [PRD — 微信小程序多场景搭建与运营系统](docs/PRD-微信小程序多场景搭建与运营系统.md)
- [实施计划 — 微信小程序多场景搭建与运营系统](docs/实施计划-微信小程序多场景搭建与运营系统.md)
- [项目树形拆解 — 微信小程序多场景搭建与运营系统](docs/项目树形拆解-微信小程序多场景搭建与运营系统.md)
- [近期产品变更日志（CHANGELOG）](docs/CHANGELOG.md)

### 架构、开发与运维交接
- [交接文档目录（docs/handover）](docs/handover/README.md)
- [系统架构说明](docs/handover/architecture.md)
- [接口参考文档](docs/handover/api-reference.md)
- [小程序开发与发布指南](docs/handover/miniapp-guide.md) / [上线 Runbook](docs/handover/miniapp-launch-runbook.md)
- [部署指南](docs/handover/deployment-guide.md) / [部署交接速查](deploy/DEPLOY-HANDOVER.md)
- [上线检查清单](docs/deploy-checklist.md) / [上线待办人工项](docs/handover/pending-items.md)
- [跨端契约目录（agent-team/contracts）](agent-team/contracts/)
