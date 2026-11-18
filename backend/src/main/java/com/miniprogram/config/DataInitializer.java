package com.miniprogram.config;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.miniprogram.entity.AdminUser;
import com.miniprogram.entity.PageTemplate;
import com.miniprogram.entity.Permission;
import com.miniprogram.entity.Role;
import com.miniprogram.entity.RolePermission;
import com.miniprogram.mapper.AdminUserMapper;
import com.miniprogram.mapper.PageTemplateMapper;
import com.miniprogram.mapper.PermissionMapper;
import com.miniprogram.mapper.RoleMapper;
import com.miniprogram.mapper.RolePermissionMapper;
import com.miniprogram.service.ProductService;
import com.miniprogram.service.WxPushTargetService;
import com.miniprogram.service.mini.MiniSiteService;
import com.miniprogram.service.miniapp.WarmStoreTemplateSeeder;
import com.miniprogram.tenant.TenantContext;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 数据初始化器
 * 应用启动时检查并创建默认超级管理员账号；补齐 super_admin 全部权限点
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class DataInitializer implements CommandLineRunner {

    private final AdminUserMapper adminUserMapper;
    private final RoleMapper roleMapper;
    private final PageTemplateMapper pageTemplateMapper;
    private final PasswordEncoder passwordEncoder;
    private final PermissionMapper permissionMapper;
    private final RolePermissionMapper rolePermissionMapper;
    private final ProductService productService;
    private final WarmStoreTemplateSeeder warmStoreTemplateSeeder;
    private final WxPushTargetService wxPushTargetService;
    private final MiniSiteService miniSiteService;

    @Override
    public void run(String... args) {
        initDefaultAdmin();
        ensureContentAuditPermission();
        ensureSuperAdminPermissions();
        initDefaultTemplates();
        ensurePay1SmokeProduct();
        ensureWarmStoreTemplate();
        ensureWxPushTarget();
        migrateMiniLegacyPages();
    }

    /**
     * 幂等补齐 content:audit 权限点并绑定给 content_ops（super_admin 由 ensureSuperAdminPermissions 统一兜底）
     */
    private void ensureContentAuditPermission() {
        try {
            Permission auditPerm = permissionMapper.selectOne(new LambdaQueryWrapper<Permission>()
                    .eq(Permission::getCode, "content:audit")
                    .last("LIMIT 1"));
            if (auditPerm == null) {
                Permission contentModule = permissionMapper.selectOne(new LambdaQueryWrapper<Permission>()
                        .eq(Permission::getCode, "content")
                        .last("LIMIT 1"));
                auditPerm = new Permission();
                auditPerm.setCode("content:audit");
                auditPerm.setName("内容合规审计");
                auditPerm.setModule("content");
                auditPerm.setType(2);
                auditPerm.setParentId(contentModule != null && contentModule.getId() != null ? contentModule.getId() : 0L);
                auditPerm.setSortOrder(8);
                permissionMapper.insert(auditPerm);
                log.info("已自动补齐权限点 content:audit (id={})", auditPerm.getId());
            }
            if (auditPerm.getId() != null) {
                Role contentOps = roleMapper.selectOne(new LambdaQueryWrapper<Role>()
                        .eq(Role::getCode, "content_ops")
                        .last("LIMIT 1"));
                if (contentOps != null && contentOps.getId() != null) {
                    Long boundCount = rolePermissionMapper.selectCount(new LambdaQueryWrapper<RolePermission>()
                            .eq(RolePermission::getRoleId, contentOps.getId())
                            .eq(RolePermission::getPermissionId, auditPerm.getId()));
                    if (boundCount == null || boundCount == 0L) {
                        RolePermission rp = new RolePermission();
                        rp.setRoleId(contentOps.getId());
                        rp.setPermissionId(auditPerm.getId());
                        rolePermissionMapper.insert(rp);
                    }
                }
            }
        } catch (Exception e) {
            log.warn("启动补齐 content:audit 权限点跳过: {}", e.getMessage());
        }
    }

    private void migrateMiniLegacyPages() {
        try {
            TenantContext.setTenantId(TenantContext.DEFAULT_TENANT_ID);
            int n = miniSiteService.migrateLegacyPages();
            if (n > 0) {
                log.info("启动迁移小程序遗留页面归档 {} 条", n);
            }
        } catch (Exception e) {
            log.warn("启动迁移小程序页面归档跳过: {}", e.getMessage());
        } finally {
            TenantContext.clear();
        }
    }

    private void ensureWarmStoreTemplate() {
        try {
            TenantContext.setTenantId(TenantContext.DEFAULT_TENANT_ID);
            warmStoreTemplateSeeder.ensureSystemStoreTemplates();
        } catch (Exception e) {
            log.warn("启动补齐暖阁整店模板失败（可忽略，列表接口会再试）: {}", e.getMessage());
        } finally {
            TenantContext.clear();
        }
    }

    private void ensureWxPushTarget() {
        try {
            TenantContext.setTenantId(TenantContext.DEFAULT_TENANT_ID);
            wxPushTargetService.ensureDefaultFromSystemConfig();
        } catch (Exception e) {
            log.warn("启动补齐微信推送目标失败: {}", e.getMessage());
        } finally {
            TenantContext.clear();
        }
    }

    /** 启动时补齐暖阁 ¥1 支付验通路商品（V60 未落库时也能冒烟） */
    private void ensurePay1SmokeProduct() {
        try {
            TenantContext.setTenantId(TenantContext.DEFAULT_TENANT_ID);
            productService.ensurePay1SmokeProduct();
        } catch (Exception e) {
            log.warn("补齐 ¥1 支付验通路商品失败（可稍后调 GET /api/v1/mp/products/smoke/pay1）: {}", e.getMessage());
        } finally {
            TenantContext.clear();
        }
    }

    /**
     * 启动时把所有权限点补齐给 super_admin，避免新迁移漏绑导致 403
     */
    private void ensureSuperAdminPermissions() {
        Role superAdminRole = roleMapper.selectOne(new LambdaQueryWrapper<Role>()
                .eq(Role::getCode, "super_admin").last("LIMIT 1"));
        if (superAdminRole == null) {
            log.warn("未找到 super_admin 角色，跳过权限自愈");
            return;
        }
        List<Permission> all = permissionMapper.selectList(null);
        if (all == null || all.isEmpty()) return;

        Set<Long> bound = rolePermissionMapper.selectList(new LambdaQueryWrapper<RolePermission>()
                        .eq(RolePermission::getRoleId, superAdminRole.getId()))
                .stream().map(RolePermission::getPermissionId).collect(Collectors.toCollection(HashSet::new));

        int added = 0;
        for (Permission p : all) {
            if (p.getId() == null || bound.contains(p.getId())) continue;
            RolePermission rp = new RolePermission();
            rp.setRoleId(superAdminRole.getId());
            rp.setPermissionId(p.getId());
            rolePermissionMapper.insert(rp);
            added++;
        }
        if (added > 0) {
            log.info("已为 super_admin 补齐 {} 个权限点", added);
        }
    }

    /**
     * 初始化默认超级管理员
     */
    private void initDefaultAdmin() {
        LambdaQueryWrapper<AdminUser> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(AdminUser::getUsername, "admin");
        AdminUser existing = adminUserMapper.selectOne(wrapper);

        if (existing == null) {
            LambdaQueryWrapper<Role> roleWrapper = new LambdaQueryWrapper<>();
            roleWrapper.eq(Role::getCode, "super_admin");
            Role superAdminRole = roleMapper.selectOne(roleWrapper);

            String initialPassword = System.getenv("ADMIN_INITIAL_PASSWORD");
            boolean generated = false;
            if (initialPassword == null || initialPassword.isBlank()) {
                initialPassword = java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 16);
                generated = true;
            }

            AdminUser admin = new AdminUser();
            admin.setUsername("admin");
            admin.setPasswordHash(passwordEncoder.encode(initialPassword));
            admin.setRealName("超级管理员");
            admin.setRoleId(superAdminRole != null ? superAdminRole.getId() : 1L);
            admin.setStatus(1);

            adminUserMapper.insert(admin);
            if (generated) {
                log.warn("已初始化超级管理员 admin，初始密码（仅打印一次）: {}", initialPassword);
            } else {
                log.info("已初始化超级管理员 admin（密码来自 ADMIN_INITIAL_PASSWORD）");
            }
        } else {
            log.info("超级管理员账号已存在，跳过初始化");
        }
    }

    /**
     * 初始化默认页面模板（按名称检查，支持增量添加）
     */
    private void initDefaultTemplates() {
        safeInsert(buildIndustryTemplate(
                "暖阁内容首页模板", "home", 5, "content_ip", "publish",
                "暖阁,内容,专栏,星球,首页", "#C2410C,#EA580C",
                "对齐系统自带暖阁首页：品牌顶栏、搜索、快捷入口、精选文章、专栏课、内容流。套用后绑定到底栏首页槽即可替换原生版式。",
                """
                {"schema_version":"1.0","page":{"id":"tpl_nuange_home","name":"暖阁内容首页","type":"home","path":"pages/index/index","background_color":"#FDF6EC","share_title":"暖阁 · 慢一点，也很好"},"components":[{"id":"bh1","type":"brand_header","props":{"logo_text":"暖阁","title":"暖阁 · 慢一点，也很好","subtitle":"内容、专栏与星球","style_type":"plain","background_color":"#FDF6EC","title_color":"#9A3412","subtitle_color":"#C2410C"}},{"id":"s1","type":"search","props":{"placeholder":"搜索文章、笔记、专栏","scope":"all"}},{"id":"n1","type":"nav","props":{"columns":5,"style_type":"icon_text","items":[{"icon":"📚","title":"长文","link_type":"page","link_url":"/pages/content-list/content-list"},{"icon":"🎧","title":"专栏课","link_type":"page","link_url":"/pages/shop/shop"},{"icon":"🪐","title":"星球","link_type":"page","link_url":"/pages/planet/planet"},{"icon":"🛍","title":"商城","link_type":"page","link_url":"/pages/shop/shop"},{"icon":"🗂","title":"资料库","link_type":"page","link_url":"/pages/resources/resources"}]}},{"id":"st1","type":"section_title","props":{"title":"今日精选","subtitle":"深度内容"}},{"id":"al1","type":"article_list","props":{"limit":1,"columns":1,"layout":"list","data_source":{"type":"content","params":{"status":"published"},"query":{"status":"published"}}}},{"id":"st2","type":"section_title","props":{"title":"精品专栏","subtitle":"连载课"}},{"id":"pl1","type":"product_list","props":{"layout":"list","columns":1,"limit":4,"source_mode":"auto","data_source":{"type":"product","params":{"status":"on_sale","product_type":"column"},"query":{"status":"on_sale","product_type":"column"}}}},{"id":"bi1","type":"brand_intro","props":{"title":"我的星球","subtitle":"共读与连载陪伴","desc":"点底栏「星球」进入；也可在装修里把这块换成入群组件。"}},{"id":"af1","type":"article_feed","props":{"layout":"list","page_size":10,"show_cover":true,"show_date":true,"data_source":{"type":"content","params":{"status":"published"},"query":{"status":"published"}}}},{"id":"nf1","type":"note_feed","props":{"page_size":8,"show_category_tabs":false,"data_source":{"type":"content","params":{"status":"published","contentType":"note"},"query":{"status":"published","contentType":"note"}}}}],"global_config":{"pull_refresh":true,"reach_bottom_load":true}}
                """));

        safeInsert(buildIndustryTemplate(
                "暖阁星球页模板", "planet", 6, "content_ip", "retention",
                "暖阁,星球,动态,会员", "#C2410C,#EA580C",
                "对齐系统自带暖阁星球页：顶栏、数据看板、会员入口、加群、话题洞察、动态时间线、提问悬浮钮。套用后绑定到底栏星球槽即可替换原生版式。",
                """
                {"schema_version":"1.0","page":{"id":"tpl_nuange_planet","name":"暖阁星球","type":"custom","path":"pages/planet/planet","background_color":"#FDF6EC","share_title":"暖阁星球"},"components":[{"id":"ph1","type":"planet_hero","props":{"source_mode":"auto","logo_emoji":"🪐","title":"暖阁星球","subtitle":"内容创作者的自留地 · 由 墨白 主理","join_text":"加入","join_link":"/pages/member-center/member-center","expire_text":"会员有效期至 2027-03-18 · 剩余 185 天 · 续费享 8 折","join_row_text":"👥 加入球友微信群，第一时间收到更新通知","join_row_go":"去加入 ›","kpis":[{"value":"3,241","label":"球友"},{"value":"1.2万","label":"沉淀内容"},{"value":"27","label":"今日新增"},{"value":"98%","label":"问必答"}]}},{"id":"pt1","type":"planet_topics","props":{"source_mode":"auto","icon":"📈","title":"本周星球话题预测","badge":"AI 推演","note":"基于近 30 天星球发帖、提问与互动数据推演。预计下周「AI 写作工具」将持续升温，建议提前储备相关选题。","items":[{"name":"AI 写作工具","width":88,"pct":"↑ 62%"},{"name":"小红书新规","width":71,"pct":"↑ 34%"},{"name":"付费社群定价","width":54,"pct":"↑ 12%"},{"name":"公众号流量主","width":31,"pct":"↓ 8%","down":true}]}},{"id":"pf1","type":"planet_feed","props":{"source_mode":"auto","page_size":20,"resources_url":"/pages/resources/resources"}},{"id":"fb1","type":"float_button","props":{"title":"提问 / 打卡","icon_emoji":"🙋","color":"#EA580C","action_type":"link","link_url":"/pages/moment-detail/moment-detail","position":"right_bottom","offset_x":16,"offset_y":120,"size":56,"show_text":true}}],"global_config":{"pull_refresh":true,"reach_bottom_load":true}}
                """));

        safeInsert(buildTemplate(
                "电商增长首页模板", "home", 10,
                """
                {"schema_version":"1.0","page":{"id":"tpl_home_growth","name":"首页","type":"home","path":"pages/index/index","background_color":"#f6f8fb"},"components":[{"id":"s1","type":"search","props":{"placeholder":"搜索商品 / 文章 / 活动","scope":"all"}},{"id":"n1","type":"notice_bar","props":{"title":"公告","items":["新品上架","会员领券","活动报名"]}},{"id":"p1","type":"product_list","props":{"title":"推荐商品","columns":2,"limit":6}},{"id":"a1","type":"article_list","props":{"title":"精选内容","limit":3,"columns":1}},{"id":"ai1","type":"ai_entry","props":{"title":"AI导购助手","description":"可推荐商品、文章、活动"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildTemplate(
                "活动裂变专题模板", "activity", 20,
                """
                {"schema_version":"1.0","page":{"id":"tpl_campaign","name":"活动专题","type":"activity","path":"pages/activity/topic","background_color":"#f6f8fb"},"components":[{"id":"b1","type":"banner","props":{"images":[{"title":"年度品牌开放日","link_url":"/pages/activity-list/activity-list"}]}},{"id":"c1","type":"countdown","props":{"title":"距离活动开始"}},{"id":"al1","type":"activity_list","props":{"title":"进行中活动","limit":4}},{"id":"as1","type":"appointment_service","props":{"title":"预约服务","button_text":"立即预约"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildTemplate(
                "品牌馆展示模板", "member", 30,
                """
                {"schema_version":"1.0","page":{"id":"tpl_brand_hall","name":"品牌馆","type":"custom","path":"pages/brand/index","background_color":"#f6f8fb"},"components":[{"id":"bi1","type":"brand_intro","props":{"title":"RCEP国家馆全球优品库运营中心","subtitle":"湘品甄选-药食同源产业联合体"}},{"id":"ce1","type":"certificate","props":{"title":"资质证书","items":[{"name":"有机认证证书"},{"name":"检测报告"}]}},{"id":"it1","type":"image_text","props":{"title":"产业介绍","layout":"left-image","content":"展示品牌故事与核心卖点"}},{"id":"ct1","type":"contact_info","props":{"title":"联系我们","phone":"400-888-0000"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "服装鞋包首页模板", "home", 40, "clothing", "sales",
                "服装,鞋包,穿搭,时尚", "#e11d48,#ec4899",
                "适用于服装鞋包行业的首页模板，包含商品展示、限时秒杀、优惠券和会员体系",
                """
                {"schema_version":"1.0","page":{"id":"tpl_clothing_home","name":"服装鞋包首页","type":"home","path":"pages/index/index","background_color":"#fdf2f8"},"components":[{"id":"b1","type":"banner","props":{"images":[{"title":"春夏新品首发","link_url":"/pages/product-list/product-list"}]}},{"id":"cn1","type":"category_nav","props":{"title":"分类导航","columns":4,"categories":[{"name":"女装","icon":"dress"},{"name":"男装","icon":"shirt"},{"name":"鞋靴","icon":"shoe"},{"name":"箱包","icon":"bag"}]}},{"id":"pl1","type":"product_list","props":{"title":"热销爆款","columns":2,"limit":6}},{"id":"fs1","type":"flash_sale","props":{"title":"限时秒杀","limit":4}},{"id":"cp1","type":"coupon","props":{"title":"领券中心","coupons":[{"name":"满199减20","threshold":19900},{"name":"满399减50","threshold":39900}]}},{"id":"mc1","type":"member_card","props":{"title":"会员专享","benefits":["会员折扣","积分翻倍","包邮权益"]}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "食品饮料首页模板", "home", 50, "food", "sales",
                "食品,饮料,零食,生鲜", "#f97316,#fbbf24",
                "适用于食品饮料行业的首页模板，包含搜索、商品展示、品牌介绍和AI导购",
                """
                {"schema_version":"1.0","page":{"id":"tpl_food_home","name":"食品饮料首页","type":"home","path":"pages/index/index","background_color":"#fff7ed"},"components":[{"id":"s1","type":"search","props":{"placeholder":"搜索美食 / 零食 / 饮料","scope":"all"}},{"id":"n1","type":"notice_bar","props":{"title":"公告","items":["新品上市","限时特惠","会员福利"]}},{"id":"b1","type":"banner","props":{"images":[{"title":"舌尖上的美味","link_url":"/pages/product-list/product-list"}]}},{"id":"cn1","type":"category_nav","props":{"title":"分类导航","columns":4,"categories":[{"name":"零食","icon":"snack"},{"name":"饮料","icon":"drink"},{"name":"生鲜","icon":"fresh"},{"name":"特产","icon":"special"}]}},{"id":"pl1","type":"product_list","props":{"title":"人气推荐","columns":2,"limit":6}},{"id":"bi1","type":"brand_intro","props":{"title":"品牌故事","subtitle":"匠心品质 源自天然"}},{"id":"cp1","type":"coupon","props":{"title":"领券中心","coupons":[{"name":"满99减15","threshold":9900},{"name":"满199减35","threshold":19900}]}},{"id":"ai1","type":"ai_entry","props":{"title":"AI美食推荐","description":"根据口味偏好推荐商品"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "数码家电首页模板", "home", 60, "digital", "sales",
                "数码,家电,手机,电脑", "#2563eb,#06b6d4",
                "适用于数码家电行业的首页模板，包含商品展示、视频介绍和AI智能推荐",
                """
                {"schema_version":"1.0","page":{"id":"tpl_digital_home","name":"数码家电首页","type":"home","path":"pages/index/index","background_color":"#eff6ff"},"components":[{"id":"b1","type":"banner","props":{"images":[{"title":"新品首发","link_url":"/pages/product-list/product-list"}]}},{"id":"cn1","type":"category_nav","props":{"title":"分类导航","columns":4,"categories":[{"name":"手机","icon":"phone"},{"name":"电脑","icon":"laptop"},{"name":"家电","icon":"appliance"},{"name":"配件","icon":"accessory"}]}},{"id":"fs1","type":"flash_sale","props":{"title":"限时秒杀","limit":4}},{"id":"pl1","type":"product_list","props":{"title":"爆款推荐","columns":2,"limit":6}},{"id":"vd1","type":"video","props":{"title":"产品测评","url":"","poster":""}},{"id":"cp1","type":"coupon","props":{"title":"领券中心","coupons":[{"name":"满500减50","threshold":50000},{"name":"满1000减120","threshold":100000}]}},{"id":"mc1","type":"member_card","props":{"title":"会员专享","benefits":["延保服务","以旧换新","上门维修"]}},{"id":"ai1","type":"ai_entry","props":{"title":"AI智能推荐","description":"根据使用场景推荐产品"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "家居日用首页模板", "home", 70, "home", "sales",
                "家居,日用,收纳,生活", "#78716c,#a8a29e",
                "适用于家居日用行业的首页模板，包含商品展示、品牌介绍和预约服务",
                """
                {"schema_version":"1.0","page":{"id":"tpl_home_living","name":"家居日用首页","type":"home","path":"pages/index/index","background_color":"#fafaf9"},"components":[{"id":"b1","type":"banner","props":{"images":[{"title":"理想生活季","link_url":"/pages/product-list/product-list"}]}},{"id":"cn1","type":"category_nav","props":{"title":"分类导航","columns":4,"categories":[{"name":"收纳","icon":"storage"},{"name":"厨具","icon":"kitchen"},{"name":"家纺","icon":"textile"},{"name":"装饰","icon":"decor"}]}},{"id":"pl1","type":"product_list","props":{"title":"精选好物","columns":2,"limit":6}},{"id":"bi1","type":"brand_intro","props":{"title":"品牌理念","subtitle":"让家更美好"}},{"id":"im1","type":"image","props":{"title":"场景搭配","url":"","link_url":""}},{"id":"cp1","type":"coupon","props":{"title":"领券中心","coupons":[{"name":"满200减30","threshold":20000},{"name":"满500减80","threshold":50000}]}},{"id":"as1","type":"appointment_service","props":{"title":"预约服务","button_text":"立即预约"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "美妆护肤首页模板", "home", 80, "beauty", "sales",
                "美妆,护肤,彩妆,美容", "#d946ef,#f472b6",
                "适用于美妆护肤行业的首页模板，包含品牌展示、限时秒杀、会员体系和AI推荐",
                """
                {"schema_version":"1.0","page":{"id":"tpl_beauty_home","name":"美妆护肤首页","type":"home","path":"pages/index/index","background_color":"#fdf4ff"},"components":[{"id":"b1","type":"banner","props":{"images":[{"title":"美肌焕新季","link_url":"/pages/product-list/product-list"}]}},{"id":"bi1","type":"brand_intro","props":{"title":"品牌故事","subtitle":"探索自然之美"}},{"id":"pl1","type":"product_list","props":{"title":"明星单品","columns":2,"limit":6}},{"id":"fs1","type":"flash_sale","props":{"title":"限时秒杀","limit":4}},{"id":"mc1","type":"member_card","props":{"title":"会员专享","benefits":["会员专属价","积分兑换","生日礼遇"]}},{"id":"it1","type":"image_text","props":{"title":"护肤指南","layout":"left-image","content":"科学护肤步骤与产品搭配建议"}},{"id":"cp1","type":"coupon","props":{"title":"领券中心","coupons":[{"name":"满199减30","threshold":19900},{"name":"满399减70","threshold":39900}]}},{"id":"ai1","type":"ai_entry","props":{"title":"AI肤质测试","description":"智能分析肤质推荐产品"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "教育培训首页模板", "home", 90, "education", "service",
                "教育,培训,课程,学习", "#0d9488,#14b8a6",
                "适用于教育培训行业的首页模板，包含课程导航、视频介绍、预约和表单入口",
                """
                {"schema_version":"1.0","page":{"id":"tpl_education_home","name":"教育培训首页","type":"home","path":"pages/index/index","background_color":"#f0fdfa"},"components":[{"id":"b1","type":"banner","props":{"images":[{"title":"开学季特惠","link_url":"/pages/course-list/course-list"}]}},{"id":"cn1","type":"category_nav","props":{"title":"课程导航","columns":4,"categories":[{"name":"学科辅导","icon":"tutor"},{"name":"兴趣培养","icon":"interest"},{"name":"职业技能","icon":"career"},{"name":"语言培训","icon":"language"}]}},{"id":"it1","type":"image_text","props":{"title":"教学理念","layout":"left-image","content":"因材施教 激发潜能"}},{"id":"vd1","type":"video","props":{"title":"课堂实录","url":"","poster":""}},{"id":"as1","type":"appointment_service","props":{"title":"预约试听","button_text":"立即预约"}},{"id":"fm1","type":"form_entry","props":{"title":"课程咨询","form_title":"填写信息获取课程方案"}},{"id":"ct1","type":"contact_info","props":{"title":"联系我们","phone":"400-888-6666"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "运动户外首页模板", "home", 100, "sports", "sales",
                "运动,户外,健身,装备", "#16a34a,#84cc16",
                "适用于运动户外行业的首页模板，包含商品展示、限时秒杀、活动和视频",
                """
                {"schema_version":"1.0","page":{"id":"tpl_sports_home","name":"运动户外首页","type":"home","path":"pages/index/index","background_color":"#f0fdf4"},"components":[{"id":"b1","type":"banner","props":{"images":[{"title":"热力开练","link_url":"/pages/product-list/product-list"}]}},{"id":"bi1","type":"brand_intro","props":{"title":"品牌精神","subtitle":"突破极限 超越自我"}},{"id":"pl1","type":"product_list","props":{"title":"人气装备","columns":2,"limit":6}},{"id":"fs1","type":"flash_sale","props":{"title":"限时秒杀","limit":4}},{"id":"al1","type":"activity_list","props":{"title":"精彩活动","limit":4}},{"id":"vd1","type":"video","props":{"title":"运动课堂","url":"","poster":""}},{"id":"cp1","type":"coupon","props":{"title":"领券中心","coupons":[{"name":"满299减50","threshold":29900},{"name":"满599减100","threshold":59900}]}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "婚庆服务首页模板", "home", 110, "wedding", "service",
                "婚庆,婚礼,婚纱,婚宴", "#f43f5e,#fbbf24",
                "适用于婚庆服务行业的首页模板，包含品牌展示、视频、预约服务和资质证书",
                """
                {"schema_version":"1.0","page":{"id":"tpl_wedding_home","name":"婚庆服务首页","type":"home","path":"pages/index/index","background_color":"#fff1f2"},"components":[{"id":"b1","type":"banner","props":{"images":[{"title":"梦幻婚礼","link_url":"/pages/case-list/case-list"}]}},{"id":"bi1","type":"brand_intro","props":{"title":"品牌故事","subtitle":"见证每一份幸福"}},{"id":"it1","type":"image_text","props":{"title":"婚礼案例","layout":"left-image","content":"真实婚礼案例展示"}},{"id":"vd1","type":"video","props":{"title":"婚礼MV","url":"","poster":""}},{"id":"as1","type":"appointment_service","props":{"title":"预约咨询","button_text":"立即预约"}},{"id":"fm1","type":"form_entry","props":{"title":"婚礼策划","form_title":"填写需求获取定制方案"}},{"id":"ct1","type":"contact_info","props":{"title":"联系我们","phone":"400-520-1314"}},{"id":"ce1","type":"certificate","props":{"title":"资质证书","items":[{"name":"婚庆服务许可证"},{"name":"行业荣誉证书"}]}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "商城成交首页模板", "home", 120, "retail", "sales",
                "商城,成交,秒杀,优惠券", "#1d4ed8,#06b6d4",
                "面向成交转化的商城首页：搜索、轮播、分类导航、秒杀、优惠券、商品列表与会员卡。",
                """
                {"schema_version":"1.0","page":{"id":"tpl_retail_sales_home","name":"商城成交首页","type":"home","path":"pages/index/index","background_color":"#f6f8fb"},"components":[{"id":"s1","type":"search","props":{"placeholder":"搜索商品 / 活动 / 优惠","scope":"all"}},{"id":"b1","type":"banner","props":{"images":[{"title":"爆款限时专场","link_url":"/pages/product-list/product-list"},{"title":"新客专享礼包","link_url":"/pages/activity-list/activity-list"}]}},{"id":"cn1","type":"category_nav","props":{"title":"分类导航","columns":4,"categories":[{"name":"热卖","icon":"hot"},{"name":"新品","icon":"new"},{"name":"礼盒","icon":"gift"},{"name":"会员","icon":"vip"}]}},{"id":"fs1","type":"flash_sale","props":{"title":"限时秒杀","limit":4}},{"id":"cp1","type":"coupon","props":{"title":"领券中心","coupons":[{"name":"满99减10","threshold":9900},{"name":"满199减30","threshold":19900}]}},{"id":"pl1","type":"product_list","props":{"title":"人气商品","columns":2,"limit":8}},{"id":"mc1","type":"member_card","props":{"title":"会员专享","benefits":["会员价","积分翻倍","包邮权益"]}}],"global_config":{"pull_refresh":true,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "内容发现流模板", "discover", 121, "content_ip", "publish",
                "内容,发现,资讯,笔记", "#C2410C,#EA580C",
                "内容发现页：品牌顶栏、分区标题、文章流、笔记流与热门资讯，适合内容发布场景。",
                """
                {"schema_version":"1.0","page":{"id":"tpl_content_discover","name":"内容发现流","type":"discover","path":"pages/discover/discover","background_color":"#FFF8F1"},"components":[{"id":"bh1","type":"brand_header","props":{"logo_text":"发现","title":"内容发现","subtitle":"精选文章与热门资讯","style_type":"plain"}},{"id":"st1","type":"section_title","props":{"title":"精选文章","subtitle":"深度阅读"}},{"id":"af1","type":"article_feed","props":{"layout":"list","page_size":10,"show_cover":true,"show_date":true}},{"id":"st2","type":"section_title","props":{"title":"灵感笔记","subtitle":"轻内容"}},{"id":"nf1","type":"note_feed","props":{"page_size":8,"show_category_tabs":false}},{"id":"st3","type":"section_title","props":{"title":"今日热门","subtitle":"资讯速览"}},{"id":"hn1","type":"hot_news","props":{"title":"今日热门资讯","limit":6}}],"global_config":{"pull_refresh":true,"reach_bottom_load":true}}
                """));

        safeInsert(buildIndustryTemplate(
                "会员权益页模板", "member", 122, "content_ip", "retention",
                "会员,权益,优惠券,留存", "#0f172a,#1d4ed8",
                "会员权益落地页：会员卡、优惠券、卖点卡片与品牌介绍，适合留存运营。",
                """
                {"schema_version":"1.0","page":{"id":"tpl_member_benefits","name":"会员权益页","type":"member","path":"pages/member-center/member-center","background_color":"#f8fafc"},"components":[{"id":"mc1","type":"member_card","props":{"title":"会员中心","benefits":["专属折扣","积分加速","优先客服"]}},{"id":"cp1","type":"coupon","props":{"title":"会员专属券","coupons":[{"name":"会员满减券","threshold":9900},{"name":"生日礼券","threshold":0}]}},{"id":"fc1","type":"feature_cards","props":{"title":"会员特权","cards":[{"title":"专属价","desc":"全场会员折扣"},{"title":"积分翻倍","desc":"消费加速累积"},{"title":"优先服务","desc":"专属客服通道"}]}},{"id":"bi1","type":"brand_intro","props":{"title":"关于会员计划","subtitle":"持续成长的权益体系","desc":"加入会员即可解锁优惠券、积分与专属内容权益。"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "知识资料库落地页模板", "custom", 123, "education", "service",
                "知识,资料库,教育,表单", "#0d9488,#14b8a6",
                "知识资料库落地页：品牌顶栏、分区标题、文章列表、表单入口与联系方式。",
                """
                {"schema_version":"1.0","page":{"id":"tpl_knowledge_resources","name":"知识资料库","type":"custom","path":"pages/resources/resources","background_color":"#f0fdfa"},"components":[{"id":"bh1","type":"brand_header","props":{"logo_text":"资料库","title":"知识资料库","subtitle":"课程讲义与学习资料","style_type":"plain"}},{"id":"st1","type":"section_title","props":{"title":"精选资料","subtitle":"按主题浏览"}},{"id":"al1","type":"article_list","props":{"title":"资料列表","limit":8,"columns":1,"layout":"list"}},{"id":"fm1","type":"form_entry","props":{"title":"领取完整资料","form_title":"填写信息获取资料包","button_text":"立即领取"}},{"id":"ct1","type":"contact_info","props":{"title":"联系顾问","phone":"400-888-6666","service_time":"工作日 09:00-18:00"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        safeInsert(buildIndustryTemplate(
                "轻量开店首页模板", "home", 124, "general", "sales",
                "轻量,开店,三栏,简洁", "#334155,#64748b",
                "组件精简的开店首页：轮播、商品列表、公告与 AI 入口，适合三栏轻量店。",
                """
                {"schema_version":"1.0","page":{"id":"tpl_lite_home","name":"轻量开店首页","type":"home","path":"pages/index/index","background_color":"#ffffff"},"components":[{"id":"b1","type":"banner","props":{"images":[{"title":"欢迎光临","link_url":"/pages/product-list/product-list"}]}},{"id":"pl1","type":"product_list","props":{"title":"在售商品","columns":2,"limit":6}},{"id":"n1","type":"notice_bar","props":{"title":"公告","items":["新店开业","满额包邮","欢迎咨询"]}},{"id":"ai1","type":"ai_entry","props":{"title":"AI导购","description":"快速推荐商品与活动"}}],"global_config":{"pull_refresh":false,"reach_bottom_load":false}}
                """));

        log.info("初始化页面模板完成");
    }

    private void safeInsert(PageTemplate template) {
        if (template != null) {
            pageTemplateMapper.insert(template);
        }
    }

    private PageTemplate buildTemplate(String name, String category, int sortOrder, String dslJson) {
        return buildTemplate(name, category, sortOrder, dslJson, null, null, null, null, null);
    }

    private PageTemplate buildTemplate(String name, String category, int sortOrder, String dslJson,
                                       String industryCode, String scene, String tags, String colors, String description) {
        LambdaQueryWrapper<PageTemplate> checkWrapper = new LambdaQueryWrapper<>();
        checkWrapper.eq(PageTemplate::getName, name);
        PageTemplate existing = pageTemplateMapper.selectOne(checkWrapper);
        if (existing != null) {
            log.info("模板已存在，跳过：{}", name);
            return null;
        }

        PageTemplate template = new PageTemplate();
        template.setName(name);
        template.setCategory(category);
        template.setSortOrder(sortOrder);
        template.setDslContent(dslJson);
        template.setIndustryCode(industryCode);
        template.setScene(scene);
        template.setTags(tags);
        template.setColors(colors);
        template.setDescription(description);
        return template;
    }

    private PageTemplate buildIndustryTemplate(String name, String category, int sortOrder,
                                               String industryCode, String scene, String tags, String colors,
                                               String description, String dslJson) {
        return buildTemplate(name, category, sortOrder, dslJson, industryCode, scene, tags, colors, description);
    }
}
