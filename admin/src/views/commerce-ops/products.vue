<template>
  <div class="commerce-wb mw-page" v-loading="loading">
    <div class="head">
      <div>
        <h1 class="h1">商品</h1>
        <div class="sub">按类型筛选 · 虚拟自动交付，实物填单号发货</div>
      </div>
      <div class="actions">
        <button type="button" class="btn primary" @click="goCreate">
          <MiniIcon name="plus" :size="15" />新建商品
        </button>
      </div>
    </div>

    <div class="tabs-line" role="tablist">
      <button
        v-for="t in typeTabs"
        :key="t.k"
        type="button"
        :class="{ on: typeTab === t.k }"
        @click="typeTab = t.k; fetchList()"
      >{{ t.l }}</button>
    </div>

    <div v-if="missingImageHint" class="hint warn">
      <MiniIcon name="img" :size="16" />
      <span><b>{{ missingImageHint }}</b>，用户在小程序里可能看到空白图。</span>
    </div>

    <div class="filters">
      <label class="search">
        <MiniIcon name="search" :size="15" />
        <input v-model="keyword" type="search" placeholder="搜索商品名称" @keyup.enter="fetchList" />
      </label>
      <select v-model="authorFilter" class="btn soft sm" style="padding:5px 10px" @change="onAuthorFilterChange">
        <option :value="0">作者：全部</option>
        <option v-for="a in authorOptions" :key="a.id" :value="a.id">{{ a.name || '未命名' }}</option>
      </select>
      <span class="faint">共 {{ total }} 个</span>
    </div>

    <div v-if="listError" class="empty-box">
      {{ listError }}
      <button type="button" class="btn sm" style="margin-left:8px" @click="fetchList">重试</button>
    </div>

    <div v-else class="group">
      <div class="group-scroll">
      <div class="chead">
        <span style="flex:1;padding-left:58px">商品</span>
        <span class="c-price">价格</span>
        <span class="c-num">库存</span>
        <span style="width:140px">上架</span>
      </div>
      <div v-if="!list.length" class="muted" style="padding:28px;text-align:center">这一类还没有商品</div>
      <div v-for="p in list" :key="p.id" class="crow" :class="{ testrow: isTest(p) }">
        <div
          class="cthumb"
          :style="{ width: '44px', height: '44px', background: mainImageOf(p) ? '#FCEBDD' : 'var(--rs)', color: mainImageOf(p) ? '' : 'var(--r)' }"
        >
          <img
            v-if="mainImageOf(p)"
            :src="thumbOf(p)"
            style="width:100%;height:100%;object-fit:cover;border-radius:6px"
            @error="onThumbErr($event, p)"
          />
          <MiniIcon v-else name="img" :size="18" />
        </div>
        <div class="cmain">
          <button type="button" class="ctitle" @click="goEdit(p.id)">{{ p.name }}</button>
          <div class="cmeta">
            <span>{{ typeLabel(p) }}</span>
            <span v-if="p.categoryName || p.category_name">{{ p.categoryName || p.category_name }}</span>
            <span v-if="authorNameOf(p)">{{ authorNameOf(p) }}</span>
            <span v-if="!mainImageOf(p)" class="tag t-err">缺图</span>
            <span v-if="isTest(p)" class="tag t-err">测试</span>
            <span v-if="p.status === 'draft'" class="tag t-draft">草稿</span>
          </div>
        </div>
        <div class="c-price">
          <b>{{ priceText(p) }}</b>
        </div>
        <div class="c-num">{{ stockText(p) }}</div>
        <div style="display:flex;gap:6px;align-items:center;width:184px">
          <label class="switch" :title="onSale(p) ? '下架' : '上架'">
            <input type="checkbox" :checked="onSale(p)" @change="toggleShelf(p)" />
            <span />
          </label>
          <button type="button" class="btn soft sm" @click="goEdit(p.id)">编辑</button>
          <button type="button" class="iconbtn" :title="isTest(p) ? '取消测试' : '标为测试'" @click="toggleTest(p)">
            <MiniIcon name="flask" :size="14" />
          </button>
          <!-- 删除：必须二次确认（2026-10-29 lx 要求「删除时用户需要点击提醒」） -->
          <button type="button" class="iconbtn iconbtn--danger" title="删除商品" @click="confirmDelete(p)">
            <MiniIcon name="trash" :size="14" />
          </button>
        </div>
      </div>
      </div>
    </div>

    <div v-if="total > pageSize" class="filters" style="justify-content:flex-end;margin-top:12px">
      <button type="button" class="btn sm" :disabled="page <= 1" @click="page--; fetchList()">上一页</button>
      <span class="faint">{{ page }} / {{ Math.max(1, Math.ceil(total / pageSize)) }}</span>
      <button type="button" class="btn sm" :disabled="page * pageSize >= total" @click="page++; fetchList()">下一页</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import { getProductList, onSaleProduct, offSaleProduct, deleteProduct } from '@/api/product'
import { setProductTestFlag } from '@/api/commerceOps'
import { listAuthors, type AuthorRecord } from '@/api/author'
import type { ProductRecord } from '@/types/product'

const router = useRouter()
const route = useRoute()
const loading = ref(false)
const listError = ref('')
const list = ref<ProductRecord[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const keyword = ref('')
const typeTab = ref('all')

/** 作者筛选（作者档案 ›「商品/专栏」跳转过来时带 authorId 预置） */
const authorFilter = ref(0)
const authorOptions = ref<AuthorRecord[]>([])

async function loadAuthorOptions() {
  try {
    const res: any = await listAuthors()
    const arr = res?.data ?? res ?? []
    authorOptions.value = (Array.isArray(arr) ? arr : []).filter((a: AuthorRecord) => a.id)
  } catch {
    authorOptions.value = []
  }
}

function applyAuthorQuery() {
  const id = Number(String(route.query.authorId ?? '').trim())
  authorFilter.value = Number.isFinite(id) && id > 0 ? id : 0
}

function onAuthorFilterChange() {
  page.value = 1
  fetchList()
}

/** 作者昵称：后端 VO 字段是 authorName，这里兼容下划线写法 */
function authorNameOf(p: ProductRecord): string {
  return (p as any).authorName || (p as any).author_name || ''
}

const typeTabs = [
  { k: 'all', l: '全部' },
  { k: 'virtual', l: '虚拟' },
  { k: 'physical', l: '实物' },
  { k: 'off', l: '下架' },
  { k: 'test', l: '测试' },
]

const missingImageHint = computed(() => {
  const n = list.value.filter((p) => !mainImageOf(p) && !isTest(p)).length
  return n ? `${n} 个商品缺少主图` : ''
})

function isTest(p: any) {
  return !!(p?.isTest ?? p?.is_test ?? p?.test)
}

/*
 * 🔴 字段兼容（2026-10-28）：后端 ProductDetailVO 是 camelCase（mainImage/price/stock），
 * 旧代码读 snake_case（main_image/min_price/total_stock）→ 全部 undefined：
 * 缩略图恒走「缺图」分支、¥99 显示成「免费」、库存恒「—」。两种写法都兜。
 */
function mainImageOf(p: any): string {
  return p?.mainImage || p?.main_image || ''
}

/** 列表缩略图：自有 /uploads/ 图用 480px 缩略图（列表 44px 足够），失败回落原图 */
const thumbErrFallback = new Set<string>()
function thumbOf(p: any): string {
  const u = mainImageOf(p)
  if (!u || thumbErrFallback.has(u) || !u.includes('/uploads/')) return u
  return `${u}.thumb.jpg`
}
function onThumbErr(e: Event, p: any) {
  const u = mainImageOf(p)
  if (thumbErrFallback.has(u)) return
  thumbErrFallback.add(u)
  const el = e.target as HTMLImageElement
  el.src = u
}

function priceText(p: any) {
  const n = Number(p?.minPrice ?? p?.min_price ?? p?.price ?? 0)
  return n ? `¥${n}` : '免费'
}

function stockText(p: any) {
  const n = p?.totalStock ?? p?.total_stock ?? p?.stock
  return n == null ? '—' : n
}

function onSale(p: ProductRecord) {
  return p.status === 'on_sale'
}

function typeLabel(p: ProductRecord) {
  const t = (p.productType || '').toLowerCase()
  if (t.includes('physical')) return '实物'
  if (t.includes('member')) return '会员'
  if (t.includes('service')) return '服务'
  if (t.includes('course')) return '课程'
  return '虚拟'
}

function typeIcon(p: ProductRecord) {
  const t = (p.productType || '').toLowerCase()
  if (t.includes('physical')) return 'truck'
  if (t.includes('member')) return 'crown'
  if (t.includes('service')) return 'chat'
  if (t.includes('course')) return 'doc'
  return 'box'
}

function goCreate() {
  router.push('/commerce/product/edit')
}

function goEdit(id: number) {
  router.push(`/commerce/product/edit/${id}`)
}

async function fetchList() {
  loading.value = true
  listError.value = ''
  try {
    const params: Record<string, unknown> = {
      current: page.value,
      size: pageSize,
      page: page.value,
      page_size: pageSize,
      keyword: keyword.value || undefined,
    }
    if (typeTab.value === 'virtual') params.productType = 'virtual'
    else if (typeTab.value === 'physical') params.productType = 'physical'
    else if (typeTab.value === 'off') params.status = 'off_sale'
    else if (typeTab.value === 'test') params.isTest = true
    if (authorFilter.value > 0) params.authorId = authorFilter.value

    const res: any = await getProductList(params as any)
    const data = res?.data ?? res ?? {}
    let rows: ProductRecord[] = data.records || data.items || data.list || []
    if (typeTab.value === 'test') {
      rows = rows.filter((p) => isTest(p))
    } else if (typeTab.value !== 'all' && typeTab.value !== 'off') {
      rows = rows.filter((p) => !isTest(p))
    }
    list.value = rows
    total.value = Number(data.total ?? rows.length)
  } catch (e: any) {
    listError.value = e?.message || '商品列表加载失败'
    list.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function toggleShelf(p: ProductRecord) {
  try {
    if (onSale(p)) {
      await offSaleProduct(p.id)
      ElMessage.success('已下架')
    } else {
      await onSaleProduct(p.id)
      ElMessage.success('已上架')
    }
    await fetchList()
  } catch (e: any) {
    ElMessage.error(e?.message || '操作失败')
  }
}

async function toggleTest(p: ProductRecord) {
  const next = !isTest(p)
  try {
    await setProductTestFlag(p.id, next)
    ElMessage.success(next ? '已标为测试商品' : '已取消测试标记')
    await fetchList()
  } catch (e: any) {
    ElMessage.error(e?.message || '标记失败（commerce-ops 可能未上线）')
  }
}

/**
 * 删除商品（2026-10-29 lx：删除时必须点击提醒确认）。
 * ⚠️ 不可逆：后端会连同 SKU 一起删除，因此二次确认必须显示商品名，
 * 并额外提示「已售/在售」风险；确认后刷新列表。
 */
async function confirmDelete(p: ProductRecord) {
  const name = p.name || `#${p.id}`
  const selling = onSale(p)
  try {
    await ElMessageBox.confirm(
      `<div style="line-height:1.7">
        <div>确定删除商品「<b>${escapeHtml(name)}</b>」吗？</div>
        <div style="margin-top:8px;color:#b42318">删除后不可恢复，该商品的规格与详情将一并移除。</div>
        ${selling ? '<div style="margin-top:8px;color:#b42318">⚠️ 该商品当前<b>在售中</b>，删除后用户将无法再访问。</div>' : ''}
      </div>`,
      '删除确认',
      {
        dangerouslyUseHTMLString: true,
        confirmButtonText: '确认删除',
        cancelButtonText: '取消',
        type: 'warning',
        confirmButtonClass: 'el-button--danger',
      },
    )
  } catch {
    return // 用户取消
  }
  try {
    await deleteProduct(p.id)
    ElMessage.success(`已删除「${name}」`)
    // 删除后当前页可能空，回退一页
    if (list.value.length === 1 && page.value > 1) page.value -= 1
    await fetchList()
  } catch (e: any) {
    ElMessage.error(e?.message || '删除失败')
  }
}

/** 确认框里要拼商品名：转义 HTML，防名称里的尖括号破坏结构 */
function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
}

onMounted(async () => {
  applyAuthorQuery()
  await loadAuthorOptions()
  await fetchList()
})

// keep-alive：从商品编辑页返回时 onMounted 不再触发，需在此刷新才能看到新建/改价结果。
// 用 skipped 标志跳过首次（onMounted 已加载过），避免重复请求。
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  fetchList()
})
</script>
