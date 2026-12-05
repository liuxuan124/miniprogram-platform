package com.miniprogram.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.miniprogram.common.BusinessException;
import com.miniprogram.common.ErrorCode;
import com.miniprogram.common.PageResult;
import com.miniprogram.dto.ContentCommentDTO;
import com.miniprogram.dto.ContentInteractStateDTO;
import com.miniprogram.entity.Content;
import com.miniprogram.entity.ContentComment;
import com.miniprogram.entity.ContentFavorite;
import com.miniprogram.entity.ContentLike;
import com.miniprogram.mapper.ContentCommentMapper;
import com.miniprogram.mapper.ContentFavoriteMapper;
import com.miniprogram.mapper.ContentLikeMapper;
import com.miniprogram.mapper.ContentMapper;
import com.miniprogram.service.CommentControlService;
import com.miniprogram.service.ContentAuditRulesService;
import com.miniprogram.service.ContentInteractService;
import com.miniprogram.service.MembershipAccessService;
import com.miniprogram.dto.planet.MainPlanetVO;
import com.miniprogram.compliance.WxContentSecurityService;
import com.miniprogram.service.WxMiniappTokenService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class ContentInteractServiceImpl implements ContentInteractService {

    private final ContentMapper contentMapper;
    private final ContentLikeMapper likeMapper;
    private final ContentFavoriteMapper favoriteMapper;
    private final ContentCommentMapper commentMapper;
    private final WxMiniappTokenService wxMiniappTokenService;
    private final RestTemplate restTemplate;
    private final WxContentSecurityService wxContentSecurityService;
    private final ContentAuditRulesService contentAuditRulesService;
    private final CommentControlService commentControlService;
    private final MembershipAccessService membershipAccessService;

    @Override
    public ContentInteractStateDTO getState(Long contentId, Long userId) {
        Content content = requirePublished(contentId);
        ContentInteractStateDTO dto = baseState(content);
        if (userId != null && userId > 0) {
            dto.setLiked(likeMapper.selectCount(new LambdaQueryWrapper<ContentLike>()
                    .eq(ContentLike::getContentId, contentId)
                    .eq(ContentLike::getUserId, userId)) > 0);
            dto.setFavorited(favoriteMapper.selectCount(new LambdaQueryWrapper<ContentFavorite>()
                    .eq(ContentFavorite::getContentId, contentId)
                    .eq(ContentFavorite::getUserId, userId)) > 0);
        } else {
            dto.setLiked(false);
            dto.setFavorited(false);
        }
        boolean canShow = commentControlService.canShowComments(content);
        boolean canPost = commentControlService.canPostComment(content);
        dto.setCommentVisible(canShow);
        dto.setCommentEnabled(canPost);
        dto.setCommentCount(canShow ? (int) commentCount(contentId) : 0);
        return dto;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ContentInteractStateDTO toggleLike(Long contentId, Long userId) {
        requirePublished(contentId);
        ContentLike existing = likeMapper.selectOne(new LambdaQueryWrapper<ContentLike>()
                .eq(ContentLike::getContentId, contentId)
                .eq(ContentLike::getUserId, userId)
                .last("LIMIT 1"));
        if (existing != null) {
            likeMapper.deleteById(existing.getId());
            contentMapper.adjustLikeCount(contentId, -1);
        } else {
            ContentLike row = new ContentLike();
            row.setContentId(contentId);
            row.setUserId(userId);
            row.setCreateTime(LocalDateTime.now());
            likeMapper.insert(row);
            contentMapper.adjustLikeCount(contentId, 1);
        }
        return getState(contentId, userId);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ContentInteractStateDTO toggleFavorite(Long contentId, Long userId) {
        Content content = requirePublished(contentId);
        ContentFavorite existing = favoriteMapper.selectOne(new LambdaQueryWrapper<ContentFavorite>()
                .eq(ContentFavorite::getContentId, contentId)
                .eq(ContentFavorite::getUserId, userId)
                .last("LIMIT 1"));
        if (existing != null) {
            favoriteMapper.deleteById(existing.getId());
            contentMapper.adjustFavoriteCount(contentId, -1);
        } else {
            requirePlanetMemberIfExclusive(content, userId, "收藏");
            ContentFavorite row = new ContentFavorite();
            row.setContentId(contentId);
            row.setUserId(userId);
            row.setCreateTime(LocalDateTime.now());
            favoriteMapper.insert(row);
            contentMapper.adjustFavoriteCount(contentId, 1);
        }
        return getState(contentId, userId);
    }

    @Override
    public List<ContentCommentDTO> listComments(Long contentId) {
        Content content = requirePublished(contentId);
        if (!commentControlService.canShowComments(content)) {
            return Collections.emptyList();
        }
        // 楼主评论（parent_id IS NULL AND status=1），倒序取前 50 楼
        List<ContentComment> parents = commentMapper.selectList(new LambdaQueryWrapper<ContentComment>()
                .eq(ContentComment::getContentId, contentId)
                .isNull(ContentComment::getParentId)
                .eq(ContentComment::getStatus, 1)
                .orderByDesc(ContentComment::getCreateTime)
                .last("LIMIT 50"));
        if (parents.isEmpty()) {
            return Collections.emptyList();
        }
        List<Long> parentIds = parents.stream().map(ContentComment::getId).toList();
        // 各楼主下的回复，按时间正序聚合
        List<ContentComment> children = commentMapper.selectList(new LambdaQueryWrapper<ContentComment>()
                .in(ContentComment::getParentId, parentIds)
                .eq(ContentComment::getStatus, 1)
                .orderByAsc(ContentComment::getCreateTime));
        Map<Long, List<ContentCommentDTO>> childMap = children.stream()
                .map(this::toCommentDTO)
                .collect(Collectors.groupingBy(ContentCommentDTO::getParentId));
        List<ContentCommentDTO> result = new ArrayList<>(parents.size());
        for (ContentComment p : parents) {
            ContentCommentDTO dto = toCommentDTO(p);
            List<ContentCommentDTO> reps = childMap.getOrDefault(p.getId(), Collections.emptyList());
            dto.setReplies(reps);
            dto.setReplyCount(reps.size());
            result.add(dto);
        }
        return result;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ContentCommentDTO addComment(Long contentId, Long userId, String nickname, String avatar, String contentText, Long parentId, String replyToNickname) {
        Content content = requirePublished(contentId);
        requirePlanetMemberIfExclusive(content, userId, "评论");
        if (!commentControlService.canPostComment(content)) {
            throw new BusinessException(ErrorCode.ACCESS_DENIED, "当前内容已关闭评论");
        }
        if (!StringUtils.hasText(contentText) || contentText.trim().length() > 500) {
            throw new BusinessException(ErrorCode.PARAM_ERROR, "评论内容不能为空且不超过500字");
        }
        String text = contentText.trim();
        contentAuditRulesService.matchSensitive(text).ifPresent(word -> {
            throw new BusinessException(ErrorCode.PARAM_ERROR, "评论含敏感词，请修改后重试");
        });
        WxContentSecurityService.CheckResult sec = applyCommentSecurity(userId, text);

        ContentComment row = new ContentComment();
        row.setContentId(contentId);
        row.setUserId(userId);
        row.setNickname(StringUtils.hasText(nickname) ? nickname.trim() : "微信用户");
        row.setAvatar(avatar);
        row.setContent(text);
        // 先审后发开启或微信安全检测需复核时保持 status=0 待审；仅当关闭先审后发且安全检测 PASS 时直接展示
        boolean autoShow = !commentControlService.isAuditRequired()
                && sec != null
                && sec.decision() == WxContentSecurityService.Decision.PASS;
        row.setStatus(autoShow ? 1 : 0);
        row.setCreateTime(LocalDateTime.now());
        row.setUpdateTime(LocalDateTime.now());
        row.setDeleted(0);

        if (parentId != null && parentId > 0) {
            // 二级回复：校验父评论存在、同内容、未删除
            ContentComment parent = commentMapper.selectById(parentId);
            if (parent == null || !contentId.equals(parent.getContentId()) || parent.getDeleted() == 1) {
                throw new BusinessException(ErrorCode.PARAM_ERROR, "父评论不存在或已删除");
            }
            row.setParentId(parentId);
            // 楼中楼只回楼主；被回复人昵称优先用前端传值（回复楼中楼回复时为另一回复人），否则取父评论作者
            row.setReplyToUserId(parent.getUserId());
            String replyName = StringUtils.hasText(replyToNickname) ? replyToNickname.trim() : parent.getNickname();
            row.setReplyToNickname(replyName);
        }

        commentMapper.insert(row);
        return toCommentDTO(row);
    }

    @Override
    public PageResult<ContentCommentDTO> adminListComments(Long contentId, Integer status, long current, long size) {
        LambdaQueryWrapper<ContentComment> q = new LambdaQueryWrapper<ContentComment>()
                .eq(contentId != null, ContentComment::getContentId, contentId)
                .eq(status != null, ContentComment::getStatus, status)
                .orderByDesc(ContentComment::getCreateTime);
        Page<ContentComment> page = commentMapper.selectPage(new Page<>(current, size), q);
        List<ContentCommentDTO> records = page.getRecords().stream().map(this::toCommentDTO).toList();
        return new PageResult<>(records, page.getTotal(), page.getCurrent(), page.getSize());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void adminUpdateCommentStatus(Long commentId, Integer status) {
        if (status == null || (status != 0 && status != 1)) {
            throw new BusinessException(ErrorCode.PARAM_ERROR, "状态仅支持 0/1");
        }
        ContentComment row = commentMapper.selectById(commentId);
        if (row == null) {
            throw new BusinessException(ErrorCode.CONTENT_NOT_FOUND, "评论不存在");
        }
        row.setStatus(status);
        row.setUpdateTime(LocalDateTime.now());
        commentMapper.updateById(row);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void adminDeleteComment(Long commentId) {
        ContentComment row = commentMapper.selectById(commentId);
        if (row == null) {
            throw new BusinessException(ErrorCode.CONTENT_NOT_FOUND, "评论不存在");
        }
        commentMapper.deleteById(commentId);
    }

    private WxContentSecurityService.CheckResult applyCommentSecurity(Long userId, String content) {
        WxContentSecurityService.CheckResult sec = wxContentSecurityService.checkTextForComment(userId, content);
        if (sec != null && sec.decision() == WxContentSecurityService.Decision.REJECT) {
            throw new BusinessException(ErrorCode.PARAM_ERROR,
                    StringUtils.hasText(sec.reason()) ? sec.reason() : "评论含有违规内容");
        }
        return sec;
    }

    private void requirePlanetMemberIfExclusive(Content content, Long userId, String action) {
        if (content == null || !Integer.valueOf(1).equals(content.getPlanetExclusive())) {
            return;
        }
        String planetId = StringUtils.hasText(content.getPlanetId()) ? content.getPlanetId().trim() : null;
        if (!StringUtils.hasText(planetId)) {
            MainPlanetVO main = membershipAccessService.resolveMainPlanet(userId);
            if (main != null && StringUtils.hasText(main.getPlanetId())) {
                planetId = main.getPlanetId().trim();
            }
        }
        if (userId == null || !StringUtils.hasText(planetId)
                || !membershipAccessService.hasPlanetMembership(userId, planetId)) {
            throw new BusinessException(ErrorCode.ACCESS_DENIED, "加入星球后才可" + action);
        }
    }

    private Content requirePublished(Long contentId) {
        Content content = contentMapper.selectById(contentId);
        if (content == null || !"published".equals(content.getStatus())) {
            throw new BusinessException(ErrorCode.CONTENT_NOT_FOUND);
        }
        return content;
    }

    private ContentInteractStateDTO baseState(Content content) {
        ContentInteractStateDTO dto = new ContentInteractStateDTO();
        dto.setLikeCount(content.getLikeCount() == null ? 0 : content.getLikeCount());
        dto.setFavoriteCount(content.getFavoriteCount() == null ? 0 : content.getFavoriteCount());
        return dto;
    }

    private long commentCount(Long contentId) {
        return commentMapper.selectCount(new LambdaQueryWrapper<ContentComment>()
                .eq(ContentComment::getContentId, contentId)
                .eq(ContentComment::getStatus, 1));
    }

    private ContentCommentDTO toCommentDTO(ContentComment row) {
        ContentCommentDTO dto = new ContentCommentDTO();
        BeanUtils.copyProperties(row, dto);
        return dto;
    }
}
