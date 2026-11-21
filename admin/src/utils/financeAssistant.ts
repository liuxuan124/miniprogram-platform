/**
 * 财务助手的确定性回答引擎。
 *
 * 🔴 设计口径：这不是大模型，也伪装成大模型。所有回答都从「本页真实拉取的财务数据」算出来，
 * 每条结论都能在数据里找到出处；不做任何编造。原来的 3 条写死正则 + 假「已保存草稿」
 * 就是典型的「假智能」，这里改成规则透明、数据可溯源的财务分析。
 */
import type {
  FinanceDashboard,
  FinanceTrendItem,
  CategorySummary,
  BudgetAlert,
} from '@/types/finance'
import { formatYuan } from '@/utils/financeMoney'

export interface AssistantSnapshot {
  dashboard: FinanceDashboard
  trend: FinanceTrendItem[]
  incomeCategories: CategorySummary[]
  expenseCategories: CategorySummary[]
  alerts: BudgetAlert[]
  pendingOrderCount: number
  month: number
  year: number
}

export interface AssistantAction {
  type: 'download-summary' | 'sync-orders'
  label: string
  payload?: string
}

export interface AssistantAnswer {
  text: string
  action?: AssistantAction
}

const n = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0)

/** 依据真实数据回答财务问题。未知问题给出能力边界，不编造。 */
export function answerFinanceQuestion(question: string, s: AssistantSnapshot): AssistantAnswer {
  const q = String(question || '').trim()
  const d = s.dashboard || ({} as FinanceDashboard)
  const income = n(d.totalIncome)
  const expense = n(d.totalExpense)
  const profit = n(d.netProfit)
  const goalMonth = n(d.goalMonth)
  const gap = Math.max(0, goalMonth - income)

  // 1) 收入 / 净利 / 赚了多少
  // 🔴 「哪类内容最赚钱」这类分类问题也含「赚」字，必须先排除分类关键词，
  //    否则会被这条宽泛规则抢先匹配（实测：分类回答恒空，测试变红才发现）。
  const isCategoryQuestion = /哪类|分类|最赚|花在哪|订阅|类目/.test(q)
  if (!isCategoryQuestion && /赚|收入|净利|多少钱|盈利/.test(q)) {
    const goalLine = goalMonth > 0
      ? `本月目标 ¥${formatYuan(goalMonth)}，${gap > 0 ? `还差 ¥${formatYuan(gap)}` : '已达成'}。`
      : '（未设置月度收入目标）'
    return { text: `本月收入 ¥${formatYuan(income)}，支出 ¥${formatYuan(expense)}，净利 ¥${formatYuan(profit)}。${goalLine}` }
  }

  // 2) 分类：哪类最赚钱 / 钱花在哪 / 订阅费
  if (/哪类|分类|最赚|花在哪|订阅|类目/.test(q)) {
    const wantsExpense = /花|支出|成本|订阅/.test(q)
    const rows = wantsExpense ? s.expenseCategories : s.incomeCategories
    const label = wantsExpense ? '支出' : '收入'
    if (!rows || !rows.length) {
      return { text: `暂无${label}分类数据。先在「收支明细」里记几笔带分类的流水，我就能按分类分析。` }
    }
    const top = [...rows].sort((a, b) => n(b.amount) - n(a.amount)).slice(0, 5)
    const lines = top.map((r, i) => `${i + 1}. ${r.category} ¥${formatYuan(n(r.amount))}（${n(r.percentage)}%）`)
    if (/订阅/.test(q)) {
      const sub = rows.filter((r) => /订阅|软件|服务/.test(r.category))
      if (sub.length) {
        return { text: `订阅/软件类支出：${sub.map((r) => `${r.category} ¥${formatYuan(n(r.amount))}`).join('、')}。` }
      }
    }
    return { text: `${label}分类 TOP ${top.length}（来自收支明细真实汇总）：\n${lines.join('\n')}` }
  }

  // 3) 预算 / 花超了吗 / 离目标
  if (/预算|花超|超支|目标|预警/.test(q)) {
    const alerts = (s.alerts || []).filter((a) => !a.handled)
    const over = alerts.filter((a) => a.level === 'danger')
    const parts: string[] = []
    if (goalMonth > 0) {
      parts.push(`本月收入目标 ¥${formatYuan(goalMonth)}，当前 ¥${formatYuan(income)}，${gap > 0 ? `还差 ¥${formatYuan(gap)}` : '已达成'}。`)
    }
    if (n(d.budgetUsageRate) > 0) parts.push(`整体预算已用 ${n(d.budgetUsageRate)}%。`)
    if (alerts.length) {
      parts.push(`有 ${alerts.length} 条未处理预警${over.length ? `（其中 ${over.length} 条严重超支）` : ''}。`)
    } else {
      parts.push('当前没有未处理的预算预警。')
    }
    return { text: parts.join('') || '暂无预算数据。' }
  }

  // 4) 月度小结 → 生成真实文本 + 下载动作（原来只弹「已保存草稿」，其实什么都没存）
  if (/小结|报告|总结/.test(q)) {
    const topIncome = (s.incomeCategories || [])[0]
    const topExpense = (s.expenseCategories || [])[0]
    const lines = [
      `${s.year} 年 ${s.month} 月经营小结`,
      '',
      `收入：¥${formatYuan(income)}`,
      `支出：¥${formatYuan(expense)}`,
      `净利：¥${formatYuan(profit)}`,
      goalMonth > 0 ? `目标完成：${((income / goalMonth) * 100).toFixed(1)}%（目标 ¥${formatYuan(goalMonth)}）` : '',
      topIncome ? `主要收入来源：${topIncome.category}（¥${formatYuan(n(topIncome.amount))}）` : '',
      topExpense ? `主要支出方向：${topExpense.category}（¥${formatYuan(n(topExpense.amount))}）` : '',
      `未入账订单：${s.pendingOrderCount} 笔`,
      '',
      '数据来源：财务管理-收支明细/预算与目标（本页实时汇总）。',
    ].filter(Boolean)
    const payload = lines.join('\n')
    return {
      text: `已按本页真实数据生成 ${s.month} 月小结（收入 ¥${formatYuan(income)}、净利 ¥${formatYuan(profit)}）。点下方按钮下载 .txt。`,
      action: { type: 'download-summary', label: '下载小结', payload },
    }
  }

  // 5) 未入账订单 → 真实笔数 + 真实同步动作
  if (/记账|入账|订单|同步/.test(q)) {
    const count = s.pendingOrderCount
    if (!count) return { text: '当前没有未入账的订单，明细已是最新。' }
    return {
      text: `有 ${count} 笔已付款订单还没入账。点下方按钮确认后写入收支流水（只同步真实收款订单，不含测试单与 ¥0 单）。`,
      action: { type: 'sync-orders', label: `确认入账 ${count} 笔` },
    }
  }

  // 6) 兜底：明确能力边界，不假装理解
  return {
    text: '我只能基于本页真实财务数据回答：本月收支净利、按分类的收支构成、预算与目标完成情况、生成月度小结、把未入账订单写入流水。换个问法试试。',
  }
}
