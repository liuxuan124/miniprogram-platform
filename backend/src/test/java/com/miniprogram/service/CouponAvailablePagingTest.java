package com.miniprogram.service;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.miniprogram.common.PageResult;
import com.miniprogram.dto.member.CouponVO;
import com.miniprogram.entity.Coupon;
import com.miniprogram.entity.UserCoupon;
import com.miniprogram.mapper.CouponMapper;
import com.miniprogram.mapper.MemberLevelMapper;
import com.miniprogram.mapper.UserCouponMapper;
import com.miniprogram.mapper.UserMapper;
import com.miniprogram.service.impl.CouponServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * 可领券列表：真分页 + claimed 标记。
 *
 * 🔴 这里守的是两个「运营/用户会真实撞上」的缺陷：
 * ① 原实现写死 {@code new Page<>(1, 50)}，还把 total 写成 records.size() —— 前端传 page/page_size
 *    被完全忽略，翻到第 2 页拿回同一批券（列表出现重复卡片），且已发布券超过 50 张时永远取不到。
 * ② 已达每人限领数量的券仍显示「立即领取」——用户点一次失败一次。
 *
 * ⚠️ 断言打在「传给数据库的 Page」上，而不是断言返回值形状：前者才能抓住「写死 1/50」的回归。
 */
class CouponAvailablePagingTest {

    private CouponMapper couponMapper;
    private UserCouponMapper userCouponMapper;
    private UserMapper userMapper;
    private MemberLevelMapper memberLevelMapper;
    private CouponServiceImpl service;

    @BeforeEach
    void setUp() {
        couponMapper = mock(CouponMapper.class);
        userCouponMapper = mock(UserCouponMapper.class);
        userMapper = mock(UserMapper.class);
        memberLevelMapper = mock(MemberLevelMapper.class);
        service = new CouponServiceImpl(couponMapper, userCouponMapper, userMapper, memberLevelMapper);
        when(userCouponMapper.selectList(any())).thenReturn(new ArrayList<>());
    }

    private Coupon coupon(long id, Integer perUserLimit) {
        Coupon coupon = new Coupon();
        coupon.setId(id);
        coupon.setName("券" + id);
        coupon.setType("fixed");
        coupon.setPerUserLimit(perUserLimit);
        return coupon;
    }

    private UserCoupon mine(long couponId) {
        UserCoupon uc = new UserCoupon();
        uc.setUserId(9L);
        uc.setCouponId(couponId);
        uc.setStatus("unused");
        return uc;
    }

    /** 让 selectPage 把「传进来的 Page」原样回填，模拟数据库真分页 */
    private void stubPage(List<Coupon> records, long total) {
        when(couponMapper.selectPage(any(), any())).thenAnswer(invocation -> {
            Page<Coupon> page = invocation.getArgument(0);
            page.setRecords(records);
            page.setTotal(total);
            return page;
        });
    }

    @SuppressWarnings("unchecked")
    private Page<Coupon> captureSentPage() {
        ArgumentCaptor<Page> captor = ArgumentCaptor.forClass(Page.class);
        verify(couponMapper).selectPage(captor.capture(), any());
        return captor.getValue();
    }

    @Test
    void pageParamsReachDatabaseAndTotalComesFromDb() {
        stubPage(List.of(coupon(1L, null)), 57L);

        PageResult<CouponVO> result = service.listAvailableCoupons(9L, 2, 10);

        Page<Coupon> sent = captureSentPage();
        assertEquals(2L, sent.getCurrent(), "第 2 页必须真的传下去，不能写死第 1 页");
        assertEquals(10L, sent.getSize(), "page_size 必须真的传下去，不能写死 50");
        assertEquals(57L, result.getTotal(), "total 要取数据库的，不能写成 records.size()");
        assertEquals(2L, result.getCurrent());
        assertEquals(10L, result.getSize());
        assertEquals(1, result.getRecords().size());
    }

    @Test
    void pageDefaultsAndCap() {
        stubPage(List.of(), 0L);

        service.listAvailableCoupons(9L, null, null);
        Page<Coupon> first = captureSentPage();
        assertEquals(1L, first.getCurrent());
        assertEquals(20L, first.getSize());

        reset(couponMapper);
        stubPage(List.of(), 0L);
        service.listAvailableCoupons(9L, 0, 500);
        Page<Coupon> capped = captureSentPage();
        assertEquals(1L, capped.getCurrent(), "页码 <1 要回落 1，否则 MySQL 的 OFFSET 会变成负数");
        assertEquals(50L, capped.getSize(), "单页上限 50，避免一次拉爆");
    }

    @Test
    void marksClaimedOnlyWhenUserReachedPerUserLimit() {
        stubPage(List.of(
                coupon(1L, 1),    // 已领 1 张 / 限领 1 → 达上限
                coupon(2L, 2),    // 已领 2 张 / 限领 2 → 达上限
                coupon(3L, null), // 不限领 → 永远不算 claimed
                coupon(4L, 3)     // 已领 2 张 / 限领 3 → 还能领
        ), 4L);
        when(userCouponMapper.selectList(any())).thenReturn(List.of(
                mine(1L),
                mine(2L), mine(2L),
                mine(3L), mine(3L), mine(3L),
                mine(4L), mine(4L)
        ));

        PageResult<CouponVO> result = service.listAvailableCoupons(9L, 1, 10);

        assertEquals(Boolean.TRUE, result.getRecords().get(0).getClaimed());
        assertEquals(Boolean.TRUE, result.getRecords().get(1).getClaimed());
        assertEquals(Boolean.FALSE, result.getRecords().get(2).getClaimed(), "per_user_limit 为空=不限领，不能置灰");
        assertEquals(Boolean.FALSE, result.getRecords().get(3).getClaimed(), "还有剩余次数时不能显示「去使用」");
    }

    @Test
    void notLoggedInSkipsClaimQuery() {
        stubPage(List.of(coupon(1L, 1)), 1L);

        PageResult<CouponVO> result = service.listAvailableCoupons(null, 1, 10);

        assertEquals(Boolean.FALSE, result.getRecords().get(0).getClaimed(), "未登录不能算已领");
        verify(userCouponMapper, never()).selectList(any());
    }
}
