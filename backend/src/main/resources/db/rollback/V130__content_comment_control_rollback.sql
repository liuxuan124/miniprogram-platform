-- V130__content_comment_control_rollback.sql
-- 回滚 V130：移除 mp_content 单篇评论控制字段

ALTER TABLE mp_content
    DROP COLUMN comment_enabled,
    DROP COLUMN comment_visible;
