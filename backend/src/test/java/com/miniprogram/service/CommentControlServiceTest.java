package com.miniprogram.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.common.ErrorCode;
import com.miniprogram.compliance.WxContentSecurityService;
import com.miniprogram.dto.CommentControlConfigDTO;
import com.miniprogram.dto.ContentCommentDTO;
import com.miniprogram.dto.ContentInteractStateDTO;
import com.miniprogram.dto.system.ConfigBatchUpdateDTO;
import com.miniprogram.entity.Content;
import com.miniprogram.entity.ContentComment;
import com.miniprogram.mapper.ContentCommentMapper;
import com.miniprogram.mapper.ContentFavoriteMapper;
import com.miniprogram.mapper.ContentLikeMapper;
import com.miniprogram.mapper.ContentMapper;
import com.miniprogram.service.impl.ContentInteractServiceImpl;
import com.miniprogram.support.FeatureModuleGuard;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CommentControlServiceTest {

    @Mock
    private SystemConfigService systemConfigService;
    @Mock
    private FeatureModuleGuard featureModuleGuard;
    @Mock
    private ContentMapper contentMapper;
    @Mock
    private ContentLikeMapper likeMapper;
    @Mock
    private ContentFavoriteMapper favoriteMapper;
    @Mock
    private ContentCommentMapper commentMapper;
    @Mock
    private WxMiniappTokenService wxMiniappTokenService;
    @Mock
    private RestTemplate restTemplate;
    @Mock
    private WxContentSecurityService wxContentSecurityService;
    @Mock
    private ContentAuditRulesService contentAuditRulesService;
    @Mock
    private MembershipAccessService membershipAccessService;

    private ObjectMapper objectMapper;
    private CommentControlService commentControlService;
    private ContentInteractServiceImpl contentInteractService;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        commentControlService = new CommentControlService(systemConfigService, featureModuleGuard, objectMapper);
        contentInteractService = new ContentInteractServiceImpl(
                contentMapper,
                likeMapper,
                favoriteMapper,
                commentMapper,
                wxMiniappTokenService,
                restTemplate,
                wxContentSecurityService,
                contentAuditRulesService,
                commentControlService,
                membershipAccessService
        );
    }

    @Test
    void getGlobalConfigFallsBackToDefaultsWhenMissing() {
        when(systemConfigService.getConfigValue(CommentControlService.CONFIG_KEY)).thenReturn(null);

        CommentControlConfigDTO cfg = commentControlService.getGlobalConfig();
        assertTrue(cfg.getShowComments());
        assertTrue(cfg.getAllowComment());
        assertTrue(cfg.getAuditRequired());
    }

    @Test
    void updateGlobalConfigMergesPatchAndPersistsJson() throws Exception {
        when(systemConfigService.getConfigValue(CommentControlService.CONFIG_KEY))
                .thenReturn("{\"showComments\":true,\"allowComment\":true,\"auditRequired\":true}");

        CommentControlConfigDTO patch = new CommentControlConfigDTO();
        patch.setShowComments(false);
        patch.setAuditRequired(false);

        CommentControlConfigDTO updated = commentControlService.updateGlobalConfig(patch);
        assertFalse(updated.getShowComments());
        assertTrue(updated.getAllowComment());
        assertFalse(updated.getAuditRequired());

        ArgumentCaptor<ConfigBatchUpdateDTO> captor = ArgumentCaptor.forClass(ConfigBatchUpdateDTO.class);
        verify(systemConfigService).batchUpdateConfigs(captor.capture());
        String savedJson = captor.getValue().getConfigs().get(0).getConfigValue();
        CommentControlConfigDTO persisted = objectMapper.readValue(savedJson, CommentControlConfigDTO.class);
        assertFalse(persisted.getShowComments());
        assertTrue(persisted.getAllowComment());
        assertFalse(persisted.getAuditRequired());
    }

    @Test
    void twoLevelLinkageRespectsGlobalAndPerContentFlagsIndependently() {
        when(featureModuleGuard.isEnabled("comment")).thenReturn(true);
        when(systemConfigService.getConfigValue(CommentControlService.CONFIG_KEY))
                .thenReturn("{\"showComments\":false,\"allowComment\":true,\"auditRequired\":true}");

        Content visibleArticle = publishedContent(10L, 1, 1);
        assertFalse(commentControlService.canShowComments(visibleArticle));
        assertTrue(commentControlService.canPostComment(visibleArticle));

        when(systemConfigService.getConfigValue(CommentControlService.CONFIG_KEY))
                .thenReturn("{\"showComments\":true,\"allowComment\":true,\"auditRequired\":true}");
        Content hiddenArticle = publishedContent(11L, 0, 1);
        assertFalse(commentControlService.canShowComments(hiddenArticle));
        assertTrue(commentControlService.canPostComment(hiddenArticle));

        Content legacyNullArticle = publishedContent(12L, null, null);
        assertTrue(commentControlService.canShowComments(legacyNullArticle));
        assertTrue(commentControlService.canPostComment(legacyNullArticle));

        when(featureModuleGuard.isEnabled("comment")).thenReturn(false);
        assertFalse(commentControlService.canShowComments(visibleArticle));
        assertFalse(commentControlService.canPostComment(visibleArticle));
    }

    @Test
    void listCommentsAndStateHideCommentsWhenContentHidden() {
        when(featureModuleGuard.isEnabled("comment")).thenReturn(true);
        when(systemConfigService.getConfigValue(CommentControlService.CONFIG_KEY))
                .thenReturn("{\"showComments\":true,\"allowComment\":true,\"auditRequired\":true}");

        Content hidden = publishedContent(100L, 0, 1);
        when(contentMapper.selectById(100L)).thenReturn(hidden);

        List<ContentCommentDTO> list = contentInteractService.listComments(100L);
        assertTrue(list.isEmpty());
        verify(commentMapper, never()).selectList(any());

        ContentInteractStateDTO state = contentInteractService.getState(100L, null);
        assertFalse(state.getCommentVisible());
        assertTrue(state.getCommentEnabled());
        assertEquals(0, state.getCommentCount());
    }

    @Test
    void addCommentBlocksWhenPostingDisabled() {
        when(featureModuleGuard.isEnabled("comment")).thenReturn(true);
        when(systemConfigService.getConfigValue(CommentControlService.CONFIG_KEY))
                .thenReturn("{\"showComments\":true,\"allowComment\":true,\"auditRequired\":true}");

        Content closed = publishedContent(200L, 1, 0);
        when(contentMapper.selectById(200L)).thenReturn(closed);

        BusinessException ex = assertThrows(BusinessException.class, () ->
                contentInteractService.addComment(200L, 1L, "测试用户", null, "你好", null, null));
        assertEquals(ErrorCode.ACCESS_DENIED.getCode(), ex.getCode());
        verify(commentMapper, never()).insert(any(ContentComment.class));
    }

    @Test
    void addCommentRespectsAuditRequiredAndSecurityDecision() {
        when(featureModuleGuard.isEnabled("comment")).thenReturn(true);
        Content article = publishedContent(300L, 1, 1);
        when(contentMapper.selectById(300L)).thenReturn(article);
        when(contentAuditRulesService.matchSensitive(anyString())).thenReturn(Optional.empty());

        // 1) auditRequired=false + 微信安全 PASS => status=1 直接展示
        when(systemConfigService.getConfigValue(CommentControlService.CONFIG_KEY))
                .thenReturn("{\"showComments\":true,\"allowComment\":true,\"auditRequired\":false}");
        when(wxContentSecurityService.checkTextForComment(anyLong(), anyString()))
                .thenReturn(new WxContentSecurityService.CheckResult(WxContentSecurityService.Decision.PASS, null, "pass", 100));

        ContentCommentDTO autoVisible = contentInteractService.addComment(300L, 1L, "用户A", null, "好文章", null, null);
        assertEquals(1, autoVisible.getStatus());

        // 2) auditRequired=false + 微信安全 REVIEW => 仍 fail-closed status=0
        when(wxContentSecurityService.checkTextForComment(anyLong(), anyString()))
                .thenReturn(new WxContentSecurityService.CheckResult(WxContentSecurityService.Decision.REVIEW, "待人审", "review", null));
        ContentCommentDTO needReview = contentInteractService.addComment(300L, 1L, "用户A", null, "需要复核", null, null);
        assertEquals(0, needReview.getStatus());

        // 3) auditRequired=true + 微信安全 PASS => status=0 先审后发
        when(systemConfigService.getConfigValue(CommentControlService.CONFIG_KEY))
                .thenReturn("{\"showComments\":true,\"allowComment\":true,\"auditRequired\":true}");
        when(wxContentSecurityService.checkTextForComment(anyLong(), anyString()))
                .thenReturn(new WxContentSecurityService.CheckResult(WxContentSecurityService.Decision.PASS, null, "pass", 100));
        ContentCommentDTO audited = contentInteractService.addComment(300L, 1L, "用户A", null, "先审后发", null, null);
        assertEquals(0, audited.getStatus());
    }

    @Test
    void planetExclusiveContentBlocksNonMemberCommentAndFavorite() {
        Content c = publishedContent(301L, 1, 1);
        c.setPlanetExclusive(1);
        c.setPlanetId("warm-main");
        when(contentMapper.selectById(301L)).thenReturn(c);
        when(membershipAccessService.hasPlanetMembership(99L, "warm-main")).thenReturn(false);

        BusinessException commentEx = assertThrows(
                BusinessException.class,
                () -> contentInteractService.addComment(301L, 99L, "游客", null, "想评论", null, null)
        );
        assertEquals(ErrorCode.ACCESS_DENIED.getCode(), commentEx.getCode());
        assertTrue(commentEx.getMessage().contains("加入星球"));

        when(favoriteMapper.selectOne(any())).thenReturn(null);
        BusinessException favEx = assertThrows(
                BusinessException.class,
                () -> contentInteractService.toggleFavorite(301L, 99L)
        );
        assertEquals(ErrorCode.ACCESS_DENIED.getCode(), favEx.getCode());
        assertTrue(favEx.getMessage().contains("加入星球"));
    }

    private Content publishedContent(Long id, Integer commentVisible, Integer commentEnabled) {
        Content c = new Content();
        c.setId(id);
        c.setStatus("published");
        c.setLikeCount(0);
        c.setFavoriteCount(0);
        c.setCommentVisible(commentVisible);
        c.setCommentEnabled(commentEnabled);
        return c;
    }
}
