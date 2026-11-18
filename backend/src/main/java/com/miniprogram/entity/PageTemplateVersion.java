package com.miniprogram.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.miniprogram.common.BaseEntity;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * 页面模板版本（补 mp_page_template 原地覆盖的空缺）
 *
 * <p><b>为什么需要</b>：改造前 {@code PageTemplateServiceImpl.update()} 是
 * {@code updateById} 原地覆盖 —— 改一次模板，旧 DSL 永久丢失，
 * 已采用该模板的页面无法回溯「它当初长什么样」。
 *
 * <p><b>与模板的关系</b>：mp_page_template 是「模板当前态」，
 * 本表是「模板历史」。current_version 指向当前发布版本。
 *
 * <p><b>⚠️ 模板升级不自动覆盖页面</b>（需求十）：
 * 模板升版后，引用它的页面在 {@code mp_page_template_ref.is_stale}
 * 被标记为 1，由用户走升级流程（看差异 → 选保留/采用 → 应用草稿 → 发布），
 * 绝不在后台悄悄改用户已搭建的页面。
 */
@Data
@EqualsAndHashCode(callSuper = true)
@TableName("mp_page_template_version")
@Schema(description = "页面模板版本")
public class PageTemplateVersion extends BaseEntity {

    @Schema(description = "mp_page_template.id")
    private Long templateId;

    @Schema(description = "版本号，从 1 递增")
    private Integer version;

    @Schema(description = "该版本完整 DSL 快照")
    private String dslContent;

    @Schema(description = "模块显隐/顺序/文案配置 JSON")
    private String moduleConfig;

    @Schema(description = "该版本附带主题 JSON")
    private String themeSnapshot;

    @Schema(description = "变更摘要（升级时展示给用户）")
    private String changeSummary;

    @Schema(description = "变更类型 major=不兼容 / minor=兼容 / patch=修辞")
    private String changeKind;

    @Schema(description = "0=草稿 1=已发布 2=已回滚")
    private Integer status;

    @Schema(description = "发布时间")
    private java.time.LocalDateTime publishedAt;

    @Schema(description = "发布人")
    private Long publisherId;
}