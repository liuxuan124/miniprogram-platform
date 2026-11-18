package com.miniprogram.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 商品详情 VO
 */
@Data
@Schema(description = "商品详情")
public class ProductDetailVO {

    @Schema(description = "商品ID")
    private Long id;

    @Schema(description = "商品名称")
    private String name;

    @Schema(description = "分类ID")
    private Long categoryId;

    @Schema(description = "分类名称")
    private String categoryName;

    @Schema(description = "商品类型: physical/digital/service（主类型）")
    private String productType;

    @Schema(description = "商品类型列表（可多选）")
    private List<String> productTypes;

    @Schema(description = "详情模板ID（空=按 productType 自动分流；column_classic 等共 12 个变体）")
    private String detailTemplate;

    @Schema(description = "关联作者档案ID（可空）")
    private Long authorId;

    @Schema(description = "关联作者昵称（后台列表展示用；可空）")
    private String authorName;

    @Schema(description = "主图URL")
    private String mainImage;

    @Schema(description = "宣传视频URL（详情页首屏轮播首项，可空）")
    private String videoUrl;

    @Schema(description = "宣传视频封面图URL（为空则回退主图）")
    private String videoPosterUrl;

    @Schema(description = "图片列表")
    private List<String> images;

    @Schema(description = "简介")
    private String description;

    @Schema(description = "卖点列表(JSON字符串数组)，渲染为详情页「你将获得」")
    private List<String> gains;

    @Schema(description = "详情(富文本)")
    private String detail;

    @Schema(description = "售价")
    private BigDecimal price;

    @Schema(description = "原价")
    private BigDecimal originalPrice;

    @Schema(description = "会员价")
    private BigDecimal memberPrice;

    @Schema(description = "会员免费")
    private Integer memberFree;

    @Schema(description = "交付方式")
    private String deliveryMode;

    @Schema(description = "退款政策")
    private String refundPolicy;

    @Schema(description = "试读章数")
    private Integer previewChapters;

    @Schema(description = "当前用户是否已购（虚拟商品权益）")
    private Boolean purchased;

    @Schema(description = "总库存")
    private Integer stock;

    @Schema(description = "销量")
    private Integer sales;

    @Schema(description = "单位")
    private String unit;

    @Schema(description = "排序")
    private Integer sortOrder;

    @Schema(description = "状态: draft/on_sale/off_sale")
    private String status;

    @Schema(description = "定时上架时间")
    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    private LocalDateTime publishAt;

    @Schema(description = "支付后自动履约")
    private Integer autoFulfill;

    @Schema(description = "自动发货内容")
    private String fulfillContent;

    @Schema(description = "会员天数，0=终身")
    private Integer membershipDays;

    @Schema(description = "开通后的会员等级ID（旧字段，兼容）")
    private Long membershipLevelId;

    @Schema(description = "绑定的付费会员档ID（会员商品必填；一期无独立星球意图字段，平台/星球由 plan.scope 表达）")
    private Long membershipPlanId;

    @Schema(description = "买赠：赠送会员天数，0=不赠送")
    private Integer giftMembershipDays;

    @Schema(description = "买赠：赠送的星球社区ID")
    private String giftPlanetId;

    @Schema(description = "买赠：赠送星球天数")
    private Integer giftPlanetDays;

    @Schema(description = "SKU列表")
    private List<ProductSkuVO> skus;

    @Schema(description = "创建时间")
    private String createdAt;

    @Schema(description = "更新时间")
    private String updatedAt;

    @Schema(description = "当前客户端是否允许购买（iOS 虚拟商品等）")
    private Boolean canPurchase;

    @Schema(description = "不可购买时的提示文案")
    private String purchaseBlockReason;
}
