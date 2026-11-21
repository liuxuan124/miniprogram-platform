import { describe, it, expect } from 'vitest'
import { answerFinanceQuestion, type AssistantSnapshot } from './financeAssistant'

const base: AssistantSnapshot = {
  dashboard: {
    totalIncome: 12000,
    totalExpense: 4500,
    netProfit: 7500,
    goalMonth: 15000,
    budgetUsageRate: 62,
  } as any,
  trend: [],
  incomeCategories: [
    { category: '会员', amount: 8000, percentage: 66.7 },
    { category: '课程', amount: 4000, percentage: 33.3 },
  ],
  expenseCategories: [
    { category: '软件订阅', amount: 2000, percentage: 44.4 },
    { category: '推广投放', amount: 1500, percentage: 33.3 },
  ],
  alerts: [
    { id: 1, budgetId: 1, budgetName: '年度预算', category: '推广', usageRate: 92, level: 'danger', handled: false } as any,
  ],
  pendingOrderCount: 3,
  month: 11,
  year: 2026,
}

describe('answerFinanceQuestion —— 财务助手必须基于真实数据回答', () => {
  it('收入问答用的是 dashboard 的真实数字，不是写死的模板', () => {
    const a = answerFinanceQuestion('本月赚了多少', base)
    expect(a.text).toContain('12,000.00')
    expect(a.text).toContain('4,500.00')
    expect(a.text).toContain('7,500.00')
    expect(a.text).toContain('还差 ¥3,000.00')
  })

  it('换了数据后回答跟着变（证明不是常量）', () => {
    const changed = { ...base, dashboard: { ...base.dashboard, totalIncome: 99999 } as any }
    const a = answerFinanceQuestion('本月赚了多少', changed)
    expect(a.text).toContain('99,999.00')
    expect(a.text).not.toContain('12,000.00')
  })

  it('分类问答按金额从大到小排序且只取真实分类', () => {
    const a = answerFinanceQuestion('哪类内容最赚钱', base)
    expect(a.text.indexOf('会员')).toBeLessThan(a.text.indexOf('课程'))
    expect(a.text).toContain('8,000.00')
    // 支出分类不该混进收入回答
    expect(a.text).not.toContain('软件订阅')
  })

  it('花超了吗会带上未处理预警数与严重标记', () => {
    const a = answerFinanceQuestion('这个月花超了吗', base)
    expect(a.text).toContain('1 条未处理预警')
    expect(a.text).toContain('严重超支')
  })

  it('月度小结生成真实文本与下载动作（不再是假「已保存草稿」）', () => {
    const a = answerFinanceQuestion('帮我写月度经营小结', base)
    expect(a.action?.type).toBe('download-summary')
    expect(a.action?.payload).toContain('会员')
    expect(a.action?.payload).toContain('7,500.00')
    // 原来这里只弹「已保存草稿」，纯假动作
    expect(a.text).not.toContain('已保存')
  })

  it('记账问答使用真实未入账笔数，0 笔时不给同步动作', () => {
    const a = answerFinanceQuestion('把这些订单记账', base)
    expect(a.text).toContain('3 笔')
    expect(a.action?.type).toBe('sync-orders')
    const zero = answerFinanceQuestion('把这些订单记账', { ...base, pendingOrderCount: 0 })
    expect(zero.text).toContain('没有未入账')
    expect(zero.action).toBeUndefined()
  })

  it('未知问题给出能力边界，不编造答案', () => {
    const a = answerFinanceQuestion('今天天气怎么样', base)
    expect(a.text).toContain('只能基于本页真实财务数据')
    expect(a.action).toBeUndefined()
  })
})
