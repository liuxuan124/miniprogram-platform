package com.miniprogram.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 业务方案 DTO 集合
 *
 * <p>2026-10-07 基础方案流程升级。
 *
 * <p><b>设计要点</b>（对应需求四/五/十二）：
 * <ul>
 *   <li>{@code SolutionDTO} —— 工作台方案列表与详情的统一出口</li>
 *   <li>{@code SolutionPreviewDTO} —— <b>dry-run 差异</b>：套用前算清
 *       「会新增什么/替换什么/保留什么/有什么冲突」，用户确认后才apply</li>
 *   <li>{@code ApplyResultDTO} —— 套用结果，必须能明确说出成功/失败/跳过，
 *       且失败项要给出恢复方式（需求五「应用失败时提供明确结果和恢复方式」）</li>
 * </ul>
 */
public class SolutionDTOs {

    private SolutionDTOs() {
    }

    /** 方案列表项 / 详情 */
    @Data
    @Schema(description = "业务方案")
    public static class SolutionDTO {
        @Schema(description = "方案 ID")
        private Long id;
        @Schema(description = "方案编码")
        private String code;
        @Schema(description = "方案名称")
        private String name;
        @Schema(description = "方案说明")
        private String description;
        @Schema(description = "营销场景")
        private String scene;
        @Schema(description = "行业编码")
        private String industryCode;
        @Schema(description = "封面")
        private String thumbnail;
        @Schema(description = "封面来源 screenshot/skeleton")
        private String coverKind;
        @Schema(description = "代表色")
        private String colors;
        @Schema(description = "标签列表")
        private List<String> tags = new ArrayList<>();
        @Schema(description = "版本号")
        private Integer version;
        @Schema(description = "平台预置")
        private Boolean systemPreset;
        @Schema(description = "上架状态")
        private Boolean available;
        @Schema(description = "被套用次数")
        private Integer appliedCount;

        /* ---- 推荐内容（需求五：每种方案要说明推荐了什么） ---- */
        @Schema(description = "推荐页面清单 [{key,name,pageType}]")
        private List<Map<String, Object>> recommendedPages = new ArrayList<>();
        @Schema(description = "推荐导航结构")
        private List<Map<String, Object>> recommendedNav = new ArrayList<>();
        @Schema(description = "推荐主题编码")
        private String recommendedThemeCode;
        @Schema(description = "推荐主题名称")
        private String recommendedThemeName;
        @Schema(description = "推荐业务功能 [{key,label,required,enabled}]")
        private List<Map<String, Object>> recommendedFeatures = new ArrayList<>();
        @Schema(description = "待配置的数据源与入口 [{key,label,required}]")
        private List<Map<String, Object>> pendingItems = new ArrayList<>();
        @Schema(description = "身份展示规则 {guest:[],user:[],member:[]}")
        private Map<String, List<String>> identityRules = new java.util.LinkedHashMap<>();
    }

    /**
     * 方案套用前的影响范围预览（dry-run）
     *
     * <p>需求五：「已有小程序展示新增、替换、保留的配置及影响范围。
     * 不自动重复创建已有页面。检查路径冲突和页面引用。用户确认后才应用到草稿。」
     */
    @Data
    @Schema(description = "方案套用影响范围预览（dry-run，不写库）")
    public static class SolutionPreviewDTO {
        @Schema(description = "方案 ID")
        private Long solutionId;
        @Schema(description = "方案名称")
        private String solutionName;
        @Schema(description = "这是首次套用（无历史）")
        private Boolean firstApply;

        @Schema(description = "将新建的页面 [{slot,name,path,pageType,action=create}]")
        private List<PlanItemDTO> willCreate = new ArrayList<>();
        @Schema(description = "将替换的页面 [{slot,name,path,action=replace,hasUserEdits}]")
        private List<PlanItemDTO> willReplace = new ArrayList<>();
        @Schema(description = "将保留的页面 [{slot,name,path,reason}]")
        private List<PlanItemDTO> willKeep = new ArrayList<>();
        @Schema(description = "将跳过的页面 [{slot,name,path,reason}]")
        private List<PlanItemDTO> willSkip = new ArrayList<>();

        @Schema(description = "🔴 阻断项 [{code,message,fix}]——有阻断则不允许应用")
        private List<IssueDTO> blockers = new ArrayList<>();
        @Schema(description = "风险提醒 [{code,message}]")
        private List<IssueDTO> warnings = new ArrayList<>();

        @Schema(description = "导航变更 {before:[],after:[]}")
        private Map<String, Object> navDiff = new java.util.LinkedHashMap<>();
        @Schema(description = "主题变更 {before:{...},after:{...}}")
        private Map<String, Object> themeDiff = new java.util.LinkedHashMap<>();
        @Schema(description = "功能开关变更 {key:{label,before,after}}")
        private Map<String, Object> featureDiff = new java.util.LinkedHashMap<>();
        @Schema(description = "受影响但已有独立改动的页面 [{pageId,name,independentKeys}]")
        private List<Map<String, Object>> affectedWithIndependentEdits = new ArrayList<>();

        @Schema(description = "是否可应用（blockers 为空即可）")
        private Boolean applicable;

        /* ── 2026-10-07 第一步「业务方案与能力」：范围回显 + 能力预演 ──────────
         * 工作台第①步的应用范围固定为「方案标识 + 业务能力」，
         * 这三个字段把**本次预演实际覆盖的范围**回显给前端，
         * 前端据此确认"这一步不会动页面/导航/主题"，而不是只在 UI 上藏起来。 */
        @Schema(description = "本次预演是否包含页面计划")
        private Boolean withPages;
        @Schema(description = "本次预演是否包含导航")
        private Boolean withNav;
        @Schema(description = "本次预演是否包含主题")
        private Boolean withTheme;

        @Schema(description = "能力变化预演 {enable:[{key,label}],disable:[...],keep:[...]}")
        private Map<String, Object> capabilityDiff = new java.util.LinkedHashMap<>();
    }

    /** 单个页面计划项 */
    @Data
    @Schema(description = "页面计划项")
    public static class PlanItemDTO {
        @Schema(description = "方案内槽位 key")
        private String slot;
        @Schema(description = "页面名称")
        private String name;
        @Schema(description = "页面路径")
        private String path;
        @Schema(description = "页面类型")
        private String pageType;
        @Schema(description = "动作 create/replace/keep/skip")
        private String action;
        @Schema(description = "已有页面 ID（replace/keep 时有值）")
        private Long pageId;
        @Schema(description = "该页是否有用户后续改动（replace 时会丢失）")
        private Boolean hasUserEdits;
        @Schema(description = "保留/跳过原因")
        private String reason;
    }

    /** 问题项（阻断/风险通用） */
    @Data
    @Schema(description = "问题项")
    public static class IssueDTO {
        @Schema(description = "稳定检查码，前端可按码定位")
        private String code;
        @Schema(description = "级别 blocking/warning")
        private String level;
        @Schema(description = "说明")
        private String message;
        @Schema(description = "修复入口（路由或操作描述）")
        private String fix;
    }

    /** 套用请求 */
    @Data
    @Schema(description = "套用方案请求")
    public static class ApplyRequest {
        @Schema(description = "方案 ID")
        private Long solutionId;
        /**
         * 是否应用**页面计划**（建页 / 替换页）。
         *
         * <p>🔴 默认 {@code true}：老调用方（完整套用）行为完全不变。
         * 工作台第①步「业务方案与能力」传 {@code false} —— 那一步只保存方案标识与业务能力，
         * 建页属于后续步骤。默认值必须是 true，否则改这一处会把既有调用方的行为一起改掉。</p>
         */
        @Schema(description = "是否应用页面计划（默认 true）")
        private Boolean withPages = Boolean.TRUE;
        @Schema(description = "是否套用导航")
        private Boolean withNav = Boolean.TRUE;
        @Schema(description = "是否套用推荐主题（false=保留当前品牌色）")
        private Boolean withTheme = Boolean.FALSE;
        /**
         * 本次要**开启**的能力 key（后台 plugins 的能力键，如 member / product）。
         *
         * <p>🔴 保守语义：**只改显式列出的 key**，其余条目原样保留。
         * 不因为"方案推荐"就自动关闭用户已开启的能力 —— 关闭必须由用户明确选择。</p>
         */
        @Schema(description = "本次要开启的业务能力 key")
        private List<String> enableCapabilities = new ArrayList<>();
        @Schema(description = "本次要关闭的业务能力 key")
        private List<String> disableCapabilities = new ArrayList<>();
        @Schema(description = "要应用的槽位（空=全部）")
        private List<String> slots = new ArrayList<>();
        @Schema(description = "对有用户改动的页面的处理 keep=保留 / overwrite=覆盖")
        private String conflictPolicy = "keep";
        @Schema(description = "幂等键，重复提交同一 key 只生效一次")
        private String clientRequestId;
        @Schema(description = "期望的当前状态版本（乐观锁，防并发覆盖）")
        private Integer expectedRevision;
    }

    /** 套用结果 */
    @Data
    @Schema(description = "套用方案结果")
    public static class ApplyResultDTO {
        @Schema(description = "是否全部成功")
        private Boolean success;
        @Schema(description = "新建成功的页 [{slot,name,pageId,path}]")
        private List<PlanItemDTO> created = new ArrayList<>();
        @Schema(description = "替换成功的页")
        private List<PlanItemDTO> replaced = new ArrayList<>();
        @Schema(description = "保留的页")
        private List<PlanItemDTO> kept = new ArrayList<>();
        @Schema(description = "失败项 [{slot,name,message,recovery}]")
        private List<FailureDTO> failed = new ArrayList<>();
        @Schema(description = "本次实际改动的业务能力项数（开启 + 关闭）")
        private Integer capabilitiesChanged;
        @Schema(description = "恢复方式说明（部分失败时必填）")
        private String recoveryHint;
        @Schema(description = "是否已写入草稿（恒为 true：套用只进草稿，不发布）")
        private Boolean draftOnly = Boolean.TRUE;
    }

    /** 失败项 */
    @Data
    @Schema(description = "失败项")
    public static class FailureDTO {
        @Schema(description = "槽位")
        private String slot;
        @Schema(description = "页面名")
        private String name;
        @Schema(description = "失败原因")
        private String message;
        @Schema(description = "恢复方式")
        private String recovery;
    }
}