-- V128__product_gains.sql
-- 商品「你将获得」卖点列表（2026-10-28）
-- 背景：小程序端 product-detail.js 早已读取 product.gains 渲染「你将获得」区块，
--       但后端 mp_product 无此列、VO 不返回 → 端上恒空（区块隐藏）、admin 预览也恒空。
-- 本迁移补 JSON 列；实体/DTO/VO 同步加字段，编辑表单加输入项。
-- 注意：JSON 列存字符串数组，如 ["核心卖点一","核心卖点二"]；NULL = 未配置（端上隐藏区块）。

ALTER TABLE mp_product
    ADD COLUMN gains json NULL COMMENT '卖点列表(JSON字符串数组)，渲染为详情页「你将获得」' AFTER description;
