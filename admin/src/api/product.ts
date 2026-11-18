/**
 * 商品相关 API
 */
import { get, post, put, del } from './request'
import type {
  ProductCategory,
  CreateCategoryParams,
  UpdateCategoryParams,
  ProductRecord,
  CreateProductParams,
  UpdateProductParams,
  ProductListParams,
} from '@/types/product'
import type { PaginatedResponse } from '@/types/global'

const BASE = '/api/v1/admin'

// ==================== 商品分类 ====================

/** 获取分类列表（树形） */
export function getCategoryList() {
  return get<ProductCategory[]>(`${BASE}/product-categories`)
}

/** 创建分类 */
export function createCategory(data: CreateCategoryParams) {
  const payload: Record<string, unknown> = {
    name: (data as any).name,
    parentId: (data as any).parentId ?? (data as any).parent_id ?? 0,
    sortOrder: (data as any).sortOrder ?? (data as any).sort ?? 0,
    icon: (data as any).icon,
    status: (data as any).status ?? 1,
    allowedProductTypes: (data as any).allowedProductTypes,
  }
  return post<ProductCategory>(`${BASE}/product-categories`, payload)
}

/** 更新分类 */
export function updateCategory(id: number, data: UpdateCategoryParams) {
  const payload: Record<string, unknown> = {
    name: (data as any).name,
    parentId: (data as any).parentId ?? (data as any).parent_id ?? 0,
    sortOrder: (data as any).sortOrder ?? (data as any).sort ?? 0,
    icon: (data as any).icon,
    status: (data as any).status ?? 1,
    allowedProductTypes: (data as any).allowedProductTypes,
  }
  return put<ProductCategory>(`${BASE}/product-categories/${id}`, payload)
}

/** 删除分类 */
export function deleteCategory(id: number) {
  return del(`${BASE}/product-categories/${id}`)
}

// ==================== 商品 ====================

/** 获取商品列表 */
export function getProductList(params?: ProductListParams) {
  return get<PaginatedResponse<ProductRecord>>(`${BASE}/products`, params as Record<string, any> | undefined)
}

/** 商品概览统计（独立路径，避免 /products/stats 被当成 id） */
export function getProductStats() {
  return get<Record<string, any>>(`${BASE}/product-stats`, undefined, { showError: false })
}

/** 获取商品详情 */
export function getProduct(id: number) {
  return get<ProductRecord>(`${BASE}/products/${id}`)
}

/** 创建商品 */
export function createProduct(data: CreateProductParams) {
  return post<ProductRecord>(`${BASE}/products`, data)
}

/** 更新商品 */
export function updateProduct(id: number, data: UpdateProductParams) {
  return put<ProductRecord>(`${BASE}/products/${id}`, data as Record<string, any>)
}

/** 删除商品 */
export function deleteProduct(id: number) {
  return del(`${BASE}/products/${id}`)
}

/** 上架 */
export function onSaleProduct(id: number) {
  return put(`${BASE}/products/${id}/on-sale`)
}

/** 下架 */
export function offSaleProduct(id: number) {
  return put(`${BASE}/products/${id}/off-sale`)
}
