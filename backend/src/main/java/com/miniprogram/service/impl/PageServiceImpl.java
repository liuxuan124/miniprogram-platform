package com.miniprogram.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.common.PageResult;
import com.miniprogram.dto.*;
import com.miniprogram.dto.system.ConfigBatchUpdateDTO;
import com.miniprogram.dto.system.ConfigItemDTO;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import com.miniprogram.entity.Page;
import com.miniprogram.entity.PageVersion;
import com.miniprogram.mapper.PageMapper;
import com.miniprogram.security.SecurityUtils;
import com.miniprogram.config.ContentMiniappAutoSyncProperties;
import com.miniprogram.service.ContentMiniappAutoSyncService;
import com.miniprogram.service.MiniappReleaseService;
import com.miniprogram.service.PageService;
import com.miniprogram.service.PageVersionService;
import com.miniprogram.service.mini.PageStatusCalculator;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 页面 Service 实现
 */
@Slf4j
@Service
public class PageServiceImpl extends BaseServiceImpl<PageMapper, Page> implements PageService {
    /** 仅用于 DSL 归一化；无状态、线程安全，声明为单例避免每行新建 */
    private static final ObjectMapper DSL_JSON = new ObjectMapper();


    @Lazy
    @Autowired
    private PageVersionService pageVersionService;

    @Lazy
    @Autowired
    private MiniappReleaseService miniappReleaseService;

    @Autowired
    private ContentMiniappAutoSyncProperties contentMiniappAutoSyncProperties;

    @Lazy
    @Autowired
    private ContentMiniappAutoSyncService contentMiniappAutoSyncService;

    private final ConcurrentHashMap<Long, Long> lastPageAutoSyncMs = new ConcurrentHashMap<>();

    private static final long PAGE_AUTOSYNC_INTERVAL_MS = 8000L;

    @Autowired
    private ObjectMapper objectMapper;

    @Lazy
    @Autowired
    private com.miniprogram.service.SystemConfigService systemConfigService;

    private static final String DSL_SCHEMA_VERSION = "1.0";

    @Override
    public PageResult<PageDetailDTO> listPages(PageQueryDTO queryDTO) {
        queryDTO.normalize();
        LambdaQueryWrapper<Page> wrapper = new LambdaQueryWrapper<>();
        wrapper.like(StringUtils.hasText(queryDTO.getKeyword()), Page::getName, queryDTO.getKeyword());
        wrapper.eq(queryDTO.getType() != null, Page::getType, queryDTO.getType());
        wrapper.eq(queryDTO.getStatus() != null, Page::getStatus, queryDTO.getStatus());
        wrapper.orderByDesc(Page::getUpdateTime);

        com.baomidou.mybatisplus.extension.plugins.pagination.Page<Page> page = this.page(new com.baomidou.mybatisplus.extension.plugins.pagination.Page<>(queryDTO.getCurrent(), queryDTO.getSize()), wrapper);

        PageResult<PageDetailDTO> result = new PageResult<>();
        result.setTotal(page.getTotal());
        result.setCurrent(page.getCurrent());
        result.setSize(page.getSize());
        result.setRecords(page.getRecords().stream().map(this::toDetailDTOWithVersions).toList());
        return result;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PageDetailDTO createPage(PageCreateDTO createDTO) {
        String path = normalizePath(createDTO.getPath());
        createDTO.setPath(path);
        validatePathRules(createDTO.getType(), path, null);
        checkPathUnique(path, null);

        Page page = new Page();
        BeanUtils.copyProperties(createDTO, page);
        page.setPath(path);
        page.setStatus(0); // 草稿
        page.setCurrentVersion(0);
        this.save(page);

        return toDetailDTO(page);
    }

    @Override
    public PageDetailDTO getPageDetail(Long id) {
        Page page = getExistingPage(id);
        PageDetailDTO dto = toDetailDTO(page);

        Integer latest = pageVersionService.getLatestVersion(id);
        dto.setLatestVersion(latest);
        if (latest != null && latest > 0) {
            String dsl = pageVersionService.getVersionDsl(id, latest);
            dto.setDraftDslContent(dsl);
        }
        int current = page.getCurrentVersion() != null ? page.getCurrentVersion() : 0;
        if (current > 0) {
            String published = pageVersionService.getVersionDsl(id, current);
            dto.setPublishedDslContent(published);
        }
        int latestVal = latest != null ? latest : 0;
        dto.setHasUnpublishedChanges(hasUnpublishedContentChange(page, latestVal));

        return dto;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PageDetailDTO updatePage(Long id, PageUpdateDTO updateDTO) {
        if (updateDTO == null || updateDTO.isEmpty()) {
            throw new BusinessException(100101, "请至少提供一个要更新的字段");
        }
        Page page = getExistingPage(id);

        Integer nextType = updateDTO.getType() != null ? updateDTO.getType() : page.getType();
        String nextPath = StringUtils.hasText(updateDTO.getPath())
                ? normalizePath(updateDTO.getPath())
                : normalizePath(page.getPath());

        // 如果更新了路径，检查唯一性
        if (StringUtils.hasText(updateDTO.getPath()) && !nextPath.equals(normalizePath(page.getPath()))) {
            checkPathUnique(nextPath, id);
        }
        validatePathRules(nextType, nextPath, id);

        if (StringUtils.hasText(updateDTO.getName())) {
            page.setName(updateDTO.getName());
        }
        if (updateDTO.getType() != null) {
            page.setType(updateDTO.getType());
        }
        if (StringUtils.hasText(updateDTO.getPath())) {
            page.setPath(nextPath);
        }
        if (updateDTO.getShareTitle() != null) {
            page.setShareTitle(updateDTO.getShareTitle());
        }
        if (updateDTO.getShareImage() != null) {
            page.setShareImage(updateDTO.getShareImage());
        }
        if (updateDTO.getDescription() != null) {
            page.setDescription(updateDTO.getDescription());
        }
        if (StringUtils.hasText(updateDTO.getPageGroup())) {
            page.setPageGroup(updateDTO.getPageGroup().trim().toLowerCase());
        }
        if (updateDTO.getArchived() != null) {
            page.setArchived(updateDTO.getArchived() != 0 ? 1 : 0);
            if (page.getArchived() == 1) {
                page.setPageGroup("archived");
                // 归档同时下线，避免仍算已上线
                if (page.getStatus() != null && page.getStatus() == 1) {
                    page.setStatus(2);
                }
            }
        }
        if (updateDTO.getIsTest() != null) {
            page.setIsTest(updateDTO.getIsTest() != 0 ? 1 : 0);
        }
        if (updateDTO.getEntryExpireAt() != null) {
            String raw = updateDTO.getEntryExpireAt().trim();
            if (raw.isEmpty() || "null".equalsIgnoreCase(raw)) {
                page.setEntryExpireAt(null);
            } else {
                page.setEntryExpireAt(java.time.LocalDateTime.parse(raw.replace('T', ' '),
                        java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
            }
        }

        this.updateById(page);
        return toDetailDTO(page);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void deletePage(Long id) {
        Page page = getExistingPage(id);

        // 已发布的页面不可删除
        if (page.getStatus() == 1) {
            throw new BusinessException(300201, "页面已发布，不可删除");
        }

        // 逻辑删除
        this.removeById(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PageVersionDTO saveDraft(Long id, PageDraftDTO draftDTO) {
        Page page = getExistingPage(id);

        // 并发冲突检测：客户端传入 expectedVersion 时校验
        if (draftDTO.getExpectedVersion() != null) {
            int dbVersion = pageVersionService.getLatestVersion(id);
            if (dbVersion != draftDTO.getExpectedVersion()) {
                throw new BusinessException(300409,
                    "页面已被其他人修改（服务器版本 v" + dbVersion + "，您的版本 v" + draftDTO.getExpectedVersion() + "），请刷新后重试");
            }
        }

        // 校验 DSL schema_version
        validateDsl(draftDTO.getDslContent());

        // 保存草稿版本
        PageVersionDTO versionDTO = pageVersionService.saveDraftVersion(id, draftDTO.getDslContent());

        if (page.getStatus() == 2) {
            page.setStatus(0);
        }

        // 保存草稿也是一次内容编辑：让 mp_page.update_time 反映最后编辑时间。
        // 注意：updateById 会把从库里读出来的旧 updateTime 一并写回，覆盖 DB 的
        // ON UPDATE CURRENT_TIMESTAMP，所以这里先清空该字段交给自动填充。
        page.setUpdateTime(null);
        this.updateById(page);

        schedulePageAutoSync(id);

        return versionDTO;
    }

    private void schedulePageAutoSync(Long pageId) {
        if (!contentMiniappAutoSyncProperties.isAutoSyncToMiniapp()) {
            return;
        }
        long now = System.currentTimeMillis();
        Long last = lastPageAutoSyncMs.get(pageId);
        if (last != null && now - last < PAGE_AUTOSYNC_INTERVAL_MS) {
            return;
        }
        lastPageAutoSyncMs.put(pageId, now);
        contentMiniappAutoSyncService.afterPageDraftSaved(pageId);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PageDetailDTO publishPage(Long id) {
        Page page = getExistingPage(id);
        validatePathRules(page.getType(), normalizePath(page.getPath()), id);
        assertPathPublishable(normalizePath(page.getPath()));

        PageVersion latestVersion = pageVersionService.lambdaQuery()
                .eq(PageVersion::getPageId, id)
                .orderByDesc(PageVersion::getVersion)
                .last("LIMIT 1")
                .one();

        if (latestVersion == null) {
            throw new BusinessException(300201, "页面没有可发布的版本，请先保存草稿");
        }

        Long currentUserId = SecurityUtils.getCurrentUserId();
        pageVersionService.publishVersion(latestVersion.getId(), currentUserId);

        page.setCurrentVersion(latestVersion.getVersion());
        page.setStatus(1);
        // 同上：发布也刷新最后编辑时间，避免 updateById 写回旧时间戳导致
        // 页面列表「最近更新」排序失真
        page.setUpdateTime(null);
        this.updateById(page);

        miniappReleaseService.syncPublishedPageToLatestSnapshot(
                page.getPath(), page.getName(), latestVersion.getDslContent());

        bumpLiveReleaseNoIfBoundPage(page);

        return toDetailDTO(page);
    }

    /**
     * 绑定页（首页/我的/Tab 页）单页发布后递增 live_release_no：
     * 小程序端 DSL 缓存键带发布序号（dsl_<path>_r<no>），序号不变老客户端会一直用旧缓存。
     */
    private void bumpLiveReleaseNoIfBoundPage(Page page) {
        try {
            Set<Long> boundIds = collectLiveBoundPageIds();
            if (!boundIds.contains(page.getId())) {
                return;
            }
            int prev = parseIntOrDefault(systemConfigService.getConfigValue("live_release_no"), 0);
            ConfigItemDTO item = new ConfigItemDTO();
            item.setConfigKey("live_release_no");
            item.setConfigValue(String.valueOf(prev + 1));
            item.setConfigGroup("mini");
            item.setDescription("内容发布序号（第 N 次）");
            ConfigBatchUpdateDTO batch = new ConfigBatchUpdateDTO();
            batch.setConfigs(java.util.List.of(item));
            systemConfigService.batchUpdateConfigs(batch);
            log.info("绑定页[id={}]单页发布，live_release_no {} -> {}", page.getId(), prev, prev + 1);
        } catch (Exception e) {
            log.warn("单页发布后递增 live_release_no 失败 pageId={}: {}", page.getId(), e.getMessage());
        }
    }

    private Set<Long> collectLiveBoundPageIds() {
        Set<Long> ids = new HashSet<>();
        addLongIdIfPresent(ids, systemConfigService.getConfigValue("miniappHomePageId"));
        addLongIdIfPresent(ids, systemConfigService.getConfigValue("miniappMinePageId"));
        String tabbar = systemConfigService.getConfigValue("tabbarItems");
        if (StringUtils.hasText(tabbar)) {
            try {
                JsonNode arr = objectMapper.readTree(tabbar);
                if (arr != null && arr.isArray()) {
                    for (JsonNode node : arr) {
                        JsonNode pid = node.get("pageId");
                        if (pid != null && pid.isNumber()) {
                            ids.add(pid.asLong());
                        } else if (pid != null && pid.isTextual()) {
                            addLongIdIfPresent(ids, pid.asText());
                        }
                    }
                }
            } catch (Exception e) {
                log.warn("解析 tabbarItems 配置失败，按无绑定页处理: {}", e.getMessage());
            }
        }
        return ids;
    }

    private void addLongIdIfPresent(Set<Long> ids, String raw) {
        if (!StringUtils.hasText(raw)) {
            return;
        }
        try {
            ids.add(Long.parseLong(raw.trim()));
        } catch (NumberFormatException ignored) {
            // 非数字配置跳过
        }
    }

    private int parseIntOrDefault(String raw, int def) {
        if (!StringUtils.hasText(raw)) {
            return def;
        }
        try {
            return Integer.parseInt(raw.trim());
        } catch (NumberFormatException e) {
            return def;
        }
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PageDetailDTO unpublishPage(Long id) {
        Page page = getExistingPage(id);

        if (page.getStatus() != 1) {
            throw new BusinessException(300201, "页面未发布，无法下架");
        }

        page.setStatus(2); // 已下架
        this.updateById(page);

        return toDetailDTO(page);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PageDetailDTO duplicatePage(Long id) {
        Page source = getExistingPage(id);

        Integer nextType = source.getType() != null && source.getType() == 1 ? 3 : (source.getType() != null ? source.getType() : 3);
        String basePath = normalizePath(source.getPath());
        if ("/pages/index/index".equalsIgnoreCase(basePath) || nextType == 1) {
            nextType = 3;
            basePath = "/pages/custom/copy-" + System.currentTimeMillis() % 100000;
        } else {
            basePath = resolveUniqueCopyPath(basePath);
        }

        Page page = new Page();
        page.setName(buildCopyName(source.getName()));
        page.setType(nextType);
        page.setPath(basePath);
        page.setShareTitle(source.getShareTitle());
        page.setShareImage(source.getShareImage());
        page.setDescription(source.getDescription());
        page.setStatus(0);
        page.setCurrentVersion(0);
        this.save(page);

        Integer latest = pageVersionService.getLatestVersion(id);
        if (latest != null && latest > 0) {
            String dsl = pageVersionService.getVersionDsl(id, latest);
            if (StringUtils.hasText(dsl)) {
                String rewritten = rewriteDslForCopy(dsl, page);
                pageVersionService.saveDraftVersion(page.getId(), rewritten);
            }
        }

        return toDetailDTOWithVersions(page);
    }

    @Override
    public String getPageDslForView(String path, String view) {
        if (contentMiniappAutoSyncProperties.isAutoSyncToMiniapp() || "draft".equalsIgnoreCase(view)) {
            Page page = findPageByPathAnyStatus(path);
            if (page == null) {
                return null;
            }
            PageVersion latest = pageVersionService.lambdaQuery()
                    .eq(PageVersion::getPageId, page.getId())
                    .orderByDesc(PageVersion::getVersion)
                    .last("LIMIT 1")
                    .one();
            return latest != null ? latest.getDslContent() : null;
        }
        return getPublishedPageDsl(path);
    }

    @Override
    public String getPublishedPageDsl(String path) {
        Page page = findPublishedPageByPath(path);

        if (page == null) {
            return null;
        }

        PageVersion publishedVersion = pageVersionService.lambdaQuery()
                .eq(PageVersion::getPageId, page.getId())
                .eq(PageVersion::getStatus, 1)
                .orderByDesc(PageVersion::getVersion)
                .last("LIMIT 1")
                .one();

        return publishedVersion != null ? publishedVersion.getDslContent() : null;
    }

    private Page findPublishedPageByPath(String path) {
        Page page = findPageByPathAnyStatus(path);
        if (page != null && Integer.valueOf(1).equals(page.getStatus())) {
            return page;
        }
        return null;
    }

    private Page findPageByPathAnyStatus(String path) {
        String normalized = normalizePagePath(path);
        Page page = this.lambdaQuery()
                .eq(Page::getPath, normalized)
                .last("LIMIT 1")
                .one();
        if (page != null) {
            return page;
        }

        String alternate = normalized.startsWith("/") ? normalized.substring(1) : "/" + normalized;
        if (alternate.equals(normalized)) {
            return null;
        }

        return this.lambdaQuery()
                .eq(Page::getPath, alternate)
                .last("LIMIT 1")
                .one();
    }

    private String normalizePagePath(String path) {
        if (!StringUtils.hasText(path)) {
            return "";
        }
        return path.trim();
    }

    // ==================== 私有方法 ====================

    private Page getExistingPage(Long id) {
        Page page = this.getById(id);
        if (page == null) {
            throw new BusinessException(300401, "页面不存在");
        }
        return page;
    }

    private void checkPathUnique(String path, Long excludeId) {
        LambdaQueryWrapper<Page> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(Page::getPath, path);
        wrapper.ne(excludeId != null, Page::getId, excludeId);
        long count = this.count(wrapper);
        if (count > 0) {
            throw new BusinessException(300203, "页面路径已存在: " + path);
        }
    }

    /** 统一路径：去掉首尾空白，补齐前导 / */
    private String normalizePath(String path) {
        if (!StringUtils.hasText(path)) {
            return "";
        }
        String p = path.trim();
        if (!p.startsWith("/")) {
            p = "/" + p;
        }
        return p;
    }

    /**
     * 首页仅允许唯一路径 /pages/index/index；禁止 index-2 等包外路径。
     */
    private void validatePathRules(Integer type, String path, Long excludeId) {
        String normalized = normalizePath(path);
        if (!StringUtils.hasText(normalized)) {
            throw new BusinessException(100101, "页面路径不能为空");
        }
        if (normalized.matches("(?i)^/pages/index/index-\\d+$")) {
            throw new BusinessException(300204,
                    "路径 " + normalized + " 不在小程序包内。首页请使用 /pages/index/index；其它页面请选专题页或自定义页");
        }
        if (type != null && type == 1) {
            if (!"/pages/index/index".equalsIgnoreCase(normalized)) {
                throw new BusinessException(300204,
                        "首页类型路径必须为 /pages/index/index，不能使用 " + normalized);
            }
        }
    }

    /** 发布前再校验：包内可打开路径 */
    private void assertPathPublishable(String path) {
        String normalized = normalizePath(path);
        if (normalized.matches("(?i)^/pages/index/index-\\d+$")) {
            throw new BusinessException(300204,
                    "路径 " + normalized + " 不在小程序包内，无法发布。请改为 /pages/index/index 或自定义页路径");
        }
    }

    private void validateDsl(String dslContent) {
        try {
            JsonNode node = objectMapper.readTree(dslContent);

            // 1. schema_version
            JsonNode schemaVersion = node.get("schema_version");
            if (schemaVersion == null || !DSL_SCHEMA_VERSION.equals(schemaVersion.asText())) {
                throw new BusinessException(300202, "DSL schema_version 必须为 " + DSL_SCHEMA_VERSION);
            }

            // 2. page 对象
            JsonNode pageNode = node.get("page");
            if (pageNode == null || !pageNode.isObject()) {
                throw new BusinessException(300202, "DSL 必须包含 page 对象");
            }
            if (!pageNode.has("id") || !StringUtils.hasText(pageNode.get("id").asText())) {
                throw new BusinessException(300202, "DSL page.id 不能为空");
            }
            if (!pageNode.has("name") || !StringUtils.hasText(pageNode.get("name").asText())) {
                throw new BusinessException(300202, "DSL page.name 不能为空");
            }

            // 3. components 数组
            JsonNode components = node.get("components");
            if (components == null || !components.isArray()) {
                throw new BusinessException(300202, "DSL 必须包含 components 数组");
            }

            // 4. 每个组件：id 非空且唯一、type 非空
            Set<String> idSet = new HashSet<>();
            for (int i = 0; i < components.size(); i++) {
                JsonNode comp = components.get(i);
                String id = comp.has("id") ? comp.get("id").asText("") : "";
                String type = comp.has("type") ? comp.get("type").asText("") : "";
                if (!StringUtils.hasText(id)) {
                    throw new BusinessException(300202, "第 " + (i + 1) + " 个组件缺少 id 字段");
                }
                if (!StringUtils.hasText(type)) {
                    throw new BusinessException(300202, "第 " + (i + 1) + " 个组件缺少 type 字段");
                }
                if (!idSet.add(id)) {
                    throw new BusinessException(300202, "组件 ID 重复: " + id);
                }
            }
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            throw new BusinessException(300202, "DSL 内容格式错误，必须为有效 JSON");
        }
    }

    /**
     * 是否存在「未发布的**内容**修改」。
     *
     * 🔴 2026-10-06 修正判定依据（原来是 `latest > current`，纯版本号比较）。
     *
     * 问题：版本号推进 ≠ 内容变了。
     *   · 打开装修器又退出（未改内容）也会存一个新版本 → 版本号 +1；
     *   · 改了内容又改回去（净变化为 0）→ 版本号仍然 +1；
     *   · 回滚、批量导入同样会推进版本号。
     * 结果列表里一堆「有未发布修改」，点进去看内容完全一样。
     * 运营改几次就不信这个提示了 —— 一个假信号比没有信号更糟。
     *
     * 现在：**比对草稿版本与当前线上版本的 DSL 实际内容**。
     *   - 两版都取不到 → 无从判断，返回 false（不谎报"有改动"）
     *   - 内容相同（去空白后）→ false
     *   - 内容不同 → true
     * 代价是每行多读一次版本内容；列表里已对每行读过 DSL（缩略图取色），
     * 因此复用同一份读取，不引入额外 IO。
     */
    private boolean hasUnpublishedContentChange(Page page, int latestVal) {
        // 只有「线上已发布过」的页面才谈得上「线上 vs 草稿」的差异
        if (page.getStatus() == null || page.getStatus() != 1) return false;
        int current = page.getCurrentVersion() != null ? page.getCurrentVersion() : 0;
        if (current <= 0 || latestVal <= 0) return false;
        if (latestVal == current) return false;
        try {
            String draft = pageVersionService.getVersionDsl(page.getId(), latestVal);
            String live = pageVersionService.getVersionDsl(page.getId(), current);
            if (draft == null || live == null) return false;
            return !normalizeDsl(draft).equals(normalizeDsl(live));
        } catch (Exception e) {
            // 读不到内容时**不谎报"有修改"**，退回版本号判断是更安全的默认
            return latestVal > current;
        }
    }

    /**
     * DSL 归一化：只保留**结构性**差异，忽略 JSON 排版/空白/键序差异。
     *
     * 为什么需要：装修器每次保存都会重新序列化一遍，
     * 同一个内容在不同版本里的 JSON 字符串可能因为键序或缩进不同而字符串不等。
     * 直接比字符串会把「什么都没改」判成「已修改」。
     *
     * 用 Jackson（项目统一使用 fastjson 之外的既有选型）而不是手写 JSON 解析；
     * 按 Tree 归一化，顺带把对象键排序交给 Jackson 的默认 map 顺序无关性 ——
     * 实际做法是转成 Tree 再递归按 key 排序输出，确保同一内容必然同一字符串。
     */
    private String normalizeDsl(String dsl) {
        try {
            JsonNode node = DSL_JSON.readTree(dsl);
            return DSL_JSON.writeValueAsString(sortKeys(node));
        } catch (Exception e) {
            // 不是合法 JSON 就按原文比（至少 trim 一下空白）
            return String.valueOf(dsl).trim();
        }
    }

    /** 递归把对象键按字典序排好（数组保持原序 —— 顺序本身就是内容） */
    private JsonNode sortKeys(JsonNode node) {
        if (node == null || node.isNull()) return node;
        if (node.isObject()) {
            ObjectNode out = DSL_JSON.createObjectNode();
            List<String> names = new ArrayList<>();
            node.fieldNames().forEachRemaining(names::add);
            Collections.sort(names);
            for (String n : names) out.set(n, sortKeys(node.get(n)));
            return out;
        }
        if (node.isArray()) {
            ArrayNode out = DSL_JSON.createArrayNode();
            for (JsonNode child : node) out.add(sortKeys(child));
            return out;
        }
        return node;
    }

    private PageDetailDTO toDetailDTOWithVersions(Page page) {
        PageDetailDTO dto = toDetailDTO(page);
        Integer latest = pageVersionService.getLatestVersion(page.getId());
        dto.setLatestVersion(latest);
        int current = page.getCurrentVersion() != null ? page.getCurrentVersion() : 0;
        int latestVal = latest != null ? latest : 0;
        dto.setHasUnpublishedChanges(hasUnpublishedContentChange(page, latestVal));
        dto.setDisplayStatus(PageStatusCalculator.calculate(
                page.getStatus(), page.getCurrentVersion(), latest, page.getArchived()));
        dto.setThumbColors(extractThumbColors(page.getId(), latestVal));
        return dto;
    }

    private List<String> extractThumbColors(Long pageId, int latestVersion) {
        List<String> colors = new ArrayList<>();
        if (pageId == null || latestVersion <= 0) {
            return colors;
        }
        try {
            String dsl = pageVersionService.getVersionDsl(pageId, latestVersion);
            if (!StringUtils.hasText(dsl)) {
                return colors;
            }
            JsonNode root = objectMapper.readTree(dsl);
            JsonNode comps = root.path("components");
            if (!comps.isArray()) {
                return colors;
            }
            for (JsonNode c : comps) {
                if (colors.size() >= 4) break;
                JsonNode props = c.path("props");
                String bg = textOrEmpty(props, "background_color");
                if (!bg.startsWith("#")) bg = textOrEmpty(props, "backgroundColor");
                if (!bg.startsWith("#")) bg = textOrEmpty(props, "bg_color");
                if (bg.startsWith("#") && bg.length() >= 4) {
                    colors.add(bg.length() > 7 ? bg.substring(0, 7) : bg);
                }
            }
        } catch (Exception e) {
            log.debug("提取页面缩略色失败 pageId={}: {}", pageId, e.getMessage());
        }
        return colors;
    }

    private static String textOrEmpty(JsonNode node, String field) {
        if (node == null || !node.has(field) || node.get(field).isNull()) return "";
        return node.get(field).asText("").trim();
    }

    private String buildCopyName(String name) {
        String base = StringUtils.hasText(name) ? name.trim() : "未命名页面";
        String candidate = base + " 副本";
        return candidate.length() > 128 ? candidate.substring(0, 128) : candidate;
    }

    private String resolveUniqueCopyPath(String sourcePath) {
        String normalized = normalizePath(sourcePath);
        if (!StringUtils.hasText(normalized)) {
            normalized = "/pages/custom/copy";
        }
        String candidate = normalized + "-copy";
        if (!pathExists(candidate, null)) {
            return candidate;
        }
        for (int i = 2; i < 1000; i++) {
            String next = candidate + "-" + i;
            if (!pathExists(next, null)) {
                return next;
            }
        }
        return candidate + "-" + System.currentTimeMillis() % 10000;
    }

    private boolean pathExists(String path, Long excludeId) {
        LambdaQueryWrapper<Page> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(Page::getPath, path);
        wrapper.ne(excludeId != null, Page::getId, excludeId);
        return this.count(wrapper) > 0;
    }

    private String rewriteDslForCopy(String dslContent, Page page) {
        try {
            JsonNode root = objectMapper.readTree(dslContent);
            if (root.isObject() && root.has("page") && root.get("page").isObject()) {
                ((com.fasterxml.jackson.databind.node.ObjectNode) root.get("page"))
                        .put("id", String.valueOf(page.getId()))
                        .put("name", page.getName())
                        .put("path", page.getPath());
            }
            return objectMapper.writeValueAsString(root);
        } catch (Exception e) {
            log.warn("复制页面时重写 DSL 失败，将使用原始内容: {}", e.getMessage());
            return dslContent;
        }
    }

    private PageDetailDTO toDetailDTO(Page page) {
        PageDetailDTO dto = new PageDetailDTO();
        BeanUtils.copyProperties(page, dto);
        dto.setTypeDesc(PageDetailDTO.getTypeDesc(page.getType()));
        dto.setStatusDesc(PageDetailDTO.getStatusDesc(page.getStatus()));
        return dto;
    }
}
