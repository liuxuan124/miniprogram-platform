package com.miniprogram.dto.mini;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
@Schema(description = "待发布改动列表")
public class PendingChangesVO {

    @Schema(description = "站点草稿是否有改动")
    private boolean siteDraftChanged;

    @Schema(description = "改动条目")
    private List<PendingChangeVO> items = new ArrayList<>();

    @Schema(description = "总数")
    private int total;

    /**
     * 其中**会随本次发布上线**的条数（站点草稿 + 被底部导航绑定的页面）。
     *
     * 🔴 2026-10-12 加：`total` 会把"未被导航绑定的页面有未发布版本"也算进去，
     * 而发布流程只发绑定页 —— 两者不一致时前端会显示"有 N 项待发布"却发不出去。
     * 前端应优先用这个字段判断"能不能发布"，`total` 仅作参考。
     */
    @Schema(description = "其中会随本次发布上线的条数")
    private int publishableTotal;
}
