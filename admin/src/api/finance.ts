/**
 * 财务管理 API
 */
import { get, post, put, del } from './request'
import type { PaginatedResponse } from '@/types/global'
import type {
  FinanceDashboard,
  FinanceTrendItem,
  CategorySummary,
  TransactionRecord,
  TransactionListParams,
  TransactionFormData,
  TransactionCategory,
  ReportQueryParams,
  ProfitLossData,
  CashFlowData,
  CategoryAnalysisItem,
  BudgetRecord,
  BudgetFormData,
  BudgetAlert,
  InvoiceRecord,
  InvoiceListParams,
  InvoiceFormData,
  TaxCalcResult,
  FinanceRole,
  FinancePermission,
  PermissionAssignParams,
  SyncStatus,
  SyncConfig,
} from '@/types/finance'

const BASE = '/api/v1/admin/finance'

// ==================== 财务概览 ====================

/** 获取财务概览数据 */
export function getFinanceDashboard() {
  return get<FinanceDashboard>(`${BASE}/dashboard`)
}

/** 获取收支趋势 */
export function getFinanceTrend(params: { startDate: string; endDate: string; granularity?: string }) {
  return get<FinanceTrendItem[]>(`${BASE}/trend`, params)
}

/** 获取收入分类汇总 */
export function getIncomeCategorySummary(params: { startDate: string; endDate: string }) {
  return get<CategorySummary[]>(`${BASE}/income-category-summary`, params)
}

/** 获取支出分类汇总 */
export function getExpenseCategorySummary(params: { startDate: string; endDate: string }) {
  return get<CategorySummary[]>(`${BASE}/expense-category-summary`, params)
}

// ==================== 收支明细 ====================

/** 获取收支记录列表 */
export function getTransactionList(params?: TransactionListParams) {
  return get<PaginatedResponse<TransactionRecord>>(`${BASE}/transactions`, params as Record<string, any> | undefined)
}

/** 获取收支记录详情 */
export function getTransaction(id: number) {
  return get<TransactionRecord>(`${BASE}/transactions/${id}`)
}

/** 创建收支记录 */
export function createTransaction(data: TransactionFormData) {
  return post<TransactionRecord>(`${BASE}/transactions`, data)
}

/** 更新收支记录 */
export function updateTransaction(id: number, data: TransactionFormData) {
  return put<TransactionRecord>(`${BASE}/transactions/${id}`, data as unknown as Record<string, any>)
}

/** 删除收支记录 */
export function deleteTransaction(id: number) {
  return del(`${BASE}/transactions/${id}`)
}

/** 审批收支记录 */
export function approveTransaction(id: number, status: 'approved' | 'rejected', reason?: string) {
  return put(`${BASE}/transactions/${id}/approve`, { approvalStatus: status, reason })
}

/** 批量导入收支记录 */
export function importTransactions(data: FormData) {
  return post<any>(`${BASE}/transactions/import`, data)
}

/** 导出收支记录 */
export function exportTransactions(params?: TransactionListParams & { format?: string }) {
  return get<Blob>(
    `${BASE}/transactions/export`,
    { ...params, format: params?.format || 'xlsx' },
    {
      responseType: 'blob',
      showError: false,
    },
  )
}

/** 获取收支分类列表 */
export function getTransactionCategories(type?: string) {
  return get<TransactionCategory[]>(`${BASE}/transaction-categories`, { type })
}

// ==================== 财务报表 ====================

/** 获取利润表 */
export function getProfitLossReport(params: ReportQueryParams) {
  return get<ProfitLossData>(`${BASE}/reports/profit-loss`, params as unknown as Record<string, any>)
}

/** 获取现金流报表 */
export function getCashFlowReport(params: ReportQueryParams) {
  return get<CashFlowData>(`${BASE}/reports/cash-flow`, params as unknown as Record<string, any>)
}

/** 获取分类分析报表 */
export function getCategoryAnalysisReport(params: ReportQueryParams) {
  return get<CategoryAnalysisItem[]>(`${BASE}/reports/category-analysis`, params as unknown as Record<string, any>)
}

/** 导出报表 */
export function exportReport(params: ReportQueryParams & { format?: string }) {
  return get<Blob>(
    `${BASE}/reports/export`,
    { ...params, format: params.format || 'csv' },
    {
      responseType: 'blob',
      showError: false,
    },
  )
}

// ==================== 预算管理 ====================

/** 获取预算列表 */
export function getBudgetList(params?: { page?: number; pageSize?: number; status?: string; keyword?: string }) {
  return get<PaginatedResponse<BudgetRecord>>(`${BASE}/budgets`, params)
}

/** 获取预算详情 */
export function getBudget(id: number) {
  return get<BudgetRecord>(`${BASE}/budgets/${id}`)
}

/** 创建预算 */
export function createBudget(data: BudgetFormData) {
  return post<BudgetRecord>(`${BASE}/budgets`, data)
}

/** 更新预算 */
export function updateBudget(id: number, data: BudgetFormData) {
  return put<BudgetRecord>(`${BASE}/budgets/${id}`, data as unknown as Record<string, any>)
}

/** 删除预算 */
export function deleteBudget(id: number) {
  return del(`${BASE}/budgets/${id}`)
}

/** 启用预算 */
export function activateBudget(id: number) {
  return put<BudgetRecord>(`${BASE}/budgets/${id}/activate`)
}

/** 获取预算预警列表 */
export function getBudgetAlerts(params?: { handled?: boolean }) {
  return get<BudgetAlert[]>(`${BASE}/budgets/alerts`, params)
}

/** 处理预算预警 */
export function handleBudgetAlert(id: number, note: string) {
  return put(`${BASE}/budgets/alerts/${id}/handle`, { note })
}

// ==================== 发票管理 ====================

/** 获取发票列表 */
export function getInvoiceList(params?: InvoiceListParams) {
  return get<PaginatedResponse<InvoiceRecord>>(`${BASE}/invoices`, params as Record<string, any> | undefined)
}

/** 获取发票详情 */
export function getInvoice(id: number) {
  return get<InvoiceRecord>(`${BASE}/invoices/${id}`)
}

/** 创建发票 */
export function createInvoice(data: InvoiceFormData) {
  return post<InvoiceRecord>(`${BASE}/invoices`, data)
}

/** 更新发票 */
export function updateInvoice(id: number, data: InvoiceFormData) {
  return put<InvoiceRecord>(`${BASE}/invoices/${id}`, data as unknown as Record<string, any>)
}

/** 删除发票 */
export function deleteInvoice(id: number) {
  return del(`${BASE}/invoices/${id}`)
}

/** 开具发票（草稿→已开具） */
export function issueInvoice(id: number) {
  return put(`${BASE}/invoices/${id}/issue`)
}

/** 核验发票 */
export function verifyInvoice(id: number) {
  return put(`${BASE}/invoices/${id}/verify`)
}

/** 作废发票 */
export function cancelInvoice(id: number, reason: string) {
  return put(`${BASE}/invoices/${id}/cancel`, { reason })
}

/** 税务计算 */
export function calculateTax(data: { amount: number; taxRate: number; type: string; includeTax?: boolean }) {
  return post<TaxCalcResult>(`${BASE}/tax/calculate`, data)
}

/** 本月发票税务汇总 */
export function getInvoiceTaxSummary() {
  return get<{ totalInvoiced: number; totalPaid: number; totalPending: number; month?: string }>(`${BASE}/tax/summary`)
}

// ==================== 财务权限 ====================

/** 获取财务角色列表 */
export function getFinanceRoles() {
  return get<FinanceRole[]>(`${BASE}/roles`)
}

/** 创建/更新财务角色 */
export function saveFinanceRole(data: Partial<FinanceRole> & { id?: number }) {
  return data.id
    ? put<FinanceRole>(`${BASE}/roles/${data.id}`, data)
    : post<FinanceRole>(`${BASE}/roles`, data)
}

/** 删除财务角色 */
export function deleteFinanceRole(id: number) {
  return del(`${BASE}/roles/${id}`)
}

/** 获取财务权限列表 */
export function getFinancePermissions(params?: { roleId?: number }) {
  return get<FinancePermission[]>(`${BASE}/permissions`, params)
}

/** 分配财务权限 */
export function assignPermission(data: PermissionAssignParams) {
  return post(`${BASE}/permissions`, data)
}

/** 更新财务权限 */
export function updatePermission(id: number, data: PermissionAssignParams) {
  return put(`${BASE}/permissions/${id}`, data as unknown as Record<string, any>)
}

/** 移除财务权限 */
export function removePermission(id: number) {
  return del(`${BASE}/permissions/${id}`)
}

// ==================== 数据同步 ====================

/** 获取同步状态 */
export function getSyncStatus() {
  return get<SyncStatus>(`${BASE}/sync/status`)
}

/** 触发手动同步 */
export function triggerSync(source?: string) {
  return post(`${BASE}/sync/trigger`, { source })
}

/** 未入账订单 */
export function getPendingOrders() {
  return get<PendingOrderRow[]>(`${BASE}/orders/pending`)
}

export function syncOrders(orderIds: number[]) {
  return post<{ synced: number; lastSyncTime?: string }>(`${BASE}/orders/sync`, { orderIds })
}

export function syncAllPendingOrders() {
  return post<{ synced: number; lastSyncTime?: string }>(`${BASE}/orders/sync-all`)
}

export function getFinanceGoals() {
  return get<{ goalMonthCents: number; goalYearCents: number }>(`${BASE}/goals`)
}

export function saveFinanceGoals(data: { goalMonthCents?: number; goalYearCents?: number }) {
  return put(`${BASE}/goals`, data)
}

export function dedupeBudgets() {
  return post<{ removed: number }>(`${BASE}/budgets/dedupe`)
}

export function cleanSampleInvoices() {
  return post<{ removed: number }>(`${BASE}/invoices/clean-samples`)
}

export interface PendingOrderRow {
  orderId: number
  orderNo: string
  paidDate?: string
  buyerLabel?: string
  itemTitle?: string
  payAmount?: number
  payAmountCents?: number
  incomeCategory?: string
  testOrder?: boolean
  zeroAmount?: boolean
}

/** 获取同步配置列表 */
export function getSyncConfigs() {
  return get<SyncConfig[]>(`${BASE}/sync/configs`)
}

/** 更新同步配置 */
export function updateSyncConfig(id: number, data: Partial<SyncConfig>) {
  return put(`${BASE}/sync/configs/${id}`, data)
}
