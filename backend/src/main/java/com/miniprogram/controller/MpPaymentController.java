package com.miniprogram.controller;

import com.miniprogram.service.PaymentService;
import com.miniprogram.service.RefundService;
import com.miniprogram.service.WxVirtualPayService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 微信支付回调接口（公开，无需认证）
 */
@Slf4j
@RestController
@RequestMapping("/api/v1/mp/payments")
@RequiredArgsConstructor
@Tag(name = "微信支付回调")
public class MpPaymentController {

    private final PaymentService paymentService;
    private final RefundService refundService;
    private final WxVirtualPayService wxVirtualPayService;

    @PostMapping(value = "/wx-notify", consumes = {MediaType.APPLICATION_JSON_VALUE, MediaType.TEXT_XML_VALUE})
    @Operation(summary = "微信支付回调通知")
    public String handleWxNotify(@RequestBody String data, HttpServletRequest request) {
        try {
            paymentService.handleWxNotify(
                    data,
                    request.getHeader("Wechatpay-Timestamp"),
                    request.getHeader("Wechatpay-Nonce"),
                    request.getHeader("Wechatpay-Signature"),
                    request.getHeader("Wechatpay-Serial")
            );
            return "{\"code\":\"SUCCESS\",\"message\":\"成功\"}";
        } catch (Exception e) {
            log.error("微信支付回调处理失败", e);
            return "{\"code\":\"FAIL\",\"message\":\"处理失败\"}";
        }
    }

    @PostMapping(value = "/wx-refund-notify", consumes = {MediaType.APPLICATION_JSON_VALUE, MediaType.TEXT_XML_VALUE})
    @Operation(summary = "微信退款回调通知")
    public String handleWxRefundNotify(@RequestBody String data, HttpServletRequest request) {
        try {
            refundService.handleWxRefundNotify(
                    data,
                    request.getHeader("Wechatpay-Timestamp"),
                    request.getHeader("Wechatpay-Nonce"),
                    request.getHeader("Wechatpay-Signature"),
                    request.getHeader("Wechatpay-Serial")
            );
            return "{\"code\":\"SUCCESS\",\"message\":\"成功\"}";
        } catch (Exception e) {
            log.error("微信退款回调处理失败", e);
            return "{\"code\":\"FAIL\",\"message\":\"处理失败\"}";
        }
    }

    @GetMapping("/wx-virtual-notify")
    @Operation(summary = "微信虚拟支付消息推送 URL 校验")
    public String verifyWxVirtualNotify(
            @RequestParam(required = false) String signature,
            @RequestParam(required = false) String timestamp,
            @RequestParam(required = false) String nonce,
            @RequestParam(required = false) String echostr) {
        if (wxVirtualPayService.verifyPushSignature(signature, timestamp, nonce)) {
            return echostr != null ? echostr : "";
        }
        log.warn("微信虚拟支付 URL 校验验签失败");
        return "invalid signature";
    }

    @PostMapping(value = "/wx-virtual-notify", consumes = {MediaType.APPLICATION_JSON_VALUE, MediaType.TEXT_PLAIN_VALUE, MediaType.ALL_VALUE})
    @Operation(summary = "微信虚拟支付道具发货推送回调")
    public String handleWxVirtualNotify(
            @RequestBody(required = false) String data,
            @RequestParam(required = false) String signature,
            @RequestParam(required = false) String timestamp,
            @RequestParam(required = false) String nonce) {
        try {
            paymentService.handleWxVirtualNotify(data, signature, timestamp, nonce);
            return "{\"ErrCode\":0,\"ErrMsg\":\"success\"}";
        } catch (Exception e) {
            log.error("微信虚拟支付回调处理失败", e);
            return "{\"ErrCode\":-1,\"ErrMsg\":\"fail\"}";
        }
    }
}
