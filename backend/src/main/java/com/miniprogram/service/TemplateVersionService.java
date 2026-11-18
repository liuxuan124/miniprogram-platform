package com.miniprogram.service;

import com.miniprogram.dto.TemplateVersionDTOs;
import com.miniprogram.entity.PageTemplate;
import com.miniprogram.entity.PageTemplateRef;
import com.miniprogram.entity.PageTemplateVersion;
import com.baomidou.mybatisplus.core.metadata.IPage;

/**
 * 模板版本服务（需求十：模板可升版、差异可见、升级不影响已有页面）
 *
 * <p>2026-10-07 基础方案流程升级配套。
 *
 * <p><b>🔴 三条硬约束</b>（全部来自需求十原文）：
 * <ol>
 *   <li><b>升版不自动改页面</b> —— 只把引用该模板的页面标记 {@code is_stale=1}，
 *       由用户走升级流程。自动改 = 覆盖别人已经改过的页面内容。</li>
 *   <li><b>版本号严格递增且唯一</b> —— 表上有 {@code uk_tpl_ver(template_id,version,deleted)}，
 *       重复版本号会抛 DuplicateKey 而不是静默覆盖。</li>
 *   <li><b>差异要能落到字段级</b> —— 只回"有变化"用户无法判断要不要升，
 *       必须返回增/删/改的清单。</li>
 * </ol>
 */
public interface TemplateVersionService {

    /**
     * 模板版本列表（倒序）。
     *
     * @param templateId 模板 ID
     * @param page       分页
     */
    IPage<TemplateVersionDTOs.VersionDTO> listVersions(Long templateId, IPage<PageTemplateVersion> page);

    /** 取指定版本；不存在返回 null（不抛异常 —— 差异比较要能容错） */
    TemplateVersionDTOs.VersionDTO getVersion(Long templateId, Integer version);

    /**
     * 存一个新版本。
     *
     * <p>⚠️ **不自动把页面 is_stale 置 1** —— 只有显式调用
     * {@link #markStale(Long)} 才标记。存版本与标记是两步，
     * 因为「存了版本但运营还没决定要不要让页面升级」是真实存在的状态。
     */
    TemplateVersionDTOs.VersionDTO createVersion(Long templateId,
                                                 TemplateVersionDTOs.CreateVersionDTO req,
                                                 Long operatorId);

    /**
     * 两版本差异。
     *
     * @param fromVersion 基准版本；null 表示与「当前线上内容」比
     * @param toVersion   目标版本；null 表示与「当前模板实时内容」比
     */
    TemplateVersionDTOs.DiffDTO diff(Long templateId, Integer fromVersion, Integer toVersion);

    /**
     * 标记「引用此模板的页面已过期」。
     *
     * @return 受影响页面数
     */
    int markStale(Long templateId);

    /** 某模板下已过期（is_stale=1）的页面列表 */
    IPage<TemplateVersionDTOs.StalePageDTO> listStalePages(Long templateId, IPage<PageTemplateRef> page);

    /**
     * 用户把某个过期页面升级到目标版本。
     *
     * <p>⚠️ 逐页显式调用，**不做批量** —— 批量意味着用户在没看清差异的情况下
     * 一次性改掉 N 个页面的内容。
     *
     * @return 升级结果；页面不是该模板来源时返回失败（不抛异常）
     */
    TemplateVersionDTOs.UpgradeResultDTO upgradePage(Long pageId,
                                                     TemplateVersionDTOs.UpgradePageDTO req);

    /** 某页面是否已过期（前端据此在页面列表打标） */
    TemplateVersionDTOs.StalePageDTO pageStaleInfo(Long pageId);

    /** 取模板实时内容（供「与当前内容比」用） */
    PageTemplate currentTemplate(Long templateId);
}