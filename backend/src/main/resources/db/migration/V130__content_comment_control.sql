-- V130__content_comment_control.sql
-- 文章/笔记单篇评论控制开关（2026-11-26）
-- 支持与全局 comment_control_config 两级联动：
--   1) comment_visible: 单篇是否展示评论区（1=展示，0=隐藏）
--   2) comment_enabled: 单篇是否允许发表评论（1=允许，0=关闭）
-- 历史数据默认均为 1，与现网行为保持兼容。

ALTER TABLE mp_content
    ADD COLUMN comment_visible TINYINT NOT NULL DEFAULT 1 COMMENT '单篇评论是否展示：1展示 0隐藏' AFTER is_recommended,
    ADD COLUMN comment_enabled TINYINT NOT NULL DEFAULT 1 COMMENT '单篇是否允许发表评论：1允许 0关闭' AFTER comment_visible;
