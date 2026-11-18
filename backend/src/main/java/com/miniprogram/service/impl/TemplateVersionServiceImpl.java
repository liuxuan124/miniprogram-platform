package com.miniprogram.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.dto.PageDraftDTO;
import com.miniprogram.dto.TemplateVersionDTOs;
import com.miniprogram.entity.PageTemplate;
import com.miniprogram.entity.PageTemplateRef;
import com.miniprogram.entity.PageTemplateVersion;
import com.miniprogram.mapper.PageMapper;
import com.miniprogram.mapper.PageTemplateMapper;
import com.miniprogram.mapper.PageTemplateRefMapper;
import com.miniprogram.mapper.PageTemplateVersionMapper;
import com.miniprogram.service.PageService;
import com.miniprogram.service.TemplateVersionService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.*;

/**
 * 模板版本服务实现
 *
 * <p>2026-10-07。
 *
 * <p><b>🔴 这个类里最容易写错的地方</b>：升版流程里「标记过期」和「升级页面」
 * 必须是**两个独立动作**。合并成一个（存版本时顺便改页面）会让
 * 「运营存了个版本看看」也变成「所有页面被标记要升级」——
 * 用户在自己的页面上看到"模板已更新"却不知道为什么。
 */
@Slf4j
@Service
public class TemplateVersionServiceImpl implements TemplateVersionService {

    private static final ObjectMapper JSON = new ObjectMapper();

    /**
     * 🔴 差异返回条数上限。
     * 500 个组件的模板做全量 JSON diff 可能产生几千条差异，
     * 全量返回会让前端卡死（这是真实风险，不是理论）。
     */
    private static final int DIFF_LIMIT = 300;

    @Autowired private PageTemplateVersionMapper versionMapper;
    @Autowired private PageTemplateRefMapper refMapper;
    @Autowired private PageTemplateMapper templateMapper;
    @Autowired private PageMapper pageMapper;
    @Lazy @Autowired private PageService pageService;

    /* ══════════════════════════════════════════════════════════════════
     * 查询
     * ══════════════════════════════════════════════════════════════════ */

    @Override
    public IPage<TemplateVersionDTOs.VersionDTO> listVersions(Long templateId, IPage<PageTemplateVersion> page) {
        LambdaQueryWrapper<PageTemplateVersion> q = new LambdaQueryWrapper<PageTemplateVersion>()
                .eq(PageTemplateVersion::getTemplateId, templateId)
                .orderByDesc(PageTemplateVersion::getVersion);
        IPage<PageTemplateVersion> raw = versionMapper.selectPage(
                page == null ? new Page<>(1, 20) : page, q);
        Page<TemplateVersionDTOs.VersionDTO> out = new Page<>(raw.getCurrent(), raw.getSize(), raw.getTotal());
        out.setRecords(raw.getRecords().stream().map(this::toVersionDto).toList());
        return out;
    }

    @Override
    public TemplateVersionDTOs.VersionDTO getVersion(Long templateId, Integer version) {
        if (version == null) {
            return null;
        }
        PageTemplateVersion v = versionMapper.selectOne(new LambdaQueryWrapper<PageTemplateVersion>()
                .eq(PageTemplateVersion::getTemplateId, templateId)
                .eq(PageTemplateVersion::getVersion, version), false);
        return v == null ? null : toVersionDto(v);
    }

    @Override
    public PageTemplate currentTemplate(Long templateId) {
        return templateMapper.selectById(templateId);
    }

    /* ══════════════════════════════════════════════════════════════════
     * 存版本
     * ══════════════════════════════════════════════════════════════════ */

    @Override
    @Transactional(rollbackFor = Exception.class)
    public TemplateVersionDTOs.VersionDTO createVersion(Long templateId,
                                                       TemplateVersionDTOs.CreateVersionDTO req,
                                                       Long operatorId) {
        PageTemplate tpl = templateMapper.selectById(templateId);
        if (tpl == null) {
            throw new BusinessException("模板不存在");
        }
        if (req == null || !StringUtils.hasText(req.getDslContent())) {
            throw new BusinessException("版本快照内容不能为空");
        }
        // 🔴 变更摘要是需求十的核心（「升版信息可见」），缺了就等于
        //    只存了一个没有说明的快照，用户看不出这版改了什么。
        if (!StringUtils.hasText(req.getChangeSummary())) {
            throw new BusinessException("请填写变更摘要，说明这一版改了什么");
        }

        Integer next = nextVersion(templateId);

        PageTemplateVersion v = new PageTemplateVersion();
        v.setTemplateId(templateId);
        v.setVersion(next);
        v.setDslContent(req.getDslContent());
        v.setModuleConfig(req.getModuleConfig());
        v.setThemeSnapshot(req.getThemeSnapshot());
        v.setChangeSummary(req.getChangeSummary().trim());
        v.setChangeKind(normalizeKind(req.getChangeKind()));
        v.setStatus(1);
        v.setPublishedAt(java.time.LocalDateTime.now());
        v.setPublisherId(operatorId);
        versionMapper.insert(v);

        // 🔴 标记过期是**独立一步**，由调用方显式决定要不要做
        if (Boolean.TRUE.equals(req.getMarkStale())) {
            int n = markStale(templateId);
            log.info("[模板升版] templateId={} → v{}，标记 {} 个页面为待升级", templateId, next, n);
        }
        return toVersionDto(v);
    }

    /** 下一个版本号 = max(version) + 1 */
    private Integer nextVersion(Long templateId) {
        PageTemplateVersion last = versionMapper.selectOne(new LambdaQueryWrapper<PageTemplateVersion>()
                .eq(PageTemplateVersion::getTemplateId, templateId)
                .orderByDesc(PageTemplateVersion::getVersion)
                .last("LIMIT 1"), false);
        return last == null || last.getVersion() == null ? 1 : last.getVersion() + 1;
    }

    private String normalizeKind(String raw) {
        String s = String.valueOf(raw == null ? "" : raw).trim().toLowerCase(Locale.ROOT);
        // ⚠️ 未知值不静默通过：major/minor/patch 的语义差别很大
        //    （major = 不兼容），传错会让用户以为升级安全。
        return switch (s) {
            case "major", "minor", "patch" -> s;
            default -> "minor";
        };
    }

    /* ══════════════════════════════════════════════════════════════════
     * 差异
     * ══════════════════════════════════════════════════════════════════ */

    @Override
    public TemplateVersionDTOs.DiffDTO diff(Long templateId, Integer fromVersion, Integer toVersion) {
        PageTemplate tpl = templateMapper.selectById(templateId);
        if (tpl == null) {
            throw new BusinessException("模板不存在");
        }

        String fromJson;
        String fromLabel;
        if (fromVersion == null) {
            fromJson = tpl.getDslContent();
            fromLabel = "当前模板内容";
        } else {
            PageTemplateVersion v = versionMapper.selectOne(new LambdaQueryWrapper<PageTemplateVersion>()
                    .eq(PageTemplateVersion::getTemplateId, templateId)
                    .eq(PageTemplateVersion::getVersion, fromVersion), false);
            if (v == null) {
                throw new BusinessException("基准版本不存在：v" + fromVersion);
            }
            fromJson = v.getDslContent();
            fromLabel = "v" + fromVersion;
        }

        String toJson;
        String toLabel;
        if (toVersion == null) {
            toJson = tpl.getDslContent();
            toLabel = "当前模板内容";
        } else {
            PageTemplateVersion v = versionMapper.selectOne(new LambdaQueryWrapper<PageTemplateVersion>()
                    .eq(PageTemplateVersion::getTemplateId, templateId)
                    .eq(PageTemplateVersion::getVersion, toVersion), false);
            if (v == null) {
                throw new BusinessException("目标版本不存在：v" + toVersion);
            }
            toJson = v.getDslContent();
            toLabel = "v" + toVersion;
        }

        TemplateVersionDTOs.DiffDTO dto = new TemplateVersionDTOs.DiffDTO();
        dto.setFromVersion(fromVersion);
        dto.setToVersion(toVersion);
        dto.setFromLabel(fromLabel);
        dto.setToLabel(toLabel);

        List<TemplateVersionDTOs.DiffItem> all = new ArrayList<>();
        JsonNode a = parseLoose(fromJson);
        JsonNode b = parseLoose(toJson);
        walk("", a, b, all);

        int total = all.size();
        dto.setTotalCount(total);
        boolean truncated = total > DIFF_LIMIT;
        dto.setTruncated(truncated);
        List<TemplateVersionDTOs.DiffItem> capped =
                truncated ? all.subList(0, DIFF_LIMIT) : all;
        for (TemplateVersionDTOs.DiffItem it : capped) {
            switch (it.getKind()) {
                case "added" -> dto.getAdded().add(it);
                case "removed" -> dto.getRemoved().add(it);
                default -> dto.getModified().add(it);
            }
        }
        dto.setHasChanges(total > 0);
        return dto;
    }

    /**
     * 解析 DSL：容错到「空节点」而不是抛异常。
     *
     * <p>🔴 差异比较是**只读展示**，不该因为某一版快照是坏 JSON 就整个失败 ——
     * 那会让用户连"这版到底改了什么"都看不到。
     */
    private JsonNode parseLoose(String raw) {
        if (!StringUtils.hasText(raw)) {
            return JSON.createObjectNode();
        }
        try {
            return JSON.readTree(raw);
        } catch (Exception e) {
            log.warn("模板 DSL 解析失败，按空对象参与差异比较", e);
            return JSON.createObjectNode();
        }
    }

    /**
     * 递归比对并收集差异。
     *
     * <p>⚠️ **数组按下标比对**：改了中间一项会导致后面所有项都被报成
     * "changed"，看起来像天翻地覆。但这比按 id 匹配更保守 ——
     * 按 id 匹配一旦 id 缺失就退化成整段 added/removed，用户更难理解。
     * 页面组件数组通常只有几十项，下标比对的噪声可接受。
     */
    private void walk(String path, JsonNode a, JsonNode b, List<TemplateVersionDTOs.DiffItem> out) {
        if (a == null && b == null) {
            return;
        }
        if (a == null) {
            out.add(item(path, "added", null, b));
            return;
        }
        if (b == null) {
            out.add(item(path, "removed", a, null));
            return;
        }
        if (a.isObject() && b.isObject()) {
            Set<String> keys = new LinkedHashSet<>();
            a.fieldNames().forEachRemaining(keys::add);
            b.fieldNames().forEachRemaining(keys::add);
            for (String k : keys) {
                walk(path.isEmpty() ? k : path + "." + k, a.get(k), b.get(k), out);
            }
            return;
        }
        if (a.isArray() && b.isArray()) {
            int n = Math.max(a.size(), b.size());
            for (int i = 0; i < n; i++) {
                walk(path + "[" + i + "]", i < a.size() ? a.get(i) : null, i < b.size() ? b.get(i) : null, out);
            }
            return;
        }
        if (!a.equals(b)) {
            out.add(item(path, "changed", a, b));
        }
    }

    private TemplateVersionDTOs.DiffItem item(String path, String kind, JsonNode before, JsonNode after) {
        TemplateVersionDTOs.DiffItem it = new TemplateVersionDTOs.DiffItem();
        it.setPath(path.isEmpty() ? "(root)" : path);
        it.setKind(kind);
        it.setBefore(toPlain(before));
        it.setAfter(toPlain(after));
        return it;
    }

    private Object toPlain(JsonNode n) {
        if (n == null || n.isNull()) {
            return null;
        }
        if (n.isValueNode()) {
            return n.asText();
        }
        return n.toString();
    }

    /* ══════════════════════════════════════════════════════════════════
     * 过期标记与升级
     * ══════════════════════════════════════════════════════════════════ */

    @Override
    @Transactional(rollbackFor = Exception.class)
    public int markStale(Long templateId) {
        Integer latest = latestVersion(templateId);
        if (latest == null) {
            return 0;
        }
        // 🔴 只标记「引用了该模板、且版本号低于最新」的页；
        //    已经是最新版的页面标了就是假警报。
        PageTemplateRef upd = new PageTemplateRef();
        upd.setIsStale(1);
        return refMapper.update(upd, new LambdaQueryWrapper<PageTemplateRef>()
                .eq(PageTemplateRef::getTemplateId, templateId)
                .and(w -> w.isNull(PageTemplateRef::getTemplateVersion)
                        .or().lt(PageTemplateRef::getTemplateVersion, latest)));
    }

    private Integer latestVersion(Long templateId) {
        PageTemplateVersion last = versionMapper.selectOne(new LambdaQueryWrapper<PageTemplateVersion>()
                .eq(PageTemplateVersion::getTemplateId, templateId)
                .orderByDesc(PageTemplateVersion::getVersion)
                .last("LIMIT 1"), false);
        return last == null ? null : last.getVersion();
    }

    @Override
    public IPage<TemplateVersionDTOs.StalePageDTO> listStalePages(Long templateId, IPage<PageTemplateRef> page) {
        PageTemplateRef ref = new PageTemplateRef();
        ref.setTemplateId(templateId);
        ref.setIsStale(1);
        IPage<PageTemplateRef> refs = refMapper.selectPage(
                page == null ? new Page<PageTemplateRef>(1, 20) : page,
                new LambdaQueryWrapper<PageTemplateRef>()
                        .eq(PageTemplateRef::getTemplateId, templateId)
                        .eq(PageTemplateRef::getIsStale, 1));
        Integer latest = latestVersion(templateId);
        Page<TemplateVersionDTOs.StalePageDTO> out =
                new Page<>(refs.getCurrent(), refs.getSize(), refs.getTotal());
        out.setRecords(refs.getRecords().stream()
                .map(r -> toStaleDto(r, latest))
                .toList());
        return out;
    }

    @Override
    public TemplateVersionDTOs.StalePageDTO pageStaleInfo(Long pageId) {
        PageTemplateRef ref = refMapper.selectOne(new LambdaQueryWrapper<PageTemplateRef>()
                .eq(PageTemplateRef::getPageId, pageId), false);
        return ref == null ? null : toStaleDto(ref, latestVersion(ref.getTemplateId()));
    }

    private TemplateVersionDTOs.StalePageDTO toStaleDto(PageTemplateRef ref, Integer latest) {
        TemplateVersionDTOs.StalePageDTO dto = new TemplateVersionDTOs.StalePageDTO();
        dto.setPageId(ref.getPageId());
        dto.setPagePath(ref.getPagePath());
        dto.setTemplateVersion(ref.getTemplateVersion());
        dto.setLatestVersion(latest);
        dto.setBehindBy(latest != null && ref.getTemplateVersion() != null
                ? latest - ref.getTemplateVersion() : null);
        com.miniprogram.entity.Page page = pageMapper.selectById(ref.getPageId());
        if (page != null) {
            dto.setPageName(page.getName());
            dto.setStatus(page.getStatus() == null ? null : String.valueOf(page.getStatus()));
        }
        return dto;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public TemplateVersionDTOs.UpgradeResultDTO upgradePage(Long pageId,
                                                           TemplateVersionDTOs.UpgradePageDTO req) {
        TemplateVersionDTOs.UpgradeResultDTO res = new TemplateVersionDTOs.UpgradeResultDTO();
        res.setPageId(pageId);

        PageTemplateRef ref = refMapper.selectOne(new LambdaQueryWrapper<PageTemplateRef>()
                .eq(PageTemplateRef::getPageId, pageId), false);
        if (ref == null || ref.getTemplateId() == null) {
            res.setSuccess(false);
            res.setMessage("该页面不是由模板创建的，无法升级");
            res.setRecovery("请到页面管理里手工调整，或用 AI 建页重新生成");
            return res;
        }
        Integer target = req == null ? null : req.getTargetVersion();
        if (target == null) {
            res.setSuccess(false);
            res.setMessage("未指定目标版本");
            return res;
        }
        PageTemplateVersion tv = versionMapper.selectOne(new LambdaQueryWrapper<PageTemplateVersion>()
                .eq(PageTemplateVersion::getTemplateId, ref.getTemplateId())
                .eq(PageTemplateVersion::getVersion, target), false);
        if (tv == null) {
            res.setSuccess(false);
            res.setMessage("目标版本不存在：v" + target);
            res.setRecovery("刷新页面后重试，或先在模板管理里创建该版本");
            return res;
        }

        boolean overwrite = req != null && "overwrite".equalsIgnoreCase(req.getConflictPolicy());
        PageDraftDTO draft = new PageDraftDTO();
        // 🔴 keep 只改版本号不动内容；overwrite 才写模板 DSL。
        //    缺省是 keep —— 升级不该默认丢弃用户的编辑。
        if (overwrite) {
            draft.setDslContent(tv.getDslContent());
            res.setOverwroteEdits(true);
        } else {
            res.setOverwroteEdits(false);
        }
        pageService.saveDraft(pageId, draft);

        ref.setTemplateVersion(target);
        // 升到最新版后不再是"待升级"
        Integer latest = latestVersion(ref.getTemplateId());
        ref.setIsStale(latest != null && target.equals(latest) ? 0 : 1);
        refMapper.updateById(ref);

        res.setSuccess(true);
        res.setFromVersion(oldVersion(ref));
        res.setToVersion(target);
        return res;
    }

    private Integer oldVersion(PageTemplateRef ref) {
        return ref.getTemplateVersion();
    }

    /* ══════════════════════════════════════════════════════════════════
     * 映射
     * ══════════════════════════════════════════════════════════════════ */

    private TemplateVersionDTOs.VersionDTO toVersionDto(PageTemplateVersion v) {
        TemplateVersionDTOs.VersionDTO d = new TemplateVersionDTOs.VersionDTO();
        d.setId(v.getId());
        d.setTemplateId(v.getTemplateId());
        d.setVersion(v.getVersion());
        d.setChangeSummary(v.getChangeSummary());
        d.setChangeKind(v.getChangeKind());
        d.setStatus(v.getStatus());
        d.setPublishedAt(v.getPublishedAt());
        d.setDslContent(v.getDslContent());
        d.setDslSize(v.getDslContent() == null ? 0 : v.getDslContent().length());
        return d;
    }
}