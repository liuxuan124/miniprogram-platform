package com.miniprogram.config;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.Getter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * 微信官方虚拟支付（道具直购 short_series_goods）运行时配置。
 * 所有敏感密钥均从环境变量注入，严禁硬编码。
 */
@Slf4j
@Getter
@Component
public class WxVirtualPayConfig {

    @Value("${wx.virtual-pay.enabled:false}")
    private boolean enabled;

    /** 微信公众平台「虚拟支付 -> 基本配置」中的应用 ID（offerId） */
    @Value("${wx.virtual-pay.offer-id:}")
    private String offerId;

    /** 微信虚拟支付 AppKey（正式环境或沙箱环境对应密钥） */
    @Value("${wx.virtual-pay.app-key:}")
    private String appKey;

    /** 0=正式环境，1=沙箱环境 */
    @Value("${wx.virtual-pay.env:0}")
    private int env;

    /** 微信消息推送校验 Token（用于虚拟支付发货回调 SHA1 验签） */
    @Value("${wx.virtual-pay.token:}")
    private String token;

    /**
     * 本地商品 ID -> 微信虚拟支付道具 ID 映射（JSON 格式，如 {"51":"starter_kit_990","16":"annual_vip_168"}）。
     * 未显式配置时默认回退为 prod_{productId}。
     */
    @Value("${wx.virtual-pay.product-map:}")
    private String productMapJson;

    private final ObjectMapper objectMapper = new ObjectMapper();

    public boolean isReady() {
        return enabled && StringUtils.hasText(offerId) && StringUtils.hasText(appKey);
    }

    public String resolveWxGoodsId(Long productId) {
        if (productId == null) {
            return "";
        }
        Map<String, String> map = parseProductMap();
        String mapped = map.get(String.valueOf(productId));
        if (StringUtils.hasText(mapped)) {
            return mapped.trim();
        }
        return "prod_" + productId;
    }

    private Map<String, String> parseProductMap() {
        if (!StringUtils.hasText(productMapJson)) {
            return Collections.emptyMap();
        }
        try {
            Map<String, Object> raw = objectMapper.readValue(productMapJson, new TypeReference<>() {});
            Map<String, String> out = new HashMap<>();
            if (raw != null) {
                raw.forEach((k, v) -> {
                    if (k != null && v != null) {
                        out.put(String.valueOf(k).trim(), String.valueOf(v).trim());
                    }
                });
            }
            return out;
        } catch (Exception e) {
            log.warn("parse wx.virtual-pay.product-map failed: {}", e.getMessage());
            return Collections.emptyMap();
        }
    }
}
