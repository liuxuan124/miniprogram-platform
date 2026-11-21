package com.miniprogram.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.compliance.CommerceVirtualRefundService;
import com.miniprogram.compliance.IosVirtualPayPolicyService;
import com.miniprogram.dto.RefundApplyDTO;
import com.miniprogram.entity.Order;
import com.miniprogram.entity.Refund;
import com.miniprogram.entity.UserCoupon;
import com.miniprogram.mapper.*;
import com.miniprogram.service.*;
import com.miniprogram.support.FeatureModuleGuard;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * P0 资金/权益断链修复的回归测试。
 * 覆盖：① 拒绝退款后订单卡死 refunding；② 取消/关单吞掉优惠券。
 */
class OrderP0FixTest {

    @Test
    void applyRefundStoresStatusBeforeRefunding() {
        Fx fx = fx();
        Order order = baseOrder();
        order.setStatus("paid");
        when(fx.orderMapper.selectById(7L)).thenReturn(order);
        when(fx.refundMapper.selectList(any())).thenReturn(List.of());

        RefundApplyDTO dto = new RefundApplyDTO();
        dto.setAmount(new BigDecimal("50.00"));
        dto.setReason("不想要了");

        fx.service.applyRefund(9L, 7L, dto);

        ArgumentCaptor<Refund> captor = ArgumentCaptor.forClass(Refund.class);
        verify(fx.refundMapper).insert(captor.capture());
        // 核心回归：orderStatusBefore 必须是退款前状态 paid，而不是被改成 refunding 后的值。
        // 修复前这里会得到 "refunding" → 拒绝退款后订单永远卡在 refunding。
        assertEquals("paid", captor.getValue().getOrderStatusBefore());
        assertEquals("refunding", order.getStatus());
    }

    @Test
    void rejectRefundRestoresCompletedOrderWithoutTransitionError() {
        Fx fx = fx();
        Order order = baseOrder();
        order.setStatus("refunding");
        Refund refund = new Refund();
        refund.setId(88L);
        refund.setOrderId(7L);
        refund.setStatus("pending");
        refund.setOrderStatusBefore("completed");

        com.miniprogram.entity.Payment payment = new com.miniprogram.entity.Payment();
        payment.setId(12L);
        payment.setOrderId(7L);
        payment.setStatus("success");

        when(fx.orderMapper.selectById(7L)).thenReturn(order);
        when(fx.refundMapper.selectOne(any())).thenReturn(refund);
        when(fx.paymentMapper.selectOne(any())).thenReturn(payment);

        com.miniprogram.dto.RefundApproveDTO dto = new com.miniprogram.dto.RefundApproveDTO();
        dto.setApproved(false);

        fx.service.approveRefund(7L, dto);

        assertEquals("completed", order.getStatus());
        assertEquals("rejected", refund.getStatus());
    }

    @Test
    void cancelOrderRestoresUsedCoupon() {
        Fx fx = fx();
        Order order = baseOrder();
        order.setStatus("pending_payment");
        order.setUserCouponId(55L);
        when(fx.orderMapper.selectById(7L)).thenReturn(order);
        when(fx.orderItemMapper.selectList(any())).thenReturn(List.of());

        UserCoupon coupon = new UserCoupon();
        coupon.setId(55L);
        coupon.setUserId(9L);
        coupon.setStatus("used");
        coupon.setOrderId(7L);
        coupon.setUsedAt(java.time.LocalDateTime.now());
        when(fx.userCouponMapper.selectById(55L)).thenReturn(coupon);

        fx.service.cancelOrder(9L, 7L);

        ArgumentCaptor<UserCoupon> captor = ArgumentCaptor.forClass(UserCoupon.class);
        verify(fx.userCouponMapper).updateById(captor.capture());
        assertEquals("unused", captor.getValue().getStatus());
        assertNull(captor.getValue().getOrderId());
        assertNull(captor.getValue().getUsedAt());
        assertEquals("closed", order.getStatus());
    }

    @Test
    void cancelOrderDoesNotTouchCouponBelongingToAnotherOrder() {
        Fx fx = fx();
        Order order = baseOrder();
        order.setStatus("pending_payment");
        order.setUserCouponId(55L);
        when(fx.orderMapper.selectById(7L)).thenReturn(order);
        when(fx.orderItemMapper.selectList(any())).thenReturn(List.of());

        UserCoupon coupon = new UserCoupon();
        coupon.setId(55L);
        coupon.setStatus("used");
        coupon.setOrderId(999L); // 归属另一单，不能误回滚
        when(fx.userCouponMapper.selectById(55L)).thenReturn(coupon);

        fx.service.cancelOrder(9L, 7L);

        verify(fx.userCouponMapper, never()).updateById(any());
    }

    private Order baseOrder() {
        Order o = new Order();
        o.setId(7L);
        o.setUserId(9L);
        o.setOrderNo("ORD-P0-TEST");
        o.setPayAmount(new BigDecimal("100.00"));
        return o;
    }

    private Fx fx() {
        OrderMapper orderMapper = mock(OrderMapper.class);
        OrderItemMapper orderItemMapper = mock(OrderItemMapper.class);
        ProductMapper productMapper = mock(ProductMapper.class);
        PaymentMapper paymentMapper = mock(PaymentMapper.class);
        RefundMapper refundMapper = mock(RefundMapper.class);
        UserCouponMapper userCouponMapper = mock(UserCouponMapper.class);
        FeatureModuleGuard fmg = mock(FeatureModuleGuard.class);
        when(fmg.isEnabled("product")).thenReturn(true);
        MembershipAccessService mas = mock(MembershipAccessService.class);
        when(mas.applyShopPrice(any(), any(), any())).thenAnswer(inv -> inv.getArgument(2));

        OrderServiceImpl service = new OrderServiceImpl(
                orderItemMapper,
                productMapper,
                mock(ProductSkuMapper.class),
                paymentMapper,
                refundMapper,
                mock(RefundService.class),
                mock(PaymentService.class),
                mock(UserNoticeService.class),
                mock(SubscribeMessageService.class),
                mock(MiniProgramUserMapper.class),
                userCouponMapper,
                mock(CouponMapper.class),
                mock(CouponEffectMapper.class),
                new ObjectMapper(),
                fmg,
                mas,
                mock(IosVirtualPayPolicyService.class),
                mock(CommerceVirtualRefundService.class),
                mock(ImEventBridgeService.class)
        );
        ReflectionTestUtils.setField(service, "baseMapper", orderMapper);
        return new Fx(service, orderMapper, orderItemMapper, paymentMapper, refundMapper, userCouponMapper);
    }

    private record Fx(OrderServiceImpl service, OrderMapper orderMapper, OrderItemMapper orderItemMapper,
                      PaymentMapper paymentMapper, RefundMapper refundMapper, UserCouponMapper userCouponMapper) {}
}
