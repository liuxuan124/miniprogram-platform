package com.miniprogram.config;

import com.miniprogram.security.JwtAuthenticationFilter;
import com.miniprogram.security.MpContentPreviewFilter;
import com.miniprogram.security.SecurityErrorWriter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

/**
 * Spring Security 配置
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final MpContentPreviewFilter mpContentPreviewFilter;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthenticationFilter,
                          MpContentPreviewFilter mpContentPreviewFilter) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.mpContentPreviewFilter = mpContentPreviewFilter;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                // 禁用 CSRF（使用 JWT 无状态认证）
                .csrf(AbstractHttpConfigurer::disable)
                // 禁用 Session
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                // 请求授权配置
                .authorizeHttpRequests(auth -> auth
                        // ========== 公开接口（无需认证） ==========
                        // 活动仅 GET 列表/单 id 详情匿名；勿用 /**，否则 signup / my-signup 也会放行
                        .requestMatchers(HttpMethod.GET, "/api/v1/mp/activities", "/api/v1/mp/activities/*").permitAll()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/mp/contents",
                                "/api/v1/mp/contents/**",
                                "/api/v1/mp/products",
                                "/api/v1/mp/products/**", // 含 GET .../smoke/pay1（¥1 验通路补种）
                                "/api/v1/mp/product-categories",
                                "/api/v1/mp/coupons",
                                "/api/v1/mp/pages",
                                "/api/v1/mp/pages/**",
                                "/api/v1/mp/preview-drafts/**",
                                "/api/v1/mp/preview-tokens/exchange",
                                "/api/v1/mp/content-categories",
                                "/api/v1/mp/content-categories/**",
                                "/api/v1/mp/form-templates/*",
                                "/api/v1/mp/appointment-services",
                                "/api/v1/mp/appointment-services/*/slots",
                                "/api/v1/mp/search/insights",
                                "/api/v1/mp/subscribe/templates",
                                "/api/v1/mp/system/config",
                                "/api/v1/mp/config/public",
                                "/api/v1/mp/questions",
                                "/api/v1/mp/questions/{id:\\d+}",
                                "/api/v1/mp/paid-qa",
                                "/api/v1/mp/paid-qa/{id:\\d+}",
                                "/api/v1/mp/files",
                                "/api/v1/mp/files/{id:\\d+}",
                                "/api/v1/mp/files/{id:\\d+}/download",
                                "/api/v1/mp/files/{id:\\d+}/preview",
                                // 试读裁切流：permitAll 可放行，接口内部已按 canRead/canPreview 双重门禁把关
                                // （已开通抛 400001「请用下载接口」、无试读权抛 403001），不会泄露全文
                                "/api/v1/mp/files/{id:\\d+}/preview-file",
                                // 试读页结构化文本：同样内部把门禁（canRead 返空、canPreview 403001）
                                "/api/v1/mp/files/{id:\\d+}/preview-text",
                                // 试读页位图：门禁同上，且只渲染 keepPages 页（按 preview_percent 折算）
                                "/api/v1/mp/files/{id:\\d+}/preview-images",
                                "/api/v1/mp/planet/home",
                                "/api/v1/mp/planet/communities",
                                "/api/v1/mp/planet/communities/**",
                                "/api/v1/mp/planet/feed",
                                "/api/v1/mp/planet/contents/**",
                                "/api/v1/mp/planet/main",
                                "/api/v1/mp/home/**",
                                "/api/v1/mp/runtime/**",
                                // 邀请短码仅 GET 解析公开；POST /scene 创建须登录（勿用 invite/** 无方法限制）
                                "/api/v1/mp/invite/scene/*",
                                "/api/v1/mp/channel",
                                "/api/v1/mp/authors",
                                "/api/v1/mp/authors/**",
                                // 群活码：纯营销物料（只返回二维码图片 URL），加群组件在游客浏览路径也会渲染，
                                // 若需登录则游客取不到轮换码、且 401 会触发清登录态跳登录页
                                "/api/v1/mp/group-qrcode",
                                "/api/v1/mp/group-qrcode/**"
                        ).permitAll()
                        .requestMatchers(
                                // 管理后台登录
                                "/api/v1/admin/auth/login",
                                // 小程序微信登录
                                "/api/v1/mp/auth/login",
                                // 微信支付回调（公开）
                                "/api/v1/mp/payments/wx-notify",
                                "/api/v1/mp/payments/wx-refund-notify",
                                "/api/v1/mp/payments/wx-virtual-notify",
                                // 小程序页面访问与运行事件上报（公开）
                                "/api/v1/mp/statistics/page-access",
                                "/api/v1/mp/statistics/runtime-event",
                                "/api/v1/mp/events",
                                "/api/v1/mp/events/batch",
                                "/api/v1/mp/search/log",
                                // 创作者申请（可匿名提交）
                                "/api/v1/mp/creator/apply",
                                // 上传文件静态资源访问
                                "/uploads/**",
                                "/avatar/**",
                                // 健康检查
                                "/api/health",
                                "/actuator/health",
                                "/actuator/health/**",
                                // Swagger / OpenAPI
                                "/doc.html",
                                "/swagger-ui/**",
                                "/swagger-ui.html",
                                "/v3/api-docs/**",
                                "/webjars/**",
                                "/favicon.ico"
                        ).permitAll()
                        // prometheus：仅内网 compose 抓取（不映射到公网），允许无鉴权
                        .requestMatchers("/actuator/prometheus").permitAll()
                        // ========== 敏感模块：仅超级管理员（S1 两级 RBAC） ==========
                        // 财务中心、AI 配置(含各厂商 API Key)、退款、系统配置、用户/角色/权限管理
                        .requestMatchers(
                                "/api/v1/admin/finance/**",
                                "/api/v1/admin/agent/**",
                                "/api/v1/admin/refunds/**",
                                "/api/v1/admin/system/**",
                                "/api/v1/admin/admin-users/**",
                                "/api/v1/admin/roles/**",
                                "/api/v1/admin/permissions/**"
                        ).hasRole("super_admin")
                        // ========== 需要认证的接口 ==========
                        // 管理后台认证相关（除登录外）：仅允许非小程序后台身份访问
                        .requestMatchers("/api/v1/admin/auth/**").access(adminStaffOnly())
                        // 小程序认证相关（除登录外）
                        .requestMatchers("/api/v1/mp/auth/**").authenticated()
                        // 管理后台所有接口：必须已认证且严禁小程序用户（ROLE_mp_user）越权访问
                        .requestMatchers("/api/v1/admin/**").access(adminStaffOnly())
                        // 小程序所有接口需要认证
                        .requestMatchers("/api/v1/mp/**").authenticated()
                        // 其他请求需要认证
                        .anyRequest().authenticated()
                )
                // 未登录 401 / 无权限 403，与契约错误码对齐
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, authException) ->
                                SecurityErrorWriter.write(response, 401, 110101, "未登录"))
                        .accessDeniedHandler((request, response, accessDeniedException) ->
                                SecurityErrorWriter.write(response, 403, 200301, "无操作权限")))
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(mpContentPreviewFilter, JwtAuthenticationFilter.class);

        return http.build();
    }

    /**
     * 管理后台接口隔离守卫：必须为已认证的非匿名身份、至少持有一个权限且绝不能携带小程序身份 {@code ROLE_mp_user}。
     * 运行时后台员工统一由 {@link JwtAuthenticationFilter} 授予 {@code ROLE_admin_staff}，小程序用户仅授予 {@code ROLE_mp_user}；
     * 同时兼容单测中 {@code @WithMockUser(roles = "content_ops")} 等后台角色模拟。
     */
    private AuthorizationManager<RequestAuthorizationContext> adminStaffOnly() {
        return (authenticationSupplier, context) -> {
            Authentication auth = authenticationSupplier.get();
            boolean granted = auth != null
                    && auth.isAuthenticated()
                    && !(auth instanceof AnonymousAuthenticationToken)
                    && auth.getAuthorities() != null
                    && !auth.getAuthorities().isEmpty()
                    && auth.getAuthorities().stream()
                            .noneMatch(a -> "ROLE_mp_user".equals(a.getAuthority()));
            return new AuthorizationDecision(granted);
        };
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration authConfig) throws Exception {
        return authConfig.getAuthenticationManager();
    }
}
