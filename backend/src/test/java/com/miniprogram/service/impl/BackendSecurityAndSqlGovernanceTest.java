package com.miniprogram.service.impl;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.PageResult;
import com.miniprogram.dto.AiChatDTO;
import com.miniprogram.dto.AiChatVO;
import com.miniprogram.dto.AssetGroupVO;
import com.miniprogram.dto.file.FileItemVO;
import com.miniprogram.dto.miniapp.ReleaseQueryDTO;
import com.miniprogram.dto.module.ModuleVersionQueryDTO;
import com.miniprogram.entity.*;
import com.miniprogram.mapper.*;
import com.miniprogram.service.*;
import com.miniprogram.service.miniapp.WarmStoreTemplateSeeder;
import com.miniprogram.tenant.TenantContext;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * SQL 注入防御、OR 括号优先级、大事务拆分、真分页与渠道租户过滤回归单测。
 */
class BackendSecurityAndSqlGovernanceTest {

    @BeforeAll
    static void initTableInfos() {
        MapperBuilderAssistant assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "");
        TableInfoHelper.initTableInfo(assistant, Author.class);
        TableInfoHelper.initTableInfo(assistant, MiniappRelease.class);
        TableInfoHelper.initTableInfo(assistant, ModuleVersion.class);
        TableInfoHelper.initTableInfo(assistant, Asset.class);
        TableInfoHelper.initTableInfo(assistant, AssetGroup.class);
    }

    @AfterEach
    void clearTenant() {
        TenantContext.clear();
    }

    @Test
    @DisplayName("AuthorServiceImpl: FIND_IN_SET 使用预编译占位符 + 外层括号，阻断 SQL 注入与条件逃逸")
    @SuppressWarnings("unchecked")
    void authorAggregationUsesParameterizedFindInSetAndOuterParentheses() {
        AuthorMapper authorMapper = mock(AuthorMapper.class);
        ContentMapper contentMapper = mock(ContentMapper.class);
        ProductMapper productMapper = mock(ProductMapper.class);
        UserMapper userMapper = mock(UserMapper.class);
        MemberTagMapper memberTagMapper = mock(MemberTagMapper.class);
        UserMemberTagMapper userMemberTagMapper = mock(UserMemberTagMapper.class);

        AuthorServiceImpl service = new AuthorServiceImpl(
                contentMapper, productMapper, userMapper, memberTagMapper, userMemberTagMapper);
        ReflectionTestUtils.setField(service, "baseMapper", authorMapper);
        when(authorMapper.selectList(any())).thenReturn(Collections.emptyList());

        String injectionPayload = "a') OR 1=1 --";
        service.listAuthorsForAggregation(Arrays.asList("  ", "官方主理人", injectionPayload), "weight", 5);

        ArgumentCaptor<LambdaQueryWrapper<Author>> captor = ArgumentCaptor.forClass(LambdaQueryWrapper.class);
        verify(authorMapper).selectList(captor.capture());

        LambdaQueryWrapper<Author> wrapper = captor.getValue();
        String sqlSegment = wrapper.getSqlSegment();
        Map<String, Object> params = wrapper.getParamNameValuePairs();

        assertFalse(sqlSegment.contains("1=1"), "恶意载荷绝不能直接拼接进 SQL 片段: " + sqlSegment);
        assertFalse(sqlSegment.contains("官方主理人"), "标签值必须走预编译参数而非字面量拼接: " + sqlSegment);
        assertTrue(sqlSegment.contains("AND (FIND_IN_SET(") && sqlSegment.contains("OR FIND_IN_SET("),
                "多标签 OR 必须包含在外层 AND (...) 括号内: " + sqlSegment);
        assertTrue(params.containsValue("官方主理人"));
        assertTrue(params.containsValue(injectionPayload));
    }

    @Test
    @DisplayName("AuthorServiceImpl: 全空白标签列表不拼接空 AND ()")
    @SuppressWarnings("unchecked")
    void authorAggregationSkipsBlankTags() {
        AuthorMapper authorMapper = mock(AuthorMapper.class);
        AuthorServiceImpl service = new AuthorServiceImpl(
                mock(ContentMapper.class), mock(ProductMapper.class), mock(UserMapper.class),
                mock(MemberTagMapper.class), mock(UserMemberTagMapper.class));
        ReflectionTestUtils.setField(service, "baseMapper", authorMapper);
        when(authorMapper.selectList(any())).thenReturn(Collections.emptyList());

        service.listAuthorsForAggregation(Arrays.asList("", "   ", null), "weight", 5);

        ArgumentCaptor<LambdaQueryWrapper<Author>> captor = ArgumentCaptor.forClass(LambdaQueryWrapper.class);
        verify(authorMapper).selectList(captor.capture());
        assertFalse(captor.getValue().getSqlSegment().contains("FIND_IN_SET"));
    }

    @Test
    @DisplayName("MiniappReleaseServiceImpl & ModuleVersionServiceImpl: 关键词 OR 搜索包含外层括号，不破坏后续状态过滤")
    @SuppressWarnings("unchecked")
    void releaseAndModuleVersionKeywordOrIsParenthesized() {
        MiniappReleaseMapper releaseMapper = mock(MiniappReleaseMapper.class);
        MiniappReleaseServiceImpl releaseService = new MiniappReleaseServiceImpl(
                mock(PageMapper.class), mock(PageVersionMapper.class), mock(SystemConfigMapper.class),
                mock(VersionOperationLogService.class), new ObjectMapper(), mock(WarmStoreTemplateSeeder.class));
        ReflectionTestUtils.setField(releaseService, "baseMapper", releaseMapper);
        when(releaseMapper.selectPage(any(), any())).thenAnswer(inv -> inv.getArgument(0));

        ReleaseQueryDTO rq = new ReleaseQueryDTO();
        rq.setCurrent(1L);
        rq.setSize(10L);
        rq.setKeyword("1.0");
        rq.setStatus(1);
        rq.setChangeType("content");
        releaseService.listReleases(rq);

        ArgumentCaptor<LambdaQueryWrapper<MiniappRelease>> rCaptor = ArgumentCaptor.forClass(LambdaQueryWrapper.class);
        verify(releaseMapper).selectPage(any(), rCaptor.capture());
        String rSql = rCaptor.getValue().getSqlSegment();
        assertTrue(rSql.startsWith("((semver LIKE") || rSql.contains("(semver LIKE"),
                "semver OR release_notes 必须被括号包裹: " + rSql);
        assertTrue(rSql.contains(") AND status ="), "括号闭合后才衔接 AND status: " + rSql);

        ModuleVersionMapper mvMapper = mock(ModuleVersionMapper.class);
        ModuleVersionServiceImpl mvService = new ModuleVersionServiceImpl();
        ReflectionTestUtils.setField(mvService, "baseMapper", mvMapper);
        when(mvMapper.selectPage(any(), any())).thenAnswer(inv -> inv.getArgument(0));

        ModuleVersionQueryDTO mq = new ModuleVersionQueryDTO();
        mq.setCurrent(1L);
        mq.setSize(10L);
        mq.setModuleType("page");
        mq.setKeyword("fix");
        mq.setStatus(1);
        mvService.listVersions(mq);

        ArgumentCaptor<LambdaQueryWrapper<ModuleVersion>> mCaptor = ArgumentCaptor.forClass(LambdaQueryWrapper.class);
        verify(mvMapper).selectPage(any(), mCaptor.capture());
        String mSql = mCaptor.getValue().getSqlSegment();
        assertTrue(mSql.contains("AND (semver LIKE") && mSql.contains(") AND status ="),
                "ModuleVersion 关键词 OR 必须包裹括号: " + mSql);
    }

    @Test
    @DisplayName("AiConversationServiceImpl: 外部 LLM HTTP 调用在数据库事务开启前完成")
    void aiChatCallsExternalHttpOutsideDatabaseTransaction() {
        AiConversationMapper convMapper = mock(AiConversationMapper.class);
        AiClientService aiClient = mock(AiClientService.class);
        AiRecommendationService recService = mock(AiRecommendationService.class);
        ProductMapper productMapper = mock(ProductMapper.class);
        ContentMapper contentMapper = mock(ContentMapper.class);
        OrderMapper orderMapper = mock(OrderMapper.class);
        TransactionTemplate txTemplate = mock(TransactionTemplate.class);

        AtomicBoolean insideTx = new AtomicBoolean(false);
        AtomicBoolean llmSawActiveTx = new AtomicBoolean(true);

        doAnswer(inv -> {
            java.util.function.Consumer<TransactionStatus> action = inv.getArgument(0);
            insideTx.set(true);
            try {
                action.accept(mock(TransactionStatus.class));
            } finally {
                insideTx.set(false);
            }
            return null;
        }).when(txTemplate).executeWithoutResult(any());

        when(convMapper.selectList(any())).thenReturn(Collections.emptyList());
        when(productMapper.selectList(any())).thenReturn(Collections.emptyList());
        when(contentMapper.selectList(any())).thenReturn(Collections.emptyList());
        when(aiClient.chat(anyString(), anyString(), anyList())).thenAnswer(inv -> {
            llmSawActiveTx.set(insideTx.get());
            AiClientService.AiResponse resp = new AiClientService.AiResponse();
            resp.setAnswer("你好，有什么可以帮您？");
            resp.setTransferHuman(false);
            return resp;
        });
        when(convMapper.insert(any(AiConversation.class))).thenAnswer(inv -> {
            assertTrue(insideTx.get(), "落库必须在短事务内执行");
            return 1;
        });

        AiConversationServiceImpl service = new AiConversationServiceImpl(
                convMapper, aiClient, recService, productMapper, contentMapper, orderMapper, txTemplate);

        AiChatDTO dto = new AiChatDTO();
        dto.setQuestion("介绍一下会员服务");
        AiChatVO vo = service.chat(88L, dto);

        assertEquals("你好，有什么可以帮您？", vo.getAnswer());
        assertFalse(llmSawActiveTx.get(), "外部 LLM 请求严禁在数据库事务内执行");
        verify(txTemplate, times(1)).executeWithoutResult(any());
        verify(convMapper, times(1)).insert(any(AiConversation.class));
    }

    @Test
    @DisplayName("AssetServiceImpl.listGroups & FileItemServiceImpl.listDeleted: 数据库真分页且消除 N+1")
    void listGroupsAndListDeletedUseDatabasePagination() {
        AssetMapper assetMapper = mock(AssetMapper.class);
        AssetGroupService assetGroupService = mock(AssetGroupService.class);
        AssetServiceImpl assetService = new AssetServiceImpl(
                assetGroupService, mock(WeChatOfficialAccountClient.class), mock(FileUploadService.class));
        ReflectionTestUtils.setField(assetService, "baseMapper", assetMapper);

        AssetGroup g1 = new AssetGroup();
        g1.setId(10L);
        g1.setName("封面图");
        when(assetGroupService.page(any(), any())).thenAnswer(inv -> {
            Page<AssetGroup> p = inv.getArgument(0);
            p.setRecords(List.of(g1));
            p.setTotal(15L);
            return p;
        });
        Map<String, Object> aggRow = new HashMap<>();
        aggRow.put("groupId", 10L);
        aggRow.put("cnt", 6L);
        when(assetMapper.selectMaps(any())).thenReturn(List.of(aggRow));

        PageResult<AssetGroupVO> groupRes = assetService.listGroups(0L, 5L); // current < 1 自动兜底为 1
        assertEquals(1L, groupRes.getCurrent());
        assertEquals(15L, groupRes.getTotal());
        assertEquals(6L, groupRes.getRecords().get(0).getCount());
        verify(assetMapper, never()).selectCount(any());

        FileItemMapper fileItemMapper = mock(FileItemMapper.class);
        FileGroupMapper fileGroupMapper = mock(FileGroupMapper.class);
        MemberLevelMapper memberLevelMapper = mock(MemberLevelMapper.class);
        FileItemServiceImpl fileService = new FileItemServiceImpl(
                fileGroupMapper, memberLevelMapper, mock(FileUploadService.class), mock(FilePreviewImageService.class));
        ReflectionTestUtils.setField(fileService, "baseMapper", fileItemMapper);

        FileItem deletedItem = new FileItem();
        deletedItem.setId(99L);
        deletedItem.setName("归档手册.pdf");
        when(fileItemMapper.countDeleted("手册")).thenReturn(25L);
        when(fileItemMapper.selectDeletedPage("手册", 10L, 10L)).thenReturn(List.of(deletedItem));
        when(fileGroupMapper.selectList(any())).thenReturn(Collections.emptyList());
        when(memberLevelMapper.selectList(any())).thenReturn(Collections.emptyList());

        PageResult<FileItemVO> deletedRes = fileService.listDeleted(" 手册 ", 2L, 10L);
        assertEquals(25L, deletedRes.getTotal());
        assertEquals(2L, deletedRes.getCurrent());
        assertEquals(1, deletedRes.getRecords().size());
        verify(fileItemMapper, never()).selectDeleted(any());
    }

    @Test
    @DisplayName("ChannelServiceImpl.report: 原生 SQL 强制过滤 o.deleted = 0 与当前租户 tenant_id")
    void channelReportFiltersDeletedAndCurrentTenant() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        ChannelServiceImpl channelService = new ChannelServiceImpl(
                mock(ChannelMapper.class), mock(OrderMapper.class), jdbcTemplate);

        TenantContext.setTenantId(7L);
        when(jdbcTemplate.queryForList(anyString(), any(Object[].class))).thenReturn(Collections.emptyList());

        LocalDateTime from = LocalDateTime.of(2026, 11, 1, 0, 0);
        channelService.report(from, null, 3L);

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<Object[]> paramsCaptor = ArgumentCaptor.forClass(Object[].class);
        verify(jdbcTemplate).queryForList(sqlCaptor.capture(), paramsCaptor.capture());

        String sql = sqlCaptor.getValue();
        Object[] params = paramsCaptor.getValue();
        assertTrue(sql.contains("o.deleted = 0"), "必须过滤软删除订单: " + sql);
        assertTrue(sql.contains("o.tenant_id = ?"), "必须按当前租户过滤订单: " + sql);
        assertEquals(7L, params[0], "首个绑定参数必须为当前租户 ID");
        assertEquals(from, params[1]);
        assertEquals(3L, params[2]);
    }

    @Test
    @DisplayName("Flyway 目录规范：db/migration 下仅存无重号的正向 V*.sql 脚本")
    void flywayMigrationDirectoryContainsOnlyUniqueForwardScripts() throws Exception {
        Path migrationDir = resolveMigrationDir();
        Pattern pattern = Pattern.compile("^V(\\d+)__(.+)\\.sql$");
        Map<Integer, String> versions = new TreeMap<>();

        try (Stream<Path> stream = Files.list(migrationDir)) {
            for (Path p : stream.toList()) {
                String name = p.getFileName().toString();
                assertFalse(name.endsWith("_rollback.sql"), "回滚脚本不得留在 db/migration: " + name);
                Matcher m = pattern.matcher(name);
                assertTrue(m.matches(), "db/migration 下发现非标准命名脚本: " + name);
                int ver = Integer.parseInt(m.group(1));
                String prev = versions.put(ver, name);
                assertNull(prev, "发现重复 Flyway 版本号 V" + ver + ": " + prev + " vs " + name);
            }
        }
        assertTrue(versions.containsKey(129), "必须包含 V129__rbac_audit_permission.sql");

        Path rollbackV83 = migrationDir.getParent().resolve("rollback/V83__entitlement_commerce_foundation_rollback.sql");
        assertTrue(Files.exists(rollbackV83), "V83 回滚脚本应已移至 db/rollback/");
        String v83Content = Files.readString(rollbackV83);
        assertFalse(v83Content.toUpperCase(Locale.ROOT).contains("DROP COLUMN IF EXISTS"),
                "MySQL 8.0 不支持 DROP COLUMN IF EXISTS 语法");

        Path manualFix = migrationDir.getParent().resolve("manual/manual_fix_product_list_unknown_column.sql");
        assertTrue(Files.exists(manualFix), "手工修复脚本应已移至 db/manual/");
    }

    private static Path resolveMigrationDir() {
        Path cwd = Path.of("").toAbsolutePath();
        Path[] candidates = {
                cwd.resolve("src/main/resources/db/migration"),
                cwd.resolve("backend/src/main/resources/db/migration")
        };
        for (Path c : candidates) {
            if (Files.isDirectory(c)) {
                return c;
            }
        }
        throw new IllegalStateException("未找到 db/migration 目录, cwd=" + cwd);
    }
}
