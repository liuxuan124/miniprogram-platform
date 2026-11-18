package com.miniprogram.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * 模板版本 DTO（需求十：升版 / 差异 / 升级）
 *
 * <p>2026-10-07。
 *
 * <p><b>设计要点</b>：差异必须<b>落到字段级</b>（增/删/改三清单）。
 * 只回一个 {@code changed: true} 用户没法判断"要不要升"——
 * 需求十要的是「升版信息与差异可见」。
 */
public class TemplateVersionDTOs {

    private TemplateVersionDTOs() {
    }

    /** 版本项 */
    @Data
    @Schema(description = "模板版本")
    public static class VersionDTO {
        @Schema(description = "版本记录 ID")
        private Long id;
        @Schema(description = "模板 ID")
        private Long templateId;
        @Schema(description = "版本号，从 1 递增")
        private Integer version;
        @Schema(description = "变更摘要")
        private String changeSummary;
        @Schema(description = "变更类型 major/minor/patch")
        private String changeKind;
        @Schema(description = "状态 0=草稿 1=已发布 2=已回滚")
        private Integer status;
        @Schema(description = "发布时间")
        private LocalDateTime publishedAt;
        @Schema(description = "该版本完整 DSL（列表接口不返回，避免包过大）")
        private String dslContent;
        @Schema(description = "内容字节数（列表页展示用）")
        private Integer dslSize;
        /** 🔴 由服务端计算，不由前端算：前端算的口径会与后端不一致 */
        @Schema(description = "相对上一版的变更条数")
        private Integer changeCount;
    }

    /** 存版本请求 */
    @Data
    @Schema(description = "新建模板版本")
    public static class CreateVersionDTO {
        @Schema(description = "DSL 快照")
        private String dslContent;
        @Schema(description = "模块配置")
        private String moduleConfig;
        @Schema(description = "主题快照")
        private String themeSnapshot;
        @Schema(description = "变更摘要（必填 —— 升版信息可见是需求十的核心）")
        private String changeSummary;
        @Schema(description = "变更类型 major/minor/patch，缺省 minor")
        private String changeKind = "minor";
        @Schema(description = "是否标记引用页面为过期，缺省 true")
        private Boolean markStale = Boolean.TRUE;
    }

    /** 单条差异 */
    @Data
    @Schema(description = "字段级差异")
    public static class DiffItem {
        @Schema(description = "JSON 路径，如 components[2].props.title")
        private String path;
        @Schema(description = "变更类型 added/removed/changed")
        private String kind;
        @Schema(description = "旧值（changed/removed 时有值）")
        private Object before;
        @Schema(description = "新值（added/changed 时有值）")
        private Object after;
    }

    /** 差异结果 */
    @Data
    @Schema(description = "两版本差异")
    public static class DiffDTO {
        @Schema(description = "是否真的有差异（避免与下面的 changed 列表同名，故叫 hasChanges）")
        private Boolean hasChanges;
        @Schema(description = "基准版本（null=与当前模板内容比）")
        private Integer fromVersion;
        @Schema(description = "目标版本（null=与当前模板内容比）")
        private Integer toVersion;
        @Schema(description = "基准侧说明，如「当前模板内容」")
        private String fromLabel;
        @Schema(description = "目标侧说明，如「v3」")
        private String toLabel;
        @Schema(description = "新增项")
        private List<DiffItem> added = new ArrayList<>();
        @Schema(description = "删除项")
        private List<DiffItem> removed = new ArrayList<>();
        @Schema(description = "修改项")
        private List<DiffItem> modified = new ArrayList<>();
        /**
         * 🔴 差异条数很多时**必须截断**，否则 500 个组件的模板会返回一个
         * 几 MB 的 JSON —— 前端直接卡死。
         * 完整差异请走 exportDiff。
         */
        @Schema(description = "是否因过多而被截断")
        private Boolean truncated = Boolean.FALSE;
        @Schema(description = "截断前的真实条数")
        private Integer totalCount;
    }

    /** 过期页面项 */
    @Data
    @Schema(description = "已过期的页面")
    public static class StalePageDTO {
        @Schema(description = "页面 ID")
        private Long pageId;
        @Schema(description = "页面名")
        private String pageName;
        @Schema(description = "页面路径")
        private String pagePath;
        @Schema(description = "套用时的模板版本")
        private Integer templateVersion;
        @Schema(description = "模板当前最新版本")
        private Integer latestVersion;
        @Schema(description = "落后几个版本")
        private Integer behindBy;
        @Schema(description = "页面是否已被后续手工改动（true=升级会覆盖改动）")
        private Boolean hasUserEdits;
        @Schema(description = "页面发布状态")
        private String status;
    }

    /** 升级请求 */
    @Data
    @Schema(description = "把页面升级到指定模板版本")
    public static class UpgradePageDTO {
        @Schema(description = "目标版本号")
        private Integer targetVersion;
        /**
         * 页面在套用后被改过时的处理：
         * keep=保留页面改动只更新版本号 / overwrite=用模板内容覆盖
         * 🔴 缺省 keep —— 升级不该默认丢弃别人的编辑。
         */
        @Schema(description = "覆盖策略 keep/overwrite，缺省 keep")
        private String conflictPolicy = "keep";
    }

    /** 升级结果 */
    @Data
    @Schema(description = "升级结果")
    public static class UpgradeResultDTO {
        @Schema(description = "是否成功")
        private Boolean success;
        @Schema(description = "页面 ID")
        private Long pageId;
        @Schema(description = "原版本")
        private Integer fromVersion;
        @Schema(description = "新版本")
        private Integer toVersion;
        @Schema(description = "是否覆盖了页面改动（overwrite 时才为 true）")
        private Boolean overwroteEdits;
        @Schema(description = "失败原因")
        private String message;
        @Schema(description = "恢复方式")
        private String recovery;
    }
}