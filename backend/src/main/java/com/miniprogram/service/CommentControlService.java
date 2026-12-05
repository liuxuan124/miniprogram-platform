package com.miniprogram.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.common.ErrorCode;
import com.miniprogram.dto.CommentControlConfigDTO;
import com.miniprogram.dto.system.ConfigBatchUpdateDTO;
import com.miniprogram.dto.system.ConfigItemDTO;
import com.miniprogram.entity.Content;
import com.miniprogram.support.FeatureModuleGuard;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.List;

/**
 * 评论控制服务：管理全局评论策略，并与单篇文章开关两级联动。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CommentControlService {

    public static final String CONFIG_KEY = "comment_control_config";
    private static final String CONFIG_GROUP = "content";

    private final SystemConfigService systemConfigService;
    private final FeatureModuleGuard featureModuleGuard;
    private final ObjectMapper objectMapper;

    /**
     * 读取全局评论控制配置（缺省或解析失败时回落默认配置）
     */
    public CommentControlConfigDTO getGlobalConfig() {
        CommentControlConfigDTO defaults = CommentControlConfigDTO.defaults();
        String raw = systemConfigService.getConfigValue(CONFIG_KEY);
        if (!StringUtils.hasText(raw)) {
            return defaults;
        }
        try {
            CommentControlConfigDTO parsed = objectMapper.readValue(raw, CommentControlConfigDTO.class);
            if (parsed == null) {
                return defaults;
            }
            if (parsed.getShowComments() == null) {
                parsed.setShowComments(defaults.getShowComments());
            }
            if (parsed.getAllowComment() == null) {
                parsed.setAllowComment(defaults.getAllowComment());
            }
            if (parsed.getAuditRequired() == null) {
                parsed.setAuditRequired(defaults.getAuditRequired());
            }
            return parsed;
        } catch (Exception e) {
            log.warn("解析 {} 失败，回落默认配置 raw={}", CONFIG_KEY, raw, e);
            return defaults;
        }
    }

    /**
     * 更新全局评论控制配置（支持局部更新，未传字段保持原值）
     */
    public CommentControlConfigDTO updateGlobalConfig(CommentControlConfigDTO patch) {
        CommentControlConfigDTO merged = getGlobalConfig();
        if (patch != null) {
            if (patch.getShowComments() != null) {
                merged.setShowComments(patch.getShowComments());
            }
            if (patch.getAllowComment() != null) {
                merged.setAllowComment(patch.getAllowComment());
            }
            if (patch.getAuditRequired() != null) {
                merged.setAuditRequired(patch.getAuditRequired());
            }
        }
        try {
            String json = objectMapper.writeValueAsString(merged);
            ConfigItemDTO item = new ConfigItemDTO();
            item.setConfigKey(CONFIG_KEY);
            item.setConfigValue(json);
            item.setConfigGroup(CONFIG_GROUP);
            item.setDescription("文章评论控制配置（展示/发表/先审后发）");
            ConfigBatchUpdateDTO batch = new ConfigBatchUpdateDTO();
            batch.setConfigs(List.of(item));
            systemConfigService.batchUpdateConfigs(batch);
            return merged;
        } catch (Exception e) {
            throw new BusinessException(ErrorCode.DATA_SAVE_FAILED, "保存评论控制配置失败");
        }
    }

    /**
     * 两级联动：是否允许展示该文章的评论区
     */
    public boolean canShowComments(Content content) {
        if (!featureModuleGuard.isEnabled("comment")) {
            return false;
        }
        CommentControlConfigDTO global = getGlobalConfig();
        if (!Boolean.TRUE.equals(global.getShowComments())) {
            return false;
        }
        return content == null || content.getCommentVisible() == null || content.getCommentVisible() == 1;
    }

    /**
     * 两级联动：是否允许在该文章下发表新评论
     */
    public boolean canPostComment(Content content) {
        if (!featureModuleGuard.isEnabled("comment")) {
            return false;
        }
        CommentControlConfigDTO global = getGlobalConfig();
        if (!Boolean.TRUE.equals(global.getAllowComment())) {
            return false;
        }
        return content == null || content.getCommentEnabled() == null || content.getCommentEnabled() == 1;
    }

    /**
     * 新评论是否需要后台先审后发
     */
    public boolean isAuditRequired() {
        return Boolean.TRUE.equals(getGlobalConfig().getAuditRequired());
    }
}
