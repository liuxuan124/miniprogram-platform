package com.miniprogram.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.miniprogram.common.BusinessException;
import com.miniprogram.common.ErrorCode;
import com.miniprogram.common.PageResult;
import com.miniprogram.dto.*;
import com.miniprogram.entity.Author;
import com.miniprogram.entity.MembershipPlan;
import com.miniprogram.entity.Order;
import com.miniprogram.entity.Product;
import com.miniprogram.entity.ProductCategory;
import com.miniprogram.entity.ProductSku;
import com.miniprogram.mapper.AuthorMapper;
import com.miniprogram.mapper.MembershipPlanMapper;
import com.miniprogram.mapper.OrderMapper;
import com.miniprogram.mapper.ProductCategoryMapper;
import com.miniprogram.mapper.ProductMapper;
import com.miniprogram.mapper.ProductSkuMapper;
import com.miniprogram.product.ProductTypes;
import com.miniprogram.service.ProductService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 商品 Service 实现
 * 状态对齐内容/优惠券：draft（草稿）→ on_sale（上架）↔ off_sale（下架）
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProductServiceImpl extends BaseServiceImpl<ProductMapper, Product>
        implements ProductService {

    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final ProductSkuMapper productSkuMapper;
    private final ProductCategoryMapper productCategoryMapper;
    private final OrderMapper orderMapper;
    private final MembershipPlanMapper membershipPlanMapper;
    private final AuthorMapper authorMapper;
    private final ObjectMapper objectMapper;

    @Override
    public PageResult<ProductDetailVO> listProducts(ProductQueryDTO query) {
        Page<Product> page = new Page<>(query.getCurrent(), query.getSize());
        LambdaQueryWrapper<Product> wrapper = buildQueryWrapper(query);
        this.page(page, wrapper);
        List<ProductDetailVO> records = toListVOs(page.getRecords());
        return new PageResult<>(records, page.getTotal(), page.getCurrent(), page.getSize());
    }

    @Override
    public PageResult<Product> listMpProducts(ProductQueryDTO query) {
        Page<Product> page = new Page<>(query.getCurrent(), query.getSize());
        LambdaQueryWrapper<Product> wrapper = buildQueryWrapper(query)
                .eq(Product::getStatus, "on_sale");
        this.page(page, wrapper);
        return new PageResult<>(page.getRecords(), page.getTotal(), page.getCurrent(), page.getSize());
    }

    @Override
    public ProductStatsVO getStats() {
        ProductStatsVO vo = new ProductStatsVO();
        vo.setTotal(this.count());
        vo.setOnSale(this.count(new LambdaQueryWrapper<Product>().eq(Product::getStatus, "on_sale")));
        vo.setDraft(this.count(new LambdaQueryWrapper<Product>().eq(Product::getStatus, "draft")));
        vo.setOffSale(this.count(new LambdaQueryWrapper<Product>().eq(Product::getStatus, "off_sale")));
        vo.setLowStock(this.count(new LambdaQueryWrapper<Product>()
                .ne(Product::getProductType, "digital")
                .lt(Product::getStock, 10)));
        vo.setOnSaleCount(vo.getOnSale());
        LocalDateTime since30 = LocalDateTime.now().minusDays(30);
        LocalDateTime monthStart = LocalDateTime.now().withDayOfMonth(1).withHour(0).withMinute(0).withSecond(0);
        List<Order> paidRecent = orderMapper.selectList(new LambdaQueryWrapper<Order>()
                .in(Order::getStatus, "paid", "shipped", "completed")
                .ge(Order::getPaidAt, since30));
        BigDecimal sales30 = paidRecent.stream()
                .map(Order::getPayAmount)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        vo.setSalesLast30Days(sales30);
        long monthOrders = orderMapper.selectCount(new LambdaQueryWrapper<Order>()
                .in(Order::getStatus, "paid", "shipped", "completed")
                .ge(Order::getPaidAt, monthStart));
        vo.setOrdersThisMonth(monthOrders);
        long exposureBase = Math.max(vo.getOnSale() != null ? vo.getOnSale() : 0L, 1L) * 20L;
        java.math.BigDecimal rate = java.math.BigDecimal.valueOf(monthOrders * 100.0 / exposureBase)
                .setScale(1, java.math.RoundingMode.HALF_UP);
        vo.setDetailConversionRate(rate);
        return vo;
    }

    @Override
    public ProductDetailVO getProductDetail(Long id) {
        Product product = getExistingProduct(id);
        return convertToDetailVO(product, true);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ProductDetailVO createProduct(ProductDTO dto) {
        validateCategory(dto.getCategoryId());

        Product product = new Product();
        BeanUtils.copyProperties(dto, product);
        applyProductTypes(product, dto, dto.getCategoryId());
        product.setImages(toJsonString(dto.getImages()));
        // 卖点列表：BeanUtils 拷贝的是 List 类型不匹配，显式转 JSON；空列表 = null
        product.setGains(dto.getGains() == null || dto.getGains().isEmpty() ? null : toJsonString(dto.getGains()));
        // 显式落盘暖升级字段（与 update 对齐；BeanUtils 已拷贝，此处补默认值）
        if (dto.getMemberPrice() != null) product.setMemberPrice(dto.getMemberPrice());
        if (dto.getMemberFree() != null) product.setMemberFree(dto.getMemberFree());
        if (dto.getAutoFulfill() != null) product.setAutoFulfill(dto.getAutoFulfill());
        if (dto.getVideoUrl() != null) product.setVideoUrl(StringUtils.hasText(dto.getVideoUrl()) ? dto.getVideoUrl().trim() : null);
        if (dto.getVideoPosterUrl() != null) {
            product.setVideoPosterUrl(StringUtils.hasText(dto.getVideoPosterUrl()) ? dto.getVideoPosterUrl().trim() : null);
        }
        if (dto.getFulfillContent() != null) product.setFulfillContent(dto.getFulfillContent());
        if (dto.getDeliveryMode() != null) product.setDeliveryMode(dto.getDeliveryMode());
        if (dto.getRefundPolicy() != null) product.setRefundPolicy(dto.getRefundPolicy());
        if (dto.getPreviewChapters() != null) product.setPreviewChapters(dto.getPreviewChapters());
        if (dto.getMembershipDays() != null) product.setMembershipDays(dto.getMembershipDays());
        if (dto.getMembershipLevelId() != null) product.setMembershipLevelId(dto.getMembershipLevelId());
        if (dto.getMembershipPlanId() != null) product.setMembershipPlanId(dto.getMembershipPlanId());
        if (dto.getGiftMembershipDays() != null) product.setGiftMembershipDays(dto.getGiftMembershipDays());
        if (dto.getGiftPlanetId() != null) {
            product.setGiftPlanetId(StringUtils.hasText(dto.getGiftPlanetId()) ? dto.getGiftPlanetId().trim() : null);
        }
        if (dto.getGiftPlanetDays() != null) product.setGiftPlanetDays(dto.getGiftPlanetDays());
        if (dto.getPublishAt() != null) product.setPublishAt(dto.getPublishAt());
        if (ProductTypes.isMembership(product.getProductType(), product.getProductTypes())
                || ProductTypes.isVirtual(product.getProductType(), product.getProductTypes())) {
            if (product.getDeliveryMode() == null || product.getDeliveryMode().isBlank()) {
                product.setDeliveryMode("auto");
            }
            if (ProductTypes.isMembership(product.getProductType(), product.getProductTypes())) {
                product.setAutoFulfill(1);
                if (product.getMembershipDays() == null) {
                    product.setMembershipDays(0);
                }
            }
        }
        validateMembershipPlanBinding(product);
        // 与内容/优惠券一致：新建默认草稿，需显式上架
        product.setStatus("draft");
        if (product.getSales() == null) {
            product.setSales(0);
        }
        this.save(product);

        if (dto.getSkus() != null && !dto.getSkus().isEmpty()) {
            upsertSkus(product.getId(), dto.getSkus());
            syncProductAggregatesFromSkus(product.getId());
        } else {
            // 未填规格时自动补一条默认 SKU，避免上架时被「无可用SKU」拦截
            ProductSku defaultSku = new ProductSku();
            defaultSku.setProductId(product.getId());
            defaultSku.setSkuName("默认规格");
            defaultSku.setPrice(product.getPrice() != null ? product.getPrice() : BigDecimal.ZERO);
            defaultSku.setOriginalPrice(product.getOriginalPrice());
            defaultSku.setStock(product.getStock());
            defaultSku.setSortOrder(0);
            defaultSku.setStatus(1);
            productSkuMapper.insert(defaultSku);
        }

        return convertToDetailVO(getExistingProduct(product.getId()), true);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ProductDetailVO updateProduct(Long id, ProductDTO dto) {
        Product product = getExistingProduct(id);

        if (dto.getName() != null) product.setName(dto.getName());
        if (dto.getCategoryId() != null) {
            validateCategory(dto.getCategoryId());
            product.setCategoryId(dto.getCategoryId());
        }
        if (dto.getProductTypes() != null || dto.getProductType() != null) {
            applyProductTypes(product, dto, product.getCategoryId());
        }
        if (dto.getMainImage() != null) product.setMainImage(dto.getMainImage());
        if (dto.getImages() != null) product.setImages(toJsonString(dto.getImages()));
        if (dto.getDescription() != null) product.setDescription(dto.getDescription());
        // 卖点列表：JSON 数组存储；空列表 = 清空（存 null，端上隐藏「你将获得」）
        if (dto.getGains() != null) {
            product.setGains(dto.getGains().isEmpty() ? null : toJsonString(dto.getGains()));
        }
        if (dto.getDetail() != null) product.setDetail(dto.getDetail());
        if (dto.getPrice() != null) product.setPrice(dto.getPrice());
        if (dto.getOriginalPrice() != null) product.setOriginalPrice(dto.getOriginalPrice());
        if (dto.getStock() != null) product.setStock(dto.getStock());
        if (dto.getUnit() != null) product.setUnit(dto.getUnit());
        if (dto.getSortOrder() != null) product.setSortOrder(dto.getSortOrder());
        if (dto.getAutoFulfill() != null) product.setAutoFulfill(dto.getAutoFulfill());
        if (dto.getVideoUrl() != null) product.setVideoUrl(StringUtils.hasText(dto.getVideoUrl()) ? dto.getVideoUrl().trim() : null);
        if (dto.getVideoPosterUrl() != null) {
            product.setVideoPosterUrl(StringUtils.hasText(dto.getVideoPosterUrl()) ? dto.getVideoPosterUrl().trim() : null);
        }
        if (dto.getFulfillContent() != null) product.setFulfillContent(dto.getFulfillContent());
        if (dto.getMemberPrice() != null) product.setMemberPrice(dto.getMemberPrice());
        if (dto.getMemberFree() != null) product.setMemberFree(dto.getMemberFree());
        if (dto.getDeliveryMode() != null) product.setDeliveryMode(dto.getDeliveryMode());
        if (dto.getRefundPolicy() != null) product.setRefundPolicy(dto.getRefundPolicy());
        if (dto.getPreviewChapters() != null) product.setPreviewChapters(dto.getPreviewChapters());
        if (dto.getMembershipDays() != null) product.setMembershipDays(dto.getMembershipDays());
        if (dto.getMembershipLevelId() != null) product.setMembershipLevelId(dto.getMembershipLevelId());
        if (dto.getMembershipPlanId() != null) product.setMembershipPlanId(dto.getMembershipPlanId());
        if (dto.getGiftMembershipDays() != null) product.setGiftMembershipDays(dto.getGiftMembershipDays());
        if (dto.getGiftPlanetId() != null) {
            product.setGiftPlanetId(StringUtils.hasText(dto.getGiftPlanetId()) ? dto.getGiftPlanetId().trim() : null);
        }
        if (dto.getGiftPlanetDays() != null) product.setGiftPlanetDays(dto.getGiftPlanetDays());
        if (dto.getPublishAt() != null) product.setPublishAt(dto.getPublishAt());
        if (dto.getAuthorId() != null) product.setAuthorId(dto.getAuthorId() > 0 ? dto.getAuthorId() : null);
        if (ProductTypes.isMembership(product.getProductType(), product.getProductTypes())
                || ProductTypes.isVirtual(product.getProductType(), product.getProductTypes())) {
            if (product.getDeliveryMode() == null || product.getDeliveryMode().isBlank()) {
                product.setDeliveryMode("auto");
            }
            if (ProductTypes.isMembership(product.getProductType(), product.getProductTypes())) {
                product.setAutoFulfill(1);
            }
            if (product.getMembershipDays() == null && ProductTypes.isMembership(product.getProductType(), product.getProductTypes())) {
                product.setMembershipDays(0);
            }
        }
        validateMembershipPlanBinding(product);
        this.updateById(product);

        if (dto.getSkus() != null) {
            upsertSkus(id, dto.getSkus());
            syncProductAggregatesFromSkus(id);
        }

        return convertToDetailVO(getExistingProduct(id), true);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void deleteProduct(Long id) {
        getExistingProduct(id);
        productSkuMapper.delete(new LambdaQueryWrapper<ProductSku>()
                .eq(ProductSku::getProductId, id));
        this.removeById(id);
    }

    @Override
    public void onSale(Long id) {
        Product product = getExistingProduct(id);
        if ("on_sale".equals(product.getStatus())) {
            return; // 幂等
        }
        syncProductAggregatesFromSkus(id);
        product = getExistingProduct(id);
        validateOnSaleReady(product);
        product.setStatus("on_sale");
        this.updateById(product);
    }

    @Override
    public void offSale(Long id) {
        Product product = getExistingProduct(id);
        if ("off_sale".equals(product.getStatus())) {
            return; // 幂等
        }
        if ("draft".equals(product.getStatus())) {
            // 草稿未上架过，保持草稿即可
            return;
        }
        product.setStatus("off_sale");
        this.updateById(product);
    }

    private static final String PAY1_SMOKE_NAME = "暖阁体验包 · 1元";

    @Override
    @Transactional(rollbackFor = Exception.class)
    public Product ensurePay1SmokeProduct() {
        Product existing = this.getOne(new LambdaQueryWrapper<Product>()
                .eq(Product::getName, PAY1_SMOKE_NAME)
                .last("LIMIT 1"));
        if (existing != null) {
            if (!"on_sale".equals(existing.getStatus())) {
                existing.setStatus("on_sale");
                this.updateById(existing);
            }
            return existing;
        }

        Long categoryId = null;
        ProductCategory cat = productCategoryMapper.selectOne(new LambdaQueryWrapper<ProductCategory>()
                .eq(ProductCategory::getName, "暖阁精选")
                .last("LIMIT 1"));
        if (cat != null) {
            categoryId = cat.getId();
        }

        Product product = new Product();
        product.setTenantId(com.miniprogram.tenant.TenantContext.getTenantId());
        product.setName(PAY1_SMOKE_NAME);
        product.setCategoryId(categoryId);
        product.setMainImage("https://picsum.photos/seed/pay1/400/400");
        product.setDescription("支付体验 · 虚拟商品 · 无需收货地址");
        product.setDetail("<p>暖阁体验包。虚拟商品，支付成功后立即开通体验权限，不发实体、无需填写收货地址。用于支付通路体验，实付 ¥1（展示原价 ¥9.9）。</p>");
        product.setPrice(new BigDecimal("1.00"));
        product.setOriginalPrice(new BigDecimal("9.90"));
        product.setMemberFree(0);
        product.setStock(9999);
        product.setSales(128);
        product.setUnit("份");
        product.setSortOrder(5);
        product.setStatus("on_sale");
        product.setProductType(ProductTypes.DIGITAL);
        product.setProductTypes("[\"digital\"]");
        product.setAutoFulfill(1);
        product.setDeliveryMode("auto");
        product.setRefundPolicy("none");
        this.save(product);
        log.info("已补齐暖阁 ¥1 支付验通路商品 id={}", product.getId());
        return product;
    }

    // ==================== 私有方法 ====================

    private LambdaQueryWrapper<Product> buildQueryWrapper(ProductQueryDTO query) {
        LambdaQueryWrapper<Product> wrapper = new LambdaQueryWrapper<>();
        if (StringUtils.hasText(query.getKeyword())) {
            wrapper.like(Product::getName, query.getKeyword());
        }
        if (query.getCategoryId() != null) {
            wrapper.eq(Product::getCategoryId, query.getCategoryId());
        }
        if (StringUtils.hasText(query.getProductType())) {
            String type = ProductTypes.normalizeOne(query.getProductType());
            wrapper.and(w -> w.eq(Product::getProductType, type)
                    .or()
                    .like(Product::getProductTypes, "\"" + type + "\""));
        }
        if (StringUtils.hasText(query.getStatus())) {
            wrapper.eq(Product::getStatus, normalizeStatus(query.getStatus()));
        }
        if (query.getAuthorId() != null && query.getAuthorId() > 0) {
            wrapper.eq(Product::getAuthorId, query.getAuthorId());
        }
        if (StringUtils.hasText(query.getIds())) {
            java.util.List<Long> idList = java.util.Arrays.stream(query.getIds().split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .map(s -> {
                        try {
                            return Long.parseLong(s);
                        } catch (NumberFormatException e) {
                            return null;
                        }
                    })
                    .filter(java.util.Objects::nonNull)
                    .collect(java.util.stream.Collectors.toList());
            if (!idList.isEmpty()) {
                wrapper.in(Product::getId, idList);
            }
        }
        String sort = query.getSort() == null ? "" : query.getSort().trim().toLowerCase();
        if ("sales_desc".equals(sort)) {
            wrapper.orderByDesc(Product::getSales).orderByDesc(Product::getId);
        } else if ("price_asc".equals(sort)) {
            wrapper.orderByAsc(Product::getPrice).orderByDesc(Product::getId);
        } else if ("price_desc".equals(sort)) {
            wrapper.orderByDesc(Product::getPrice).orderByDesc(Product::getId);
        } else if ("created_desc".equals(sort)) {
            wrapper.orderByDesc(Product::getCreatedAt).orderByDesc(Product::getId);
        } else {
            wrapper.orderByAsc(Product::getSortOrder).orderByDesc(Product::getId);
        }
        return wrapper;
    }

    private Product getExistingProduct(Long id) {
        Product product = this.getById(id);
        if (product == null) {
            throw new BusinessException(500401, "商品不存在");
        }
        return product;
    }

    private void validateCategory(Long categoryId) {
        ProductCategory category = productCategoryMapper.selectById(categoryId);
        if (category == null) {
            throw new BusinessException(500402, "商品分类不存在");
        }
        if (category.getStatus() != null && category.getStatus() == 0) {
            throw new BusinessException(500403, "商品分类已禁用");
        }
    }

    private void applyProductTypes(Product product, ProductDTO dto, Long categoryId) {
        List<String> requested = dto.getProductTypes();
        if (requested == null || requested.isEmpty()) {
            if (StringUtils.hasText(dto.getProductType())) {
                requested = List.of(dto.getProductType());
            } else if (StringUtils.hasText(product.getProductTypes())) {
                requested = parseTypeList(product.getProductTypes());
            } else if (StringUtils.hasText(product.getProductType())) {
                requested = List.of(product.getProductType());
            } else {
                requested = List.of(ProductTypes.PHYSICAL);
            }
        }
        List<String> types = ProductTypes.normalizeList(requested);
        if (categoryId != null) {
            ProductCategory category = productCategoryMapper.selectById(categoryId);
            if (category != null) {
                List<String> allowed = parseTypeList(category.getAllowedProductTypes());
                if (allowed.isEmpty()) {
                    allowed = new ArrayList<>(ProductTypes.ALL);
                }
                List<String> finalAllowed = allowed;
                types = types.stream().filter(finalAllowed::contains).collect(Collectors.toList());
                if (types.isEmpty()) {
                    throw new BusinessException(500205, "商品类型不在所选分类允许范围内：" + String.join("/", allowed));
                }
            }
        }
        product.setProductTypes(toJsonString(types));
        product.setProductType(ProductTypes.primaryOf(types));
    }

    private List<String> parseTypeList(String json) {
        if (!StringUtils.hasText(json)) {
            return new ArrayList<>();
        }
        try {
            List<String> list = objectMapper.readValue(json, new TypeReference<List<String>>() {});
            return ProductTypes.normalizeList(list);
        } catch (Exception e) {
            return ProductTypes.normalizeList(List.of(json));
        }
    }

    private String normalizeProductType(String productType) {
        return ProductTypes.normalizeOne(productType);
    }

    private String normalizeStatus(String status) {
        if (!StringUtils.hasText(status)) {
            return status;
        }
        String v = status.trim().toLowerCase();
        if ("draft".equals(v) || "on_sale".equals(v) || "off_sale".equals(v)) {
            return v;
        }
        return v;
    }

    /**
     * 按 id upsert：保留已有 skuId，删除本次未提交的 SKU。
     */
    private void upsertSkus(Long productId, List<ProductSkuDTO> skuDTOs) {
        List<ProductSku> existing = productSkuMapper.selectList(new LambdaQueryWrapper<ProductSku>()
                .eq(ProductSku::getProductId, productId));
        Map<Long, ProductSku> existingMap = existing.stream()
                .filter(s -> s.getId() != null)
                .collect(Collectors.toMap(ProductSku::getId, s -> s, (a, b) -> a));

        Set<Long> keepIds = new HashSet<>();
        int index = 0;
        for (ProductSkuDTO skuDTO : skuDTOs) {
            ProductSku sku;
            if (skuDTO.getId() != null && existingMap.containsKey(skuDTO.getId())) {
                sku = existingMap.get(skuDTO.getId());
                keepIds.add(sku.getId());
            } else {
                sku = new ProductSku();
                sku.setProductId(productId);
            }
            sku.setSkuName(skuDTO.getSkuName());
            sku.setSkuImage(skuDTO.getSkuImage());
            sku.setPrice(skuDTO.getPrice() != null ? skuDTO.getPrice() : BigDecimal.ZERO);
            sku.setOriginalPrice(skuDTO.getOriginalPrice());
            sku.setStock(skuDTO.getStock());
            sku.setSpecs(toJsonString(skuDTO.getSpecs()));
            sku.setSortOrder(skuDTO.getSortOrder() != null ? skuDTO.getSortOrder() : index);
            sku.setStatus(skuDTO.getStatus() != null ? skuDTO.getStatus() : 1);
            if (sku.getId() == null) {
                productSkuMapper.insert(sku);
                if (sku.getId() != null) {
                    keepIds.add(sku.getId());
                }
            } else {
                productSkuMapper.updateById(sku);
            }
            index++;
        }

        for (ProductSku old : existing) {
            if (old.getId() != null && !keepIds.contains(old.getId())) {
                productSkuMapper.deleteById(old.getId());
            }
        }
    }

    /** 从 SKU 汇总商品售价/原价/库存，避免主表价格与 SKU 不一致 */
    private void syncProductAggregatesFromSkus(Long productId) {
        List<ProductSku> skus = productSkuMapper.selectList(
                new LambdaQueryWrapper<ProductSku>()
                        .eq(ProductSku::getProductId, productId)
                        .eq(ProductSku::getStatus, 1));
        if (skus.isEmpty()) {
            return;
        }
        Product product = getExistingProduct(productId);
        BigDecimal minPrice = skus.stream()
                .map(ProductSku::getPrice)
                .filter(Objects::nonNull)
                .min(BigDecimal::compareTo)
                .orElse(BigDecimal.ZERO);
        BigDecimal maxOriginal = skus.stream()
                .map(s -> s.getOriginalPrice() != null ? s.getOriginalPrice() : s.getPrice())
                .filter(Objects::nonNull)
                .max(BigDecimal::compareTo)
                .orElse(minPrice);
        int totalStock = skus.stream()
                .map(ProductSku::getStock)
                .filter(Objects::nonNull)
                .mapToInt(Integer::intValue)
                .sum();
        product.setPrice(minPrice);
        product.setOriginalPrice(maxOriginal);
        product.setStock(totalStock);
        this.updateById(product);
    }

    private boolean isValidSkuPrice(BigDecimal price) {
        return price != null && price.compareTo(BigDecimal.ZERO) >= 0;
    }

    private BigDecimal resolveEffectivePrice(Product product, List<ProductSku> skus) {
        if (isValidSkuPrice(product.getPrice())) {
            return product.getPrice();
        }
        return skus.stream()
                .map(ProductSku::getPrice)
                .filter(this::isValidSkuPrice)
                .min(BigDecimal::compareTo)
                .orElse(null);
    }

    private void validateOnSaleReady(Product product) {
        List<String> missing = new ArrayList<>();
        if (!StringUtils.hasText(product.getName())) {
            missing.add("商品名称");
        }
        if (product.getCategoryId() == null) {
            missing.add("商品分类");
        }
        if (!StringUtils.hasText(product.getMainImage())) {
            missing.add("商品主图");
        }

        List<ProductSku> skus = productSkuMapper.selectList(
                new LambdaQueryWrapper<ProductSku>()
                        .eq(ProductSku::getProductId, product.getId())
                        .eq(ProductSku::getStatus, 1));
        BigDecimal effectivePrice = resolveEffectivePrice(product, skus);
        if (!isValidSkuPrice(effectivePrice)) {
            missing.add("有效售价");
        }

        if (skus.isEmpty()) {
            missing.add("可用SKU");
        } else {
            boolean hasValidPrice = skus.stream().anyMatch(sku -> isValidSkuPrice(sku.getPrice()));
            boolean hasStock = skus.stream()
                    .anyMatch(sku -> sku.getStock() != null && sku.getStock() > 0);
            if (!hasValidPrice) {
                missing.add("SKU价格");
            }
            if (!"digital".equals(product.getProductType())
                    && !ProductTypes.contains(parseTypeList(product.getProductTypes()), ProductTypes.DIGITAL)
                    && !hasStock) {
                missing.add("可售库存");
            }
        }

        if (!missing.isEmpty()) {
            throw new BusinessException(500202, "商品资料不完整，无法上架：" + String.join("、", missing));
        }
        validateMembershipPlanBinding(product);
    }

    /**
     * 会员商品必须绑定启用中的付费档。
     * 一期 Product 无独立「星球意图」字段：平台/星球由 plan.scope（及 plan.planetId）表达。
     */
    private void validateMembershipPlanBinding(Product product) {
        if (product == null || !ProductTypes.isMembership(product.getProductType(), product.getProductTypes())) {
            return;
        }
        if (product.getMembershipPlanId() == null) {
            throw new BusinessException(ErrorCode.PARAM_ERROR.getCode(),
                    "会员商品必须绑定付费档位 membershipPlanId");
        }
        MembershipPlan plan = membershipPlanMapper.selectById(product.getMembershipPlanId());
        if (plan == null) {
            throw new BusinessException(ErrorCode.DATA_NOT_FOUND.getCode(),
                    "付费档位不存在: planId=" + product.getMembershipPlanId());
        }
        if (plan.getStatus() != null && plan.getStatus() == 0) {
            throw new BusinessException(ErrorCode.PARAM_ERROR.getCode(),
                    "付费档位已禁用，请选择启用中的档位");
        }
    }

    private List<ProductDetailVO> toListVOs(List<Product> products) {
        if (CollectionUtils.isEmpty(products)) {
            return List.of();
        }
        Set<Long> categoryIds = products.stream()
                .map(Product::getCategoryId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, String> categoryNames = new HashMap<>();
        if (!categoryIds.isEmpty()) {
            productCategoryMapper.selectList(new LambdaQueryWrapper<ProductCategory>()
                            .in(ProductCategory::getId, categoryIds))
                    .forEach(c -> categoryNames.put(c.getId(), c.getName()));
        }
        // 作者昵称：一次批量查，避免每行 selectById
        Set<Long> authorIds = products.stream()
                .map(Product::getAuthorId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, String> authorNames = new HashMap<>();
        if (!authorIds.isEmpty()) {
            authorMapper.selectList(new LambdaQueryWrapper<Author>().in(Author::getId, authorIds))
                    .forEach(a -> authorNames.put(a.getId(), a.getName()));
        }
        List<ProductDetailVO> result = new ArrayList<>(products.size());
        for (Product product : products) {
            ProductDetailVO vo = convertToDetailVO(product, false);
            if (product.getCategoryId() != null) {
                vo.setCategoryName(categoryNames.get(product.getCategoryId()));
            }
            if (product.getAuthorId() != null) {
                vo.setAuthorName(authorNames.get(product.getAuthorId()));
            }
            result.add(vo);
        }
        return result;
    }

    private ProductDetailVO convertToDetailVO(Product product, boolean withSkus) {
        ProductDetailVO vo = new ProductDetailVO();
        BeanUtils.copyProperties(product, vo);
        vo.setImages(mergeMainAndGallery(product.getMainImage(), parseJsonList(product.getImages())));
        // 卖点列表：JSON 字符串 → List（解析失败静默为空，与端上「空则隐藏区块」同口径）
        vo.setGains(parseJsonList(product.getGains()));
        List<String> types = parseTypeList(product.getProductTypes());
        if (types.isEmpty() && StringUtils.hasText(product.getProductType())) {
            types = List.of(ProductTypes.normalizeOne(product.getProductType()));
        }
        vo.setProductTypes(types);
        vo.setProductType(ProductTypes.primaryOf(types));
        if (product.getCreatedAt() != null) {
            vo.setCreatedAt(product.getCreatedAt().format(DT));
        }
        if (product.getUpdatedAt() != null) {
            vo.setUpdatedAt(product.getUpdatedAt().format(DT));
        }

        if (product.getCategoryId() != null && vo.getCategoryName() == null) {
            ProductCategory category = productCategoryMapper.selectById(product.getCategoryId());
            if (category != null) {
                vo.setCategoryName(category.getName());
            }
        }

        if (withSkus) {
            List<ProductSku> skus = productSkuMapper.selectList(
                    new LambdaQueryWrapper<ProductSku>()
                            .eq(ProductSku::getProductId, product.getId())
                            .orderByAsc(ProductSku::getSortOrder));
            List<ProductSkuVO> skuVOs = skus.stream().map(sku -> {
                ProductSkuVO skuVO = new ProductSkuVO();
                BeanUtils.copyProperties(sku, skuVO);
                skuVO.setSpecs(parseJsonMap(sku.getSpecs()));
                return skuVO;
            }).toList();
            vo.setSkus(skuVOs);
        } else {
            vo.setSkus(List.of());
        }

        return vo;
    }

    private String toJsonString(Object obj) {
        if (obj == null) return null;
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (JsonProcessingException e) {
            log.warn("JSON序列化失败", e);
            return null;
        }
    }

    private List<String> mergeMainAndGallery(String mainImage, List<String> gallery) {
        List<String> result = new ArrayList<>();
        if (StringUtils.hasText(mainImage)) {
            result.add(mainImage.trim());
        }
        if (gallery != null) {
            for (String img : gallery) {
                if (!StringUtils.hasText(img)) continue;
                String u = img.trim();
                if (!result.contains(u)) result.add(u);
            }
        }
        return result;
    }

    private List<String> parseJsonList(String json) {
        if (json == null || json.isEmpty()) return new ArrayList<>();
        try {
            return objectMapper.readValue(json, new TypeReference<List<String>>() {});
        } catch (JsonProcessingException e) {
            log.warn("JSON解析失败: {}", json, e);
            return new ArrayList<>();
        }
    }

    private Map<String, String> parseJsonMap(String json) {
        if (json == null || json.isEmpty()) return null;
        try {
            return objectMapper.readValue(json, new TypeReference<Map<String, String>>() {});
        } catch (JsonProcessingException e) {
            log.warn("JSON解析失败: {}", json, e);
            return null;
        }
    }
}
