package com.miniprogram.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * 单篇文章评论控制更新 DTO
 */
@Data
@Schema(description = "单篇文章评论控制")
public class ContentCommentControlDTO {

    @Schema(description = "单篇是否展示评论：1展示 0隐藏", example = "1")
    private Integer commentVisible;

    @Schema(description = "单篇是否允许发表评论：1允许 0关闭", example = "1")
    private Integer commentEnabled;
}
