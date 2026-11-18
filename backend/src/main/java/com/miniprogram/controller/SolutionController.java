package com.miniprogram.controller;

import com.miniprogram.common.R;
import com.miniprogram.dto.SolutionDTOs;
import com.miniprogram.entity.GlobalTheme;
import com.miniprogram.service.SolutionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 业务方案 Controller（工作台「业务用途与基础方案」的数据出口）
 *
 * <p>2026-10-07 基础方案流程升级新增。
 *
 * <p><b>权限</b>：全部挂 {@code page:list} / {@code page:update}。
 * 探查发现旧的 {@code PageTemplateController} <b>一个方法都没加权限注解</b>，
 * 那里本次不动（避免连带行为变化），但新接口按规范挂上。
 *
 * <p><b>🔴 只读与写入分离</b>（需求四「保存草稿」+ 需求五「用户确认后才应用」）：
 * <ul>
 *   <li>{@code GET /preview} —— dry-run，无副作用，可随便调</li>
 *   <li>{@code POST /apply} —— 真写库，且只写草稿</li>
 * </ul>
 */
@Tag(name = "业务方案", description = "基础方案选择、影响范围预览与应用")
@RestController
@RequestMapping("/api/v1/admin/solutions")
@RequiredArgsConstructor
public class SolutionController {

    private final SolutionService solutionService;

    @Operation(summary = "可用方案列表", description = "工作台方案选择区的数据源")
    @GetMapping
    @PreAuthorize("hasAuthority('page:list')")
    public R<List<SolutionDTOs.SolutionDTO>> list() {
        return R.ok(solutionService.listAvailable());
    }

    @Operation(summary = "方案详情", description = "含推荐页面/导航/主题/功能")
    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('page:list')")
    public R<SolutionDTOs.SolutionDTO> detail(@PathVariable Long id) {
        return R.ok(solutionService.getDetail(id));
    }

    @Operation(
            summary = "当前已采用的方案",
            description = "需求四「已有小程序进入工作台时加载当前配置，不重新初始化」。"
                    + "未套用过任何方案时返回 data=null，前端据此走首次引导")
    @GetMapping("/applied")
    @PreAuthorize("hasAuthority('page:list')")
    public R<SolutionDTOs.SolutionDTO> applied(@RequestParam(required = false) Long pageId) {
        return R.ok(solutionService.getCurrentApplied(pageId));
    }

    @Operation(
            summary = "套用影响范围预览（dry-run）",
            description = "无副作用。返回将新增/替换/保留/跳过的页面、导航与主题差异、阻断项")
    @PostMapping("/preview")
    @PreAuthorize("hasAuthority('page:list')")
    public R<SolutionDTOs.SolutionPreviewDTO> preview(@RequestBody SolutionDTOs.ApplyRequest req) {
        return R.ok(solutionService.previewApply(req));
    }

    @Operation(
            summary = "应用方案到草稿",
            description = "🔴 只写草稿，不发布线上。重复提交同一 clientRequestId 幂等")
    @PostMapping("/apply")
    @PreAuthorize("hasAuthority('page:update')")
    public R<SolutionDTOs.ApplyResultDTO> apply(@RequestBody SolutionDTOs.ApplyRequest req) {
        return R.ok(solutionService.apply(req));
    }

    /* ══════════════════════ 主题 ══════════════════════ */

    @Operation(summary = "主题预设列表", description = "简洁/温暖/商务等完整风格预设")
    @GetMapping("/themes")
    @PreAuthorize("hasAuthority('page:list')")
    public R<List<GlobalTheme>> themes() {
        return R.ok(solutionService.listThemes());
    }

    @Operation(summary = "按编码取主题")
    @GetMapping("/themes/{code}")
    @PreAuthorize("hasAuthority('page:list')")
    public R<GlobalTheme> theme(@PathVariable String code) {
        GlobalTheme t = solutionService.getThemeByCode(code);
        return t == null ? R.notFound("主题不存在") : R.ok(t);
    }
}