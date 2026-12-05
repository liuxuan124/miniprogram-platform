<template>
  <div class="warm-tab-preview" :class="'warm-tab-preview--' + variant">
    <div v-if="loading" class="warm-tab-preview__state">加载中…</div>
    <div v-else-if="error" class="warm-tab-preview__state">{{ error }}</div>

    <!-- 发现 -->
    <template v-else-if="variant === 'discover'">
      <div class="dc-tabs">
        <span
          v-for="tab in visibleTabs"
          :key="tab.key"
          class="dc-tab"
          :class="{ on: tab.key === activeTabKey }"
          @click="selectTab(tab.key)"
        >{{ tab.label }}</span>
      </div>
      <div v-if="activeSource !== 'goods' && categoryChips.length > 1" class="dc-chips">
        <span
          v-for="c in categoryChips"
          :key="c.id || 'all'"
          class="dc-chip"
          :class="{ on: c.id === activeCategoryId }"
          @click="selectCategory(c.id)"
        >{{ c.name }}</span>
      </div>
      <div v-if="items.length" class="dc-grid">
        <div v-for="item in items" :key="String(item.id)" class="dc-card">
          <img v-if="item.cover" class="dc-card__img" :src="item.cover" alt="" />
          <div class="dc-card__bd">
            <div class="dc-card__t">{{ item.title }}</div>
            <div v-if="!item.cover && item.summary" class="dc-card__sum">{{ item.summary }}</div>
            <div class="dc-card__meta">
              <span v-if="item.price" class="dc-card__price">{{ item.price }}</span>
              <span v-else class="dc-card__author">{{ item.author || '原创内容' }}</span>
              <span v-if="item.meta" class="dc-card__stat">{{ item.meta }}</span>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="warm-tab-preview__state">暂无内容</div>
    </template>

    <!-- 星球 -->
    <template v-else-if="variant === 'planet'">
      <div class="pl-hero">
        <div class="pl-hero__t">{{ planet.title || '暖阁星球' }}</div>
        <div class="pl-hero__d">{{ planet.subtitle || planet.members || '社区与讨论' }}</div>
      </div>
      <div v-for="(row, i) in planetTopics" :key="i" class="pl-row">
        <span class="pl-row__tag">{{ row.tag }}</span>
        <span class="pl-row__tx">{{ row.text || row.title }}</span>
      </div>
    </template>

    <!-- 商城 -->
    <template v-else-if="variant === 'shop'">
      <div class="sh-hd">{{ title || '暖阁商城' }}</div>
      <div class="sh-grid">
        <div v-for="p in products" :key="String(p.id)" class="sh-card">
          <img v-if="p.cover" :src="String(p.cover)" alt="" />
          <div class="sh-card__t">{{ p.title || p.name }}</div>
          <div class="sh-card__p">{{ p.price }}</div>
        </div>
      </div>
    </template>

    <!-- 我的 -->
    <template v-else-if="variant === 'mine'">
      <div class="mine-hd">
        <div class="mine-hd__av" />
        <div>
          <div class="mine-hd__name">{{ mine.nickname || '微信用户' }}</div>
          <div class="mine-hd__sub">与真机一致需登录；预览展示布局结构</div>
        </div>
      </div>
      <div v-for="(m, i) in mineMenus" :key="i" class="mine-row">{{ m.label || m.title }}</div>
    </template>

    <template v-else>
      <div class="warm-tab-preview__state">{{ title || '暖阁固定页' }}</div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { get } from '@/api/request'
import { normalizeUploadUrl } from '@/api/system'
import { defaultWarmDiscoverProps } from '@/constants/warmDiscoverDefaults'
import type { DiscoverTab } from '@/constants/warmDiscoverDefaults'

const props = defineProps<{
  path: string
  shellProps?: Record<string, unknown>
}>()

interface DiscoverItem {
  id: unknown
  title: string
  cover?: string
  summary?: string
  author?: string
  meta?: string
  price?: string
  _ts?: number
}

const loading = ref(true)
const error = ref('')
const items = ref<DiscoverItem[]>([])
const products = ref<Array<Record<string, unknown>>>([])
const planet = ref<Record<string, unknown>>({})
const planetTopics = ref<Array<Record<string, unknown>>>([])
const mine = ref<Record<string, unknown>>({})
const mineMenus = ref<Array<Record<string, unknown>>>([])
const activeTabKey = ref('all')
const activeCategoryId = ref('')
const categoryChips = ref<Array<{ id: string; name: string }>>([{ id: '', name: '全部' }])

const variant = computed(() => {
  const p = props.path || ''
  if (p.includes('warm-discover') || p.includes('discover')) return 'discover'
  if (p.includes('warm-planet') || p.includes('planet')) return 'planet'
  if (p.includes('warm-shop') || p.includes('shop')) return 'shop'
  if (p.includes('warm-mine') || p.includes('mine')) return 'mine'
  return 'other'
})

const title = computed(() => String(props.shellProps?.title || ''))

const tabs = computed<DiscoverTab[]>(() => {
  const raw = props.shellProps?.tabs
  if (Array.isArray(raw) && raw.length) return raw as DiscoverTab[]
  return defaultWarmDiscoverProps().tabs as DiscoverTab[]
})

const visibleTabs = computed(() => tabs.value.filter((t) => t && t.visible !== false))

const activeSource = computed(() => {
  const hit = visibleTabs.value.find((t) => t.key === activeTabKey.value) || visibleTabs.value[0]
  return String(hit?.source || hit?.key || 'all').toLowerCase()
})

function extractFirstImage(raw: unknown): string {
  if (Array.isArray(raw) && raw.length) {
    const first = raw[0]
    return typeof first === 'string' ? first : String((first as any)?.url || '')
  }
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const arr = JSON.parse(raw)
      if (Array.isArray(arr) && arr.length) return String(arr[0] || '')
    } catch { /* ignore */ }
  }
  return ''
}

function stripText(html: unknown): string {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48)
}

function resolveCover(row: any): string {
  const raw =
    row?.coverImage ||
    row?.cover_image ||
    row?.mainImage ||
    row?.main_image ||
    row?.coverUrl ||
    row?.cover ||
    row?.thumb ||
    extractFirstImage(row?.images) ||
    ''
  return raw ? normalizeUploadUrl(String(raw)) : ''
}

async function loadCategories() {
  try {
    const res = await get<any>('/api/v1/mp/content-categories', {}, { showError: false } as any)
    const raw = (res as any)?.data?.records || (res as any)?.data || (Array.isArray(res) ? res : [])
    const rows = (Array.isArray(raw) ? raw : [])
      .filter((c: any) => c && (c.status === undefined || Number(c.status) === 1))
      .filter((c: any) => {
        const pid = c.parentId ?? c.parent_id
        return pid == null || Number(pid) === 0
      })
      .map((c: any) => ({ id: String(c.id ?? ''), name: String(c.name || '').trim() }))
      .filter((c: any) => c.id && c.name)
    categoryChips.value = [{ id: '', name: '全部' }, ...rows]
  } catch {
    categoryChips.value = [{ id: '', name: '全部' }]
  }
}

function selectTab(key: string) {
  if (activeTabKey.value === key) return
  activeTabKey.value = key
  activeCategoryId.value = ''
}

function selectCategory(id: string) {
  if (activeCategoryId.value === id) return
  activeCategoryId.value = id
  void loadDiscover()
}

function pickTs(row: any): number {
  const raw = row?.publishedAt || row?.publishTime || row?.updatedAt || row?.updateTime || row?.createdAt || row?.createTime
  if (!raw) return 0
  const t = new Date(String(raw).replace(/-/g, '/')).getTime()
  return Number.isFinite(t) ? t : 0
}

function mapProduct(row: any): DiscoverItem {
  return {
    id: `p-${row.id}`,
    title: row.name || row.title || '未命名商品',
    cover: resolveCover(row),
    summary: stripText(row.description),
    price: row.price != null ? `¥${Number(row.price).toFixed(2)}` : '',
    meta: row.sales ? `已售 ${row.sales}` : '',
    _ts: pickTs(row),
  }
}

function mapContent(row: any): DiscoverItem {
  const views = Number(row.viewCount ?? row.view_count ?? 0) || 0
  return {
    id: `c-${row.id}`,
    title: row.title || row.name || '未命名',
    cover: resolveCover(row),
    summary: stripText(row.summary || row.excerpt || row.content),
    author: String(row.authorName || row.author_name || '').trim(),
    meta: views > 0 ? `阅读 ${views}` : '',
    _ts: pickTs(row),
  }
}

async function loadDiscover() {
  const src = activeSource.value
  if (src === 'goods') {
    const res = await get<{ records?: unknown[] }>('/api/v1/mp/products', {
      page: 1,
      pageSize: 12,
      status: 'on_sale',
    }, { showError: false } as any)
    const list = (res as any)?.data?.records || (res as any)?.data || []
    items.value = (Array.isArray(list) ? list : []).slice(0, 12).map(mapProduct)
    return
  }

  const params: Record<string, unknown> = {
    page: 1,
    pageSize: 12,
    status: 'published',
  }
  if (src === 'note' || src === 'article') params.contentType = src
  if (activeCategoryId.value) params.categoryId = activeCategoryId.value

  const contentReq = get<{ records?: unknown[] }>('/api/v1/mp/contents', params, { showError: false } as any)
  // 与手机端 dsl-note-feed 对齐：「全部」且未选分类时，内容与在售商品按时间混排
  if (src === 'all' && !activeCategoryId.value) {
    const productReq = get<{ records?: unknown[] }>('/api/v1/mp/products', {
      page: 1,
      pageSize: 12,
      status: 'on_sale',
    }, { showError: false } as any).catch(() => null)
    const [cRes, pRes] = await Promise.all([contentReq, productReq])
    const cList = (cRes as any)?.data?.records || (cRes as any)?.data || []
    const pList = (pRes as any)?.data?.records || (pRes as any)?.data || []
    const merged = [
      ...(Array.isArray(cList) ? cList : []).map(mapContent),
      ...(Array.isArray(pList) ? pList : []).map(mapProduct),
    ].sort((a, b) => (b._ts || 0) - (a._ts || 0))
    items.value = merged.slice(0, 12)
    return
  }

  const res = await contentReq
  const list = (res as any)?.data?.records || (res as any)?.data || []
  items.value = (Array.isArray(list) ? list : []).slice(0, 12).map(mapContent)
}

async function loadPlanet() {
  const res = await get<Record<string, unknown>>('/api/v1/mp/planet/home', undefined, { showError: false } as any)
  const data = (res as any)?.data || {}
  planet.value = data
  planetTopics.value = Array.isArray(data.items) ? data.items : (Array.isArray(data.topics) ? data.topics : [])
}

async function loadShop() {
  const res = await get<{ records?: unknown[] }>('/api/v1/mp/products', {
    page: 1,
    pageSize: 8,
    status: 1,
  }, { showError: false } as any)
  const list = (res as any)?.data?.records || (res as any)?.data || []
  products.value = (Array.isArray(list) ? list : []).slice(0, 8).map((row: any) => ({
    id: row.id,
    title: row.title || row.name,
    cover: row.coverUrl || row.cover || row.mainImage,
    price: row.price != null ? `¥${row.price}` : '',
  }))
}

async function loadMine() {
  try {
    const res = await get<Record<string, unknown>>('/api/v1/mp/mine/overview', undefined, { showError: false } as any)
    mine.value = (res as any)?.data || {}
    mineMenus.value = Array.isArray((mine.value as any).menus) ? (mine.value as any).menus : [
      { label: '我的订单' },
      { label: '会员中心' },
      { label: '设置' },
    ]
  } catch {
    mineMenus.value = [{ label: '我的订单' }, { label: '会员中心' }, { label: '设置' }]
  }
}

async function reload() {
  loading.value = true
  error.value = ''
  try {
    if (variant.value === 'discover') {
      await Promise.all([loadCategories(), loadDiscover()])
    }
    else if (variant.value === 'planet') await loadPlanet()
    else if (variant.value === 'shop') await loadShop()
    else if (variant.value === 'mine') await loadMine()
  } catch (e: any) {
    error.value = e?.message || '预览数据加载失败'
  } finally {
    loading.value = false
  }
}

watch(() => props.path, () => { void reload() }, { immediate: true })
watch(activeTabKey, () => { if (variant.value === 'discover') void loadDiscover() })

onMounted(() => { void reload() })
</script>

<style scoped>
.warm-tab-preview {
  background: #fdf6ec;
  min-height: 120px;
  color: #2a1c12;
  font-size: 13px;
}
.warm-tab-preview__state {
  padding: 24px 16px;
  text-align: center;
  color: #a1897a;
}
.dc-tabs {
  display: flex;
  gap: 16px;
  padding: 12px 16px 8px;
  overflow-x: auto;
}
.dc-tab {
  font-weight: 650;
  color: #a1897a;
  white-space: nowrap;
  cursor: pointer;
}
.dc-tab.on {
  color: #2a1c12;
  font-weight: 800;
  border-bottom: 2px solid #ea580c;
}
.dc-chips {
  display: flex;
  flex-wrap: nowrap;
  gap: 8px;
  padding: 0 14px 12px;
  overflow-x: auto;
  scrollbar-width: none;
}
.dc-chips::-webkit-scrollbar {
  display: none;
}
.dc-chip {
  flex-shrink: 0;
  padding: 4px 12px;
  border-radius: 999px;
  background: #fff;
  border: 1px solid #f0e3d4;
  font-size: 12px;
  color: #6b5443;
  white-space: nowrap;
  cursor: pointer;
}
.dc-chip.on {
  background: #fae8dd;
  border-color: transparent;
  color: #c2410c;
  font-weight: 600;
}
.dc-grid {
  column-count: 2;
  column-gap: 10px;
  padding: 0 12px 16px;
}
.dc-card {
  break-inside: avoid;
  margin-bottom: 10px;
  display: flex;
  flex-direction: column;
  background: #fff;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid #f0e3d4;
}
.dc-card__img {
  width: 100%;
  height: auto;
  display: block;
  background: #f8ecdd;
}
.dc-card__bd {
  padding: 8px 9px 9px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.dc-card__t {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.38;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.dc-card__sum {
  font-size: 11px;
  line-height: 1.4;
  color: #7c6758;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.dc-card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: #a1897a;
}
.dc-card__price {
  color: #ea580c;
  font-weight: 700;
}
.pl-hero {
  padding: 20px 16px;
  background: linear-gradient(135deg, #7c2d12, #b45309);
  color: #fff;
}
.pl-hero__t { font-size: 18px; font-weight: 700; }
.pl-hero__d { margin-top: 6px; opacity: 0.85; font-size: 12px; }
.pl-row {
  display: flex;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(120,72,40,.1);
}
.pl-row__tag { font-weight: 700; color: #c2410c; }
.sh-hd { padding: 16px; font-size: 17px; font-weight: 700; }
.sh-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 0 12px 16px; }
.sh-card {
  background: #fff;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid #f0dcc4;
}
.sh-card img { width: 100%; height: 90px; object-fit: cover; }
.sh-card__t { padding: 6px 8px; font-size: 12px; }
.sh-card__p { padding: 0 8px 8px; color: #c2410c; font-weight: 700; }
.mine-hd {
  display: flex;
  gap: 12px;
  padding: 20px 16px;
  background: linear-gradient(180deg, #f7e0c3, #fdf6ec);
}
.mine-hd__av {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: #f2dcc0;
}
.mine-hd__name { font-weight: 700; }
.mine-hd__sub { font-size: 11px; color: #6b5443; margin-top: 4px; }
.mine-row {
  padding: 14px 16px;
  border-bottom: 1px solid rgba(120,72,40,.08);
}
</style>
