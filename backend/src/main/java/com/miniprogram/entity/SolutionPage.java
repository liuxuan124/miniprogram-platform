package com.miniprogram.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.miniprogram.common.BaseEntity;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * 方案已应用到哪些页（影响范围计算与回滚依据）
 *
 * <p><b>为什么需要</b>（需求十二）：
 * 「修改基础方案时展示受影响页面及独立改动，不把后续装修内容直接重置」
 * —— 要算影响范围，就必须知道当前配置由哪次方案套用生成、
 * 每个槽位当时是「新建」还是「替换」。本表就是这份账。
 *
 * <p><b>⚠️ 与 mp_page_template_ref 的分工</b>：
 * 本表记「方案层面」的血缘（含 apply_action，可回滚）；
 * {@link PageTemplateRef} 记「模板层面」的血缘（含 is_stale，用于升级提醒）。
 * 一次方案套用会同时写这两张表。
 */
@Data
@EqualsAndHashCode(callSuper = true)
@TableName("mp_solution_page")
@Schema(description = "方案已应用页面记录")
public class SolutionPage extends BaseEntity {

    @Schema(description = "mp_solution.id")
    private Long solutionId;

    @Schema(description = "方案版本")
    private Integer solutionVersion;

    @Schema(description = "生成的 mp_page.id")
    private Long pageId;

    @Schema(description = "方案内页面槽位 key")
    private String pageSlot;

    @Schema(description = "apply 动作 create=新建 / replace=替换 / keep=保留原样")
    private String applyAction;

    @Schema(description = "冗余路径")
    private String pagePath;
}