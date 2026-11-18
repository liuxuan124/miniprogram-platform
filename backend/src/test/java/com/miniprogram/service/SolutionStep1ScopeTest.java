package com.miniprogram.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.dto.SolutionDTOs;
import com.miniprogram.dto.system.ConfigBatchUpdateDTO;
import com.miniprogram.entity.Solution;
import com.miniprogram.mapper.PageMapper;
import com.miniprogram.mapper.PageTemplateMapper;
import com.miniprogram.mapper.PageTemplateRefMapper;
import com.miniprogram.mapper.SolutionMapper;
import com.miniprogram.mapper.SolutionPageMapper;
import com.miniprogram.mapper.GlobalThemeMapper;
import com.miniprogram.service.impl.SolutionServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.mockito.Spy;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/**
 * 「业务方案与能力」的应用范围与能力合并回归（2026-10-07）
 *
 * <p>守住三件事，都是"只在前端藏起来"会漏掉的：</p>
 * <ol>
 *   <li><b>withPages=false 时不建页、不评估页面阻断</b> ——
 *       否则第①步"只保存方案与能力"只是 UI 上的说法，后端照旧建页/拦人。</li>
 *   <li><b>能力是保守合并</b> —— 只改显式列出的 key，其余（含系统不认识的 key）原样保留。
 *       方案推荐 ≠ 自动关闭用户已开启的能力。</li>
 *   <li><b>记录「已应用方案」</b> —— 第一步不建页，方案标识只能落在系统配置里，
 *       否则刷新工作台就丢了。</li>
 * </ol>
 */
class SolutionStep1ScopeTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    @Mock private SolutionMapper solutionMapper;
    @Mock private SolutionPageMapper solutionPageMapper;
    @Mock private GlobalThemeMapper globalThemeMapper;
    @Mock private PageTemplateRefMapper templateRefMapper;
    @Mock private PageMapper pageMapper;
    @Mock private PageTemplateMapper pageTemplateMapper;
    @Mock private PageService pageService;
    @Mock private SystemConfigService systemConfigService;

    @Spy @InjectMocks private SolutionServiceImpl service;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
    }

    private Solution solution() {
        Solution s = new Solution();
        s.setId(1L);
        s.setCode("member_community");
        s.setName("会员社区");
        s.setAppliedCount(0);
        // 页面计划必须有 home 槽位，否则 withPages=true 时会被 NO_HOME 阻断
        s.setPagePlan("[{\"key\":\"home\",\"name\":\"首页\",\"path\":\"/pages/index/index\",\"pageType\":\"home\"}]");
        s.setPluginPlan("{\"content\":true,\"member\":true}");
        return s;
    }

    private SolutionDTOs.ApplyRequest step1Request() {
        SolutionDTOs.ApplyRequest req = new SolutionDTOs.ApplyRequest();
        req.setSolutionId(1L);
        req.setWithPages(false);
        req.setWithNav(false);
        req.setWithTheme(false);
        return req;
    }

    /** 收集本次对 plugins 的写入（可能写两次：能力 + 已应用方案记录） */
    private List<String> capturedConfigValues(String configKey) {
        ArgumentCaptor<ConfigBatchUpdateDTO> cap = ArgumentCaptor.forClass(ConfigBatchUpdateDTO.class);
        verify(systemConfigService, atLeastOnce()).batchUpdateConfigs(cap.capture());
        List<String> out = new ArrayList<>();
        for (ConfigBatchUpdateDTO dto : cap.getAllValues()) {
            dto.getConfigs().stream()
                    .filter(i -> configKey.equals(i.getConfigKey()))
                    .forEach(i -> out.add(i.getConfigValue()));
        }
        return out;
    }

    @Test
    @DisplayName("withPages=false：预检不产出页面计划，也不因缺首页阻断")
    void previewSkipsPagesWhenOutOfScope() {
        when(solutionMapper.selectById(1L)).thenReturn(solution());
        when(systemConfigService.getConfigValue(anyString(), anyString())).thenReturn("{}");

        SolutionDTOs.SolutionPreviewDTO dto = service.previewApply(step1Request());

        assertTrue(dto.getWillCreate().isEmpty(), "第①步不该产出任何待建页面");
        assertTrue(dto.getWillReplace().isEmpty());
        assertTrue(dto.getWillKeep().isEmpty());
        assertEquals(Boolean.TRUE, dto.getApplicable(), "页面不在范围内时不该被页面问题阻断");
        assertTrue(dto.getBlockers().isEmpty());
        assertEquals(Boolean.FALSE, dto.getWithPages(), "范围必须回显给前端");
        assertEquals(Boolean.FALSE, dto.getWithNav());
        assertEquals(Boolean.FALSE, dto.getWithTheme());
    }

    @Test
    @DisplayName("withPages=true（默认）：行为与改造前一致，仍会评估页面")
    void previewKeepsPageEvaluationByDefault() {
        when(solutionMapper.selectById(1L)).thenReturn(solution());
        when(systemConfigService.getConfigValue(anyString(), anyString())).thenReturn("{}");

        SolutionDTOs.ApplyRequest req = new SolutionDTOs.ApplyRequest(); // 不设 withPages → 默认 true
        req.setSolutionId(1L);
        req.setWithNav(false);

        SolutionDTOs.SolutionPreviewDTO dto = service.previewApply(req);

        assertEquals(Boolean.TRUE, dto.getWithPages());
        assertEquals(1, dto.getWillCreate().size(), "页面在范围内时必须照旧评估");
    }

    @Test
    @DisplayName("🔴 withPages=false 的应用：一个页面都不建")
    void applyCreatesNoPagesWhenOutOfScope() {
        when(solutionMapper.selectById(1L)).thenReturn(solution());
        when(systemConfigService.getConfigValue(anyString(), anyString())).thenReturn("{}");

        SolutionDTOs.ApplyResultDTO result = service.apply(step1Request());

        verify(pageService, never()).createPage(any());
        verify(pageService, never()).saveDraft(any(), any());
        assertTrue(result.getCreated().isEmpty());
        assertTrue(result.getReplaced().isEmpty());
        assertEquals(Boolean.TRUE, result.getDraftOnly());
    }

    @Test
    @DisplayName("🔴 能力是保守合并：只改列出的 key，系统不认识的 key 原样保留")
    void capabilitiesMergeConservatively() throws Exception {
        when(solutionMapper.selectById(1L)).thenReturn(solution());
        // 现有配置：planet 开着；还有一个系统不认识的 key（模拟历史遗留）
        when(systemConfigService.getConfigValue(anyString(), anyString()))
                .thenReturn("[{\"key\":\"planet\",\"enabled\":true},{\"key\":\"legacy_unknown\",\"enabled\":true}]");

        SolutionDTOs.ApplyRequest req = step1Request();
        req.setEnableCapabilities(List.of("member"));
        req.setDisableCapabilities(List.of("planet"));

        service.apply(req);

        List<String> written = capturedConfigValues("plugins");
        assertFalse(written.isEmpty(), "应当写入 plugins");
        JsonNode arr = JSON.readTree(written.get(0));
        assertTrue(arr.isArray(), "写回必须是数组形态");

        String memberOn = null, planetOn = null, legacyOn = null;
        for (JsonNode n : arr) {
            String k = n.path("key").asText();
            boolean on = n.path("enabled").asBoolean();
            if ("member".equals(k)) memberOn = String.valueOf(on);
            if ("planet".equals(k)) planetOn = String.valueOf(on);
            if ("legacy_unknown".equals(k)) legacyOn = String.valueOf(on);
        }
        assertEquals("true", memberOn, "列出的能力应被开启");
        assertEquals("false", planetOn, "列出的能力应被关闭");
        assertEquals("true", legacyOn, "未列出的 key 必须原样保留，不能被静默清掉");
    }

    @Test
    @DisplayName("🔴 能力双写 on 与 enabled（前端读 on、端上历史读 enabled）")
    void capabilitiesWriteBothFieldNames() throws Exception {
        when(solutionMapper.selectById(1L)).thenReturn(solution());
        when(systemConfigService.getConfigValue(anyString(), anyString())).thenReturn("[]");

        SolutionDTOs.ApplyRequest req = step1Request();
        req.setEnableCapabilities(List.of("member"));
        service.apply(req);

        JsonNode arr = JSON.readTree(capturedConfigValues("plugins").get(0));
        JsonNode first = arr.get(0);
        assertEquals(first.path("on").asBoolean(), first.path("enabled").asBoolean(),
                "on 与 enabled 必须同值，否则一端读到旧值会「关了自己开回来」");
    }

    @Test
    @DisplayName("🔴 记录「已应用方案」到系统配置（第一步不建页，标识只能落这里）")
    void recordsAppliedSolution() throws Exception {
        when(solutionMapper.selectById(1L)).thenReturn(solution());
        when(systemConfigService.getConfigValue(anyString(), anyString())).thenReturn("{}");

        service.apply(step1Request());

        List<String> written = capturedConfigValues("miniappAppliedSolution");
        assertFalse(written.isEmpty(), "必须记录已应用方案，否则刷新工作台会丢标识");
        JsonNode node = JSON.readTree(written.get(0));
        assertEquals("member_community", node.path("code").asText());
        assertEquals("会员社区", node.path("name").asText());
    }

    @Test
    @DisplayName("能力变化预演：已经是开启的算「保持不变」，不显示成「将开启」")
    void capabilityDiffDistinguishesKeepFromEnable() throws Exception {
        when(solutionMapper.selectById(1L)).thenReturn(solution());
        when(systemConfigService.getConfigValue(anyString(), anyString()))
                .thenReturn("[{\"key\":\"member\",\"enabled\":true},{\"key\":\"content\",\"enabled\":false}]");

        SolutionDTOs.ApplyRequest req = step1Request();
        req.setEnableCapabilities(List.of("member", "content"));
        req.setDisableCapabilities(List.of("planet"));

        SolutionDTOs.SolutionPreviewDTO dto = service.previewApply(req);
        var diff = dto.getCapabilityDiff();

        assertEquals(1, ((List<?>) diff.get("enable")).size(), "content 当前关闭 → 将开启");
        assertEquals(1, ((List<?>) diff.get("keep")).size(), "member 当前已开启 → 保持不变");
        assertEquals(1, ((List<?>) diff.get("disable")).size(), "planet 当前开启 → 将关闭");
    }
}
