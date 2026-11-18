package com.miniprogram.controller;

import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.miniprogram.common.R;
import com.miniprogram.dto.TemplateVersionDTOs;
import com.miniprogram.entity.PageTemplateRef;
import com.miniprogram.service.TemplateVersionService;
import com.miniprogram.security.SecurityUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 模板版本 Controller（需求十：模板升版 / 差异可见 / 升级不影响已有页面）
 *
 * <p>2026-10-07。
 *
 * <p><b>权限口径</b>：
 * <ul>
 *   <li>读（列表 / 差异 / 过期页）→ {@code page:list}</li>
 *   <li>写（存版本 / 升级页面）→ {@code page:update}</li>
 * </ul>
 *
 * <p><b>🔴 为什么没有「一键全部升级」</b>：需求十要求「模板更新不能自动覆盖
 * 已有页面」。批量升级等于让用户在没逐页看过差异的情况下批量改内容 ——
 * 那正是需求要禁止的。只提供逐页升级。
 */
@Tag(name = "模板版本", description = "模板升版、版本差异、逐页升级")
@RestController
@RequestMapping("/api/v1/admin/page-templates")
@RequiredArgsConstructor
public class TemplateVersionController {

    private final TemplateVersionService versionService;

    @Operation(summary = "版本列表", description = "按版本号倒序；dslContent 可能较大，前端列表不要全量渲染")
    @GetMapping("/{templateId}/versions")
    @PreAuthorize("hasAuthority('page:list')")
    public R<IPage<TemplateVersionDTOs.VersionDTO>> listVersions(
            @PathVariable Long templateId,
            @RequestParam(defaultValue = "1") long current,
            @RequestParam(defaultValue = "20") long size) {
        return R.ok(versionService.listVersions(templateId, new Page<>(current, size)));
    }

    @Operation(summary = "版本详情", description = "含完整 DSL 快照")
    @GetMapping("/{templateId}/versions/{version}")
    @PreAuthorize("hasAuthority('page:list')")
    public R<TemplateVersionDTOs.VersionDTO> getVersion(
            @PathVariable Long templateId,
            @PathVariable Integer version) {
        TemplateVersionDTOs.VersionDTO dto = versionService.getVersion(templateId, version);
        return dto == null ? R.notFound("版本不存在") : R.ok(dto);
    }

    @Operation(
            summary = "存一个新版本",
            description = "changeSummary 必填（需求十：升版信息可见）。"
                    + "markStale 默认 true —— 只标记受影响页面为「待升级」，"
                    + "**不会自动改任何页面内容**")
    @PostMapping("/{templateId}/versions")
    @PreAuthorize("hasAuthority('page:update')")
    public R<TemplateVersionDTOs.VersionDTO> createVersion(
            @PathVariable Long templateId,
            @RequestBody TemplateVersionDTOs.CreateVersionDTO req) {
        return R.ok(versionService.createVersion(templateId, req, currentUserId()));
    }

    @Operation(
            summary = "版本差异",
            description = "fromVersion / toVersion 传 null 表示与「当前模板内容」比。"
                    + "返回增/删/改三清单；条数过多会截断并带 truncated 标记")
    @GetMapping("/{templateId}/diff")
    @PreAuthorize("hasAuthority('page:list')")
    public R<TemplateVersionDTOs.DiffDTO> diff(
            @PathVariable Long templateId,
            @RequestParam(required = false) Integer fromVersion,
            @RequestParam(required = false) Integer toVersion) {
        return R.ok(versionService.diff(templateId, fromVersion, toVersion));
    }

    @Operation(summary = "标记受影响页面为待升级", description = "不改变任何页面内容")
    @PostMapping("/{templateId}/mark-stale")
    @PreAuthorize("hasAuthority('page:update')")
    public R<Integer> markStale(@PathVariable Long templateId) {
        return R.ok(versionService.markStale(templateId));
    }

    @Operation(summary = "待升级页面列表", description = "套用了该模板但版本落后的页面")
    @GetMapping("/{templateId}/stale-pages")
    @PreAuthorize("hasAuthority('page:list')")
    public R<IPage<TemplateVersionDTOs.StalePageDTO>> stalePages(
            @PathVariable Long templateId,
            @RequestParam(defaultValue = "1") long current,
            @RequestParam(defaultValue = "20") long size) {
        return R.ok(versionService.listStalePages(templateId, new Page<PageTemplateRef>(current, size)));
    }

    @Operation(
            summary = "把某个页面升级到指定版本",
            description = "🔴 逐页升级，无批量接口。conflictPolicy 默认 keep —— "
                    + "keep 只更新版本号不动内容，overwrite 才会用模板内容覆盖")
    @PostMapping("/pages/{pageId}/upgrade")
    @PreAuthorize("hasAuthority('page:update')")
    public R<TemplateVersionDTOs.UpgradeResultDTO> upgradePage(
            @PathVariable Long pageId,
            @RequestBody TemplateVersionDTOs.UpgradePageDTO req) {
        return R.ok(versionService.upgradePage(pageId, req));
    }

    @Operation(summary = "某页面的模板来源与过期状态", description = "页面列表据此打「模板已更新」标")
    @GetMapping("/pages/{pageId}/source")
    @PreAuthorize("hasAuthority('page:list')")
    public R<TemplateVersionDTOs.StalePageDTO> pageSource(@PathVariable Long pageId) {
        TemplateVersionDTOs.StalePageDTO dto = versionService.pageStaleInfo(pageId);
        return dto == null ? R.notFound("该页面没有模板来源") : R.ok(dto);
    }

    /** 取当前登录人 ID；取不到就 null（版本记录允许无发布人） */
    private Long currentUserId() {
        try {
            return SecurityUtils.getCurrentUserId();
        } catch (Exception e) {
            return null;
        }
    }
}