import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  // 🔴 2026-10-06 新增：__PLATFORM_VERSION__ 是 vite define 在构建时注入的全局常量
  // （见 vite.config.ts 的 define），单测环境里没有它，任何 import 到
  // constants/platform.ts 的模块都会抛 ReferenceError。
  // ⚠️ 必须放在 test 之外的顶层——放进 test.define 不生效（实测仍然报未定义）。
  define: {
    __PLATFORM_VERSION__: JSON.stringify('test'),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    // 🔴 include 是**白名单**：新测试文件不加进来就会被静默跳过（`vitest` 报 0 tests 也不报错）
    include: [
      'src/utils/editorKeyboardGuard.test.ts',
      // editorPersist + 画布 hydrate 触发条件（2026-10-06）
      'src/composables/useEditorPersist.test.ts',
      'src/composables/useEditorPersist.canvasHydrate.spec.ts',
      // 脏标记乐观置位 + 防抖校验（2026-10-06）
      'src/stores/page.dirtyOptimistic.spec.ts',
      // 间距四向读写的字段映射（2026-10-06，锁住「面板恒显 0 / 误伤别向」的回归）
      'src/stores/page.spacingMap.spec.ts',
      // 样式能力按组件显隐 + 切换组件不串配置（2026-10-06）
      'src/stores/page.styleSwitch.spec.ts',
      // 跨端主题解析一致性（2026-10-07，锁住 admin theme.ts ↔ miniapp theme-core.js）
      'src/utils/theme.spec.ts',
      // 预览身份/数据状态：身份枚举两套不兼容的映射（2026-10-07）
      'src/utils/previewContext.spec.ts',
      // 社区动态卡片标题/正文去重（2026-10-30）：title 为正文前缀时不得重复渲染
      'src/views/community/postTitle.test.ts',
      // 我的页会员卡 CTA 文案解耦（2026-10-29）：会员卡按钮不得回落为登录按钮文案
      'src/components/miniapp-builder/mineMemberCta.test.ts',
      // 搜索页模板跨端一致性（2026-10-07，锁 admin searchTemplates.ts ↔ miniapp system.js）
      'src/components/miniapp-builder/searchTemplates.spec.ts',
      // 模板版本前端接线契约（2026-10-07，防「组件写完没挂页面」）
      'src/utils/template-version-ui.spec.ts',
      // 页面历史版本回滚契约（2026-10-07，防重复造轮子 + 锁回滚语义）
      'src/utils/page-version-rollback.spec.ts',
      // 导航绑定目标筛选（2026-10-07，AI 候选页不得进导航目标）
      'src/utils/navTargets.spec.ts',
      // 搭建工作台改造契约（2026-10-07，锁六步顺序/双真相源/内嵌系统页）
      'src/utils/workbench-rework.spec.ts',
      // 内容详情页模板跨端一致性（2026-10-07，含「评论开关不得出现」架构约束）
      'src/components/miniapp-builder/contentDetailTemplates.spec.ts',
      // 搜索页配置全链路接线（2026-10-07，快照/保存/加载/端侧消费四处）
      'src/utils/search-config-chain.spec.ts',
      // 我的页「页面样式」（版式）契约（2026-10-07，锁跨端键集合/回落/fixedModules/结构对齐 wxml）
      'src/components/miniapp-builder/minePageStyles.spec.ts',
      // 视觉主题目录（2026-10-07，锁「不虚构主题数」/分类推导/筛选纯函数/应用只写视觉字段）
      'src/utils/themeCatalog.spec.ts',
      // 第①步「业务方案与能力」重构契约（2026-10-07，锁能力命名/状态文字/变化摘要/布局与范围）
      'src/utils/solutionStep1.spec.ts',
      'src/utils/dsl-*.test.ts',
      // 文章流「不限篇数」解耦 + 来源标签动态映射表（2026-10-06）
      'src/components/page-builder/articleFeed/*.test.ts',
      // 商品列表「图片比例 / 填充方式」（2026-10-29）：缺省 1:1 + contain /
      // 存量草稿向后兼容 / 非法值回落 / 幂等
      'src/components/page-builder/productList/*.test.ts',
      // 演示数据漏出到预览的回归（2026-10-06）
      'src/components/page-builder/columnConfig.mockLeak.test.ts',
      // 笔记流两层导航样式（2026-10-06）
      'src/components/page-builder/noteFeed/*.test.ts',
      // 搭建工作台「全局品牌主色 + 系统页配色继承」契约（2026-10-11）：
      // 两端 resolveMineEffectiveTheme 真行为对锁 + 辅色≠主色 + 只读入口文案 + 草稿/线口径
      'src/utils/workbench-brand-theme.spec.ts',
      // 画布顶部「模拟导航栏」可见性（2026-10-11）：
      // 后台页面名不得画进手机预览 / 占位与分隔线同步消失 / 仅独立标题才渲染
      'src/components/page-builder/page/canvasNav.spec.ts',
      // 我的页「外观皮肤」选择器（2026-10-11）：
      // 「使用中」不得冒充用户的选择 / 两端只认 templateStyle / 只改外观不改菜单 /
      // 三列网格与选中态（橙描边 + 对勾）/ page 态选皮肤保留自定义主色
      'src/components/miniapp-builder/mineSkinCards.spec.ts',
      // 悬浮按钮重构契约（2026-10-12）：图标解析唯一口径 / 老配置不突变 /
      // 用途预设保资产 / 动作字段按需 / 面板接线 / 端上收边两次点击
      'src/utils/floatButtonParity.test.ts',
      // 工作台预览区与待发布区（2026-10-12）：扫码≠复制 / 链接与二维码同源 /
      // 2s 轻量 Toast / 第⑤步不再重复发布入口 / 弹窗类型可见且可重试
      'src/utils/workbenchPreviewActions.test.ts',
      // 品牌 Logo 持久化（2026-10-12）：三入口=完整动作即落库 / 连续输入防抖 /
      // 失败明确提示 / 离开兜底 / 前后端字段名对锁
      'src/utils/brandLogoPersistence.test.ts',
      // 「点发布报 401」修复（2026-10-12）：100101 必须映射 400（不能伪装未登录）/
      // 后端区分"会随发布上线"与"未绑定页改动" / 前端判断同源 + 提示人话
      'src/utils/publishScopeParity.test.ts',
      // 预览话题标签来源（2026-11-01）：话题优先、分类只兜底 /
      // 锁住「previewModel 漏传 tags → 预览显示内容分类而非话题」的回归
      'src/utils/previewNoteTags.test.ts',
      // 视频号组件（2026-11-12）：归一化/校验/链接解析 + 端上 dsl-wechat-channel.js
      // 镜像对锁（mode 白名单 / card_radius 夹紧 / 降级链存在性）
      'src/components/page-builder/wechatChannel/*.test.ts',
      // 优惠券字号双名兼容（2026-11-17）：面板写新名 *_size、老 DSL 存旧名 *_font_size，
      // 锁「面额/标题/描述字号改了没反应」的回归
      'src/components/page-builder/coupon/*.test.ts',
      // 侧栏菜单门控 + 模块开关加载语义（2026-11-18）：
      // 锁「商业变现首次进入只剩 2 项、F5 才出 7 项」——开关未就绪必须 fail-open，
      // load() 失败不得置 loaded（否则整个会话不再重试）
      'src/layout/menuFilter.test.ts',
      'src/stores/feature-modules.load.spec.ts',
    ],
  },
})
