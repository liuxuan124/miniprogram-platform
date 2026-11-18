-- V127: 基础方案与主题预设种子数据
--
-- ⚠️ 全部 INSERT 带「不存在才插」守卫，重复执行安全。
-- ⚠️ page_plan 里的 DSL 全部带 schema_version='1.0' + page.id + global_config
--    —— 因为 PageServiceImpl.validateDsl(L560-609) 强制校验这三项，
--    V56 那批历史模板正因为缺 schema_version 无法通过校验（本次不修它们，避免动既有数据）。
--
-- 编号说明：V126 被本任务的表结构迁移占用，本文件顺延到 V127。

-- ═══════════════════════════════════════════════════════════════════════
-- 一、全局主题预设（3 套完整风格，视觉差异真实：色相/圆角/字号/密度均不同）
-- ═══════════════════════════════════════════════════════════════════════

-- 温暖（沿用现有暖阁 #C2410C，主色橙棕 + 大圆角 + 宽松行高）
INSERT INTO mp_global_theme
(code, name, description, primary_color, secondary_color, page_bg_color, surface_color,
 text_color, text_secondary_color, border_color, tab_bar_active_color, nav_bar_color,
 radius_base, radius_scale, font_scale, line_height, spacing_scale, icon_style, density,
 tokens, preview_config, is_system, sort_order, tenant_id, deleted)
SELECT 'warm', '温暖', '橙棕主色 + 大圆角 + 宽松行高，适合生活方式与内容类',
       '#C2410C', '#EA580C', '#FDF6EC', '#FFFFFF', '#2A1F17', '#7A6A5C', '#E8DFD3', '#C2410C',
       '{"frontColor":"#000000","backgroundColor":"#FDF6EC"}',
       12, 'lg', 'normal', 1.65, 'relaxed', 'line', 'relaxed',
       '{"shadowCard":"0 2px 10px rgba(42,31,23,.06)","radiusSm":"8px","radiusMd":"12px","radiusLg":"20px"}',
       '{"swatches":["#C2410C","#EA580C","#FDF6EC","#FFFFFF","#2A1F17"]}',
       1, 1, 1, 0
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM mp_global_theme WHERE code='warm' AND deleted=0);

-- 简洁（冷灰蓝 + 小圆角 + 紧凑，适合工具与专业内容）
INSERT INTO mp_global_theme
(code, name, description, primary_color, secondary_color, page_bg_color, surface_color,
 text_color, text_secondary_color, border_color, tab_bar_active_color, nav_bar_color,
 radius_base, radius_scale, font_scale, line_height, spacing_scale, icon_style, density,
 tokens, preview_config, is_system, sort_order, tenant_id, deleted)
SELECT 'simple', '简洁', '冷灰蓝主色 + 小圆角 + 紧凑密度，适合工具类与专业内容',
       '#1D4ED8', '#3B82F6', '#F8FAFC', '#FFFFFF', '#0F172A', '#64748B', '#E2E8F0', '#1D4ED8',
       '{"frontColor":"#0F172A","backgroundColor":"#FFFFFF"}',
       6, 'sm', 'compact', 1.5, 'compact', 'round', 'compact',
       '{"shadowCard":"0 1px 3px rgba(15,23,42,.08)","radiusSm":"4px","radiusMd":"8px","radiusLg":"12px"}',
       '{"swatches":["#1D4ED8","#3B82F6","#F8FAFC","#FFFFFF","#0F172A"]}',
       1, 2, 1, 0
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM mp_global_theme WHERE code='simple' AND deleted=0);

-- 商务（深靛 + 中圆角 + 标准，适合交易与企业服务）
INSERT INTO mp_global_theme
(code, name, description, primary_color, secondary_color, page_bg_color, surface_color,
 text_color, text_secondary_color, border_color, tab_bar_active_color, nav_bar_color,
 radius_base, radius_scale, font_scale, line_height, spacing_scale, icon_style, density,
 tokens, preview_config, is_system, sort_order, tenant_id, deleted)
SELECT 'business', '商务', '深靛主色 + 中圆角 + 标准密度，适合交易与企业服务',
       '#1E3A8A', '#3B82F6', '#F1F5F9', '#FFFFFF', '#0F172A', '#475569', '#CBD5E1', '#1E3A8A',
       '{"frontColor":"#0F172A","backgroundColor":"#FFFFFF"}',
       8, 'md', 'normal', 1.6, 'normal', 'filled', 'normal',
       '{"shadowCard":"0 2px 8px rgba(30,58,138,.10)","radiusSm":"6px","radiusMd":"10px","radiusLg":"16px"}',
       '{"swatches":["#1E3A8A","#3B82F6","#F1F5F9","#FFFFFF","#0F172A"]}',
       1, 3, 1, 0
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM mp_global_theme WHERE code='business' AND deleted=0);


-- ── 业务方案（5 种业务起点）──────────────────────────────
--    page_plan 里的 DSL 均带 schema_version/page.id/global_config，可通过
--    PageServiceImpl.validateDsl() 校验。

-- content_brand：内容品牌
INSERT INTO mp_solution
(code, name, description, scene, industry_code, status, is_system, cover_kind, colors, tags,
 page_plan, nav_plan, theme_plan, brand_plan, plugin_plan, identity_plan,
 current_version, sort_order, applied_count, tenant_id, deleted)
SELECT 'content_brand', '内容品牌', '以内容为核心的品牌号：发现流 + 分类 + 搜索，适合专栏、媒体、IP 运营', 'content', 'content_ip', 1, 1, 'skeleton', NULL, '内容,发现流,专栏,品牌', '[{"key":"home","name":"首页","pageType":"home","dsl":{"schema_version":"1.0","page":{"id":"","name":"首页","type":"home","path":"/pages/index/index"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"brand_header","type":"brand_header","props":{"title":"暖阁内容","subtitle":"慢一点，也很好"}},{"id":"search_bar","type":"search","props":{"placeholder":"搜索文章、专题"}},{"id":"type_tabs","type":"type_tabs","props":{}},{"id":"note_feed","type":"note_feed","props":{"layout":"masonry","page_size":10,"show_category_tabs":true}},{"id":"article_list","type":"article_list","props":{"page_size":5,"show_cover":true,"cover_ratio":"4:3"}}]},"nav":{}},{"key":"discover","name":"发现","pageType":"custom","dsl":{"schema_version":"1.0","page":{"id":"","name":"发现","type":"custom","path":"/pages/discover/discover"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"search_bar","type":"search","props":{"placeholder":"搜索感兴趣的内容"}},{"id":"feed_tabs","type":"feed_tabs","props":{}},{"id":"article_list","type":"article_list","props":{"page_size":8,"layout":"card","show_cover":true,"cover_ratio":"16:9"}}]},"nav":{}},{"key":"planet","name":"星球","pageType":"custom","dsl":{"schema_version":"1.0","page":{"id":"","name":"星球","type":"custom","path":"/pages/planet/planet"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"planet_card","type":"planet_card","props":{}},{"id":"article_list","type":"article_list","props":{"page_size":8,"layout":"compact","show_cover":false}}]},"nav":{}}]', '[{"text":"首页","tabRoute":"/pages/index/index","icon":"home"},{"text":"发现","tabRoute":"/pages/discover/discover","icon":"discover"},{"text":"星球","tabRoute":"/pages/planet/planet","icon":"planet"},{"text":"我的","tabRoute":"/pages/mine/mine","icon":"mine"}]', '{"themeCode":"warm","authoritative":false}', '{"appName":"内容品牌"}', '{"content":true,"member":true,"comment":true,"favorite":true,"order":false,"shop":false}', '{"guest":["login_prompt"],"user":["favorites","history"],"member":["member_center","exclusive_feed"]}', 1, 1, 0, 1, 0
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM mp_solution WHERE code = 'content_brand' AND deleted = 0);

-- member_community：会员社区
INSERT INTO mp_solution
(code, name, description, scene, industry_code, status, is_system, cover_kind, colors, tags,
 page_plan, nav_plan, theme_plan, brand_plan, plugin_plan, identity_plan,
 current_version, sort_order, applied_count, tenant_id, deleted)
SELECT 'member_community', '会员社区', '会员权益 + 社区互动的组合：星球社区 + 会员中心 + 专题，适合私域运营', 'content', 'content_ip', 1, 1, 'skeleton', NULL, '会员,社区,私域,权益', '[{"key":"home","name":"首页","pageType":"home","dsl":{"schema_version":"1.0","page":{"id":"","name":"首页","type":"home","path":"/pages/index/index"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"brand_header","type":"brand_header","props":{"title":"会员社区"}},{"id":"member_card","type":"member_card","props":{"title":"开通会员"}},{"id":"feed_tabs","type":"feed_tabs","props":{}},{"id":"article_list","type":"article_list","props":{"page_size":8,"layout":"card","show_cover":true,"cover_ratio":"16:9"}},{"id":"activity_list","type":"activity_list","props":{"page_size":3}}]},"nav":{}},{"key":"planet","name":"星球","pageType":"custom","dsl":{"schema_version":"1.0","page":{"id":"","name":"星球","type":"custom","path":"/pages/planet/planet"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"planet_card","type":"planet_card","props":{}},{"id":"note_feed","type":"note_feed","props":{"layout":"list","page_size":10}}]},"nav":{}}]', '[{"text":"首页","tabRoute":"/pages/index/index","icon":"home"},{"text":"星球","tabRoute":"/pages/planet/planet","icon":"planet"},{"text":"我的","tabRoute":"/pages/mine/mine","icon":"mine"}]', '{"themeCode":"warm","authoritative":false}', '{"appName":"会员社区"}', '{"content":true,"member":true,"comment":true,"favorite":true,"order":true,"shop":false}', '{"guest":["login_prompt","member_intro"],"user":["my_appointments"],"member":["member_card","exclusive_feed","member_service"]}', 1, 2, 0, 1, 0
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM mp_solution WHERE code = 'member_community' AND deleted = 0);

-- knowledge_pay：知识付费
INSERT INTO mp_solution
(code, name, description, scene, industry_code, status, is_system, cover_kind, colors, tags,
 page_plan, nav_plan, theme_plan, brand_plan, plugin_plan, identity_plan,
 current_version, sort_order, applied_count, tenant_id, deleted)
SELECT 'knowledge_pay', '知识付费', '课程与专栏售卖：产品列表 + 专栏详情 + 会员卡，含付费内容提示', 'knowledge', 'knowledge_pay', 1, 1, 'skeleton', NULL, '课程,专栏,付费,知识', '[{"key":"home","name":"首页","pageType":"home","dsl":{"schema_version":"1.0","page":{"id":"","name":"首页","type":"home","path":"/pages/index/index"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"search_bar","type":"search","props":{"placeholder":"搜索课程"}},{"id":"banner_swiper","type":"banner","props":{}},{"id":"category_nav","type":"category_nav","props":{}},{"id":"flash_sale","type":"flash_sale","props":{"title":"限时优惠"}},{"id":"product_list","type":"product_list","props":{"layout":"grid","columns":2,"page_size":6,"show_cover":true,"cover_ratio":"3:4"}}]},"nav":{}},{"key":"product_list","name":"课程列表","pageType":"custom","dsl":{"schema_version":"1.0","page":{"id":"","name":"课程列表","type":"custom","path":"/pages/product-list/product-list"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"category_nav","type":"category_nav","props":{}},{"id":"product_list","type":"product_list","props":{"layout":"list","page_size":10,"show_cover":true,"cover_ratio":"4:3","show_price":true}}]},"nav":{}}]', '[{"text":"首页","tabRoute":"/pages/index/index","icon":"home"},{"text":"课程","tabRoute":"/pages/product-list/product-list","icon":"course"},{"text":"我的","tabRoute":"/pages/mine/mine","icon":"mine"}]', '{"themeCode":"simple","authoritative":false}', '{"appName":"知识付费"}', '{"content":true,"member":true,"order":true,"shop":false,"favorite":true,"comment":true}', '{"guest":["login_prompt","paid_intro"],"user":["my_courses","my_orders"],"member":["member_discount","exclusive_course"]}', 1, 3, 0, 1, 0
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM mp_solution WHERE code = 'knowledge_pay' AND deleted = 0);

-- shop_mall：商品商城
INSERT INTO mp_solution
(code, name, description, scene, industry_code, status, is_system, cover_kind, colors, tags,
 page_plan, nav_plan, theme_plan, brand_plan, plugin_plan, identity_plan,
 current_version, sort_order, applied_count, tenant_id, deleted)
SELECT 'shop_mall', '商品商城', '商品交易为主：搜索 + 分类 + 购物车 + 订单，含促销模块', 'retail', 'retail', 1, 1, 'skeleton', NULL, '商城,交易,购物车,订单', '[{"key":"home","name":"首页","pageType":"home","dsl":{"schema_version":"1.0","page":{"id":"","name":"首页","type":"home","path":"/pages/index/index"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"search_bar","type":"search","props":{"placeholder":"搜索商品"}},{"id":"banner_swiper","type":"banner","props":{}},{"id":"category_nav","type":"category_nav","props":{"columns":5}},{"id":"flash_sale","type":"flash_sale","props":{"title":"限时秒杀"}},{"id":"coupon","type":"coupon","props":{"title":"领券中心"}},{"id":"product_list","type":"product_list","props":{"layout":"grid","columns":2,"page_size":6,"show_price":true,"show_cover":true,"cover_ratio":"1:1"}}]},"nav":{}},{"key":"category","name":"分类","pageType":"custom","dsl":{"schema_version":"1.0","page":{"id":"","name":"分类","type":"custom","path":"/pages/category/category"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"category_nav","type":"category_nav","props":{"layout":"left"}},{"id":"product_list","type":"product_list","props":{"layout":"waterfall","columns":2,"page_size":10,"show_price":true}}]},"nav":{}}]', '[{"text":"首页","tabRoute":"/pages/index/index","icon":"home"},{"text":"分类","tabRoute":"/pages/category/category","icon":"category"},{"text":"购物车","tabRoute":"/pages/cart/cart","icon":"cart"},{"text":"我的","tabRoute":"/pages/mine/mine","icon":"mine"}]', '{"themeCode":"business","authoritative":false}', '{"appName":"商品商城"}', '{"shop":true,"order":true,"member":true,"coupon":true,"favorite":true,"content":false}', '{"guest":["login_prompt"],"user":["cart","my_orders","my_address"],"member":["member_price","member_discount"]}', 1, 4, 0, 1, 0
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM mp_solution WHERE code = 'shop_mall' AND deleted = 0);

-- event_booking：活动预约
INSERT INTO mp_solution
(code, name, description, scene, industry_code, status, is_system, cover_kind, colors, tags,
 page_plan, nav_plan, theme_plan, brand_plan, plugin_plan, identity_plan,
 current_version, sort_order, applied_count, tenant_id, deleted)
SELECT 'event_booking', '活动预约', '到店服务与活动报名：门店信息 + 预约表单 + 优惠券，适合本地生活', 'local', 'local_life', 1, 1, 'skeleton', NULL, '到店,预约,活动,本地生活', '[{"key":"home","name":"首页","pageType":"home","dsl":{"schema_version":"1.0","page":{"id":"","name":"首页","type":"home","path":"/pages/index/index"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"banner_swiper","type":"banner","props":{}},{"id":"category_nav","type":"category_nav","props":{}},{"id":"appointment_service","type":"appointment_service","props":{"title":"在线预约"}},{"id":"activity_list","type":"activity_list","props":{"page_size":4,"show_status":true}},{"id":"coupon","type":"coupon","props":{"title":"到店优惠"}}]},"nav":{}},{"key":"discover","name":"活动列表","pageType":"custom","dsl":{"schema_version":"1.0","page":{"id":"","name":"活动列表","type":"custom","path":"/pages/discover/discover"},"global_config":{"pull_refresh":true,"reach_bottom_load":true},"components":[{"id":"feed_tabs","type":"feed_tabs","props":{}},{"id":"activity_list","type":"activity_list","props":{"page_size":10,"show_status":true}}]},"nav":{}}]', '[{"text":"首页","tabRoute":"/pages/index/index","icon":"home"},{"text":"活动","tabRoute":"/pages/discover/discover","icon":"activity"},{"text":"我的","tabRoute":"/pages/mine/mine","icon":"mine"}]', '{"themeCode":"warm","authoritative":false}', '{"appName":"活动预约"}', '{"appointment":true,"coupon":true,"content":true,"order":false,"shop":false,"member":false}', '{"guest":["login_prompt"],"user":["my_appointments"],"member":["member_service"]}', 1, 5, 0, 1, 0
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM mp_solution WHERE code = 'event_booking' AND deleted = 0);

