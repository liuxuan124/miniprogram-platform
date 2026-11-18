/**
 * 订单与退款相关 API
 */
import { get, put } from './request'
import type {
  OrderRecord,
  OrderListParams,
  ShipParams,
  RefundApproveParams,
  RefundRecord,
  RefundListParams,
  OrderStatistics,
} from '@/types/order'
import type { PaginatedResponse } from '@/types/global'

const BASE = '/api/v1/admin'

function normalizeOrder(raw: any): OrderRecord {
  const items = (raw?.items || []).map((item: any) => ({
    ...item,
    product_id: item.product_id ?? item.productId,
    product_name: item.product_name ?? item.productName,
    sku_id: item.sku_id ?? item.skuId,
    sku_specs: item.sku_specs ?? item.skuName,
    sku_image: item.sku_image ?? item.productImage,
  }))
  return {
    ...raw,
    order_no: raw?.order_no ?? raw?.orderNo,
    user_id: raw?.user_id ?? raw?.userId,
    user_nickname: raw?.user_nickname ?? raw?.userNickname,
    payment_method: raw?.payment_method ?? raw?.paymentMethod,
    total_amount: raw?.total_amount ?? raw?.totalAmount,
    pay_amount: raw?.pay_amount ?? raw?.payAmount,
    freight_amount: raw?.freight_amount ?? raw?.freightAmount,
    discount_amount: raw?.discount_amount ?? raw?.discountAmount,
    fulfillment_type: raw?.fulfillment_type ?? raw?.fulfillmentType,
    virtual_delivery_content: raw?.virtual_delivery_content ?? raw?.virtualDeliveryContent,
    shipping_company: raw?.shipping_company ?? raw?.logisticsCompany,
    shipping_no: raw?.shipping_no ?? raw?.logisticsNo,
    payment_time: raw?.payment_time ?? raw?.paidAt,
    shipping_time: raw?.shipping_time ?? raw?.shippedAt,
    created_at: raw?.created_at ?? raw?.createdAt,
    updated_at: raw?.updated_at ?? raw?.updatedAt,
    items,
  } as OrderRecord
}

// ==================== 订单 ====================

/** 获取订单列表 */
export async function getOrderList(params?: OrderListParams) {
  const response = await get<PaginatedResponse<OrderRecord>>(`${BASE}/orders`, {
    current: params?.page,
    size: params?.page_size,
    orderNo: params?.keyword,
    status: params?.status,
    startDate: params?.start_date,
    endDate: params?.end_date,
  })
  const records = (response.data?.records || response.data?.items || []).map(normalizeOrder)
  response.data = { ...response.data, records, items: records }
  return response
}

/** 获取订单详情 */
export async function getOrder(id: number) {
  const response = await get<OrderRecord>(`${BASE}/orders/${id}`)
  response.data = normalizeOrder(response.data)
  return response
}

/** 发货 */
export function shipOrder(id: number, data: ShipParams) {
  return put(`${BASE}/orders/${id}/ship`, data as unknown as Record<string, any>)
}

/** 退款审批 */
export function refundApprove(id: number, data: RefundApproveParams) {
  return put(`${BASE}/orders/${id}/refund-approve`, data as unknown as Record<string, any>)
}

/** 订单统计（真实数据） */
export function getOrderStatistics() {
  return get<OrderStatistics>(`${BASE}/orders/statistics`)
}

// ==================== 退款 ====================

/** 获取退款列表 */
export function getRefundList(params?: RefundListParams) {
  return get<PaginatedResponse<RefundRecord>>(`${BASE}/refunds`, params as Record<string, any> | undefined)
}
