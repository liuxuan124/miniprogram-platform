package com.miniprogram.security;

import com.miniprogram.config.SecurityConfig;
import com.miniprogram.controller.AdminModerationController;
import com.miniprogram.entity.AdminUser;
import com.miniprogram.entity.Role;
import com.miniprogram.entity.User;
import com.miniprogram.mapper.AdminUserMapper;
import com.miniprogram.mapper.RoleMapper;
import com.miniprogram.mapper.UserMapper;
import com.miniprogram.service.ContentPreviewTokenService;
import com.miniprogram.service.ModerationService;
import com.miniprogram.service.PermissionService;
import com.miniprogram.tenant.TenantContext;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 管理后台 /api/v1/admin/** 角色边界隔离与敏感字段脱敏安全回归测试。
 */
@WebMvcTest(controllers = AdminModerationController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, MpContentPreviewFilter.class})
@TestPropertySource(properties = {
        "JWT_SECRET=test-jwt-secret-for-unit-and-integration-testing-only",
        "jwt.secret=test-jwt-secret-for-unit-and-integration-testing-only"
})
class AdminEndpointIsolationSecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private ModerationService moderationService;
    @MockBean
    private JwtTokenProvider jwtTokenProvider;
    @MockBean
    private JwtBlacklistService jwtBlacklistService;
    @MockBean
    private AdminUserMapper adminUserMapper;
    @MockBean
    private RoleMapper roleMapper;
    @MockBean
    private PermissionService permissionService;
    @MockBean
    private UserMapper userMapper;
    @MockBean
    private ContentPreviewTokenService contentPreviewTokenService;

    @Test
    @DisplayName("① 未登录访问 /api/v1/admin/ops/moderation/pending-count → 401")
    void anonymousCannotAccessAdminEndpoint() throws Exception {
        mockMvc.perform(get("/api/v1/admin/ops/moderation/pending-count"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(110101));
    }

    @Test
    @DisplayName("② 携带 ROLE_mp_user (@WithMockUser) 访问后台接口 → 403")
    @WithMockUser(roles = "mp_user")
    void mpUserRoleCannotAccessAdminEndpoint() throws Exception {
        mockMvc.perform(get("/api/v1/admin/ops/moderation/pending-count"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(200301));
    }

    @Test
    @DisplayName("②-b 携带真实小程序 wx_ JWT 访问后台接口 → 403")
    void realMiniappJwtCannotAccessAdminEndpoint() throws Exception {
        String wxToken = "mock-wx-jwt-token";
        when(jwtTokenProvider.inspectToken(wxToken, JwtTokenProvider.TYP_ACCESS))
                .thenReturn(JwtTokenProvider.TokenStatus.VALID);
        when(jwtBlacklistService.isBlacklisted(wxToken)).thenReturn(false);
        when(jwtTokenProvider.getUserIdFromToken(wxToken)).thenReturn(1001L);
        when(jwtTokenProvider.getUsernameFromToken(wxToken)).thenReturn("wx_1001");
        when(jwtTokenProvider.getIssuedAtEpochSeconds(wxToken)).thenReturn(1700000000L);
        when(jwtBlacklistService.isRevokedForUser(eq(1001L), anyLong())).thenReturn(false);

        mockMvc.perform(get("/api/v1/admin/ops/moderation/pending-count")
                        .header("Authorization", "Bearer " + wxToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(200301));
    }

    @Test
    @DisplayName("③ 携带后台角色 ROLE_admin_staff 访问后台接口 → 200")
    @WithMockUser(roles = "admin_staff")
    void adminStaffRoleCanAccessAdminEndpoint() throws Exception {
        when(moderationService.countPendingComplaints()).thenReturn(7L);

        mockMvc.perform(get("/api/v1/admin/ops/moderation/pending-count"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data").value(7));
    }

    @Test
    @DisplayName("③-b 携带后台角色 ROLE_content_ops 访问后台接口 → 200")
    @WithMockUser(roles = "content_ops")
    void contentOpsRoleCanAccessAdminEndpoint() throws Exception {
        when(moderationService.countPendingComplaints()).thenReturn(3L);

        mockMvc.perform(get("/api/v1/admin/ops/moderation/pending-count"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data").value(3));
    }

    @Test
    @DisplayName("③-c 真实后台管理员 JWT 经过滤器自动授予 ROLE_admin_staff 并重置伪造 X-Tenant-Id → 200")
    void realAdminJwtGrantsAdminStaffAndResetsSpoofedTenantWhenTenantNull() throws Exception {
        String adminToken = "mock-admin-jwt-token";
        when(jwtTokenProvider.inspectToken(adminToken, JwtTokenProvider.TYP_ACCESS))
                .thenReturn(JwtTokenProvider.TokenStatus.VALID);
        when(jwtBlacklistService.isBlacklisted(adminToken)).thenReturn(false);
        when(jwtTokenProvider.getUserIdFromToken(adminToken)).thenReturn(2L);
        when(jwtTokenProvider.getUsernameFromToken(adminToken)).thenReturn("ops_editor");
        when(jwtTokenProvider.getIssuedAtEpochSeconds(adminToken)).thenReturn(1700000000L);
        when(jwtBlacklistService.isRevokedForUser(eq(2L), anyLong())).thenReturn(false);

        AdminUser staff = new AdminUser();
        staff.setId(2L);
        staff.setUsername("ops_editor");
        staff.setStatus(1);
        staff.setRoleId(2L);
        staff.setTenantId(null); // tenantId 为空时严禁残留伪造 X-Tenant-Id
        when(adminUserMapper.selectById(2L)).thenReturn(staff);

        Role contentOps = new Role();
        contentOps.setId(2L);
        contentOps.setCode("content_ops");
        when(roleMapper.selectById(2L)).thenReturn(contentOps);
        when(permissionService.getPermissionCodesByRoleId(2L)).thenReturn(List.of("content:list", "content:audit"));

        AtomicLong observedTenant = new AtomicLong(-1L);
        when(moderationService.countPendingComplaints()).thenAnswer(inv -> {
            observedTenant.set(TenantContext.getTenantId());
            return 5L;
        });

        mockMvc.perform(get("/api/v1/admin/ops/moderation/pending-count")
                        .header("Authorization", "Bearer " + adminToken)
                        .header("X-Tenant-Id", "999"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data").value(5));

        assertEquals(TenantContext.DEFAULT_TENANT_ID, observedTenant.get(),
                "非超管且 tenantId 为 null 时必须重置为默认租户，严禁伪造请求头生效");
    }

    @Test
    @DisplayName("④ 封禁/解封接口脱敏返回，严禁暴露 openid / unionId / 明文手机号")
    @WithMockUser(roles = "admin_staff")
    void banAndUnbanMaskSensitiveUserFields() throws Exception {
        User rawUser = new User();
        rawUser.setId(42L);
        rawUser.setOpenid("oSecretOpenId123456");
        rawUser.setUnionId("uSecretUnionId654321");
        rawUser.setNickname("测试用户");
        rawUser.setPhone("13800138000");
        rawUser.setStatus("banned");
        rawUser.setBannedReason("恶意刷单");
        rawUser.setBannedAt(LocalDateTime.of(2026, 11, 18, 10, 0, 0));

        when(moderationService.banUser(42L, "恶意刷单")).thenReturn(rawUser);

        mockMvc.perform(post("/api/v1/admin/ops/moderation/users/42/ban")
                        .param("reason", "恶意刷单"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(42))
                .andExpect(jsonPath("$.data.nickname").value("测试用户"))
                .andExpect(jsonPath("$.data.phone").value("138****8000"))
                .andExpect(jsonPath("$.data.status").value("banned"))
                .andExpect(jsonPath("$.data.bannedReason").value("恶意刷单"))
                .andExpect(jsonPath("$.data.openid").doesNotExist())
                .andExpect(jsonPath("$.data.unionId").doesNotExist());
    }
}
