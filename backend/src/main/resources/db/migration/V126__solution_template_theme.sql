-- ═══════════════════════════════════════════════════════════════════════
-- V126: 基础方案 / 页面模板版本 / 模板血缘 / 全局主题
--
-- 背景（2026-10-07「小程序基础方案 → 页面搭建 → 检查发布」完整流程升级）：
--   核实发现四块地基全缺，导致工作台无法落地：
--     1. 没有任何「业务方案」实体 —— 一组页面模板+导航+主题+功能的配方无处存
--     2. mp_page_template 无版本列，update() 是原地覆盖（改一次旧 DSL 永久丢失）
--     3. mp_page 无 template_id / template_version —— 页面与模板零血缘
--     4. 主题散在 mp_system_config 的 3 个 JSON blob 里，无统一真源、无圆角/字号等设计 token
--
-- ⚠️ 兼容原则（需求十三）：
--   · 全部新表，不改 mp_page / mp_page_template 的既有列语义
--   · 所有新列可空，不动现有页面数据
--   · 不覆盖任何已有页面，不改 path / id
--   · 幂等：全部 IF NOT EXISTS + information_schema 判存，可重复执行
--
-- 编号说明：V121 有意空缺（V122 注释记录被并行会话占用），
--          V126 经 `ls | grep -E "^V12[0-9]__" | sort -V` 确认未被占用。
-- ═══════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────
-- 表1：mp_solution —— 业务方案（一套完整搭建配方）
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mp_solution (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    code             VARCHAR(64)  NOT NULL                COMMENT '方案编码，租户内唯一',
    name             VARCHAR(128) NOT NULL                COMMENT '方案名称',
    description      VARCHAR(512) NULL                    COMMENT '方案说明',
    scene            VARCHAR(32)  NOT NULL DEFAULT 'content'
                     COMMENT '营销场景 knowledge/retail/local/campaign/content',
    industry_code    VARCHAR(32)  NULL                    COMMENT '行业编码，取 IndustryCode 语义',
    status           TINYINT      NOT NULL DEFAULT 1      COMMENT '1=上架可选用 0=下架',
    is_system        TINYINT      NOT NULL DEFAULT 0      COMMENT '平台预置 1=是（不可删除）',
    thumbnail        VARCHAR(512) NULL                    COMMENT '方案封面（真实截图优先）',
    cover_kind       VARCHAR(16)  NOT NULL DEFAULT 'skeleton'
                     COMMENT '截图来源 screenshot=真实截图 / skeleton=结构示意',
    colors           VARCHAR(64)  NULL                    COMMENT '方案代表色（单色）',
    tags             VARCHAR(256) NULL                    COMMENT '标签，逗号分隔',
    -- 方案内容：一页完整配方，apply 时按它建页 + 写配置
    page_plan        JSON         NOT NULL                COMMENT '页面计划 [{key,name,pageType,dsl,nav}]',
    nav_plan         JSON         NULL                    COMMENT '导航目标结构 tabbarItems',
    theme_plan       JSON         NULL                    COMMENT '推荐主题（不等于强制，用户可改）',
    brand_plan       JSON         NULL                    COMMENT '品牌配置建议值（可选收录）',
    plugin_plan      JSON         NULL                    COMMENT '推荐功能开关 {key:bool}',
    identity_plan    JSON         NULL                    COMMENT '身份展示规则 {guest:[],member:[]}',
    current_version  INT          NOT NULL DEFAULT 1      COMMENT '当前生效版本号',
    sort_order       INT          NOT NULL DEFAULT 0      COMMENT '排序',
    applied_count    INT          NOT NULL DEFAULT 0      COMMENT '被套用次数（统计用）',
    tenant_id        BIGINT       NOT NULL DEFAULT 1      COMMENT '租户ID',
    create_time      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    create_by        BIGINT NULL,
    update_by        BIGINT NULL,
    deleted          TINYINT      NOT NULL DEFAULT 0,
    UNIQUE KEY uk_solution_code (tenant_id, code, deleted),
    KEY idx_solution_scene (scene),
    KEY idx_solution_tenant (tenant_id),
    KEY idx_solution_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='业务搭建方案（一组页面模板+导航+主题+功能）';

-- ───────────────────────────────────────────────────────────────────────
-- 表2：mp_page_template_version —— 页面模板版本（补原地覆盖的空缺）
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mp_page_template_version (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    template_id     BIGINT      NOT NULL                COMMENT 'mp_page_template.id',
    version         INT         NOT NULL                COMMENT '版本号，从 1 递增',
    dsl_content     JSON        NOT NULL                COMMENT '该版本完整 DSL 快照',
    module_config   JSON        NULL                    COMMENT '模块显隐/顺序/文案配置',
    theme_snapshot  JSON        NULL                    COMMENT '该版本附带主题',
    change_summary  VARCHAR(500) NULL                   COMMENT '变更摘要（升级时展示）',
    change_kind     VARCHAR(16)  NOT NULL DEFAULT 'minor'
                    COMMENT '变更类型 major=不兼容/minor=兼容/patch=修辞',
    status          TINYINT      NOT NULL DEFAULT 0      COMMENT '0=草稿 1=已发布 2=已回滚',
    published_at    DATETIME NULL,
    publisher_id    BIGINT NULL,
    create_time     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    create_by       BIGINT NULL,
    update_by       BIGINT NULL,
    deleted         TINYINT      NOT NULL DEFAULT 0,
    UNIQUE KEY uk_tpl_ver (template_id, version, deleted),
    KEY idx_tpl_ver_tpl (template_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='页面模板版本';

-- ───────────────────────────────────────────────────────────────────────
-- 表3：mp_page_template_ref —— 页面 ← 模板 血缘（补 mp_page 无来源的空缺）
--   ⚠️ 不加外键：mp_page 是热表，外键会在删除模板时阻塞或级联删页
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mp_page_template_ref (
    id                BIGINT AUTO_INCREMENT PRIMARY KEY,
    page_id           BIGINT      NOT NULL              COMMENT 'mp_page.id',
    page_path         VARCHAR(255) NULL                 COMMENT '冗余路径，便于跨租户解析引用',
    template_id       BIGINT NULL                       COMMENT '来源模板，空=手工建页',
    template_version  INT NULL                          COMMENT '套用时的模板版本号',
    solution_id       BIGINT NULL                       COMMENT '若由方案批量生成则记录方案',
    solution_version  INT NULL                          COMMENT '生成时的方案版本',
    page_slot         VARCHAR(64) NULL                  COMMENT '方案内的页面槽位 key（如 home/mine/login）',
    theme_override    JSON        NULL                  COMMENT '页面独立主题覆盖（空=跟随全局）',
    is_stale          TINYINT      NOT NULL DEFAULT 0    COMMENT '模板已升版但页面未同步 1=是',
    create_time       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    create_by         BIGINT NULL,
    update_by         BIGINT NULL,
    deleted           TINYINT      NOT NULL DEFAULT 0,
    -- ⚠️ 一个页面只能有一个模板来源，但 UNIQUE(page_id) 会让软删记录冲突
    --    → 用 (page_id, deleted) 组合，语义与 mp_page.uk_path 一致
    UNIQUE KEY uk_page_ref (page_id, deleted),
    KEY idx_ref_tpl (template_id),
    KEY idx_ref_solution (solution_id),
    KEY idx_ref_stale (is_stale)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='页面模板来源血缘与主题覆盖';

-- ───────────────────────────────────────────────────────────────────────
-- 表4：mp_global_theme —— 全局主题（收敛散在 3 个 JSON blob 的主题真源）
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mp_global_theme (
    id                    BIGINT AUTO_INCREMENT PRIMARY KEY,
    code                  VARCHAR(64)  NOT NULL        COMMENT '主题编码',
    name                  VARCHAR(128) NOT NULL        COMMENT '主题名',
    description           VARCHAR(512) NULL            COMMENT '风格说明',
    -- 颜色
    primary_color         VARCHAR(16)  NOT NULL DEFAULT '#C2410C' COMMENT '品牌主色',
    secondary_color       VARCHAR(16)  NULL            COMMENT '辅助色',
    page_bg_color         VARCHAR(16)  NULL            COMMENT '页面背景',
    surface_color         VARCHAR(16)  NULL            COMMENT '卡片/表面色',
    text_color            VARCHAR(16)  NULL            COMMENT '主文字色',
    text_secondary_color  VARCHAR(16)  NULL            COMMENT '次要文字色',
    border_color          VARCHAR(16)  NULL            COMMENT '边框色',
    tab_bar_active_color  VARCHAR(16)  NULL            COMMENT 'Tab 选中色',
    nav_bar_color         JSON         NULL            COMMENT '{frontColor,backgroundColor}',
    -- 设计 token（原 JSON blob 里完全没有的能力）
    radius_base           INT          NULL            COMMENT '圆角基准 px',
    radius_scale          VARCHAR(16)  NULL            COMMENT '圆角刻度 sm/md/lg/xl',
    font_scale            VARCHAR(16)  NULL            COMMENT '字号刻度 compact/normal/relaxed',
    line_height           DECIMAL(4,2) NULL            COMMENT '全局行高',
    spacing_scale         VARCHAR(16)  NULL            COMMENT '间距刻度',
    icon_style           VARCHAR(16)  NULL            COMMENT '图标风格 line/filled/round',
    density               VARCHAR(16)  NULL            COMMENT '内容密度 compact/normal/relaxed',
    tokens                JSON         NULL            COMMENT '扩展 token（键值对，三端统一消费）',
    preview_config        JSON         NULL            COMMENT '风格预览用（对照色板等）',
    is_system             TINYINT      NOT NULL DEFAULT 0 COMMENT '平台预置 1=是',
    sort_order            INT          NOT NULL DEFAULT 0,
    tenant_id             BIGINT       NOT NULL DEFAULT 1,
    create_time           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    create_by             BIGINT NULL,
    update_by             BIGINT NULL,
    deleted               TINYINT      NOT NULL DEFAULT 0,
    UNIQUE KEY uk_theme_code (tenant_id, code, deleted),
    KEY idx_theme_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='全局主题（颜色+圆角+字号+密度）';

-- ───────────────────────────────────────────────────────────────────────
-- ALTER：补 mp_page_template 缺的列（全部可空/带默认，不动既有数据）
-- ───────────────────────────────────────────────────────────────────────
SET @db = DATABASE();

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'mp_page_template' AND COLUMN_NAME = 'current_version');
SET @sql = IF(@col_exists = 0,
    'ALTER TABLE mp_page_template ADD COLUMN current_version INT NOT NULL DEFAULT 0 COMMENT ''当前发布版本号'' AFTER sort_order',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'mp_page_template' AND COLUMN_NAME = 'is_system');
SET @sql = IF(@col_exists = 0,
    'ALTER TABLE mp_page_template ADD COLUMN is_system TINYINT NOT NULL DEFAULT 0 COMMENT ''平台预置 1=不可删'' AFTER current_version',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'mp_page_template' AND COLUMN_NAME = 'status');
SET @sql = IF(@col_exists = 0,
    'ALTER TABLE mp_page_template ADD COLUMN status TINYINT NOT NULL DEFAULT 1 COMMENT ''1=上架 0=下架'' AFTER is_system',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'mp_page_template' AND COLUMN_NAME = 'page_type');
SET @sql = IF(@col_exists = 0,
    'ALTER TABLE mp_page_template ADD COLUMN page_type VARCHAR(32) NULL COMMENT ''适配页面类型 home/mine/login/list/detail/search/empty'' AFTER category',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'mp_page_template' AND COLUMN_NAME = 'purpose');
SET @sql = IF(@col_exists = 0,
    'ALTER TABLE mp_page_template ADD COLUMN purpose VARCHAR(256) NULL COMMENT ''用途说明（不得与实际结构不符）'' AFTER page_type',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'mp_page_template' AND COLUMN_NAME = 'required_modules');
SET @sql = IF(@col_exists = 0,
    'ALTER TABLE mp_page_template ADD COLUMN required_modules JSON NULL COMMENT ''必需模块 [{type,label,fixed}]'' AFTER purpose',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'mp_page_template' AND COLUMN_NAME = 'data_dependencies');
SET @sql = IF(@col_exists = 0,
    'ALTER TABLE mp_page_template ADD COLUMN data_dependencies JSON NULL COMMENT ''数据/功能依赖 [{key,label,required}]'' AFTER required_modules',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'mp_page_template' AND COLUMN_NAME = 'theme_code');
SET @sql = IF(@col_exists = 0,
    'ALTER TABLE mp_page_template ADD COLUMN theme_code VARCHAR(64) NULL COMMENT ''推荐主题（用户可改，不强制）'' AFTER data_dependencies',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ⚠️ tenant_id：V55 已给mp_page_template 加过该列，但 Entity 缺字段导致读不出。
--    这里只补 Entity 侧（下一步做），DDL 不动 —— 避免重复 ADD COLUMN 报错。

-- ───────────────────────────────────────────────────────────────────────
-- 表5：mp_solution_page —— 方案已应用到哪些页（血缘 + 影响范围计算）
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mp_solution_page (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    solution_id      BIGINT      NOT NULL           COMMENT 'mp_solution.id',
    solution_version INT         NOT NULL DEFAULT 1 COMMENT '方案版本',
    page_id          BIGINT      NOT NULL           COMMENT '生成的 mp_page.id',
    page_slot        VARCHAR(64) NULL               COMMENT '方案内页面槽位 key',
    apply_action     VARCHAR(16) NOT NULL DEFAULT 'create'
                     COMMENT 'apply 动作 create=新建 replace=替换 keep=保留原样',
    page_path        VARCHAR(255) NULL              COMMENT '冗余路径',
    create_time      DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time      DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    create_by        BIGINT NULL,
    update_by        BIGINT NULL,
    deleted          TINYINT     NOT NULL DEFAULT 0,
    KEY idx_sp_solution (solution_id),
    KEY idx_sp_page (page_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='方案已应用页面记录（影响范围与回滚依据）';