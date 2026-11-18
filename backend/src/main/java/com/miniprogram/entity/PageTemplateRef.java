package com.miniprogram.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.miniprogram.common.BaseEntity;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * 页面 ← 模板 血缘 + 页面独立主题覆盖
 *
 * <p><b>为什么需要</b>：改造前 {@code mp_page} 完全没有任何 template 相关字段，
 * 页面与模板零关联 —— 「这个页面是从哪个模板来的、模板升版后要不要跟」无法回答，
 * 也就无法实现需求六/十的「模板实例化」与「模板升级」。
 *
 * <p><b>⚠️ 兼容原则</b>（需求十三）：
 * <ul>
 *   <li>全部字段可空 —— 存量手工建的页面没有血缘记录，行为不变</li>
 *   <li>不加外键 —— mp_page 是热表，外键会在删模板时阻塞或级联删页</li>
 *   <li>唯一键用 (page_id, deleted) 而非 (page_id)，与 mp_page.uk_path 同语义
 *       （否则软删记录会与新记录冲突）</li>
 * </ul>
 */
@Data
@EqualsAndHashCode(callSuper = true)
@TableName("mp_page_template_ref")
@Schema(description = "页面模板来源血缘与主题覆盖")
public class PageTemplateRef extends BaseEntity {

    @Schema(description = "mp_page.id")
    private Long pageId;

    @Schema(description = "冗余路径，便于跨租户解析引用")
    private String pagePath;

    @Schema(description = "来源模板 id，空=手工建页")
    private Long templateId;

    @Schema(description = "套用时的模板版本号")
    private Integer templateVersion;

    @Schema(description = "若由方案批量生成则记录方案")
    private Long solutionId;

    @Schema(description = "生成时的方案版本")
    private Integer solutionVersion;

    @Schema(description = "方案内的页面槽位 key（home/mine/login 等）")
    private String pageSlot;

    @Schema(description = "页面独立主题覆盖 JSON，空=跟随全局")
    private String themeOverride;

    @Schema(description = "模板已升版但页面未同步 1=是")
    private Integer isStale;
}