<template>
  <div class="commerce-wb mw-page" v-loading="loading">
    <div class="head">
      <div>
        <h1 class="h1">预算与目标</h1>
        <div class="sub">先定目标，再管成本；超支和掉队都会在概览里提醒</div>
      </div>
      <div class="actions">
        <button type="button" class="btn primary" @click="openForm()">＋ 新建预算</button>
      </div>
    </div>

    <div v-if="dupCount > 0" class="hint warn">
      <span
        ><b>有 {{ dupCount }} 条完全重复的预算</b>（同名、同周期、同金额，都是草稿），多半是初始化时重复写入的。</span
      >
      <button type="button" class="btn sm primary" @click="confirmDedupe">清理重复</button>
    </div>

    <section v-if="alerts.length" class="card" style="margin-top: 12px">
      <h2 class="h2">预算预警 <span class="faint">（{{ alerts.length }} 条未处理）</span></h2>
      <div class="group cardish" style="margin-top: 8px">
        <div v-for="a in alerts" :key="a.id" class="crow">
          <div class="cmain">
            <b>{{ a.budgetName }} · {{ a.category || '整体' }}</b>
            <div class="cmeta">
              <span :class="a.level === 'danger' ? 'tag t-err' : 'tag t-warn'">{{ a.level === 'danger' ? '严重超支' : '接近上限' }}</span>
              <span>已用 ¥{{ formatYuan(a.usedAmount) }} / ¥{{ formatYuan(a.budgetAmount) }}（{{ a.usageRate }}%）</span>
              <span>{{ a.alertTime }}</span>
            </div>
          </div>
          <button type="button" class="btn sm primary" @click="handleAlert(a)">标记已处理</button>
        </div>
      </div>
    </section>

    <div class="ov2">
      <section class="card">
        <h2 class="h2">收入目标</h2>
        <div class="sub">目标是给自己定的，不是系统默认</div>
        <div class="row goals">
          <div class="field">
            <label>月度收入目标（元）</label>
            <el-input-number v-model="goalMonthYuan" :min="0" :step="100" />
          </div>
          <div class="field">
            <label>年度收入目标（元）</label>
            <el-input-number v-model="goalYearYuan" :min="0" :step="1000" />
          </div>
        </div>
        <button type="button" class="btn sm primary" style="margin-top: 12px" @click="saveGoals">保存目标</button>
      </section>
    </div>

    <section class="card" style="margin-top: 16px">
      <h2 class="h2">预算列表</h2>
      <div class="sub">周期显示为「年度 / 季度 / 月度」，不再显示 yearly 这类原始值</div>
      <div class="group cardish" style="margin-top: 8px">
        <div v-for="b in budgets" :key="b.id" class="crow">
          <div class="cmain">
            <b>{{ b.name }}</b>
            <div class="cmeta">
              <span>{{ labelBudgetPeriod(b.period) }}</span>
              <span>{{ b.startDate }} ~ {{ b.endDate }}</span>
              <span class="tag" :class="b.status === 'active' ? 't-live' : 't-draft'">{{ labelBudgetStatus(b.status) }}</span>
            </div>
            <div class="lvbar"><div :style="{ width: `${Math.min(100, Number(b.usageRate) || 0)}%` }" /></div>
          </div>
          <div class="c-num faint">¥{{ formatYuan(b.usedAmount) }} / ¥{{ formatYuan(b.totalBudget) }}</div>
          <button v-if="b.status === 'draft'" type="button" class="btn sm" @click="openForm(b)">编辑</button>
          <button v-if="b.status === 'draft'" type="button" class="btn sm primary" @click="activate(b.id)">启用</button>
          <button v-if="b.status === 'draft'" type="button" class="btn sm" @click="remove(b)">删除</button>
        </div>
        <div v-if="!budgets.length" class="muted pad">还没有预算，可新建一条草稿</div>
      </div>
    </section>

    <!-- 新建/编辑预算：后端 Period 校验 + 金额单位元；status 由后端强制 draft -->
    <el-dialog v-model="formVisible" :title="form.id ? '编辑预算草稿' : '新建预算'" width="520px" :close-on-click-modal="false">
      <el-form label-width="100px">
        <el-form-item label="预算名称" required><el-input v-model="form.name" placeholder="如 2026 年度运营预算" /></el-form-item>
        <el-form-item label="预算周期" required>
          <el-select v-model="form.period" style="width: 100%">
            <el-option v-for="p in PERIODS" :key="p.value" :label="p.label" :value="p.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="开始日期" required><el-input v-model="form.startDate" placeholder="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="结束日期" required><el-input v-model="form.endDate" placeholder="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="总预算（元）" required>
          <el-input-number v-model="form.totalBudget" :min="0.01" :precision="2" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitForm">保存草稿</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  getBudgetList,
  createBudget as apiCreateBudget,
  updateBudget as apiUpdateBudget,
  deleteBudget as apiDeleteBudget,
  activateBudget,
  getBudgetAlerts,
  handleBudgetAlert as apiHandleBudgetAlert,
  getFinanceGoals,
  saveFinanceGoals,
  dedupeBudgets,
  getFinanceDashboard,
} from '@/api/finance'
import type { BudgetFormData, BudgetRecord, BudgetAlert } from '@/types/finance'
import { formatYuan, yuanToCents } from '@/utils/financeMoney'
import { labelBudgetPeriod, labelBudgetStatus } from '@/utils/financeLabels'

defineOptions({ name: 'FinanceOpsBudget' })

const PERIODS = [
  { label: '年度', value: 'yearly' },
  { label: '季度', value: 'quarterly' },
  { label: '月度', value: 'monthly' },
]

const loading = ref(false)
const saving = ref(false)
const formVisible = ref(false)
const budgets = ref<BudgetRecord[]>([])
const alerts = ref<BudgetAlert[]>([])
const dupCount = ref(0)
const goalMonthYuan = ref(6000)
const goalYearYuan = ref(60000)

function emptyForm(): BudgetFormData {
  const y = new Date().getFullYear()
  return { name: `${y} 年度运营预算`, period: 'yearly', startDate: `${y}-01-01`, endDate: `${y}-12-31`, totalBudget: 0, departments: [], items: [] }
}
const form = ref<BudgetFormData>(emptyForm())

async function load() {
  loading.value = true
  try {
    const [bRes, gRes, dRes, aRes] = await Promise.all([
      getBudgetList({ page: 1, pageSize: 50 }),
      getFinanceGoals(),
      getFinanceDashboard(),
      getBudgetAlerts({ handled: false }),
    ])
    const data = (bRes as any)?.data
    budgets.value = data?.records ?? data?.list ?? []
    alerts.value = ((aRes as any)?.data ?? aRes ?? []) as BudgetAlert[]
    dupCount.value = Number((dRes as any)?.data?.duplicateBudgetCount ?? (dRes as any)?.duplicateBudgetCount ?? 0)
    const g = (gRes as any)?.data ?? gRes
    goalMonthYuan.value = (g?.goalMonthCents ?? 600000) / 100
    goalYearYuan.value = (g?.goalYearCents ?? 6000000) / 100
  } finally {
    loading.value = false
  }
}

async function saveGoals() {
  await saveFinanceGoals({
    goalMonthCents: yuanToCents(goalMonthYuan.value),
    goalYearCents: yuanToCents(goalYearYuan.value),
  })
  ElMessage.success('已保存目标')
}

async function confirmDedupe() {
  try {
    await ElMessageBox.confirm('保留最早的一条，其余删除。它们都是草稿，没有实际占用。', '清理重复预算', {
      type: 'warning',
    })
  } catch {
    return
  }
  const res = await dedupeBudgets()
  ElMessage.success(`已清理 ${(res as any)?.data?.removed ?? 0} 条`)
  await load()
}

async function activate(id: number) {
  await activateBudget(id)
  ElMessage.success('已启用，支出会开始占用这个预算')
  await load()
}

function openForm(row?: BudgetRecord) {
  form.value = row
    ? {
        id: row.id,
        name: row.name,
        period: row.period,
        startDate: row.startDate,
        endDate: row.endDate,
        totalBudget: Number(row.totalBudget),
        departments: row.departments || [],
        items: [],
      }
    : emptyForm()
  formVisible.value = true
}

async function submitForm() {
  const f = form.value
  if (!f.name.trim()) { ElMessage.warning('请填写预算名称'); return }
  if (!(Number(f.totalBudget) > 0)) { ElMessage.warning('总预算需大于 0'); return }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(f.endDate)) {
    ElMessage.warning('日期格式应为 YYYY-MM-DD'); return
  }
  if (f.startDate > f.endDate) { ElMessage.warning('结束日期不能早于开始日期'); return }
  saving.value = true
  try {
    if (f.id) await apiUpdateBudget(f.id, f)
    else await apiCreateBudget(f)
    formVisible.value = false
    ElMessage.success(f.id ? '已保存草稿' : '已新建预算草稿')
    await load()
  } catch (err: any) {
    ElMessage.error(err?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function remove(b: BudgetRecord) {
  try {
    await ElMessageBox.confirm(`确认删除预算「${b.name}」？其预警记录也会一并删除。`, '删除预算', { type: 'warning' })
  } catch { return }
  try {
    await apiDeleteBudget(b.id)
    ElMessage.success('已删除')
    await load()
  } catch (err: any) {
    ElMessage.error(err?.message || '删除失败')
  }
}

async function handleAlert(a: BudgetAlert) {
  try {
    await apiHandleBudgetAlert(a.id, '运营已处理')
    ElMessage.success('已标记为处理')
    await load()
  } catch (err: any) {
    ElMessage.error(err?.message || '操作失败')
  }
}

onMounted(load)
</script>

<style scoped lang="scss">
.t-warn { color: var(--a); background: var(--as); }
.hint.warn {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--rs);
  color: var(--r);
  margin-bottom: 12px;
  span {
    flex: 1;
  }
}
.goals {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 12px;
}
.field label {
  display: block;
  font-size: 13px;
  margin-bottom: 6px;
}
.lvbar {
  height: 8px;
  border-radius: 4px;
  background: var(--ns);
  margin-top: 8px;
  overflow: hidden;
  div {
    height: 100%;
    background: var(--acc);
  }
}
.cardish .crow {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line2);
}
.pad {
  padding: 24px;
  text-align: center;
}
</style>
