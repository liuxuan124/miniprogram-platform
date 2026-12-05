package com.miniprogram.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * 全局评论控制配置 DTO（存储于 mp_system_config，key=comment_control_config）
 */
@Data
@Schema(description = "全局评论控制配置")
public class CommentControlConfigDTO {

    @Schema(description = "全局是否展示评论区", example = "true")
    private Boolean showComments;

    @Schema(description = "全局是否允许发表评论", example = "true")
    private Boolean allowComment;

    @Schema(description = "新评论是否先审后发（true=待审隐藏，false=安全检测通过后直接展示）", example = "true")
    private Boolean auditRequired;

    public static CommentControlConfigDTO defaults() {
        CommentControlConfigDTO dto = new CommentControlConfigDTO();
        dto.setShowComments(true);
        dto.setAllowComment(true);
        dto.setAuditRequired(true);
        return dto;
    }
}
