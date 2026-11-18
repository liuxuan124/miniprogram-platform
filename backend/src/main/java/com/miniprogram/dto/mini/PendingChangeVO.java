package com.miniprogram.dto.mini;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
@Schema(description = "单条待发布改动")
public class PendingChangeVO {

    @Schema(description = "稳定标识：site:* 或 page:{id}")
    private String changeId;

    @Schema(description = "site | page")
    private String type;

    @Schema(description = "页面 ID（type=page）")
    private Long pageId;

    @Schema(description = "名称")
    private String name;

    @Schema(description = "路径")
    private String path;

    @Schema(description = "统一状态 draft/pending/live/offline/archived")
    private String status;

    @Schema(description = "说明")
    private String summary;

    @Schema(description = "草稿中变更的配置键（type=site）")
    private List<String> changedKeys = new ArrayList<>();

    /**
     * 是否会随本次发布上线。
     *
     * 🔴 2026-10-12 加：`listPendingChanges` 原来遍历**所有页面**，
     * 而真正执行发布的 `buildPreflight()` 只遍历**底部导航绑定的页面**。
     * 两个口径不一致的后果（生产现场）：工作台显示「未发布改动 2 项」，
     * 点发布却被后端拒（「没有可发布的改动」）—— 因为那 2 项是**未被导航绑定**的
     * 历史页面（首页 1 / 暖阁首页 21 有未发布版本），本来就不会随发布上线。
     * 加这个字段让前端能如实说清"哪些会随发布上线、哪些不会"。
     */
    @Schema(description = "是否会随本次发布上线（未绑定的页面不会）")
    private Boolean publishable;
}
