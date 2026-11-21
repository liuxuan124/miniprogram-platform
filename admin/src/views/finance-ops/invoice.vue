<template>
  <div class="commerce-wb mw-page" v-loading="loading">
    <div class="head">
      <div>
        <h1 class="h1">票据与税务</h1>
        <div class="sub">用户申请发票、你开票、月底导给会计</div>
      </div>
      <div class="actions">
        <button type="button" class="btn primary" @click="openForm()">＋ 新建发票</button>
      </div>
    </div>

    <div class="tabs-line">
      <button type="button" :class="{ on: tab === 'list' }" @click="tab = 'list'">已开与草稿 {{ invoices.length }}</button>
      <button type="button" :class="{ on: tab === 'tax' }" @click="tab = 'tax'">税率与导出</button>
    </div>

    <template v-if="tab === 'list'">
      <div v-if="sampleCount > 0" class="hint warn">
        <span
          ><b>{{ sampleCount }} 张示例发票（号码相同）</b>，是初始化的示例数据，建议清理后再录入真实发票。</span
        >
        <button type="button" class="btn sm primary" @click="confirmClean">清理示例数据</button>
      </div>
      <div class="group cardish">
        <div v-for="inv in invoices" :key="inv.id" class="crow">
          <div class="cmain">
            <b>{{ inv.invoiceNumber }}</b>
            <div class="cmeta">
              <span>{{ labelInvoiceType(inv.invoiceType) }}</span>
              <span>{{ inv.receiver }}</span>
              <span>{{ inv.issueDate }}</span>
              <span v-if="inv.taxRate != null">税率 {{ inv.taxRate }}%</span>
              <span v-if="(inv as any).sample" class="tag t-err">示例数据</span>
            </div>
          </div>
          <div class="c-num">
            ¥{{ formatYuan(Number(inv.amount)) }}<span class="faint" style="font-size: 12px"> / 税 ¥{{ formatYuan(Number(inv.taxAmount || 0)) }}</span>
          </div>
          <span class="tag" :class="statusClass(inv.invoiceStatus)">{{ labelInvoiceStatus(inv.invoiceStatus) }}</span>
          <div class="rowacts">
            <button v-if="inv.invoiceStatus === 'draft'" type="button" class="btn sm" @click="openForm(inv)">编辑</button>
            <button v-if="inv.invoiceStatus === 'draft'" type="button" class="btn sm primary" @click="doIssue(inv)">开具</button>
            <button v-if="inv.invoiceStatus === 'draft'" type="button" class="btn sm" @click="doDelete(inv)">删除</button>
            <button v-if="inv.invoiceStatus === 'issued' || inv.invoiceStatus === 'pending'" type="button" class="btn sm primary" @click="doVerify(inv)">核验</button>
            <button v-if="inv.invoiceStatus !== 'draft' && inv.invoiceStatus !== 'cancelled'" type="button" class="btn sm" @click="doCancel(inv)">作废</button>
          </div>
        </div>
        <div v-if="!invoices.length" class="muted pad">还没有发票</div>
      </div>
    </template>

    <template v-else>
      <section class="card">
        <h2 class="h2">导出给会计</h2>
        <div class="sub">按月导出收支流水和发票清单</div>
        <div class="row" style="gap: 10px; margin-top: 12px">
          <el-date-picker v-model="exportMonth" type="month" value-format="YYYY-MM" />
          <button type="button" class="btn primary" @click="doExport">导出</button>
        </div>
        <div class="faint" style="margin-top: 10px">导出内容：已确认流水、发票清单；不含测试订单与 ¥0 记录</div>
      </section>
    </template>

    <!-- 新建/编辑发票：后端仅草稿可编辑，税额由后端按 amount×taxRate/100 自动计算 -->
    <el-dialog v-model="formVisible" :title="form.id ? '编辑发票草稿' : '新建发票'" width="520px" :close-on-click-modal="false">
      <el-form label-width="96px">
        <el-form-item label="发票号码" required>
          <el-input v-model="form.invoiceNumber" placeholder="如 02400000XXXX" />
        </el-form-item>
        <el-form-item label="发票类型" required>
          <el-select v-model="form.invoiceType" style="width: 100%">
            <el-option v-for="t in INVOICE_TYPES" :key="t.value" :label="t.label" :value="t.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="金额（元）" required>
          <el-input-number v-model="form.amount" :min="0" :precision="2" style="width: 100%" />
        </el-form-item>
        <el-form-item label="税率（%）" required>
          <el-input-number v-model="form.taxRate" :min="0" :max="100" :precision="2" style="width: 100%" />
          <div class="faint">税额 ¥{{ formatYuan(previewTax) }}，价税合计 ¥{{ formatYuan(previewTotal) }}（保存时由后端计算）</div>
        </el-form-item>
        <el-form-item label="开票方" required><el-input v-model="form.issuer" /></el-form-item>
        <el-form-item label="收票方" required><el-input v-model="form.receiver" /></el-form-item>
        <el-form-item label="开票日期" required><el-input v-model="form.issueDate" placeholder="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="到期日期" required><el-input v-model="form.dueDate" placeholder="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="说明"><el-input v-model="form.description" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitForm">保存草稿</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  getInvoiceList,
  cleanSampleInvoices,
  exportReport,
  createInvoice,
  updateInvoice,
  issueInvoice,
  verifyInvoice,
  cancelInvoice,
  deleteInvoice,
} from '@/api/finance'
import type { InvoiceFormData, InvoiceRecord, InvoiceType } from '@/types/finance'
import { formatYuan } from '@/utils/financeMoney'
import { downloadBlob } from '@/utils/downloadBlob'
import { labelInvoiceStatus, labelInvoiceType } from '@/utils/financeLabels'

defineOptions({ name: 'FinanceOpsInvoice' })

const INVOICE_TYPES: { label: string; value: InvoiceType }[] = [
  { label: '增值税普通发票', value: 'vat_normal' },
  { label: '增值税专用发票', value: 'vat_special' },
  { label: '收据', value: 'receipt' },
]

const route = useRoute()
const loading = ref(false)
const saving = ref(false)
const formVisible = ref(false)
const tab = ref<'list' | 'tax'>('list')
const invoices = ref<InvoiceRecord[]>([])
const exportMonth = ref(new Date().toISOString().slice(0, 7))
const today = new Date().toISOString().slice(0, 10)

function emptyForm(): InvoiceFormData {
  return {
    invoiceNumber: '',
    invoiceType: 'vat_normal',
    amount: 0,
    taxRate: 0,
    issuer: '本公司',
    receiver: '',
    issueDate: today,
    dueDate: today,
    description: '',
  }
}
const form = ref<InvoiceFormData>(emptyForm())

const previewTax = computed(() => (Number(form.value.amount) || 0) * (Number(form.value.taxRate) || 0) / 100)
const previewTotal = computed(() => (Number(form.value.amount) || 0) + previewTax.value)

const sampleCount = computed(() => invoices.value.filter((i) => (i as any).sample).length)

function statusClass(status: string): string {
  if (status === 'issued' || status === 'verified') return 't-live'
  if (status === 'cancelled') return 't-err'
  return 't-draft'
}

function openForm(row?: InvoiceRecord) {
  form.value = row
    ? {
        id: row.id,
        invoiceNumber: row.invoiceNumber,
        invoiceType: row.invoiceType,
        amount: Number(row.amount),
        taxRate: Number(row.taxRate),
        issuer: row.issuer,
        receiver: row.receiver,
        issueDate: row.issueDate,
        dueDate: row.dueDate,
        description: row.description || '',
      }
    : emptyForm()
  formVisible.value = true
}

function validateForm(): boolean {
  const f = form.value
  if (!f.invoiceNumber.trim()) { ElMessage.warning('请填写发票号码'); return false }
  if (!(Number(f.amount) > 0)) { ElMessage.warning('金额需大于 0'); return false }
  if (!f.issuer.trim() || !f.receiver.trim()) { ElMessage.warning('请填写开票方与收票方'); return false }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.issueDate) || !/^\d{4}-\d{2}-\d{2}$/.test(f.dueDate)) {
    ElMessage.warning('日期格式应为 YYYY-MM-DD'); return false
  }
  return true
}

async function submitForm() {
  if (!validateForm()) return
  saving.value = true
  try {
    const payload: InvoiceFormData = { ...form.value }
    if (payload.id) await updateInvoice(payload.id, payload)
    else await createInvoice(payload)
    formVisible.value = false
    ElMessage.success(payload.id ? '已保存草稿' : '已新建发票草稿')
    await load()
  } catch (err: any) {
    ElMessage.error(err?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function withConfirm(message: string, action: () => Promise<unknown>, okText: string) {
  try {
    await ElMessageBox.confirm(message, '确认操作', { type: 'warning' })
  } catch { return }
  try {
    await action()
    ElMessage.success(okText)
    await load()
  } catch (err: any) {
    ElMessage.error(err?.message || '操作失败')
  }
}

function doIssue(inv: InvoiceRecord) {
  withConfirm(`确认开具发票 ${inv.invoiceNumber}？开具后不可再编辑。`, () => issueInvoice(inv.id), '已开具')
}
function doVerify(inv: InvoiceRecord) {
  withConfirm(`确认核验发票 ${inv.invoiceNumber}？`, () => verifyInvoice(inv.id), '已核验')
}
function doCancel(inv: InvoiceRecord) {
  withConfirm(`确认作废发票 ${inv.invoiceNumber}？作废后不可恢复。`, () => cancelInvoice(inv.id, '运营作废'), '已作废')
}
function doDelete(inv: InvoiceRecord) {
  withConfirm(`确认删除草稿发票 ${inv.invoiceNumber}？`, () => deleteInvoice(inv.id), '已删除')
}

async function load() {
  loading.value = true
  try {
    const res = await getInvoiceList({ page: 1, pageSize: 100 })
    const data = (res as any)?.data
    invoices.value = data?.records ?? data?.list ?? []
  } finally {
    loading.value = false
  }
}

async function confirmClean() {
  try {
    await ElMessageBox.confirm('将删除标记为示例的发票记录，不可恢复。', '清理示例数据', { type: 'warning' })
  } catch {
    return
  }
  const res = await cleanSampleInvoices()
  ElMessage.success(`已清理 ${(res as any)?.data?.removed ?? 0} 条`)
  await load()
}

async function doExport() {
  const [y, m] = exportMonth.value.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  try {
    const res = await exportReport({
      reportType: 'income_expense',
      startDate: `${exportMonth.value}-01`,
      endDate: `${exportMonth.value}-${String(last).padStart(2, '0')}`,
      format: 'csv',
    })
    const ok = downloadBlob(res, `finance-invoices-${exportMonth.value}.csv`)
    ElMessage[ok ? 'success' : 'error'](ok ? '导出已开始（请查看浏览器下载）' : '导出失败：未收到文件')
  } catch (err: any) {
    ElMessage.error(err?.message || '导出失败')
  }
}

onMounted(() => {
  if (route.query.tab === 'req') tab.value = 'list'
  load()
})
</script>

<style scoped lang="scss">
.tabs-line {
  display: flex;
  gap: 18px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 12px;
  button {
    border: 0;
    background: none;
    padding: 10px 2px;
    color: var(--mute);
    border-bottom: 2px solid transparent;
    cursor: pointer;
    &.on {
      color: var(--acc);
      font-weight: 600;
      border-bottom-color: var(--acc);
    }
  }
}
.hint.warn {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--rs);
  color: var(--r);
  margin-bottom: 12px;
}
.cardish .crow {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line2);
}
.rowacts {
  display: flex;
  gap: 6px;
  margin-left: auto;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.pad {
  padding: 24px;
  text-align: center;
}
</style>
