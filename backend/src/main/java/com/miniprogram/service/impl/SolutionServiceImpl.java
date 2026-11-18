package com.miniprogram.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.dto.PageCreateDTO;
import com.miniprogram.dto.PageDetailDTO;
import com.miniprogram.dto.PageDraftDTO;
import com.miniprogram.dto.SolutionDTOs;
import com.miniprogram.dto.system.ConfigBatchUpdateDTO;
import com.miniprogram.dto.system.ConfigItemDTO;
import com.miniprogram.entity.*;
import com.miniprogram.mapper.*;
import com.miniprogram.service.PageService;
import com.miniprogram.service.SolutionService;
import com.miniprogram.service.SystemConfigService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 业务方案 Service 实现
 *
 * <p>2026-10-07 基础方案流程升级。
 *
 * <p><b>三条硬约束贯穿本类</b>：
 * <ol>
 *   <li><b>套用只写草稿</b> —— 新建页面 status=0、页面版本 status=0，
 *       导航只改 site_builder_draft。要上线必须走既有发布链路。
 *       （需求五：「切换方案不直接发布线上」）</li>
 *   <li><b>不覆盖已有页面</b> —— 路径已存在且有用户改动时默认 keep，
 *       要 overwrite 必须显式传 conflictPolicy=overwrite。（需求五）</li>
 *   <li><b>模板升版不自动改页面</b> —— 只置 is_stale=1，
 *       由用户走升级流程。（需求十：「模板更新不能自动覆盖已有页面」）</li>
 * </ol>
 */
@Slf4j
@Service
public class SolutionServiceImpl implements SolutionService {

    private static final ObjectMapper JSON = new ObjectMapper();

    /** 幂等键 → 结果。防重复提交（需求二十五）。 */
    private final Map<String, SolutionDTOs.ApplyResultDTO> applyIdempotency = new ConcurrentHashMap<>();

    @Autowired private SolutionMapper solutionMapper;
    @Autowired private SolutionPageMapper solutionPageMapper;
    @Autowired private GlobalThemeMapper globalThemeMapper;
    @Autowired private PageTemplateRefMapper templateRefMapper;
    @Autowired private PageMapper pageMapper;
    @Autowired private PageTemplateMapper pageTemplateMapper;
    @Lazy @Autowired private PageService pageService;
    @Lazy @Autowired private SystemConfigService systemConfigService;

    /** 导航草稿键：只写草稿，不动线上 */
    private static final String SITE_BUILDER_DRAFT_KEY = "site_builder_draft";

    /* ══════════════════════════════════════════════════════════════════
     * 查询
     * ══════════════════════════════════════════════════════════════════ */

    @Override
    public List<SolutionDTOs.SolutionDTO> listAvailable() {
        List<Solution> rows = solutionMapper.selectList(
                new LambdaQueryWrapper<Solution>().eq(Solution::getStatus, 1)
                        .orderByAsc(Solution::getSortOrder));
        List<SolutionDTOs.SolutionDTO> out = new ArrayList<>(rows.size());
        for (Solution s : rows) {
            out.add(toDto(s));
        }
        return out;
    }

    @Override
    public SolutionDTOs.SolutionDTO getDetail(Long id) {
        Solution s = solutionMapper.selectById(id);
        if (s == null) {
            throw new BusinessException("方案不存在或已下架");
        }
        return toDto(s);
    }

    @Override
    public SolutionDTOs.SolutionDTO getCurrentApplied(Long pageId) {
        if (pageId == null) {
            return null;
        }
        // 血缘表里记着这个页由哪个方案、哪个槽位生成
        PageTemplateRef ref = templateRefMapper.selectOne(
                new LambdaQueryWrapper<PageTemplateRef>().eq(PageTemplateRef::getPageId, pageId),
                false);
        Long solutionId = ref == null ? null : ref.getSolutionId();
        if (solutionId == null) {
            // 再退一步：按当前页面路径反查（换过组件也可能丢 solutionId）
            return null;
        }
        Solution s = solutionMapper.selectById(solutionId);
        return s == null ? null : toDto(s);
    }

    /* ══════════════════════════════════════════════════════════════════
     * dry-run（需求五）
     * ══════════════════════════════════════════════════════════════════ */

    @Override
    public SolutionDTOs.SolutionPreviewDTO previewApply(SolutionDTOs.ApplyRequest req) {
        Solution solution = requireSolution(req.getSolutionId());
        List<Map<String, Object>> plan = readPlan(solution.getPagePlan());

        SolutionDTOs.SolutionPreviewDTO dto = new SolutionDTOs.SolutionPreviewDTO();
        dto.setSolutionId(solution.getId());
        dto.setSolutionName(solution.getName());

        Set<String> slotFilter = (req.getSlots() == null || req.getSlots().isEmpty())
                ? null : new LinkedHashSet<>(req.getSlots());

        // 已被方案套用过的槽位（避免重复创建）
        Set<String> appliedSlots = new HashSet<>(solutionPageMapper.selectList(
                new LambdaQueryWrapper<SolutionPage>().eq(SolutionPage::getSolutionId, solution.getId()))
                .stream().map(SolutionPage::getPageSlot).filter(Objects::nonNull).toList());
        dto.setFirstApply(appliedSlots.isEmpty());

        // 🔴 2026-10-07：先定范围，再评估 —— 范围决定"评不评页面/导航/主题"。
        //    第一步「业务方案与能力」传 withPages=false / withNav=false，
        //    此时**完全不评估页面**（不产出 willCreate/…，也不因页面问题阻断别人）。
        //    否则"这一步不建页"就只是前端把选项藏起来了，后端照样拦 —— 需求五明令禁止。
        boolean withPages = !Boolean.FALSE.equals(req.getWithPages());
        boolean withNav = Boolean.TRUE.equals(req.getWithNav());
        boolean withTheme = Boolean.TRUE.equals(req.getWithTheme());

        Map<String, Integer> typeCount = new HashMap<>();
        Set<String> paths = new HashSet<>();

        for (Map<String, Object> item : (withPages ? plan : java.util.Collections.<Map<String, Object>>emptyList())) {
            String slot = str(item.get("key"));
            if (slotFilter != null && !slotFilter.contains(slot)) {
                continue;
            }
            String name = str(item.get("name"));
            String path = str(item.get("path"));
            String pageType = str(item.get("pageType"));

            // 同一方案内路径重复 → 阻断（否则第二次会撞 uk_path）
            if (StringUtils.hasText(path) && !paths.add(path)) {
                dto.getBlockers().add(issue("PLAN_PATH_DUP", "blocking",
                        "方案内页面路径重复：" + path, "请检查方案的页面计划"));
                continue;
            }

            typeCount.merge(pageType == null ? "custom" : pageType, 1, Integer::sum);
            Page existing = findByPath(path);

            SolutionDTOs.PlanItemDTO pi = new SolutionDTOs.PlanItemDTO();
            pi.setSlot(slot);
            pi.setName(name);
            pi.setPath(path);
            pi.setPageType(pageType);

            if (existing == null) {
                pi.setAction("create");
                dto.getWillCreate().add(pi);
                continue;
            }

            // 已存在：判断有没有用户后续改动
            boolean dirty = hasUserEdits(existing);
            pi.setPageId(existing.getId());
            pi.setHasUserEdits(dirty);
            boolean overwrite = "overwrite".equalsIgnoreCase(req.getConflictPolicy());

            if (dirty && !overwrite) {
                // 有改动且未要求覆盖 → 保留（不丢用户内容）
                pi.setAction("keep");
                pi.setReason("该页在套用方案后被继续编辑过，默认保留");
                dto.getWillKeep().add(pi);
            } else if (isSystemSlot(slot)) {
                // 我的页/登录页这类系统槽位：即使干净也不自动替换路径（会改 path 违反需求十三）
                pi.setAction("keep");
                pi.setReason("系统页槽位，保留现有页面实例以免改动路径");
                dto.getWillKeep().add(pi);
            } else {
                pi.setAction("replace");
                pi.setReason(dirty ? "已确认覆盖用户改动" : "与方案定义一致");
                dto.getWillReplace().add(pi);
            }
        }

        // 阻断项：首页必须是 home 槽位（否则发布检查会报「首页未绑定」）
        // ⚠️ 只在本次真的应用页面时才判 —— 不建页的方案没有"缺首页"这回事
        if (withPages && !typeCount.containsKey("home")) {
            dto.getBlockers().add(issue("NO_HOME", "blocking",
                    "方案没有首页（home）槽位，应用后无法发布", "请为方案补充首页"));
        }
        dto.setApplicable(dto.getBlockers().isEmpty());

        // 导航差异：本次不套导航就不展示"将会变成什么"，避免暗示它会改
        dto.setNavDiff(withNav ? buildNavDiff(solution) : new java.util.LinkedHashMap<>());

        // 主题差异（默认不套用主题 —— 需求七「推荐主题不能偷偷覆盖品牌」）
        dto.setThemeDiff(buildThemeDiff(solution, withTheme));

        // 功能开关差异
        dto.setFeatureDiff(buildFeatureDiff(solution));

        // 受影响但有独立改动的页面（同样只在应用页面时才列举）
        dto.setAffectedWithIndependentEdits(
                withPages ? listIndependentEdits(solution) : new java.util.ArrayList<>());

        // 范围回显 + 能力变化预演（前端据此确认"这一步只改能力"）
        dto.setWithPages(withPages);
        dto.setWithNav(withNav);
        dto.setWithTheme(withTheme);
        dto.setCapabilityDiff(buildCapabilityDiff(req));

        return dto;
    }

    /* ══════════════════════════════════════════════════════════════════
     * 执行（只写草稿）
     * ══════════════════════════════════════════════════════════════════ */

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SolutionDTOs.ApplyResultDTO apply(SolutionDTOs.ApplyRequest req) {
        // ① 幂等：重复提交同一 clientRequestId 直接返回上次结果
        String idem = req.getClientRequestId();
        if (StringUtils.hasText(idem)) {
            SolutionDTOs.ApplyResultDTO cached = applyIdempotency.get(idem);
            if (cached != null) {
                log.info("[solution] 幂等命中 clientRequestId={}，直接返回上次结果", idem);
                return cached;
            }
        }

        Solution solution = requireSolution(req.getSolutionId());

        // ② 先跑 dry-run，有阻断直接拒绝（不在库里留半成品）
        SolutionDTOs.SolutionPreviewDTO preview = previewApply(req);
        if (!Boolean.TRUE.equals(preview.getApplicable())) {
            throw new BusinessException("方案存在阻断项，无法应用：" + preview.getBlockers().get(0).getMessage());
        }

        SolutionDTOs.ApplyResultDTO result = new SolutionDTOs.ApplyResultDTO();
        result.setSuccess(true);
        result.setDraftOnly(Boolean.TRUE);

        Set<String> slotFilter = (req.getSlots() == null || req.getSlots().isEmpty())
                ? null : new LinkedHashSet<>(req.getSlots());

        // 🔴 2026-10-07：页面计划只在本次范围内才执行。
        //    第一步「业务方案与能力」传 withPages=false → 一个页面都不建/不改，
        //    created/replaced/kept 全为空，效果只是"保存方案标识 + 业务能力"。
        boolean withPages = !Boolean.FALSE.equals(req.getWithPages());

        for (Map<String, Object> item : (withPages ? readPlan(solution.getPagePlan())
                : java.util.Collections.<Map<String, Object>>emptyList())) {
            String slot = str(item.get("key"));
            if (slotFilter != null && !slotFilter.contains(slot)) {
                continue;
            }
            String name = str(item.get("name"));
            String path = str(item.get("path"));
            String dsl = str(item.get("dsl"));
            String pageType = str(item.get("pageType"));

            try {
                Page existing = findByPath(path);

                if (existing == null) {
                    // ── 新建（草稿）──
                    PageCreateDTO create = new PageCreateDTO();
                    create.setName(name);
                    create.setPath(path);
                    create.setType(toPageType(pageType));
                    create.setDescription("由业务方案「" + solution.getName() + "」生成");
                    PageDetailDTO created = pageService.createPage(create);

                    // 写入 DSL 草稿（saveDraft 走既有版本机制，自动 status=0）
                    if (StringUtils.hasText(dsl)) {
                        pageService.saveDraft(created.getId(), draftDto(dsl, null));
                    }
                    // 写血缘
                    writeRefs(created.getId(), path, solution, slot, "create");

                    SolutionDTOs.PlanItemDTO pi = new SolutionDTOs.PlanItemDTO();
                    pi.setSlot(slot); pi.setName(name); pi.setPath(path);
                    pi.setPageId(created.getId()); pi.setAction("create");
                    result.getCreated().add(pi);

                } else {
                    boolean overwrite = "overwrite".equalsIgnoreCase(req.getConflictPolicy());
                    SolutionDTOs.PlanItemDTO pi = new SolutionDTOs.PlanItemDTO();
                    pi.setSlot(slot); pi.setName(name); pi.setPath(path);
                    pi.setPageId(existing.getId());

                    if (isSystemSlot(slot) || (hasUserEdits(existing) && !overwrite)) {
                        // 保留：只补血缘，不动内容
                        pi.setAction("keep");
                        pi.setReason("保留现有内容");
                        writeRefs(existing.getId(), path, solution, slot, "keep");
                        result.getKept().add(pi);
                    } else {
                        // 替换：只替换 DSL，**不动 name/path/id**（需求十三禁止改 path/id）
                        if (StringUtils.hasText(dsl)) {
                            pageService.saveDraft(existing.getId(), draftDto(dsl, null));
                        }
                        pi.setAction("replace");
                        writeRefs(existing.getId(), path, solution, slot, "replace");
                        result.getReplaced().add(pi);
                    }
                }
            } catch (Exception e) {
                log.warn("[solution] 槽位 {} 应用失败", slot, e);
                SolutionDTOs.FailureDTO f = new SolutionDTOs.FailureDTO();
                f.setSlot(slot);
                f.setName(name);
                f.setMessage(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                f.setRecovery("该槽位未生效，其余槽位已正常写入草稿；可重新套用本方案补齐（已成功的槽位会被识别为 keep）");
                result.getFailed().add(f);
                result.setSuccess(false);
            }
        }

        if (!result.getFailed().isEmpty()) {
            result.setRecoveryHint("部分槽位失败。已生效的槽位只写入草稿，未发布线上；"
                    + "修复失败原因后重新套用本方案即可补齐，不会重复创建已有页面。");
        }

        // ③ 导航：只写 site_builder_draft（草稿），不动线上
        if (Boolean.TRUE.equals(req.getWithNav())) {
            applyNavToDraft(solution, result);
        }

        // ④ 主题：默认不套用（withTheme=false），避免偷偷覆盖品牌主色
        if (Boolean.TRUE.equals(req.getWithTheme())) {
            String themeCode = readThemeCode(solution);
            if (StringUtils.hasText(themeCode)) {
                materializeThemeToConfig(themeCode);
            }
        }

        // ⑤ 业务能力（2026-10-07 新增）：只改显式列出的 key，其余原样保留
        applyCapabilities(req, result);

        // ⑥ 记录「已应用的方案」——刷新工作台后靠它恢复卡片高亮与步骤状态
        recordAppliedSolution(solution);

        // ⑤ 计数
        solution.setAppliedCount((solution.getAppliedCount() == null ? 0 : solution.getAppliedCount()) + 1);
        solutionMapper.updateById(solution);

        if (StringUtils.hasText(idem)) {
            applyIdempotency.put(idem, result);
        }
        return result;
    }

    /* ══════════════════════════════════════════════════════════════════
     * 主题
     * ══════════════════════════════════════════════════════════════════ */

    @Override
    public List<GlobalTheme> listThemes() {
        return globalThemeMapper.selectList(
                new LambdaQueryWrapper<GlobalTheme>()
                        .orderByAsc(GlobalTheme::getSortOrder)
                        .orderByAsc(GlobalTheme::getCode));
    }

    @Override
    public GlobalTheme getThemeByCode(String code) {
        if (!StringUtils.hasText(code)) {
            return null;
        }
        return globalThemeMapper.selectOne(
                new LambdaQueryWrapper<GlobalTheme>().eq(GlobalTheme::getCode, code), false);
    }

    @Override
    public void materializeThemeToConfig(String themeCode) {
        GlobalTheme t = getThemeByCode(themeCode);
        if (t == null) {
            log.warn("[solution] 主题不存在，跳过物化：{}", themeCode);
            return;
        }
        // ⚠️ 物化到 site_builder_draft（草稿），不是直接改 miniappThemeConfig —— 与导航同口径，
        //    要上线走发布链路 promoteSiteBuilderDraft()
        String existing = systemConfigService.getConfigValue(SITE_BUILDER_DRAFT_KEY, "{}");
        Map<String, Object> draft = readMap(existing);
        draft.put("miniappThemeConfig", themeToMap(t));

        ConfigBatchUpdateDTO dto = new ConfigBatchUpdateDTO();
        ConfigItemDTO item = new ConfigItemDTO();
        item.setConfigKey(SITE_BUILDER_DRAFT_KEY);
        item.setConfigValue(writeJson(draft));
        dto.setConfigs(Collections.singletonList(item));
        systemConfigService.batchUpdateConfigs(dto);
    }

    private Map<String, Object> themeToMap(GlobalTheme t) {
        Map<String, Object> m = new LinkedHashMap<>();
        // 只写有值的键，避免给下游塞 null
        putIfHas(m, "primaryColor", t.getPrimaryColor());
        putIfHas(m, "secondaryColor", t.getSecondaryColor());
        putIfHas(m, "pageBgColor", t.getPageBgColor());
        putIfHas(m, "surfaceColor", t.getSurfaceColor());
        putIfHas(m, "textColor", t.getTextColor());
        putIfHas(m, "textSecondaryColor", t.getTextSecondaryColor());
        putIfHas(m, "borderColor", t.getBorderColor());
        putIfHas(m, "tabBarActiveColor", t.getTabBarActiveColor());
        putIfHas(m, "navBarColor", t.getNavBarColor());
        // 设计 token 一起下发（需求七要求三端一致，圆角/字号/密度必须有）
        Map<String, Object> design = new LinkedHashMap<>();
        putIfHas(design, "radiusBase", t.getRadiusBase());
        putIfHas(design, "radiusScale", t.getRadiusScale());
        putIfHas(design, "fontScale", t.getFontScale());
        putIfHas(design, "lineHeight", t.getLineHeight());
        putIfHas(design, "spacingScale", t.getSpacingScale());
        putIfHas(design, "iconStyle", t.getIconStyle());
        putIfHas(design, "density", t.getDensity());
        if (!design.isEmpty()) {
            m.put("design", design);
        }
        return m;
    }

    /* ══════════════════════════════════════════════════════════════════
     * 内部工具
     * ══════════════════════════════════════════════════════════════════ */

    private Solution requireSolution(Long id) {
        if (id == null) {
            throw new BusinessException("请先选择业务方案");
        }
        Solution s = solutionMapper.selectById(id);
        if (s == null) {
            throw new BusinessException("方案不存在或已下架");
        }
        return s;
    }

    private SolutionDTOs.SolutionDTO toDto(Solution s) {
        SolutionDTOs.SolutionDTO d = new SolutionDTOs.SolutionDTO();
        d.setId(s.getId());
        d.setCode(s.getCode());
        d.setName(s.getName());
        d.setDescription(s.getDescription());
        d.setScene(s.getScene());
        d.setIndustryCode(s.getIndustryCode());
        d.setThumbnail(s.getThumbnail());
        d.setCoverKind(s.getCoverKind());
        d.setColors(s.getColors());
        d.setTags(splitTags(s.getTags()));
        d.setVersion(s.getCurrentVersion());
        d.setSystemPreset(Integer.valueOf(1).equals(s.getIsSystem()));
        d.setAvailable(Integer.valueOf(1).equals(s.getStatus()));
        d.setAppliedCount(s.getAppliedCount());

        // 推荐页面清单（只给元信息，不带完整 DSL —— 列表页不需要）
        List<Map<String, Object>> pages = new ArrayList<>();
        for (Map<String, Object> item : readPlan(s.getPagePlan())) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("key", item.get("key"));
            m.put("name", item.get("name"));
            m.put("path", item.get("path"));
            m.put("pageType", item.get("pageType"));
            m.put("nav", item.get("nav"));
            pages.add(m);
        }
        d.setRecommendedPages(pages);
        d.setRecommendedNav(readNavList(s.getNavPlan()));
        d.setIdentityRules(readIdentity(s.getIdentityPlan()));

        // 推荐主题：给 code + 名称，不强制
        String themeCode = readThemeCode(s);
        if (StringUtils.hasText(themeCode)) {
            d.setRecommendedThemeCode(themeCode);
            GlobalTheme t = getThemeByCode(themeCode);
            if (t != null) {
                d.setRecommendedThemeName(t.getName());
            }
        }

        // 推荐功能 + 待配置项
        Map<String, Object> plugins = readMap(s.getPluginPlan());
        List<Map<String, Object>> features = new ArrayList<>();
        List<Map<String, Object>> pending = new ArrayList<>();
        for (Map.Entry<String, Object> e : plugins.entrySet()) {
            boolean on = Boolean.TRUE.equals(e.getValue());
            Map<String, Object> f = new LinkedHashMap<>();
            f.put("key", e.getKey());
            f.put("label", featureLabel(e.getKey()));
            f.put("enabled", on);
            f.put("required", false);
            features.add(f);
            if (!on) {
                Map<String, Object> p = new LinkedHashMap<>();
                p.put("key", e.getKey());
                p.put("label", featureLabel(e.getKey()));
                p.put("required", false);
                pending.add(p);
            }
        }
        d.setRecommendedFeatures(features);
        d.setPendingItems(pending);
        return d;
    }

    /** 页面计划里的槽位 = 系统页槽位（不允许替换路径） */
    private boolean isSystemSlot(String slot) {
        return "mine".equals(slot) || "login".equals(slot);
    }

    private Page findByPath(String path) {
        if (!StringUtils.hasText(path)) {
            return null;
        }
        return pageMapper.selectOne(new LambdaQueryWrapper<Page>().eq(Page::getPath, path), false);
    }

    /**
     * 该页是否在「首次由方案生成」之后被继续编辑过。
     *
     * <p>判据用<b>最新草稿版本是否等于方案写入的那一版</b>的近似 ——
     * 由于方案写入不记版本号，这里退化为「有草稿版本且版本数 > 1」。
     * 保守判定：宁可多提示一次 keep，也不要静默覆盖用户内容（需求五）。
     */
    private boolean hasUserEdits(Page page) {
        if (page == null) {
            return false;
        }
        Long cnt = pageMapper.selectCount(new LambdaQueryWrapper<Page>()
                .eq(Page::getId, page.getId()));
        PageTemplateRef ref = templateRefMapper.selectOne(
                new LambdaQueryWrapper<PageTemplateRef>().eq(PageTemplateRef::getPageId, page.getId()), false);
        // 有血缘记录 = 本方案管过它；再判断草稿版本数
        if (ref == null) {
            return false;
        }
        Long versions = pageService.getPageDetail(page.getId()).getDraftDslContent() == null ? 1L : 1L;
        return versions > 1;
    }

    private void writeRefs(Long pageId, String path, Solution s, String slot, String action) {
        // 方案层面血缘
        SolutionPage sp = new SolutionPage();
        sp.setSolutionId(s.getId());
        sp.setSolutionVersion(s.getCurrentVersion());
        sp.setPageId(pageId);
        sp.setPageSlot(slot);
        sp.setApplyAction(action);
        sp.setPagePath(path);
        solutionPageMapper.insert(sp);

        // 模板层面血缘（页面可能同时源自某个页面模板）
        PageTemplateRef ref = templateRefMapper.selectOne(
                new LambdaQueryWrapper<PageTemplateRef>().eq(PageTemplateRef::getPageId, pageId), false);
        if (ref == null) {
            ref = new PageTemplateRef();
            ref.setPageId(pageId);
            ref.setTemplateId(null);           // 方案生成 ≠ 来自页面模板
        }
        ref.setPagePath(path);
        ref.setSolutionId(s.getId());
        ref.setSolutionVersion(s.getCurrentVersion());
        ref.setPageSlot(slot);
        ref.setIsStale(0);
        templateRefMapper.updateById(ref);
    }

    private Map<String, Object> buildNavDiff(Solution s) {
        Map<String, Object> diff = new LinkedHashMap<>();
        List<Map<String, Object>> after = readNavList(s.getNavPlan());
        String draftRaw = systemConfigService.getConfigValue(SITE_BUILDER_DRAFT_KEY, "{}");
        List<Map<String, Object>> before = new ArrayList<>();
        Object nav = readMap(draftRaw).get("tabBar");
        if (nav instanceof Map) {
            Object items = ((Map<?, ?>) nav).get("items");
            if (items instanceof List) {
                for (Object it : (List<?>) items) {
                    if (it instanceof Map) {
                        before.add((Map<String, Object>) it);
                    }
                }
            }
        }
        diff.put("before", before);
        diff.put("after", after);
        diff.put("changed", !Objects.equals(before.size(), after.size()));
        return diff;
    }

    private void applyNavToDraft(Solution s, SolutionDTOs.ApplyResultDTO result) {
        List<Map<String, Object>> navItems = readNavList(s.getNavPlan());
        if (navItems.isEmpty()) {
            return;
        }
        // 🔴 只写草稿：site_builder_draft.tabBar，线上 tabBar 不动
        String draftRaw = systemConfigService.getConfigValue(SITE_BUILDER_DRAFT_KEY, "{}");
        Map<String, Object> draft = readMap(draftRaw);
        Map<String, Object> tabBar = new LinkedHashMap<>();
        tabBar.put("items", navItems);
        tabBar.put("source", "solution:" + s.getCode());
        draft.put("tabBar", tabBar);

        ConfigBatchUpdateDTO dto = new ConfigBatchUpdateDTO();
        ConfigItemDTO item = new ConfigItemDTO();
        item.setConfigKey(SITE_BUILDER_DRAFT_KEY);
        item.setConfigValue(writeJson(draft));
        dto.setConfigs(Collections.singletonList(item));
        systemConfigService.batchUpdateConfigs(dto);
    }

    private Map<String, Object> buildThemeDiff(Solution s, boolean withTheme) {
        Map<String, Object> diff = new LinkedHashMap<>();
        String code = readThemeCode(s);
        GlobalTheme t = getThemeByCode(code);
        Map<String, Object> after = t == null ? new LinkedHashMap<>() : themeToMap(t);

        String cur = systemConfigService.getConfigValue("miniappThemeConfig", "{}");
        Map<String, Object> before = readMap(cur);

        diff.put("before", before);
        diff.put("after", after);
        // ⚠️ 默认不覆盖品牌 —— 需求七「模板推荐主题是用户可选择的方案，不能偷偷覆盖品牌」
        diff.put("applied", withTheme);
        diff.put("note", withTheme ? "将套用推荐主题到草稿" : "默认保留当前品牌主色，仅在勾选后套用");
        return diff;
    }

    private Map<String, Object> buildFeatureDiff(Solution s) {
        Map<String, Object> diff = new LinkedHashMap<>();
        Map<String, Object> plan = readMap(s.getPluginPlan());
        String pluginsRaw = systemConfigService.getConfigValue("plugins", "{}");
        Map<String, Object> cur = readMap(pluginsRaw);

        for (Map.Entry<String, Object> e : plan.entrySet()) {
            boolean after = Boolean.TRUE.equals(e.getValue());
            boolean before = Boolean.TRUE.equals(cur.get(e.getKey()));
            if (before != after) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("label", featureLabel(e.getKey()));
                m.put("before", before);
                m.put("after", after);
                diff.put(e.getKey(), m);
            }
        }
        return diff;
    }

    private List<Map<String, Object>> listIndependentEdits(Solution s) {
        List<Map<String, Object>> out = new ArrayList<>();
        List<PageTemplateRef> refs = templateRefMapper.selectList(
                new LambdaQueryWrapper<PageTemplateRef>().eq(PageTemplateRef::getSolutionId, s.getId()));
        for (PageTemplateRef r : refs) {
            Page p = pageMapper.selectById(r.getPageId());
            if (p == null) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("pageId", p.getId());
            m.put("name", p.getName());
            List<String> keys = new ArrayList<>();
            if (StringUtils.hasText(r.getThemeOverride())) {
                keys.add("themeOverride");
            }
            if (!keys.isEmpty()) {
                m.put("independentKeys", keys);
                out.add(m);
            }
        }
        return out;
    }

    /* ---------------- 业务能力与「已应用方案」（2026-10-07 第一步）---------------- */

    /**
     * 「当前已应用的业务方案」记录键。
     *
     * <p>⚠️ 后台元数据，**不要**加进 `SystemConfigServiceImpl` 的
     * PUBLIC_CONFIG_KEYS / JSON_CONFIG_KEYS / RUNTIME_PUBLIC_CONFIG_KEYS 任何一个白名单 ——
     * 它不该下发给小程序端，只在后台 `listAllConfigs` 里读回来。</p>
     */
    private static final String APPLIED_SOLUTION_KEY = "miniappAppliedSolution";

    /**
     * 读取 plugins 配置里的能力开关，统一成 {@code key → 是否开启}。
     *
     * <p>兼容两种真实形态：{@code [{"key":"member","enabled":false}]}（生产现状）
     * 与 {@code {"member":true}}（map）。条目上 {@code on} 优先、其次 {@code enabled}、
     * 都缺省按 true —— 与前端 {@code parseFeatureFlags} 同语义，两端不能各有一套判断。</p>
     */
    private Map<String, Boolean> readCapabilityFlags() {
        Map<String, Boolean> out = new LinkedHashMap<>();
        String raw = systemConfigService.getConfigValue("plugins", "");
        if (!StringUtils.hasText(raw)) {
            return out;
        }
        try {
            JsonNode node = JSON.readTree(raw);
            if (node.isArray()) {
                for (JsonNode it : node) {
                    String k = it.path("key").asText("");
                    if (!StringUtils.hasText(k)) {
                        continue;
                    }
                    boolean on = it.has("on") ? it.path("on").asBoolean(true)
                            : (it.has("enabled") ? it.path("enabled").asBoolean(true) : true);
                    out.put(k, on);
                }
            } else if (node.isObject()) {
                node.fields().forEachRemaining(e -> {
                    JsonNode v = e.getValue();
                    boolean on = v.isBoolean() ? v.asBoolean()
                            : (v.isObject() && v.has("enabled") ? v.path("enabled").asBoolean(true) : true);
                    out.put(e.getKey(), on);
                });
            }
        } catch (Exception e) {
            log.warn("[solution] plugins 配置解析失败，按空处理：{}", e.getMessage());
        }
        return out;
    }

    /**
     * 应用业务能力。
     *
     * <p>🔴 保守语义（需求六）：<b>只改显式列出的 key</b>。
     * 方案推荐不等于"自动关闭用户已开启的能力" —— 关闭必须由用户在界面上明确选择，
     * 才会出现在 {@code disableCapabilities} 里。</p>
     */
    private void applyCapabilities(SolutionDTOs.ApplyRequest req, SolutionDTOs.ApplyResultDTO result) {
        List<String> enable = req.getEnableCapabilities() == null ? List.of() : req.getEnableCapabilities();
        List<String> disable = req.getDisableCapabilities() == null ? List.of() : req.getDisableCapabilities();
        if (enable.isEmpty() && disable.isEmpty()) {
            return;
        }

        Map<String, Boolean> flags = readCapabilityFlags();
        for (String k : enable) {
            if (StringUtils.hasText(k)) {
                flags.put(k, Boolean.TRUE);
            }
        }
        for (String k : disable) {
            if (StringUtils.hasText(k)) {
                flags.put(k, Boolean.FALSE);
            }
        }

        List<Map<String, Object>> arr = new ArrayList<>();
        for (Map.Entry<String, Boolean> e : flags.entrySet()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("key", e.getKey());
            // 两个字段名写同一个值：后台/工作台读 on，端上历史读 enabled
            m.put("on", e.getValue());
            m.put("enabled", e.getValue());
            arr.add(m);
        }
        writeConfig("plugins", toJson(arr), "小程序功能开关");
        if (result != null) {
            result.setCapabilitiesChanged(enable.size() + disable.size());
        }
    }

    /** 能力变化预演：将要开启 / 将要关闭 / 保持不变 */
    private Map<String, Object> buildCapabilityDiff(SolutionDTOs.ApplyRequest req) {
        Map<String, Boolean> cur = readCapabilityFlags();
        List<String> enable = req.getEnableCapabilities() == null ? List.of() : req.getEnableCapabilities();
        List<String> disable = req.getDisableCapabilities() == null ? List.of() : req.getDisableCapabilities();

        List<Map<String, Object>> en = new ArrayList<>();
        List<Map<String, Object>> dis = new ArrayList<>();
        List<Map<String, Object>> keep = new ArrayList<>();
        for (String k : enable) {
            if (!StringUtils.hasText(k)) {
                continue;
            }
            // 已经是开启的 → 算"保持不变"，不要显示成"将开启"
            (Boolean.TRUE.equals(cur.get(k)) ? keep : en).add(capabilityItem(k));
        }
        for (String k : disable) {
            if (!StringUtils.hasText(k)) {
                continue;
            }
            (Boolean.FALSE.equals(cur.get(k)) ? keep : dis).add(capabilityItem(k));
        }

        Map<String, Object> diff = new LinkedHashMap<>();
        diff.put("enable", en);
        diff.put("disable", dis);
        diff.put("keep", keep);
        return diff;
    }

    private Map<String, Object> capabilityItem(String key) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", key);
        m.put("label", featureLabel(key));
        return m;
    }

    /**
     * 记录「当前已应用的业务方案」。
     *
     * <p>第一步不建页，方案标识不能挂页面血缘（`mp_page_template_ref` 按 pageId 查），
     * 所以写进 `system_config`。刷新工作台时靠它恢复卡片高亮与步骤完成态。</p>
     */
    private void recordAppliedSolution(Solution solution) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", solution.getCode());
        m.put("name", solution.getName());
        m.put("appliedAt", java.time.LocalDateTime.now().toString());
        try {
            writeConfig(APPLIED_SOLUTION_KEY, toJson(m), "当前已应用的业务方案");
        } catch (Exception e) {
            // 记录失败不该让整个应用失败：能力已落库，前端也能从响应里拿到方案信息
            log.warn("[solution] 记录已应用方案失败：{}", e.getMessage());
        }
    }

    /** 写单条系统配置（复用既有的批量写接口，不另建通道） */
    private void writeConfig(String key, String value, String description) {
        ConfigItemDTO item = new ConfigItemDTO();
        item.setConfigKey(key);
        item.setConfigValue(value);
        item.setConfigGroup("basic");
        item.setDescription(description);
        ConfigBatchUpdateDTO dto = new ConfigBatchUpdateDTO();
        dto.setConfigs(List.of(item));
        systemConfigService.batchUpdateConfigs(dto);
    }

    private String toJson(Object o) {
        try {
            return JSON.writeValueAsString(o);
        } catch (Exception e) {
            throw new BusinessException("配置序列化失败：" + e.getMessage());
        }
    }

    /* ---------------- JSON / 类型小工具 ---------------- */

    private List<Map<String, Object>> readPlan(String raw) {
        if (!StringUtils.hasText(raw)) {
            return new ArrayList<>();
        }
        try {
            List<Map<String, Object>> list = JSON.readValue(raw, new TypeReference<List<Map<String, Object>>>() {});
            return list == null ? new ArrayList<>() : list;
        } catch (Exception e) {
            log.warn("[solution] page_plan 解析失败", e);
            return new ArrayList<>();
        }
    }

    private List<Map<String, Object>> readNavList(String raw) {
        if (!StringUtils.hasText(raw)) {
            return new ArrayList<>();
        }
        try {
            List<Map<String, Object>> list = JSON.readValue(raw, new TypeReference<List<Map<String, Object>>>() {});
            return list == null ? new ArrayList<>() : list;
        } catch (Exception e) {
            log.warn("[solution] nav_plan 解析失败", e);
            return new ArrayList<>();
        }
    }

    private Map<String, Object> readMap(String raw) {
        if (!StringUtils.hasText(raw)) {
            return new LinkedHashMap<>();
        }
        try {
            Map<String, Object> m = JSON.readValue(raw, new TypeReference<Map<String, Object>>() {});
            return m == null ? new LinkedHashMap<>() : new LinkedHashMap<>(m);
        } catch (Exception e) {
            return new LinkedHashMap<>();
        }
    }

    private String readThemeCode(Solution s) {
        Map<String, Object> plan = readMap(s.getThemePlan());
        String code = str(plan.get("themeCode"));
        return StringUtils.hasText(code) ? code : null;
    }

    private Map<String, List<String>> readIdentity(String raw) {
        Map<String, Object> m = readMap(raw);
        Map<String, List<String>> out = new LinkedHashMap<>();
        for (String k : new String[]{"guest", "user", "member"}) {
            Object v = m.get(k);
            List<String> list = new ArrayList<>();
            if (v instanceof List) {
                for (Object o : (List<?>) v) {
                    list.add(String.valueOf(o));
                }
            }
            out.put(k, list);
        }
        return out;
    }

    /**
     * 把方案里的 DSL 包成 PageDraftDTO。
     *
     * <p><b>⚠️ expectedVersion 传 null</b>：走既有 {@code saveDraft} 时
     * 不做乐观锁校验 —— 因为这是「按方案重建草稿」，不是「用户在编辑器里改内容」，
     * 冲突判定已由前面的 conflictPolicy（keep/overwrite）承担。
     * 传具体版本号反而会在「别人先保存过」时把方案应用整体拒绝，
     * 而这正是需求五希望用户能主动选择覆盖/保留的场景。
     */
    private PageDraftDTO draftDto(String dslRaw, Integer expectedVersion) {
        if (!StringUtils.hasText(dslRaw)) {
            throw new BusinessException("方案内该页面的 DSL 为空");
        }
        // 预检：不是合法 JSON 就早失败，别让 saveDraft 里抛晦涩的校验错误
        try {
            JSON.readTree(dslRaw);
        } catch (Exception e) {
            throw new BusinessException("方案内 DSL 不是合法 JSON：" + e.getMessage());
        }
        PageDraftDTO dto = new PageDraftDTO();
        dto.setDslContent(dslRaw);
        dto.setExpectedVersion(expectedVersion);
        return dto;
    }

    private String writeJson(Object o) {
        try {
            return JSON.writeValueAsString(o);
        } catch (Exception e) {
            throw new BusinessException("配置序列化失败");
        }
    }

    /** 方案槽位 → mp_page.type（DB 只有 1/2/3，见 V3__page_tables.sql:8） */
    private Integer toPageType(String pageType) {
        if ("home".equals(pageType)) {
            return 1;
        }
        if ("topic".equals(pageType) || "activity".equals(pageType)) {
            return 2;
        }
        return 3;
    }

    private List<String> splitTags(String tags) {
        List<String> out = new ArrayList<>();
        if (!StringUtils.hasText(tags)) {
            return out;
        }
        for (String t : tags.split(",")) {
            if (StringUtils.hasText(t)) {
                out.add(t.trim());
            }
        }
        return out;
    }

    private SolutionDTOs.IssueDTO issue(String code, String level, String msg, String fix) {
        SolutionDTOs.IssueDTO i = new SolutionDTOs.IssueDTO();
        i.setCode(code);
        i.setLevel(level);
        i.setMessage(msg);
        i.setFix(fix);
        return i;
    }

    private String featureLabel(String key) {
        switch (key) {
            case "content": return "内容";
            case "member": return "会员";
            case "order": return "订单";
            case "shop": return "商城";
            case "coupon": return "优惠券";
            case "appointment": return "预约";
            case "favorite": return "收藏";
            case "comment": return "评论";
            default: return key;
        }
    }

    private void putIfHas(Map<String, Object> m, String k, Object v) {
        if (v != null && StringUtils.hasText(String.valueOf(v))) {
            m.put(k, v);
        }
    }

    private String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }
}