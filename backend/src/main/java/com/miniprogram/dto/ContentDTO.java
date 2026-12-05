package com.miniprogram.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/**
 * 内容文章创建/更新 DTO
 */
@Data
public class ContentDTO {

    /** 文章标题 */
    @NotBlank(message = "文章标题不能为空")
    @Size(max = 128, message = "文章标题最长128个字符")
    private String title;

    /** 内容形态 article=长文 note=笔记 moment=动态 video=视频 data=数据 */
    private String contentType;

    /** 分类ID */
    private Long categoryId;

    /** 封面图URL */
    private String coverImage;

    /** 视频地址 */
    private String videoUrl;

    /** 视频时长（秒） */
    private Integer videoDuration;

    /** 笔记多图 URL 列表 */
    private List<String> images;

    /** 资料附件列表 */
    private List<ContentAttachmentDTO> attachments;

    /** 文章摘要 */
    @Size(max = 512, message = "文章摘要最长512个字符")
    private String summary;

    /** SEO/分享标题 */
    @Size(max = 128, message = "SEO标题最长128个字符")
    private String seoTitle;

    /** SEO/分享描述 */
    @Size(max = 512, message = "SEO描述最长512个字符")
    private String seoDescription;

    /** 正文排版主题 */
    private String layoutTheme;

    /** 发现页展示 auto/full/duo */
    private String discoverLayout;

    /** 定时发布时间（ISO 字符串或 yyyy-MM-dd HH:mm:ss） */
    private String scheduledAt;

    /** 已上架覆盖确认（管理端二次确认标记，后端不拦） */
    private Boolean confirmOverwrite;

    /** 文章内容（富文本HTML） */
    private String content;

    /** 作者 */
    @Size(max = 64, message = "作者最长64个字符")
    private String author;

    /** 作者角色 owner/editor/contributor/user */
    private String authorRole;

    /** 可见性 public/member_only/removed */
    private String visibility;

    /** 审核状态 pending/machine_passed/approved/rejected/auto_blocked */
    private String auditStatus;

    /** 作者头像 URL */
    private String authorAvatar;

    /** 关联作者档案ID；非空时后端按档案回填 author/author_avatar/author_role */
    private Long authorId;

    /** 来源 */
    @Size(max = 128, message = "来源最长128个字符")
    private String source;

    /** 版权性质 original|reprint|compile */
    private String copyrightNature;

    /** 参考来源列表 */
    private List<String> copyrightSources;

    /** 转载授权说明/链接 */
    @Size(max = 512, message = "转载授权说明最长512个字符")
    private String reprintAuthorization;

    /** 标签列表 */
    private List<String> tags;

    /** 点赞量（运营填写，展示用） */
    private Integer likeCount;

    /** 收藏量（运营填写，展示用） */
    private Integer favoriteCount;

    /** 排序值 */
    private Integer sortOrder;

    /** 频道置顶 0/1 */
    private Integer isPinned;

    /** 首页推荐 0/1 */
    private Integer isRecommended;

    /** 单篇评论是否展示 0/1（默认 1） */
    private Integer commentVisible;

    /** 单篇是否允许发表评论 0/1（默认 1） */
    private Integer commentEnabled;

    /** 星球专属 0/1 */
    private Integer planetExclusive;

    /** 所属星球 ID（communities.id） */
    private String planetId;
}
