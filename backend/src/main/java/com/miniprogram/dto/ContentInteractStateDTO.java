package com.miniprogram.dto;

import lombok.Data;

@Data
public class ContentInteractStateDTO {
    private Long contentId;
    private Integer likeCount;
    private Integer favoriteCount;
    private Integer commentCount;
    private Boolean liked;
    private Boolean favorited;
    /** 两级联动后：当前文章是否展示评论区 */
    private Boolean commentVisible;
    /** 两级联动后：当前文章是否允许发表评论 */
    private Boolean commentEnabled;
}
