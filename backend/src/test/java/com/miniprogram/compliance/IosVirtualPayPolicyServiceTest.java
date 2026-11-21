package com.miniprogram.compliance;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.entity.Product;
import com.miniprogram.service.SystemConfigService;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class IosVirtualPayPolicyServiceTest {

    @Test
    void blocksVirtualOnIos() {
        SystemConfigService cfg = mock(SystemConfigService.class);
        when(cfg.getConfigValue(eq("commerce_ios_virtual_pay"))).thenReturn(null);
        ComplianceAuditService audit = mock(ComplianceAuditService.class);
        IosVirtualPayPolicyService svc = new IosVirtualPayPolicyService(cfg, audit, new ObjectMapper());

        Product p = new Product();
        p.setId(1L);
        p.setProductType("ebook");
        var gate = svc.evaluateProduct("ios", p);
        assertFalse(gate.canPurchase());
        assertTrue(gate.virtualGoods());

        assertThrows(BusinessException.class, () -> svc.assertCanCreateOrder(9L, "ios", List.of(p)));
    }

    @Test
    void allowsVirtualOnAndroid() {
        SystemConfigService cfg = mock(SystemConfigService.class);
        when(cfg.getConfigValue(eq("commerce_ios_virtual_pay"))).thenReturn(null);
        ComplianceAuditService audit = mock(ComplianceAuditService.class);
        IosVirtualPayPolicyService svc = new IosVirtualPayPolicyService(cfg, audit, new ObjectMapper());

        Product p = new Product();
        p.setProductType("membership");
        var gate = svc.evaluateProduct("android", p);
        assertTrue(gate.canPurchase());
    }

    /** H5 引导默认关闭：未配置时 iOS 仍阻断，且下发快照带关闭态与空地址 */
    @Test
    void h5GuideDefaultsOff() {
        SystemConfigService cfg = mock(SystemConfigService.class);
        when(cfg.getConfigValue(eq("commerce_ios_virtual_pay"))).thenReturn(null);
        IosVirtualPayPolicyService svc = new IosVirtualPayPolicyService(
                cfg, mock(ComplianceAuditService.class), new ObjectMapper());

        var conf = svc.readConfig();
        assertFalse(conf.h5GuideEnabled(), "引导默认必须关闭，避免默认踩合规红线");
        assertEquals("", conf.h5PayUrl());

        var snapshot = svc.publicSnapshot();
        assertEquals(false, snapshot.get("h5GuideEnabled"));
        assertEquals("", snapshot.get("h5PayUrl"));
    }

    /** 配置开启后：解析并下发全部引导字段（含二维码/标题/文案） */
    @Test
    void h5GuideParsesAndPublishes() {
        SystemConfigService cfg = mock(SystemConfigService.class);
        when(cfg.getConfigValue(eq("commerce_ios_virtual_pay"))).thenReturn(
                "{\"iosStrategy\":\"block_wx_pay\",\"blockMessage\":\"iOS 限制\","
                        + "\"h5GuideEnabled\":true,\"h5PayUrl\":\"https://mp.weixin.qq.com/pay\","
                        + "\"h5QrUrl\":\"https://cdn.example.com/qr.png\","
                        + "\"h5GuideTitle\":\"去公众号付\",\"h5GuideDesc\":\"扫码支付\"}");
        IosVirtualPayPolicyService svc = new IosVirtualPayPolicyService(
                cfg, mock(ComplianceAuditService.class), new ObjectMapper());

        var conf = svc.readConfig();
        assertTrue(conf.h5GuideEnabled());
        assertEquals("https://mp.weixin.qq.com/pay", conf.h5PayUrl());
        assertEquals("https://cdn.example.com/qr.png", conf.h5QrUrl());
        assertEquals("去公众号付", conf.h5GuideTitle());

        var snapshot = svc.publicSnapshot();
        assertEquals(true, snapshot.get("h5GuideEnabled"));
        assertEquals("去公众号付", snapshot.get("h5GuideTitle"));
        assertEquals("扫码支付", snapshot.get("h5GuideDesc"));
    }
}
