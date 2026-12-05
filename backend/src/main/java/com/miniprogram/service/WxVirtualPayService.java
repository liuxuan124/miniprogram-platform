package com.miniprogram.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.config.WxVirtualPayConfig;
import com.miniprogram.dto.WxPayResponse;
import com.miniprogram.entity.Order;
import com.miniprogram.entity.OrderItem;
import com.miniprogram.entity.Product;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 微信官方虚拟支付（道具直购 short_series_goods）签名、session_key 缓存与回调验签服务。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WxVirtualPayService {

    public static final String MODE_GOODS = "short_series_goods";
    private static final String SESSION_KEY_PREFIX = "wx:session_key:";
    private static final Duration SESSION_KEY_TTL = Duration.ofDays(7);

    private final WxVirtualPayConfig config;
    private final StringRedisTemplate stringRedisTemplate;
    private final ObjectMapper objectMapper;

    public record DeliverNotifyEvent(String event, String outTradeNo, String wxPayOrderId, String rawBody) {}

    public void cacheSessionKey(Long userId, String sessionKey) {
        if (userId == null || !StringUtils.hasText(sessionKey)) {
            return;
        }
        try {
            stringRedisTemplate.opsForValue().set(SESSION_KEY_PREFIX + userId, sessionKey.trim(), SESSION_KEY_TTL);
        } catch (Exception e) {
            log.warn("缓存微信 session_key 失败 userId={}: {}", userId, e.getMessage());
        }
    }

    public String getSessionKey(Long userId) {
        if (userId == null) {
            return null;
        }
        try {
            return stringRedisTemplate.opsForValue().get(SESSION_KEY_PREFIX + userId);
        } catch (Exception e) {
            log.warn("读取微信 session_key 失败 userId={}: {}", userId, e.getMessage());
            return null;
        }
    }

    /**
     * 构造 wx.requestVirtualPayment（道具直购模式 short_series_goods）参数。
     * paySig = HMAC-SHA256(appKey, "requestVirtualPayment&" + signData)
     * signature = HMAC-SHA256(sessionKey, signData)
     */
    public WxPayResponse buildGoodsPayParams(Long userId, Order order, List<OrderItem> items, List<Product> products) {
        if (!config.isReady()) {
            throw new BusinessException(700202, "微信虚拟支付尚未配置完成");
        }
        String sessionKey = getSessionKey(userId);
        if (!StringUtils.hasText(sessionKey)) {
            throw new BusinessException(110101, "登录态已更新，请重新登录后再支付");
        }
        OrderItem firstItem = (items != null && !items.isEmpty()) ? items.get(0) : null;
        Long productId = firstItem != null ? firstItem.getProductId()
                : (products != null && !products.isEmpty() ? products.get(0).getId() : null);
        int buyQuantity = firstItem != null && firstItem.getQuantity() != null && firstItem.getQuantity() > 0
                ? firstItem.getQuantity() : 1;
        int goodsPriceFen = order.getPayAmount() == null ? 0
                : order.getPayAmount().multiply(BigDecimal.valueOf(100)).setScale(0, RoundingMode.HALF_UP).intValueExact();
        String wxGoodsId = config.resolveWxGoodsId(productId);

        Map<String, Object> signDataMap = new LinkedHashMap<>();
        signDataMap.put("offerId", config.getOfferId().trim());
        signDataMap.put("buyQuantity", buyQuantity);
        signDataMap.put("env", config.getEnv());
        signDataMap.put("currencyType", "CNY");
        signDataMap.put("productId", wxGoodsId);
        signDataMap.put("goodsPrice", goodsPriceFen);
        signDataMap.put("outTradeNo", order.getOrderNo());
        signDataMap.put("attach", String.valueOf(order.getId()));

        String signData;
        try {
            signData = objectMapper.writeValueAsString(signDataMap);
        } catch (Exception e) {
            throw new BusinessException(700201, "序列化虚拟支付参数失败");
        }

        String paySig = hmacSha256Hex(config.getAppKey().trim(), "requestVirtualPayment&" + signData);
        String signature = hmacSha256Hex(sessionKey, signData);

        WxPayResponse response = new WxPayResponse();
        response.setOrderNo(order.getOrderNo());
        response.setPayChannel("wx_virtual");
        response.setVirtualPayMode(MODE_GOODS);
        response.setSignData(signData);
        response.setPaySig(paySig);
        response.setSignature(signature);
        return response;
    }

    /** 微信消息推送 SHA1 验签（token + timestamp + nonce 字典序拼接） */
    public boolean verifyPushSignature(String signature, String timestamp, String nonce) {
        if (!StringUtils.hasText(config.getToken())
                || !StringUtils.hasText(signature)
                || !StringUtils.hasText(timestamp)
                || !StringUtils.hasText(nonce)) {
            return false;
        }
        String[] parts = new String[]{config.getToken().trim(), timestamp.trim(), nonce.trim()};
        Arrays.sort(parts);
        String joined = parts[0] + parts[1] + parts[2];
        String expected = sha1Hex(joined);
        return expected.equalsIgnoreCase(signature.trim());
    }

    public DeliverNotifyEvent parseDeliverEvent(String body) {
        if (!StringUtils.hasText(body)) {
            return null;
        }
        try {
            Map<String, Object> root = objectMapper.readValue(body, new TypeReference<>() {});
            String event = str(root.get("Event"));
            String outTradeNo = str(root.get("OutTradeNo"));
            String wxPayOrderId = str(root.get("WxPayOrderId"));
            if (!StringUtils.hasText(wxPayOrderId)) {
                wxPayOrderId = str(root.get("OrderId"));
            }
            Object goodsInfoObj = root.get("GoodsInfo");
            if (!StringUtils.hasText(outTradeNo) && goodsInfoObj instanceof Map<?, ?> gi) {
                outTradeNo = str(gi.get("OutTradeNo"));
            }
            if (!StringUtils.hasText(outTradeNo) && root.get("WeChatPayInfo") instanceof Map<?, ?> payInfo) {
                if (!StringUtils.hasText(wxPayOrderId)) {
                    wxPayOrderId = str(payInfo.get("MchOrderNo"));
                }
            }
            return new DeliverNotifyEvent(event, outTradeNo, wxPayOrderId, body);
        } catch (Exception e) {
            log.warn("解析微信虚拟支付回调失败: {}", e.getMessage());
            return null;
        }
    }

    public static String hmacSha256Hex(String key, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] bytes = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            return toHex(bytes);
        } catch (Exception e) {
            throw new IllegalStateException("HMAC-SHA256 failed", e);
        }
    }

    public static String sha1Hex(String text) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            return toHex(md.digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("SHA-1 failed", e);
        }
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }
}
