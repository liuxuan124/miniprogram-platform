package com.miniprogram.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.config.WxVirtualPayConfig;
import com.miniprogram.dto.WxPayResponse;
import com.miniprogram.entity.Order;
import com.miniprogram.entity.OrderItem;
import com.miniprogram.entity.Product;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WxVirtualPayServiceTest {

    @Mock
    private StringRedisTemplate stringRedisTemplate;
    @Mock
    private ValueOperations<String, String> valueOperations;

    private WxVirtualPayConfig config;
    private WxVirtualPayService service;

    @BeforeEach
    void setUp() {
        config = new WxVirtualPayConfig();
        ReflectionTestUtils.setField(config, "enabled", true);
        ReflectionTestUtils.setField(config, "offerId", "1450001234");
        ReflectionTestUtils.setField(config, "appKey", "test_app_key_secret");
        ReflectionTestUtils.setField(config, "env", 0);
        ReflectionTestUtils.setField(config, "token", "my_push_token");
        ReflectionTestUtils.setField(config, "productMapJson", "{\"51\":\"starter_kit_990\"}");
        service = new WxVirtualPayService(config, stringRedisTemplate, new ObjectMapper());
    }

    @Test
    void buildGoodsPayParamsProducesValidSignatures() {
        when(stringRedisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.get("wx:session_key:7")).thenReturn("user_session_key_abc");

        Order order = new Order();
        order.setId(88L);
        order.setOrderNo("ORD202611280001");
        order.setPayAmount(new BigDecimal("9.90"));

        OrderItem item = new OrderItem();
        item.setProductId(51L);
        item.setQuantity(1);

        Product product = new Product();
        product.setId(51L);

        WxPayResponse res = service.buildGoodsPayParams(7L, order, List.of(item), List.of(product));

        assertEquals("wx_virtual", res.getPayChannel());
        assertEquals("short_series_goods", res.getVirtualPayMode());
        assertTrue(res.getSignData().contains("\"offerId\":\"1450001234\""));
        assertTrue(res.getSignData().contains("\"productId\":\"starter_kit_990\""));
        assertTrue(res.getSignData().contains("\"goodsPrice\":990"));
        assertEquals(
                WxVirtualPayService.hmacSha256Hex("test_app_key_secret", "requestVirtualPayment&" + res.getSignData()),
                res.getPaySig()
        );
        assertEquals(
                WxVirtualPayService.hmacSha256Hex("user_session_key_abc", res.getSignData()),
                res.getSignature()
        );
    }

    @Test
    void verifyPushSignatureChecksSha1AndRejectsTampered() {
        String ts = "1732780000";
        String nonce = "nonce123";
        String expectedSig = WxVirtualPayService.sha1Hex("1732780000my_push_tokennonce123");

        assertTrue(service.verifyPushSignature(expectedSig, ts, nonce));
        assertFalse(service.verifyPushSignature("deadbeef", ts, nonce));
    }

    @Test
    void parseDeliverEventExtractsOutTradeNoAndOrderId() {
        String payload = "{\"Event\":\"xpay_goods_deliver_notify\",\"OutTradeNo\":\"ORD999\",\"WxPayOrderId\":\"WX12345\"}";
        WxVirtualPayService.DeliverNotifyEvent ev = service.parseDeliverEvent(payload);

        assertNotNull(ev);
        assertEquals("xpay_goods_deliver_notify", ev.event());
        assertEquals("ORD999", ev.outTradeNo());
        assertEquals("WX12345", ev.wxPayOrderId());
    }
}
