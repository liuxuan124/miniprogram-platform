package com.miniprogram.service;

import com.miniprogram.dto.SolutionDTOs;
import com.miniprogram.entity.GlobalTheme;
import com.miniprogram.entity.Solution;

import java.util.List;

/**
 * 业务方案 Service（基础方案 → 页面搭建 → 检查发布 流程的中枢）
 *
 * <p>2026-10-07 新增。对应需求五「业务用途与方案推荐」与需求十二「应用到页面搭建」。
 *
 * <p><b>核心约束</b>（全部来自需求原文，不是设计偏好）：
 * <ol>
 *   <li>套用<b>只写草稿</b>，绝不发布线上（需求五末条「切换方案不直接发布线上」）</li>
 *   <li>必须先 {@link #previewApply} 看清影响范围，再 {@link #apply}</li>
 *   <li>不自动重复创建已有页面；路径冲突/引用问题要在 preview 阶段就报出来</li>
 *   <li>模板升级不自动覆盖已有页面</li>
 * </ol>
 */
public interface SolutionService {

    /* ---------------- 查询 ---------------- */

    /** 全部上架方案（工作台方案选择区） */
    List<SolutionDTOs.SolutionDTO> listAvailable();

    /** 方案详情 */
    SolutionDTOs.SolutionDTO getDetail(Long id);

    /**
     * 当前小程序已采用的方案。
     *
     * <p>需求四：「已有小程序进入工作台时加载当前配置，<b>不重新初始化</b>」。
     * 实现口径：从 mp_solution_page 反查 —— 有记录就是已套用过的方案。
     *
     * @return 未套用过任何方案时返回 {@code null}（前端据此走「首次进入」引导）
     */
    SolutionDTOs.SolutionDTO getCurrentApplied(Long pageId);

    /* ---------------- dry-run ---------------- */

    /**
     * 套用影响范围预览（不写库）。
     *
     * <p>需求五：「已有小程序展示新增、替换、保留的配置及影响范围。
     * 不自动重复创建已有页面。检查路径冲突和页面引用。」
     */
    SolutionDTOs.SolutionPreviewDTO previewApply(SolutionDTOs.ApplyRequest req);

    /* ---------------- 执行 ---------------- */

    /**
     * 应用方案到草稿。
     *
     * <p><b>⚠️ 只写草稿</b>：新建页面 status=0，新建页面版本 status=0（草稿），
     * 导航写 site_builder_draft 而非 live。要上线必须走既有发布链路。
     */
    SolutionDTOs.ApplyResultDTO apply(SolutionDTOs.ApplyRequest req);

    /* ---------------- 主题 ---------------- */

    /** 全部主题预设 */
    List<GlobalTheme> listThemes();

    /** 按编码取主题；不存在返回 null（调用方需回落全局默认） */
    GlobalTheme getThemeByCode(String code);

    /**
     * 物化一份主题到 miniappThemeConfig。
     *
     * <p><b>为什么还要物化</b>：小程序端 {@code utils/theme.js} 只认
     * {@code miniappThemeConfig} 这个 key，迁移期保持双写。
     * 待小程序端改为读本接口后可收敛。
     */
    void materializeThemeToConfig(String themeCode);
}