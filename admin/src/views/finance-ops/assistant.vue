<template>
  <div class="commerce-wb mw-page">
    <div class="head">
      <div>
        <h1 class="h1">财务问答助手</h1>
        <div class="sub">基于本页真实流水、订单与预算数据回答；规则透明、结论可溯源，不做编造。所有写入动作都要你确认</div>
      </div>
    </div>

    <div class="ov2">
      <section class="card chat-panel">
        <div class="chat">
          <div v-if="!messages.length" class="bub-a">
            我可以回答：本月赚了多少、哪类内容最赚钱、这个月花超了吗、帮我写月度小结、把未入账订单记账。所有数字都来自本页真实财务数据。
          </div>
          <template v-for="(m, i) in messages" :key="i">
            <div v-if="m.role === 'u'" class="bub-u">{{ m.text }}</div>
            <div v-else class="bub-a">
              <div class="answer-text">{{ m.text }}</div>
              <div v-if="m.action" style="margin-top: 8px">
                <button type="button" class="btn sm primary" :disabled="loading" @click="runAction(m.action!)">{{ m.action.label }}</button>
              </div>
            </div>
          </template>
        </div>
        <div class="composer">
          <div class="chips">
            <button v-for="c in chips" :key="c" type="button" class="chip" @click="ask(c)">{{ c }}</button>
          </div>
          <form class="cbox" @submit.prevent="ask(input)">
            <textarea v-model="input" placeholder="比如：上个月的订阅费一共多少？" rows="2" />
            <button type="submit" class="btn sm primary">发送</button>
          </form>
        </div>
      </section>

      <div class="side-cards">
        <section class="card">
          <h2 class="h2">助手能看到什么</h2>
          <div class="sub">只读你自己的经营数据，不对外</div>
          <ul class="kvs">
            <li>收支流水 {{ txCount }} 条</li>
            <li>订单与商品（来自商业变现）</li>
            <li>预算与目标</li>
            <li>发票与税率设置</li>
          </ul>
        </section>
        <section class="card">
          <h2 class="h2">多人协作</h2>
          <div class="sub">原「财务权限」：现在只有你一个人用，先收起来</div>
          <div class="note">
            等你请了助理或会计，再在「系统设置 → 成员与权限」里给他们开只读或记账权限。权限按数据范围分：只看汇总 /
            看明细 / 可记账 / 可开票。
          </div>
          <button type="button" class="btn sm" style="margin-top: 10px" @click="router.push('/settings/logs')">
            查看操作日志
          </button>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  getFinanceDashboard,
  getFinanceTrend,
  getIncomeCategorySummary,
  getExpenseCategorySummary,
  getBudgetAlerts,
  getTransactionList,
  getPendingOrders,
  syncAllPendingOrders,
} from '@/api/finance'
import type { FinanceDashboard, FinanceTrendItem, CategorySummary, BudgetAlert } from '@/types/finance'
import { answerFinanceQuestion, type AssistantAction, type AssistantSnapshot } from '@/utils/financeAssistant'
import { downloadBlob } from '@/utils/downloadBlob'

defineOptions({ name: 'FinanceOpsAssistant' })

const router = useRouter()
const input = ref('')
const txCount = ref(0)
const pendingCount = ref(0)
const loading = ref(false)
const dash = ref<FinanceDashboard>({} as FinanceDashboard)
const trend = ref<FinanceTrendItem[]>([])
const incomeCats = ref<CategorySummary[]>([])
const expenseCats = ref<CategorySummary[]>([])
const alerts = ref<BudgetAlert[]>([])
const messages = ref<
  { role: 'u' | 'a'; text: string; action?: AssistantAction }[]
>([])

const now = new Date()
const snapshot = computed<AssistantSnapshot>(() => ({
  dashboard: dash.value,
  trend: trend.value,
  incomeCategories: incomeCats.value,
  expenseCategories: expenseCats.value,
  alerts: alerts.value,
  pendingOrderCount: pendingCount.value,
  month: now.getMonth() + 1,
  year: now.getFullYear(),
}))

const chips = computed(() => [
  '本月赚了多少',
  '哪类内容最赚钱',
  '这个月花超了吗',
  '帮我写月度经营小结',
  `把这 ${pendingCount.value} 笔订单记账`,
])

function monthRange() {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const last = new Date(y, now.getMonth() + 1, 0).getDate()
  return { startDate: `${y}-${m}-01`, endDate: `${y}-${m}-${String(last).padStart(2, '0')}` }
}

async function refreshStats() {
  const range = monthRange()
  const [d, t, tr, ic, ec, ba, po] = await Promise.all([
    getFinanceDashboard(),
    getTransactionList({ page: 1, pageSize: 1 }),
    getFinanceTrend(range),
    getIncomeCategorySummary(range),
    getExpenseCategorySummary(range),
    getBudgetAlerts({ handled: false }),
    getPendingOrders(),
  ])
  dash.value = ((d as any)?.data ?? d ?? {}) as FinanceDashboard
  txCount.value = Number((t as any)?.data?.total ?? 0)
  trend.value = (((tr as any)?.data ?? tr ?? []) as FinanceTrendItem[])
  incomeCats.value = (((ic as any)?.data ?? ic ?? []) as CategorySummary[])
  expenseCats.value = (((ec as any)?.data ?? ec ?? []) as CategorySummary[])
  alerts.value = (((ba as any)?.data ?? ba ?? []) as BudgetAlert[])
  const pending = (((po as any)?.data ?? po ?? []) as any[])
  pendingCount.value = pending.length
}

async function ask(text: string) {
  const q = String(text || input.value).trim()
  if (!q) return
  messages.value.push({ role: 'u', text: q })
  input.value = ''
  const answer = answerFinanceQuestion(q, snapshot.value)
  messages.value.push({ role: 'a', text: answer.text, action: answer.action })
}

async function runAction(action: AssistantAction) {
  if (action.type === 'download-summary') {
    const blob = new Blob([action.payload || ''], { type: 'text/plain;charset=utf-8' })
    const ok = downloadBlob(blob, `finance-summary-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}.txt`)
    ElMessage[ok ? 'success' : 'error'](ok ? '小结已下载' : '下载失败')
    return
  }
  if (action.type === 'sync-orders') {
    try {
      await ElMessageBox.confirm(`确认把 ${pendingCount.value} 笔未入账订单写入收支流水？`, '确认入账', { type: 'warning' })
    } catch { return }
    loading.value = true
    try {
      const res = await syncAllPendingOrders()
      const synced = Number((res as any)?.data?.synced ?? 0)
      ElMessage.success(`已入账 ${synced} 笔`)
      await refreshStats()
    } catch (err: any) {
      ElMessage.error(err?.message || '入账失败')
    } finally {
      loading.value = false
    }
  }
}

onMounted(refreshStats)
</script>

<style scoped lang="scss">
.chat-panel {
  display: flex;
  flex-direction: column;
  min-height: 420px;
}
.chat {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 360px;
  overflow-y: auto;
}
.bub-u {
  align-self: flex-end;
  max-width: 86%;
  background: var(--ink);
  color: #fff;
  padding: 10px 12px;
  border-radius: 12px 12px 4px 12px;
  font-size: 13px;
}
.bub-a {
  background: var(--accsoft);
  padding: 12px;
  border-radius: 12px 12px 12px 4px;
  font-size: 13px;
  line-height: 1.6;
}
.answer-text { white-space: pre-line; }
.composer {
  border-top: 1px solid var(--line);
  padding-top: 12px;
  margin-top: 12px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.cbox {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  textarea {
    flex: 1;
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px;
    resize: vertical;
  }
}
.side-cards {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.kvs {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  color: var(--mute);
  li {
    padding: 4px 0;
  }
}
.note {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--as);
  color: var(--a);
  font-size: 12.5px;
  line-height: 1.6;
}
</style>
