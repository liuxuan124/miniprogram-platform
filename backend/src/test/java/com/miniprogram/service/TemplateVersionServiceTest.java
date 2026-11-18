package com.miniprogram.service;

import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.dto.TemplateVersionDTOs;
import com.miniprogram.entity.PageTemplate;
import com.miniprogram.entity.PageTemplateRef;
import com.miniprogram.entity.PageTemplateVersion;
import com.miniprogram.mapper.PageMapper;
import com.miniprogram.mapper.PageTemplateMapper;
import com.miniprogram.mapper.PageTemplateRefMapper;
import com.miniprogram.mapper.PageTemplateVersionMapper;
import com.miniprogram.service.impl.TemplateVersionServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * 模板版本与差异回归（需求十：升版信息与差异可见、升级不影响已有页面）
 *
 * <p>2026-10-07。
 *
 * <p>本类只测<b>纯逻辑</b>：差异算法、版本号递增、约束校验。
 * 依赖 Mapper 的地方用 mock，只验证「调用了什么」而不是真的查库 ——
 * 真实 DB 行为由集成测试覆盖，这里守住算法本身。
 */
class TemplateVersionServiceTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private TemplateVersionServiceImpl service;
    private PageTemplateVersionMapper versionMapper;
    private PageTemplateRefMapper refMapper;
    private PageTemplateMapper templateMapper;

    @BeforeEach
    void setUp() {
        versionMapper = mock(PageTemplateVersionMapper.class);
        refMapper = mock(PageTemplateRefMapper.class);
        templateMapper = mock(PageTemplateMapper.class);
        service = new TemplateVersionServiceImpl();
        // 用反射注入 —— 字段是 @Autowired private，构造器注入会牵连整个依赖图
        org.springframework.test.util.ReflectionTestUtils.setField(service, "versionMapper", versionMapper);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "refMapper", refMapper);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "templateMapper", templateMapper);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "pageMapper", mock(PageMapper.class));
        org.springframework.test.util.ReflectionTestUtils.setField(service, "pageService", mock(PageService.class));
    }

    /* ══════════════════════════════════════════════════════════════
     * 差异算法（本类最核心）
     * ══════════════════════════════════════════════════════════════ */

    private TemplateVersionDTOs.DiffDTO diffOf(String before, String after) {
        PageTemplate tpl = new PageTemplate();
        tpl.setId(1L);
        tpl.setDslContent(after);
        when(templateMapper.selectById(1L)).thenReturn(tpl);
        // fromVersion=1 命中 mapper → 返回 before；toVersion=null → 用模板实时内容 after
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(version(1, before));
        return service.diff(1L, 1, null);
    }

    private PageTemplateVersion version(int v, String dsl) {
        PageTemplateVersion pv = new PageTemplateVersion();
        pv.setTemplateId(1L);
        pv.setVersion(v);
        pv.setDslContent(dsl);
        return pv;
    }

    @Test
    @DisplayName("完全相同的两版：无差异")
    void identicalHasNoDiff() {
        String json = "{\"page\":{\"name\":\"首页\"},\"components\":[{\"type\":\"banner\"}]}";
        TemplateVersionDTOs.DiffDTO d = diffOf(json, json);
        assertFalse(d.getHasChanges(), "相同内容应报无差异");
        assertTrue(d.getAdded().isEmpty() && d.getRemoved().isEmpty() && d.getModified().isEmpty());
    }

    @Test
    @DisplayName("改字段 → modified 一条，路径精确到字段名")
    void fieldChangeIsModified() {
        TemplateVersionDTOs.DiffDTO d = diffOf(
                "{\"page\":{\"name\":\"旧标题\"}}",
                "{\"page\":{\"name\":\"新标题\"}}");
        assertTrue(d.getHasChanges());
        assertEquals(1, d.getModified().size());
        assertEquals("page.name", d.getModified().get(0).getPath());
        assertEquals("changed", d.getModified().get(0).getKind());
        assertEquals("旧标题", d.getModified().get(0).getBefore());
        assertEquals("新标题", d.getModified().get(0).getAfter());
    }

    @Test
    @DisplayName("加字段 → added；删字段 → removed")
    void addAndRemoveAreSeparated() {
        TemplateVersionDTOs.DiffDTO d = diffOf(
                "{\"page\":{\"name\":\"A\"}}",
                "{\"page\":{\"name\":\"A\",\"bg\":\"#fff\"}}");
        assertEquals(1, d.getAdded().size());
        assertEquals("page.bg", d.getAdded().get(0).getPath());

        TemplateVersionDTOs.DiffDTO d2 = diffOf(
                "{\"page\":{\"name\":\"A\",\"bg\":\"#fff\"}}",
                "{\"page\":{\"name\":\"A\"}}");
        assertEquals(1, d2.getRemoved().size());
        assertEquals("page.bg", d2.getRemoved().get(0).getPath());
    }

    @Test
    @DisplayName("数组按下标比对，路径带下标")
    void arrayIndexInPath() {
        TemplateVersionDTOs.DiffDTO d = diffOf(
                "{\"components\":[{\"type\":\"banner\"},{\"type\":\"feed\"}]}",
                "{\"components\":[{\"type\":\"banner\"},{\"type\":\"note_feed\"}]}");
        assertEquals(1, d.getModified().size());
        assertEquals("components[1].type", d.getModified().get(0).getPath());
    }

    @Test
    @DisplayName("数组变长：多出来的元素报 added")
    void arrayGrows() {
        TemplateVersionDTOs.DiffDTO d = diffOf(
                "{\"components\":[{\"type\":\"banner\"}]}",
                "{\"components\":[{\"type\":\"banner\"},{\"type\":\"feed\"}]}");
        assertEquals(1, d.getAdded().size());
        assertEquals("components[1]", d.getAdded().get(0).getPath());
    }

    @Test
    @DisplayName("🔴 坏 JSON 不抛异常，按空对象参与比较（只读展示不该整体失败）")
    void brokenJsonDoesNotThrow() {
        TemplateVersionDTOs.DiffDTO d = diffOf("{不是合法 JSON", "{\"a\":1}");
        assertNotNull(d, "坏 JSON 时也要能给出结果");
        assertTrue(d.getHasChanges());
    }

    @Test
    @DisplayName("🔴 差异过多时截断并打 truncated 标记（否则前端卡死）")
    void diffIsTruncated() {
        StringBuilder a = new StringBuilder("{\"c\":[");
        StringBuilder b = new StringBuilder("{\"c\":[");
        for (int i = 0; i < 400; i++) {
            if (i > 0) { a.append(','); b.append(','); }
            a.append("{\"v\":1}");
            b.append("{\"v\":2}");
        }
        a.append("]}");
        b.append("]}");
        TemplateVersionDTOs.DiffDTO d = diffOf(a.toString(), b.toString());
        assertTrue(d.getHasChanges());
        assertTrue(d.getTruncated(), "400 条差异应触发截断");
        assertEquals(400, d.getTotalCount(), "totalCount 要报真实条数");
        assertTrue(d.getModified().size() <= 300, "返回条数应被截断");
    }

    @Test
    @DisplayName("空串 / null 视为空对象，不抛异常")
    void emptyIsTolerated() {
        assertNotNull(diffOf("", ""));
        assertNotNull(diffOf(null, null));
    }

    @Test
    @DisplayName("🔴 标签写明两侧是什么（用户得知道自己在跟什么比）")
    void diffCarriesLabels() {
        TemplateVersionDTOs.DiffDTO d = diffOf("{}", "{\"a\":1}");
        assertEquals("v1", d.getFromLabel());
        assertEquals("当前模板内容", d.getToLabel());
    }

    /* ══════════════════════════════════════════════════════════════
     * 版本号递增
     * ══════════════════════════════════════════════════════════════ */

    @Test
    @DisplayName("首次存版本 = v1")
    void firstVersionIsOne() {
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(null);
        PageTemplate tpl = new PageTemplate();
        tpl.setId(1L);
        when(templateMapper.selectById(1L)).thenReturn(tpl);
        when(refMapper.update(any(), any())).thenReturn(0);

        TemplateVersionDTOs.CreateVersionDTO req = new TemplateVersionDTOs.CreateVersionDTO();
        req.setDslContent("{}");
        req.setChangeSummary("第一版");

        ArgumentCaptor<PageTemplateVersion> cap = ArgumentCaptor.forClass(PageTemplateVersion.class);
        service.createVersion(1L, req, 7L);
        verify(versionMapper).insert(cap.capture());
        assertEquals(1, cap.getValue().getVersion());
        assertEquals(7L, cap.getValue().getPublisherId());
    }

    @Test
    @DisplayName("已有 v3 时新版本 = v4（严格递增，不复用旧号）")
    void versionIncrements() {
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(version(3, "{}"));
        PageTemplate tpl = new PageTemplate();
        tpl.setId(1L);
        when(templateMapper.selectById(1L)).thenReturn(tpl);
        when(refMapper.update(any(), any())).thenReturn(0);

        TemplateVersionDTOs.CreateVersionDTO req = new TemplateVersionDTOs.CreateVersionDTO();
        req.setDslContent("{}");
        req.setChangeSummary("第四版");

        ArgumentCaptor<PageTemplateVersion> cap = ArgumentCaptor.forClass(PageTemplateVersion.class);
        service.createVersion(1L, req, null);
        verify(versionMapper).insert(cap.capture());
        assertEquals(4, cap.getValue().getVersion());
    }

    /* ══════════════════════════════════════════════════════════════
     * 约束校验（需求十：升版信息可见）
     * ══════════════════════════════════════════════════════════════ */

    @Test
    @DisplayName("🔴 变更摘要为空 → 拒绝（升版信息可见是需求十的核心）")
    void blankSummaryRejected() {
        PageTemplate tpl = new PageTemplate();
        tpl.setId(1L);
        when(templateMapper.selectById(1L)).thenReturn(tpl);

        TemplateVersionDTOs.CreateVersionDTO req = new TemplateVersionDTOs.CreateVersionDTO();
        req.setDslContent("{}");
        req.setChangeSummary("   ");
        BusinessException e = assertThrows(BusinessException.class,
                () -> service.createVersion(1L, req, null));
        assertTrue(e.getMessage().contains("变更摘要"));
        verify(versionMapper, never()).insert(any());
    }

    @Test
    @DisplayName("DSL 为空 → 拒绝")
    void blankDslRejected() {
        PageTemplate tpl = new PageTemplate();
        tpl.setId(1L);
        when(templateMapper.selectById(1L)).thenReturn(tpl);

        TemplateVersionDTOs.CreateVersionDTO req = new TemplateVersionDTOs.CreateVersionDTO();
        req.setChangeSummary("有摘要但没内容");
        assertThrows(BusinessException.class, () -> service.createVersion(1L, req, null));
    }

    @Test
    @DisplayName("🔴 未知 changeKind 回落 minor（major=不兼容，传错会误导）")
    void unknownKindFallsBackToMinor() {
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(null);
        PageTemplate tpl = new PageTemplate();
        tpl.setId(1L);
        when(templateMapper.selectById(1L)).thenReturn(tpl);
        when(refMapper.update(any(), any())).thenReturn(0);

        TemplateVersionDTOs.CreateVersionDTO req = new TemplateVersionDTOs.CreateVersionDTO();
        req.setDslContent("{}");
        req.setChangeSummary("测试");
        req.setChangeKind("不兼容的随便写");

        ArgumentCaptor<PageTemplateVersion> cap = ArgumentCaptor.forClass(PageTemplateVersion.class);
        service.createVersion(1L, req, null);
        verify(versionMapper).insert(cap.capture());
        assertEquals("minor", cap.getValue().getChangeKind());
    }

    /* ══════════════════════════════════════════════════════════════
     * 升版不自动改页面（需求十核心约束）
     * ══════════════════════════════════════════════════════════════ */

    @Test
    @DisplayName("🔴 存版本时 markStale 只标记，不改任何页面内容")
    void createVersionMarksButDoesNotWritePages() {
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(version(1, "{}"));
        PageTemplate tpl = new PageTemplate();
        tpl.setId(1L);
        when(templateMapper.selectById(1L)).thenReturn(tpl);
        when(refMapper.update(any(), any())).thenReturn(2);

        TemplateVersionDTOs.CreateVersionDTO req = new TemplateVersionDTOs.CreateVersionDTO();
        req.setDslContent("{\"v\":2}");
        req.setChangeSummary("第二版");

        service.createVersion(1L, req, 1L);

        // 只允许改 mp_page_template_ref（标记），绝不允许动 mp_page
        verify(refMapper, atLeastOnce()).update(any(PageTemplateRef.class), any());
        verify(refMapper, never()).insert(any());
    }

    @Test
    @DisplayName("markStale=false 时完全不标记（存版本看看 ≠ 要求页面升级）")
    void markStaleCanBeDisabled() {
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(version(1, "{}"));
        PageTemplate tpl = new PageTemplate();
        tpl.setId(1L);
        when(templateMapper.selectById(1L)).thenReturn(tpl);

        TemplateVersionDTOs.CreateVersionDTO req = new TemplateVersionDTOs.CreateVersionDTO();
        req.setDslContent("{}");
        req.setChangeSummary("只是存一下");
        req.setMarkStale(Boolean.FALSE);

        service.createVersion(1L, req, null);
        verify(refMapper, never()).update(any(PageTemplateRef.class), any());
    }

    @Test
    @DisplayName("🔴 页面不是模板来源 → 升级失败并给恢复方式")
    void upgradeNonTemplatePageFails() {
        when(refMapper.selectOne(any(), eq(false))).thenReturn(null);
        TemplateVersionDTOs.UpgradePageDTO req = new TemplateVersionDTOs.UpgradePageDTO();
        req.setTargetVersion(2);

        TemplateVersionDTOs.UpgradeResultDTO res = service.upgradePage(99L, req);
        assertFalse(res.getSuccess());
        assertTrue(res.getMessage().contains("不是由模板创建"));
        assertNotNull(res.getRecovery(), "失败必须给恢复方式");
    }

    @Test
    @DisplayName("🔴 keep 策略只改版本号，不覆盖页面内容")
    void keepPolicyDoesNotOverwriteContent() {
        PageTemplateRef ref = new PageTemplateRef();
        ref.setPageId(99L);
        ref.setTemplateId(1L);
        ref.setTemplateVersion(1);
        when(refMapper.selectOne(any(), eq(false))).thenReturn(ref);
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(version(2, "{\"new\":true}"));
        PageService pageService = mock(PageService.class);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "pageService", pageService);

        TemplateVersionDTOs.UpgradePageDTO req = new TemplateVersionDTOs.UpgradePageDTO();
        req.setTargetVersion(2);
        req.setConflictPolicy("keep");

        TemplateVersionDTOs.UpgradeResultDTO res = service.upgradePage(99L, req);
        assertTrue(res.getSuccess());
        assertFalse(res.getOverwroteEdits(), "keep 不得覆盖页面改动");
        // 🔴 dslContent 为 null → saveDraft 收到的是空 DSL，不会写内容
        ArgumentCaptor<com.miniprogram.dto.PageDraftDTO> cap =
                ArgumentCaptor.forClass(com.miniprogram.dto.PageDraftDTO.class);
        verify(pageService).saveDraft(eq(99L), cap.capture());
        assertNull(cap.getValue().getDslContent(), "keep 时不得写入 DSL");
        verify(refMapper).updateById(any(PageTemplateRef.class));
    }

    @Test
    @DisplayName("overwrite 策略才写入模板 DSL")
    void overwritePolicyWritesDsl() {
        PageTemplateRef ref = new PageTemplateRef();
        ref.setPageId(99L);
        ref.setTemplateId(1L);
        ref.setTemplateVersion(1);
        when(refMapper.selectOne(any(), eq(false))).thenReturn(ref);
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(version(2, "{\"new\":true}"));
        PageService pageService = mock(PageService.class);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "pageService", pageService);

        TemplateVersionDTOs.UpgradePageDTO req = new TemplateVersionDTOs.UpgradePageDTO();
        req.setTargetVersion(2);
        req.setConflictPolicy("overwrite");

        TemplateVersionDTOs.UpgradeResultDTO res = service.upgradePage(99L, req);
        assertTrue(res.getSuccess());
        assertTrue(res.getOverwroteEdits(), "overwrite 必须如实标记覆盖了改动");
        ArgumentCaptor<com.miniprogram.dto.PageDraftDTO> cap =
                ArgumentCaptor.forClass(com.miniprogram.dto.PageDraftDTO.class);
        verify(pageService).saveDraft(eq(99L), cap.capture());
        assertEquals("{\"new\":true}", cap.getValue().getDslContent());
    }

    @Test
    @DisplayName("🔴 目标版本不存在 → 失败并给恢复方式")
    void upgradeToMissingVersionFails() {
        PageTemplateRef ref = new PageTemplateRef();
        ref.setPageId(99L);
        ref.setTemplateId(1L);
        ref.setTemplateVersion(1);
        when(refMapper.selectOne(any(), eq(false))).thenReturn(ref);
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(null);

        TemplateVersionDTOs.UpgradePageDTO req = new TemplateVersionDTOs.UpgradePageDTO();
        req.setTargetVersion(99);

        TemplateVersionDTOs.UpgradeResultDTO res = service.upgradePage(99L, req);
        assertFalse(res.getSuccess());
        assertNotNull(res.getRecovery());
    }

    @Test
    @DisplayName("🔴 基准版本不存在 → 抛业务异常而不是静默返回空差异")
    void diffWithMissingBaseThrows() {
        PageTemplate tpl = new PageTemplate();
        tpl.setId(1L);
        tpl.setDslContent("{}");
        when(templateMapper.selectById(1L)).thenReturn(tpl);
        when(versionMapper.selectOne(any(), eq(false))).thenReturn(null);

        assertThrows(BusinessException.class, () -> service.diff(1L, 77, null));
    }
}