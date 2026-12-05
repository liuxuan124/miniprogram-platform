package com.miniprogram.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * 微信支付下单响应 VO
 */
@Data
@Schema(description = "微信支付下单响应")
public class WxPayResponse {

    @Schema(description = "订单号")
    private String orderNo;

    @Schema(description = "微信预支付ID")
    private String prepayId;

    @Schema(description = "签名类型")
    private String signType;

    @Schema(description = "支付签名")
    private String paySign;

    @Schema(description = "随机字符串")
    private String nonceStr;

    @Schema(description = "时间戳")
    private String timeStamp;

    @Schema(description = "小程序appid")
    private String appId;

    @Schema(description = "支付通道：wx_pay（普通微信支付）| wx_virtual（微信官方虚拟支付）")
    private String payChannel;

    @Schema(description = "虚拟支付模式：short_series_goods")
    private String virtualPayMode;

    @Schema(description = "虚拟支付 signData JSON 字符串")
    private String signData;

    @Schema(description = "虚拟支付 paySig（HMAC-SHA256）")
    private String paySig;

    @Schema(description = "虚拟支付用户态 signature（HMAC-SHA256）")
    private String signature;
}
