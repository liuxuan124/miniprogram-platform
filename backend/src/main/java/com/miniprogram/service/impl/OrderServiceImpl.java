package com.miniprogram.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.common.MoneyUtils;
import com.miniprogram.common.PageResult;
import com.miniprogram.dto.*;
import com.miniprogram.entity.*;
import com.miniprogram.mapper.*;
import com.miniprogram.product.ProductTypes;
import com.miniprogram.service.MembershipAccessService;
import com.miniprogram.service.OrderService;
import com.miniprogram.service.PaymentService;
import com.miniprogram.service.RefundService;
import com.miniprogram.service.SubscribeMessageService;
import com.miniprogram.service.UserNoticeService;
import com.miniprogram.compliance.CommerceVirtualRefundService;
import com.miniprogram.compliance.IosVirtualPayPolicyService;
import com.miniprogram.support.FeatureModuleGuard;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Collectors;

/**
 * 订单 Service 实现
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OrderServiceImpl extends BaseServiceImpl<OrderMapper, Order>
        implements OrderService {

    private final OrderItemMapper orderItemMapper;
    private final ProductMapper productMapper;
    private final ProductSkuMapper productSkuMapper;
    private final PaymentMapper paymentMapper;
    private final RefundMapper refundMapper;
    private final RefundService refundService;
    private final PaymentService paymentService;
    private final UserNoticeService userNoticeService;
    private final SubscribeMessageService subscribeMessageService;
    private final MiniProgramUserMapper miniProgramUserMapper;
    private final UserCouponMapper userCouponMapper;
    private final CouponMapper couponMapper;
    private final CouponEffectMapper couponEffectMapper;
    private final ObjectMapper objectMapper;
    private final FeatureModuleGuard featureModuleGuard;
    private final MembershipAccessService membershipAccessService;
    private final IosVirtualPayPolicyService iosVirtualPayPolicyService;
    private final CommerceVirtualRefundService commerceVirtualRefundService;
    /** 客服 IM 桥接：发货时自动往会话推物流卡（V125） */
    private final com.miniprogram.service.ImEventBridgeService imEventBridgeService;

    /**
     * 订单状态机合法流转
     */
    private static final java.util.Map<String, List<String>> STATE_TRANSITIONS = java.util.Map.of(
            "pending_payment", List.of("paid", "completed", "closed"),
            "paid", List.of("shipped", "completed", "refunding"),
            "shipped", List.of("completed"),
            "completed", List.of("refunding"),
            "refunding", List.of("refunded", "paid", "completed")
    );

    @Override
    @Transactional(rollbackFor = Exception.class)
    public OrderDetailVO createOrder(Long userId, OrderCreateDTO dto) {
        // 1. 生成订单号
        String orderNo = generateOrderNo();

        // 2. 构建订单项 & 校验库存 & 计算金额
        BigDecimal totalAmount = BigDecimal.ZERO;
        List<OrderItem> orderItems = new ArrayList<>();
        List<Product> gateProducts = new ArrayList<>();
        boolean hasPhysicalProduct = false;
        boolean productModuleOn = featureModuleGuard.isEnabled("product");

        for (OrderItemDTO itemDTO : dto.getItems()) {
            if (itemDTO.getProductId() == null || itemDTO.getProductId() <= 0) {
                throw new BusinessException(500401, "商品ID无效，请从商城重新进入下单");
            }
            Product product = productMapper.selectById(itemDTO.getProductId());
            if (product == null) {
                throw new BusinessException(500401, "商品不存在: " + itemDTO.getProductId());
            }
            if (!"on_sale".equals(product.getStatus())) {
                throw new BusinessException(500201, "商品已下架: " + product.getName());
            }
            gateProducts.add(product);
            boolean membership = ProductTypes.isMembership(product.getProductType(), product.getProductTypes());
            if (!productModuleOn && !membership) {
                throw new BusinessException(200301, "功能暂未开放");
            }
            boolean digitalProduct = membership
                    || ProductTypes.isVirtual(product.getProductType(), product.getProductTypes());
            if ("physical".equalsIgnoreCase(product.getProductType()) && !membership) {
                hasPhysicalProduct = true;
            }
            BigDecimal price = product.getPrice();
            String productName = product.getName();
            String productImage = product.getMainImage();
            String skuName = null;
            int availableStock = product.getStock();

            // SKU处理
            if (itemDTO.getSkuId() != null) {
                ProductSku sku = productSkuMapper.selectById(itemDTO.getSkuId());
                if (sku == null || !sku.getProductId().equals(product.getId())) {
                    throw new BusinessException(500401, "商品SKU不存在");
                }
                if (sku.getStatus() != 1) {
                    throw new BusinessException(500201, "SKU已禁用");
                }
                price = sku.getPrice();
                skuName = sku.getSkuName();
                availableStock = sku.getStock();
            } else {
                price = membershipAccessService.applyShopPrice(userId, product, price);
            }

            // 库存校验
            if (!digitalProduct && availableStock < itemDTO.getQuantity()) {
                throw new BusinessException(600202, "库存不足: " + productName);
            }

            BigDecimal subtotal = price.multiply(BigDecimal.valueOf(itemDTO.getQuantity()));
            totalAmount = totalAmount.add(subtotal);

            OrderItem orderItem = new OrderItem();
            orderItem.setProductId(product.getId());
            orderItem.setSkuId(itemDTO.getSkuId());
            orderItem.setProductName(productName);
            orderItem.setSkuName(skuName);
            orderItem.setProductImage(productImage);
            orderItem.setPrice(price);
            orderItem.setQuantity(itemDTO.getQuantity());
            orderItem.setSubtotal(subtotal);
            orderItems.add(orderItem);
        }

        if (hasPhysicalProduct && dto.getAddressSnapshot() == null) {
            throw new BusinessException(600203, "实体商品必须填写收货地址");
        }

        iosVirtualPayPolicyService.assertCanCreateOrder(userId, dto.getClientPlatform(), gateProducts);

        // 3. 扣减库存（原子条件更新，防超卖）
        for (OrderItem item : orderItems) {
            Product product = productMapper.selectById(item.getProductId());
            if (ProductTypes.isVirtual(product.getProductType(), product.getProductTypes())) {
                productMapper.increaseSales(product.getId(), item.getQuantity());
                continue;
            }
            if (item.getSkuId() != null) {
                int skuOk = productSkuMapper.deductStock(item.getSkuId(), item.getQuantity());
                if (skuOk == 0) {
                    throw new BusinessException(600202, "商品库存不足：" + product.getName());
                }
            }
            int ok = productMapper.deductStock(product.getId(), item.getQuantity());
            if (ok == 0) {
                throw new BusinessException(600202, "商品库存不足：" + product.getName());
            }
        }

        // 4. 优惠券
        BigDecimal discountAmount = BigDecimal.ZERO;
        UserCoupon usedUserCoupon = null;
        if (dto.getUserCouponId() != null) {
            usedUserCoupon = userCouponMapper.selectById(dto.getUserCouponId());
            if (usedUserCoupon == null || !Objects.equals(usedUserCoupon.getUserId(), userId)) {
                throw new BusinessException(400201, "优惠券不存在或不属于当前用户");
            }
            if (!"unused".equalsIgnoreCase(String.valueOf(usedUserCoupon.getStatus()))) {
                throw new BusinessException(400201, "优惠券已使用或不可用");
            }
            Coupon coupon = couponMapper.selectById(usedUserCoupon.getCouponId());
            if (coupon == null) {
                throw new BusinessException(400201, "优惠券模板不存在");
            }
            LocalDateTime now = LocalDateTime.now();
            if (coupon.getStartTime() != null && coupon.getStartTime().isAfter(now)) {
                throw new BusinessException(400201, "优惠券尚未开始");
            }
            if (coupon.getEndTime() != null && coupon.getEndTime().isBefore(now)) {
                throw new BusinessException(400201, "优惠券已过期");
            }
            BigDecimal minAmount = coupon.getMinOrderAmount() == null ? BigDecimal.ZERO : coupon.getMinOrderAmount();
            if (totalAmount.compareTo(minAmount) < 0) {
                throw new BusinessException(400201, "未达到优惠券使用门槛");
            }
            // scope 校验：product / category（简单包含）
            if ("product".equalsIgnoreCase(coupon.getScope()) && StringUtils.hasText(coupon.getScopeIds())) {
                java.util.Set<String> allow = java.util.Arrays.stream(coupon.getScopeIds().split(","))
                        .map(String::trim).filter(StringUtils::hasText).collect(Collectors.toSet());
                boolean hit = orderItems.stream().anyMatch(i -> allow.contains(String.valueOf(i.getProductId())));
                if (!hit) {
                    throw new BusinessException(400201, "优惠券不适用于当前商品");
                }
            }
            discountAmount = calcCouponDiscount(coupon, totalAmount);
            if (discountAmount.compareTo(totalAmount) > 0) {
                discountAmount = totalAmount;
            }
        }

        BigDecimal payAmount = MoneyUtils.normalizeYuan(
                totalAmount.subtract(discountAmount).max(BigDecimal.ZERO));
        totalAmount = MoneyUtils.normalizeYuan(totalAmount);
        discountAmount = MoneyUtils.normalizeYuan(discountAmount);

        // 5. 创建订单
        Order order = new Order();
        order.setOrderNo(orderNo);
        order.setUserId(userId);
        order.setTotalAmount(totalAmount);
        order.setPayAmount(payAmount);
        order.setDiscountAmount(discountAmount);
        order.setFreightAmount(BigDecimal.ZERO);
        order.setStatus("pending_payment");
        order.setFulfillmentType(hasPhysicalProduct ? "physical" : "virtual");
        if (StringUtils.hasText(dto.getClientPlatform())) {
            order.setClientPlatform(dto.getClientPlatform().trim());
        }
        if (!hasPhysicalProduct) {
            String consentVer = StringUtils.hasText(dto.getVirtualRefundConsentVersion())
                    ? dto.getVirtualRefundConsentVersion().trim()
                    : commerceVirtualRefundService.consentClauseVersion();
            order.setVirtualRefundConsentVersion(consentVer);
        }
        boolean anyAutoFulfill = orderItems.stream().anyMatch(item -> {
            Product p = productMapper.selectById(item.getProductId());
            if (p == null) return false;
            if (ProductTypes.isMembership(p.getProductType(), p.getProductTypes())) return true;
            return Integer.valueOf(1).equals(p.getAutoFulfill());
        });
        // 纯虚拟且存在可自动履约数字商品/会员时，支付后自动完成
        order.setAutoFulfill(!hasPhysicalProduct && anyAutoFulfill);
        order.setRemark(dto.getRemark());
        order.setAddressSnapshot(toJsonString(dto.getAddressSnapshot()));
        order.setSourceContentId(dto.getSourceContentId());
        order.setChannelId(dto.getChannelId());
        order.setUserCouponId(dto.getUserCouponId());
        this.save(order);

        // 6. 核销优惠券
        if (usedUserCoupon != null) {
            usedUserCoupon.setStatus("used");
            usedUserCoupon.setUsedAt(LocalDateTime.now());
            usedUserCoupon.setOrderId(order.getId());
            userCouponMapper.updateById(usedUserCoupon);
            CouponEffect effect = new CouponEffect();
            effect.setCouponId(usedUserCoupon.getCouponId());
            effect.setUserCouponId(usedUserCoupon.getId());
            effect.setUserId(userId);
            effect.setOrderId(order.getId());
            effect.setOrderNo(orderNo);
            effect.setAction("use");
            effect.setDiscountAmount(discountAmount);
            effect.setOrderPayAmount(payAmount);
            effect.setCreateTime(LocalDateTime.now());
            couponEffectMapper.insert(effect);
        }

        // 7. 保存订单项
        for (OrderItem item : orderItems) {
            item.setOrderId(order.getId());
            orderItemMapper.insert(item);
        }

        // 8. 创建支付记录
        Payment payment = new Payment();
        payment.setOrderId(order.getId());
        payment.setPayMethod("wechat");
        payment.setAmount(order.getPayAmount());
        payment.setStatus("pending");
        paymentMapper.insert(payment);

        return convertToDetailVO(order);
    }

    private BigDecimal calcCouponDiscount(Coupon coupon, BigDecimal totalAmount) {
        if (coupon.getValue() == null) return BigDecimal.ZERO;
        String type = String.valueOf(coupon.getType() == null ? "fixed" : coupon.getType()).toLowerCase();
        if ("percent".equals(type) || "discount".equals(type)) {
            BigDecimal rate = coupon.getValue();
            // 9 = 九折；0.9 = 九折
            if (rate.compareTo(BigDecimal.ONE) > 0) {
                rate = rate.movePointLeft(1);
            }
            if (rate.compareTo(BigDecimal.ZERO) <= 0 || rate.compareTo(BigDecimal.ONE) >= 0) {
                return BigDecimal.ZERO;
            }
            return totalAmount.multiply(BigDecimal.ONE.subtract(rate)).setScale(2, RoundingMode.HALF_UP);
        }
        return coupon.getValue().min(totalAmount).setScale(2, RoundingMode.HALF_UP);
    }

    @Override
    public PageResult<OrderDetailVO> listUserOrders(Long userId, OrderQueryDTO query) {
        Page<Order> page = new Page<>(query.getCurrent(), query.getSize());
        LambdaQueryWrapper<Order> wrapper = new LambdaQueryWrapper<Order>()
                .eq(Order::getUserId, userId)
                .eq(StringUtils.hasText(query.getStatus()), Order::getStatus, query.getStatus())
                .orderByDesc(Order::getCreatedAt);
        this.page(page, wrapper);
        return convertPageToVO(page);
    }

    @Override
    public PageResult<OrderDetailVO> listAdminOrders(OrderQueryDTO query) {
        Page<Order> page = new Page<>(query.getCurrent(), query.getSize());
        LambdaQueryWrapper<Order> wrapper = new LambdaQueryWrapper<Order>()
                .like(StringUtils.hasText(query.getOrderNo()), Order::getOrderNo, query.getOrderNo())
                .eq(query.getIsTest() != null, Order::getIsTest, query.getIsTest())
                .eq(query.getUserId() != null, Order::getUserId, query.getUserId())
                .eq(StringUtils.hasText(query.getStatus()), Order::getStatus, query.getStatus())
                .ge(query.getStartDate() != null, Order::getCreatedAt,
                        query.getStartDate() != null ? query.getStartDate().atStartOfDay() : null)
                .le(query.getEndDate() != null, Order::getCreatedAt,
                        query.getEndDate() != null ? query.getEndDate().atTime(LocalTime.MAX) : null)
                .orderByDesc(Order::getCreatedAt);
        if (StringUtils.hasText(query.getKeyword())) {
            String kw = query.getKeyword().trim();
            java.util.List<Long> orderIdsByProduct = orderItemMapper.selectList(new LambdaQueryWrapper<OrderItem>()
                            .like(OrderItem::getProductName, kw))
                    .stream()
                    .map(OrderItem::getOrderId)
                    .filter(java.util.Objects::nonNull)
                    .distinct()
                    .toList();
            wrapper.and(w -> {
                w.like(Order::getOrderNo, kw);
                if (kw.matches("\\d{1,18}")) {
                    try {
                        w.or().eq(Order::getUserId, Long.parseLong(kw));
                    } catch (NumberFormatException ignored) {
                        // ignore
                    }
                }
                if (!orderIdsByProduct.isEmpty()) {
                    w.or().in(Order::getId, orderIdsByProduct);
                }
            });
        }
        this.page(page, wrapper);
        return convertPageToVO(page);
    }

    @Override
    public OrderDetailVO getOrderDetail(Long id) {
        Order order = getExistingOrder(id);
        return convertToDetailVO(order);
    }

    @Override
    public OrderDetailVO getUserOrderDetail(Long userId, Long id) {
        Order order = getExistingOrder(id);
        if (!Objects.equals(order.getUserId(), userId)) {
            throw new BusinessException(600401, "订单不存在");
        }
        return convertToDetailVO(order);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void cancelOrder(Long userId, Long id) {
        Order order = getExistingOrder(id);
        if (!order.getUserId().equals(userId)) {
            throw new BusinessException(600401, "订单不存在");
        }
        validateTransition(order.getStatus(), "closed");

        paymentService.closeWxPayIfPending(order);

        // 恢复库存
        restoreStock(order.getId());

        // 退还下单时核销的优惠券：未付款取消 / 超时关单都必须把券还给买家，
        // 否则券被永久标 used（createOrder 只核销、cancelOrder 原来不回滚）= 吞券。
        restoreCouponIfNeeded(order);

        order.setStatus("closed");
        this.updateById(order);
    }

    /** 取消/关单时把本单核销的优惠券恢复为可用（幂等：仅 used 且归属本单才回滚）。 */
    private void restoreCouponIfNeeded(Order order) {
        if (order == null || order.getUserCouponId() == null) {
            return;
        }
        UserCoupon uc = userCouponMapper.selectById(order.getUserCouponId());
        if (uc == null || !"used".equalsIgnoreCase(String.valueOf(uc.getStatus()))) {
            return;
        }
        // 仅当这张券就是被本单核销的才回滚，避免误放他人券
        if (order.getId() != null && !order.getId().equals(uc.getOrderId())) {
            return;
        }
        uc.setStatus("unused");
        uc.setUsedAt(null);
        uc.setOrderId(null);
        userCouponMapper.updateById(uc);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void confirmOrder(Long userId, Long id) {
        Order order = getExistingOrder(id);
        if (!order.getUserId().equals(userId)) {
            throw new BusinessException(600401, "订单不存在");
        }
        validateTransition(order.getStatus(), "completed");

        order.setStatus("completed");
        this.updateById(order);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public RefundVO applyRefund(Long userId, Long id, RefundApplyDTO dto) {
        Order order = getExistingOrder(id);
        if (!order.getUserId().equals(userId)) {
            throw new BusinessException(600401, "订单不存在");
        }
        validateTransition(order.getStatus(), "refunding");

        BigDecimal requestAmount = dto.getAmount() != null ? dto.getAmount() : order.getPayAmount();
        requestAmount = MoneyUtils.normalizeYuan(requestAmount);
        BigDecimal alreadyRefunded = refundMapper.selectList(new LambdaQueryWrapper<Refund>()
                        .eq(Refund::getOrderId, order.getId())
                        .in(Refund::getStatus, java.util.List.of("success", "pending", "approved")))
                .stream()
                .map(Refund::getAmount)
                .filter(java.util.Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal remaining = MoneyUtils.normalizeYuan(order.getPayAmount()).subtract(alreadyRefunded);
        if (requestAmount.compareTo(BigDecimal.ZERO) <= 0 || requestAmount.compareTo(remaining) > 0) {
            throw new BusinessException(600203, "退款金额无效，可退余额：" + remaining);
        }

        // 记录退款前原状态：必须在 setStatus("refunding") 之前取，否则拒绝退款后
        // restoreOrderAfterRefundRejected 会把状态「恢复」成 refunding，订单永久卡死。
        String statusBeforeRefund = order.getStatus();

        // 更新订单状态
        order.setStatus("refunding");
        this.updateById(order);

        // 创建退款记录
        Refund refund = new Refund();
        refund.setOrderId(order.getId());
        refund.setRefundNo(generateRefundNo());
        refund.setAmount(requestAmount);
        refund.setReason(dto.getReason());
        refund.setOrderStatusBefore(statusBeforeRefund);
        refund.setStatus("pending");
        refundMapper.insert(refund);

        RefundVO vo = new RefundVO();
        BeanUtils.copyProperties(refund, vo);
        vo.setStatusDesc(RefundVO.getStatusDesc(refund.getStatus()));
        return vo;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void shipOrder(Long id, OrderShipDTO dto) {
        Order order = getExistingOrder(id);
        String deliveryType = StringUtils.hasText(dto.getDeliveryType())
                ? dto.getDeliveryType().toLowerCase()
                : order.getFulfillmentType();
        if ("virtual".equals(deliveryType)) {
            if (!StringUtils.hasText(dto.getVirtualDeliveryContent())) {
                throw new BusinessException(600203, "请填写虚拟发货说明");
            }
            validateTransition(order.getStatus(), "shipped");
            order.setStatus("shipped");
            order.setFulfillmentType("virtual");
            order.setVirtualDeliveryContent(dto.getVirtualDeliveryContent().trim());
        } else {
            if (!StringUtils.hasText(dto.getLogisticsCompany()) || !StringUtils.hasText(dto.getLogisticsNo())) {
                throw new BusinessException(600203, "物流公司和物流单号不能为空");
            }
            validateTransition(order.getStatus(), "shipped");
            order.setStatus("shipped");
            order.setFulfillmentType("physical");
            order.setLogisticsCompany(dto.getLogisticsCompany());
            order.setLogisticsNo(dto.getLogisticsNo());
        }
        order.setShippedAt(LocalDateTime.now());
        this.updateById(order);
        try {
            userNoticeService.notifyOrderShipped(order);
        } catch (Exception e) {
            log.warn("发货站内通知失败 orderNo={}", order.getOrderNo(), e);
        }
        try {
            java.util.Map<String, Object> payload = new java.util.HashMap<>();
            payload.put("orderNo", order.getOrderNo());
            payload.put("orderId", order.getId());
            payload.put("productName", firstShippedProductName(order.getId()));
            payload.put("time", java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")
                    .format(order.getShippedAt() == null ? LocalDateTime.now() : order.getShippedAt()));
            payload.put("statusText", "已发货");
            payload.put("remark", StringUtils.hasText(order.getVirtualDeliveryContent())
                    ? "请在客服对话查看发货内容"
                    : (StringUtils.hasText(order.getLogisticsNo()) ? "运单 " + order.getLogisticsNo() : "请查看订单详情"));
            subscribeMessageService.enqueue(order.getUserId(), "order_shipped", order.getOrderNo(), payload);
        } catch (Exception e) {
            log.warn("发货订阅消息失败 orderNo={}", order.getOrderNo(), e);
        }
        // 客服 IM：把物流卡直接推进买家的开放会话（内部已 try-catch，不会影响发货）
        imEventBridgeService.onOrderShipped(order);
    }

    private String firstShippedProductName(Long orderId) {
        try {
            java.util.List<OrderItem> items = orderItemMapper.selectList(new LambdaQueryWrapper<OrderItem>()
                    .eq(OrderItem::getOrderId, orderId)
                    .last("LIMIT 1"));
            if (items != null && !items.isEmpty() && StringUtils.hasText(items.get(0).getProductName())) {
                return items.get(0).getProductName();
            }
        } catch (Exception ignored) {}
        return "订单商品";
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void approveRefund(Long orderId, RefundApproveDTO dto) {
        Order order = getExistingOrder(orderId);

        // 查找退款记录
        Refund refund = refundMapper.selectOne(new LambdaQueryWrapper<Refund>()
                .eq(Refund::getOrderId, orderId)
                .eq(Refund::getStatus, "pending")
                .orderByDesc(Refund::getCreatedAt)
                .last("LIMIT 1"));

        if (refund == null) {
            throw new BusinessException(700401, "支付记录不存在");
        }

        if (dto.getApproved()) {
            // 同意退款
            refund.setStatus("approved");
            refundMapper.updateById(refund);

            // 执行退款
            refundService.executeRefund(refund.getId());
        } else {
            // 拒绝退款
            refund.setStatus("rejected");
            refundMapper.updateById(refund);

            restoreOrderAfterRefundRejected(order, refund);
        }
    }

    private void restoreOrderAfterRefundRejected(Order order, Refund refund) {
        String target = StringUtils.hasText(refund.getOrderStatusBefore()) ? refund.getOrderStatusBefore() : "paid";
        if (!Objects.equals(order.getStatus(), target)) {
            validateTransition(order.getStatus(), target);
            order.setStatus(target);
            this.updateById(order);
        }
    }

    @Override
    public OrderStatisticsVO getOrderStatistics() {
        LocalDate now = LocalDate.now();
        LocalDate monthStart = now.withDayOfMonth(1);
        LocalDate prevMonthStart = monthStart.minusMonths(1);
        LocalDate prevMonthEnd = monthStart.minusDays(1);

        LocalDateTime todayStartDt = now.atStartOfDay();
        LocalDateTime monthStartDt = monthStart.atStartOfDay();
        LocalDateTime nowDt = now.atTime(LocalTime.MAX);
        LocalDateTime prevMonthStartDt = prevMonthStart.atStartOfDay();
        LocalDateTime prevMonthEndDt = prevMonthEnd.atTime(LocalTime.MAX);

        // 已支付状态的订单（包含后续流转态）
        List<String> paidStatuses = Arrays.asList("paid", "shipped", "completed");

        // —— 运营看板（金额按支付时间；笔数前端用列表 total 对齐）——
        Long todayOrderCount = baseMapper.selectCount(new LambdaQueryWrapper<Order>()
                .ge(Order::getCreatedAt, todayStartDt)
                .le(Order::getCreatedAt, nowDt));
        BigDecimal todaySalesAmount = sumPayAmountByPaidAt(paidStatuses, todayStartDt, nowDt);

        Long pendingPaymentCount = baseMapper.selectCount(new LambdaQueryWrapper<Order>()
                .eq(Order::getStatus, "pending_payment"));
        Long pendingShipCount = baseMapper.selectCount(new LambdaQueryWrapper<Order>()
                .eq(Order::getStatus, "paid"));
        Long shippedCount = baseMapper.selectCount(new LambdaQueryWrapper<Order>()
                .eq(Order::getStatus, "shipped"));
        Long refundingCount = baseMapper.selectCount(new LambdaQueryWrapper<Order>()
                .eq(Order::getStatus, "refunding"));

        // —— 财务看板 ——
        BigDecimal monthIncome = sumPayAmountByPaidAt(paidStatuses, monthStartDt, nowDt);
        BigDecimal lastMonthIncome = sumPayAmountByPaidAt(paidStatuses, prevMonthStartDt, prevMonthEndDt);

        List<String> pendingStatuses = Arrays.asList("paid", "shipped");
        BigDecimal pendingSettleAmount = sumPayAmount(pendingStatuses, null, null);
        Long pendingSettleCount = baseMapper.selectCount(new LambdaQueryWrapper<Order>()
                .in(Order::getStatus, pendingStatuses));

        List<String> refundedStatus = Arrays.asList("refunded");
        BigDecimal monthRefundAmount = sumPayAmount(refundedStatus, monthStartDt, nowDt);
        Long monthRefundCount = baseMapper.selectCount(new LambdaQueryWrapper<Order>()
                .in(Order::getStatus, refundedStatus)
                .ge(Order::getCreatedAt, monthStartDt)
                .le(Order::getCreatedAt, nowDt));
        Long monthPaidCount = baseMapper.selectCount(new LambdaQueryWrapper<Order>()
                .in(Order::getStatus, paidStatuses)
                .ge(Order::getCreatedAt, monthStartDt)
                .le(Order::getCreatedAt, nowDt));

        BigDecimal payFeeRate = new BigDecimal("0.6");
        BigDecimal platformFee = monthIncome.multiply(payFeeRate)
                .divide(new BigDecimal("100"), 2, RoundingMode.HALF_UP);

        OrderStatisticsVO vo = new OrderStatisticsVO();
        vo.setTodayOrderCount(todayOrderCount != null ? todayOrderCount.intValue() : 0);
        vo.setTodaySalesAmount(todaySalesAmount);
        vo.setPendingPaymentCount(pendingPaymentCount != null ? pendingPaymentCount.intValue() : 0);
        vo.setPendingShipCount(pendingShipCount != null ? pendingShipCount.intValue() : 0);
        vo.setShippedCount(shippedCount != null ? shippedCount.intValue() : 0);
        vo.setRefundingCount(refundingCount != null ? refundingCount.intValue() : 0);

        vo.setMonthIncome(monthIncome);
        vo.setLastMonthIncome(lastMonthIncome);
        vo.setIncomeChangeRate(calcChangeRate(monthIncome, lastMonthIncome));
        vo.setPendingSettleAmount(pendingSettleAmount);
        vo.setPendingSettleCount(pendingSettleCount != null ? pendingSettleCount.intValue() : 0);
        vo.setMonthRefundAmount(monthRefundAmount);
        vo.setMonthRefundCount(monthRefundCount != null ? monthRefundCount.intValue() : 0);
        BigDecimal refundRate = (monthPaidCount != null && monthPaidCount > 0)
                ? BigDecimal.valueOf(monthRefundCount != null ? monthRefundCount : 0)
                        .multiply(new BigDecimal("100"))
                        .divide(BigDecimal.valueOf(monthPaidCount), 1, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        vo.setRefundRate(refundRate);
        vo.setPlatformFee(platformFee);
        vo.setPayFeeRate(payFeeRate);
        return vo;
    }

    /** 按状态 + 时间区间求实付金额和；statuses 为 null 表示不限状态 */
    private BigDecimal sumPayAmount(List<String> statuses, LocalDateTime start, LocalDateTime end) {
        LambdaQueryWrapper<Order> wrapper = new LambdaQueryWrapper<>();
        if (statuses != null && !statuses.isEmpty()) {
            wrapper.in(Order::getStatus, statuses);
        }
        if (start != null) wrapper.ge(Order::getCreatedAt, start);
        if (end != null) wrapper.le(Order::getCreatedAt, end);
        List<Order> orders = baseMapper.selectList(wrapper);
        return orders.stream()
                .map(o -> o.getPayAmount() == null ? BigDecimal.ZERO : o.getPayAmount())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** 成交额：优先按支付时间 paidAt；无支付时间时回退 createdAt（兼容历史数据） */
    private BigDecimal sumPayAmountByPaidAt(List<String> statuses, LocalDateTime start, LocalDateTime end) {
        LambdaQueryWrapper<Order> wrapper = new LambdaQueryWrapper<>();
        if (statuses != null && !statuses.isEmpty()) {
            wrapper.in(Order::getStatus, statuses);
        }
        // paidAt 落在区间，或 paidAt 为空但 createdAt 落在区间
        if (start != null && end != null) {
            wrapper.and(w -> w
                    .between(Order::getPaidAt, start, end)
                    .or(i -> i.isNull(Order::getPaidAt)
                            .ge(Order::getCreatedAt, start)
                            .le(Order::getCreatedAt, end)));
        } else if (start != null) {
            wrapper.and(w -> w
                    .ge(Order::getPaidAt, start)
                    .or(i -> i.isNull(Order::getPaidAt).ge(Order::getCreatedAt, start)));
        } else if (end != null) {
            wrapper.and(w -> w
                    .le(Order::getPaidAt, end)
                    .or(i -> i.isNull(Order::getPaidAt).le(Order::getCreatedAt, end)));
        }
        List<Order> orders = baseMapper.selectList(wrapper);
        return orders.stream()
                .map(o -> o.getPayAmount() == null ? BigDecimal.ZERO : o.getPayAmount())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** 环比变化率：previous 为 0 或 null 时返回 null（前端显示 —） */
    private BigDecimal calcChangeRate(BigDecimal current, BigDecimal previous) {
        if (previous == null || previous.compareTo(BigDecimal.ZERO) == 0) {
            return null;
        }
        if (current == null) return BigDecimal.ZERO;
        return current.subtract(previous)
                .multiply(new BigDecimal("100"))
                .divide(previous, 1, RoundingMode.HALF_UP);
    }

    // ==================== 私有方法 ====================

    private Order getExistingOrder(Long id) {
        Order order = this.getById(id);
        if (order == null) {
            throw new BusinessException(600401, "订单不存在");
        }
        return order;
    }

    private void validateTransition(String from, String to) {
        List<String> allowed = STATE_TRANSITIONS.get(from);
        if (allowed == null || !allowed.contains(to)) {
            throw new BusinessException(600201, "订单状态错误，不允许从 " + from + " 转换到 " + to);
        }
    }

    private void restoreStock(Long orderId) {
        List<OrderItem> items = orderItemMapper.selectList(
                new LambdaQueryWrapper<OrderItem>().eq(OrderItem::getOrderId, orderId));
        for (OrderItem item : items) {
            Product product = productMapper.selectById(item.getProductId());
            if (product != null) {
                boolean digital = "digital".equalsIgnoreCase(product.getProductType())
                        || (StringUtils.hasText(product.getProductTypes())
                        && product.getProductTypes().toLowerCase().contains("digital")
                        && !product.getProductTypes().toLowerCase().contains("physical"));
                if (!digital) {
                    productMapper.restoreStock(product.getId(), item.getQuantity());
                }
            }
            if (item.getSkuId() != null) {
                productSkuMapper.restoreStock(item.getSkuId(), item.getQuantity());
            }
        }
    }

    private String generateOrderNo() {
        return "ORD" + LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmss"))
                + String.format("%04d", ThreadLocalRandom.current().nextInt(10000));
    }

    private String generateRefundNo() {
        return "REF" + LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmss"))
                + String.format("%04d", ThreadLocalRandom.current().nextInt(10000));
    }

    private PageResult<OrderDetailVO> convertPageToVO(Page<Order> page) {
        List<OrderDetailVO> voList = page.getRecords().stream()
                .map(this::convertToDetailVO)
                .toList();
        return new PageResult<>(voList, page.getTotal());
    }

    private OrderDetailVO convertToDetailVO(Order order) {
        OrderDetailVO vo = new OrderDetailVO();
        BeanUtils.copyProperties(order, vo);

        // 已有物流单号但状态仍为 paid 时，展示为已发货（兼容脏种子数据）
        String status = order.getStatus();
        if ("paid".equals(status) && StringUtils.hasText(order.getLogisticsNo())) {
            status = "shipped";
            vo.setStatus(status);
            if (vo.getShippedAt() == null && order.getUpdatedAt() != null) {
                vo.setShippedAt(order.getUpdatedAt().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
            }
        }
        vo.setStatusDesc(OrderDetailVO.getStatusDesc(status));
        DateTimeFormatter dateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
        vo.setPaidAt(order.getPaidAt() == null ? null : order.getPaidAt().format(dateTimeFormatter));
        if (vo.getShippedAt() == null) {
            vo.setShippedAt(order.getShippedAt() == null ? null : order.getShippedAt().format(dateTimeFormatter));
        }
        vo.setCreatedAt(order.getCreatedAt() == null ? null : order.getCreatedAt().format(dateTimeFormatter));
        vo.setUpdatedAt(order.getUpdatedAt() == null ? null : order.getUpdatedAt().format(dateTimeFormatter));

        // 用户昵称
        if (order.getUserId() != null) {
            MiniProgramUser user = miniProgramUserMapper.selectById(order.getUserId());
            if (user != null) {
                vo.setUserNickname(StringUtils.hasText(user.getNickname()) ? user.getNickname() : user.getPhone());
            }
        }

        // 支付方式 / 支付时间（订单 paidAt 为空时回落支付单）
        Payment payment = paymentMapper.selectOne(new LambdaQueryWrapper<Payment>()
                .eq(Payment::getOrderId, order.getId())
                .eq(Payment::getStatus, "success")
                .orderByDesc(Payment::getId)
                .last("LIMIT 1"));
        if (payment != null) {
            vo.setPaymentMethod(payment.getPayMethod());
            vo.setTransactionId(payment.getTransactionId());
            if (vo.getPaidAt() == null && payment.getPaidAt() != null) {
                vo.setPaidAt(payment.getPaidAt().format(dateTimeFormatter));
            }
        }

        // 退款中/已退款订单补齐真实退款原因，供后台审核抽屉展示
        if ("refunding".equals(status) || "refunded".equals(status)) {
            Refund latestRefund = refundMapper.selectOne(new LambdaQueryWrapper<Refund>()
                    .eq(Refund::getOrderId, order.getId())
                    .orderByDesc(Refund::getId)
                    .last("LIMIT 1"));
            if (latestRefund != null && StringUtils.hasText(latestRefund.getReason())) {
                vo.setRefundReason(latestRefund.getReason());
            }
        } else if ("paid".equals(order.getStatus()) || "shipped".equals(status) || "completed".equals(status)) {
            vo.setPaymentMethod("wechat");
        }

        // 地址快照
        if (StringUtils.hasText(order.getAddressSnapshot())) {
            try {
                vo.setAddressSnapshot(objectMapper.readValue(order.getAddressSnapshot(), AddressSnapshot.class));
            } catch (Exception e) {
                log.warn("地址快照解析失败", e);
            }
        }

        // 订单项
        List<OrderItem> items = orderItemMapper.selectList(
                new LambdaQueryWrapper<OrderItem>().eq(OrderItem::getOrderId, order.getId()));
        List<OrderItemVO> itemVOs = items.stream().map(item -> {
            OrderItemVO itemVO = new OrderItemVO();
            BeanUtils.copyProperties(item, itemVO);
            return itemVO;
        }).toList();
        vo.setItems(itemVOs);

        return vo;
    }

    private String toJsonString(Object obj) {
        if (obj == null) return null;
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            log.warn("JSON序列化失败", e);
            return null;
        }
    }
}
