package com.miniprogram.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.miniprogram.common.BaseEntity;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * 业务搭建方案（solution）
 *
 * <p>2026-10-07「小程序基础方案 → 页面搭建 → 检查发布」流程升级新增。
 *
 * <p><b>它是什么</b>：一组完整的搭建配方 —— 页面计划 + 导航 + 推荐主题 +
 * 品牌建议 + 功能开关 + 身份展示规则。用户在工作台选定方案后，系统按
 * page_plan 生成页面草稿，并把 nav_plan 写入导航配置。
 *
 * <p><b>与模板的关系</b>（需求一要求严格区分的五层）：
 * <ul>
 *   <li>页面类型 = 页面承担的功能（home/mine/login/list/detail/search）</li>
 *   <li>页面模板 = 布局、模块结构和默认文案（mp_page_template + version）</li>
 *   <li>视觉主题 = 颜色/圆角/字号/密度（mp_global_theme）</li>
 *   <li><b>业务方案 = 本实体，一组页面模板+导航+主题+功能配置</b></li>
 *   <li>页面实例 = 用户实际搭建的 mp_page（血缘记在 mp_page_template_ref）</li>
 * </ul>
 *
 * <p><b>⚠️ 关键约束</b>：
 * theme_plan 只是「推荐」，{@code authoritative=false} 表示不强制覆盖品牌主色
 * —— 需求七明确「模板推荐主题不能偷偷覆盖品牌」。
 */
@Data
@EqualsAndHashCode(callSuper = true)
@TableName("mp_solution")
@Schema(description = "业务搭建方案")
public class Solution extends BaseEntity {

    @Schema(description = "方案编码，租户内唯一")
    private String code;

    @Schema(description = "方案名称")
    private String name;

    @Schema(description = "方案说明")
    private String description;

    @Schema(description = "营销场景 knowledge/retail/local/campaign/content")
    private String scene;

    @Schema(description = "行业编码")
    private String industryCode;

    @Schema(description = "1=上架 0=下架")
    private Integer status;

    @Schema(description = "平台预置 1=不可删除")
    private Integer isSystem;

    @Schema(description = "方案封面")
    private String thumbnail;

    @Schema(description = "封面来源 screenshot=真实截图 / skeleton=结构示意")
    private String coverKind;

    @Schema(description = "代表色")
    private String colors;

    @Schema(description = "标签，逗号分隔")
    private String tags;

    @Schema(description = "页面计划 JSON：[{key,name,pageType,dsl,nav}]")
    private String pagePlan;

    @Schema(description = "导航目标结构 JSON")
    private String navPlan;

    @Schema(description = "推荐主题 JSON：{themeCode, authoritative}")
    private String themePlan;

    @Schema(description = "品牌配置建议值 JSON")
    private String brandPlan;

    @Schema(description = "推荐功能开关 JSON")
    private String pluginPlan;

    @Schema(description = "身份展示规则 JSON：{guest:[],user:[],member:[]}")
    private String identityPlan;

    @Schema(description = "当前生效版本号")
    private Integer currentVersion;

    @Schema(description = "排序")
    private Integer sortOrder;

    @Schema(description = "被套用次数")
    private Integer appliedCount;

    @Schema(description = "租户ID")
    private Long tenantId;
}