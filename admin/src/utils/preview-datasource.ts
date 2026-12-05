import type { ComponentDataSource, ComponentInstance, PageDSL } from '@/types/page'
import { demoMaterialItems, mapMaterialRecord } from '@/utils/dsl-material'
import { demoQaItems, mapQaRecord } from '@/utils/dsl-qa'
import { pickProductCoverUrl, orderProductsByIds } from '@/utils/product-cover'
import {
  filterProductsByPrice,
  priceFilterNeedsWideFetch,
  resolvePriceFilterConfig,
} from '@/utils/product-price-filter'
import {
  mapPlanetFeedItem,
  PLANET_DEFAULT_FEED,
  PLANET_DEFAULT_KPIS,
  PLANET_DEFAULT_SEGS,
} from '@/utils/preview-planet'

type DataSourceType = ComponentDataSource['type']

export interface HydratePreviewResult {
  dsl: PageDSL
  warnings: string[]
}

const COMPONENT_LABELS: Record<string, string> = {
  article_list: '文章列表',
  article_feed: '文章流',
  note_feed: '笔记瀑布流',
  moments_feed: '动态时间线',
  hot_news: '今日热门资讯',
  product_list: '商品列表',
  activity_list: '活动列表',
  activity_entry: '活动入口',
  coupon: '优惠券',
  appointment_service: '预约服务',
  material_list: '资料列表',
  qa_list: '问答列表',
  member_plan: '会员方案',
  planet_hero: '星球头部',
  planet_feed: '星球动态',
}

const DS_API_MAP: Partial<Record<DataSourceType, string>> = {
  product: '/api/v1/mp/products',
  content: '/api/v1/mp/contents',
  activity: '/api/v1/mp/activities',
  coupon: '/api/v1/mp/coupons',
  appointment_service: '/api/v1/mp/appointment-services',
  file: '/api/v1/admin/files',
  membership_plan: '/api/v1/admin/membership-plans',
  paid_qa: '/api/v1/mp/paid-qa',
}

const DS_COMPONENT_DEFAULT_TYPE: Partial<Record<string, DataSourceType>> = {
  product_list: 'product',
  article_list: 'content',
  article_feed: 'content',
  note_feed: 'content',
  moments_feed: 'content',
  hot_news: 'content',
  activity_list: 'activity',
  activity_entry: 'activity',
  appointment_service: 'appointment_service',
  coupon: 'coupon',
  material_list: 'file',
  qa_list: 'paid_qa',
  member_plan: 'membership_plan',
}

const HYDRATE_COMPONENT_TYPES = new Set(Object.keys(DS_COMPONENT_DEFAULT_TYPE))

export function stripHtml(value: unknown): string {
  if (value == null) return ''
  return String(value)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function pickList(payload: unknown): any[] {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []
  const data = payload as Record<string, unknown>
  if (Array.isArray(data.records)) return data.records
  if (Array.isArray(data.list)) return data.list
  if (Array.isArray(data.items)) return data.items
  if (Array.isArray(data.data)) return data.data
  return []
}

async function fetchMpData(path: string, params: Record<string, unknown> = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) query.set(key, String(value))
  })
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? window.setTimeout(() => controller.abort(), 6000) : 0
  try {
    const suffix = query.size ? `?${query.toString()}` : ''
    const response = await fetch(`${path}${suffix}`, controller ? { signal: controller.signal } : undefined)
    const payload = await response.json()
    if (payload.code !== 0 && payload.code !== 200) throw new Error(payload.message || '接口请求失败')
    return payload.data
  } finally {
    if (timer) window.clearTimeout(timer)
  }
}

async function hydratePlanetHero(component: ComponentInstance): Promise<ComponentInstance> {
  const source = component.props || {}
  const seed = {
    ...source,
    logo_emoji: source.logo_emoji || '🪐',
    title: source.title || '暖阁星球',
    subtitle: source.subtitle || '内容创作者的自留地 · 由 墨白 主理',
    join_text: source.join_text || '加入',
    expire_text: source.expire_text || '',
    join_row_text: source.join_row_text || '👥 加入球友微信群，第一时间收到更新通知',
    join_row_go: source.join_row_go || '去加入 ›',
    kpis: Array.isArray(source.kpis) && source.kpis.length ? source.kpis : PLANET_DEFAULT_KPIS,
  }
  if (String(source.source_mode || 'auto') === 'manual') {
    return { ...component, props: { ...seed, _previewDataFailed: false } }
  }
  const home = await fetchMpData('/api/v1/mp/planet/home') || {}
  const active = !!(home.planetMemberActive != null
    ? home.planetMemberActive
    : (home.memberActive || home.isMember))
  return {
    ...component,
    props: {
      ...seed,
      title: home.title || seed.title,
      subtitle: home.subtitle || seed.subtitle,
      join_text: active ? '已加入' : seed.join_text,
      expire_text: active ? (home.planetExpireText || home.expireText || seed.expire_text || '') : '',
      kpis: Array.isArray(home.kpis) && home.kpis.length ? home.kpis : seed.kpis,
      _previewDataFailed: false,
    },
  }
}

async function hydratePlanetFeed(component: ComponentInstance): Promise<ComponentInstance> {
  const source = component.props || {}
  const segs = Array.isArray(source.segs) && source.segs.length ? source.segs : PLANET_DEFAULT_SEGS
  const pageSize = Math.max(Number(source.page_size) || 20, 1)
  if (String(source.source_mode || 'auto') === 'manual' && Array.isArray(source.items) && source.items.length) {
    return {
      ...component,
      props: {
        ...source,
        segs,
        items: source.items.map(mapPlanetFeedItem),
        footer_text: '—— 演示数据 ——',
        _previewDataDemo: true,
        _previewDataFailed: false,
      },
    }
  }
  let planetId = ''
  try {
    const main = await fetchMpData('/api/v1/mp/planet/main') || {}
    planetId = String(main.planetId || '')
  } catch {
    // 与小程序一致：主星球读取失败时仍请求默认 feed。
  }
  const feed = await fetchMpData('/api/v1/mp/planet/feed', { current: 1, size: pageSize, planetId })
  const records = pickList(feed)
  const usingDemo = records.length === 0
  const items = (usingDemo ? PLANET_DEFAULT_FEED : records).map(mapPlanetFeedItem)
  return {
    ...component,
    props: {
      ...source,
      segs,
      items,
      footer_text: usingDemo ? '—— 演示数据 ——' : `—— 已加载 ${items.length} 条 ——`,
      _previewDataDemo: usingDemo,
      _previewDataFailed: false,
    },
  }
}

function resolveDataSource(component: ComponentInstance): ComponentDataSource | null {
  const raw = component.data_source || component.props?.data_source
  if (!raw || !raw.type) {
    const fallbackType = DS_COMPONENT_DEFAULT_TYPE[component.type]
    if (!fallbackType) return null
    const status = fallbackType === 'product' ? 'on_sale' : 'published'
    return { type: fallbackType, params: { status } } as ComponentDataSource
  }

  const config = raw.config || {}
  const params = { ...(raw.query || {}), ...(raw.params || {}), ...(config.params || {}) }
  Object.keys(params).forEach((key) => {
    if (params[key] === '' || params[key] === null || params[key] === undefined) delete params[key]
  })

  if (raw.type !== 'api') {
    return { ...raw, params }
  }

  const api = String(config.api || raw.api || '').trim()
  if (api.startsWith('/api/v1/mp/')) {
    return { type: 'api', params, config: { ...config, api } }
  }
  if (api.includes('/articles') || api.includes('/contents')) {
    return { type: 'content', params }
  }
  if (api.includes('/products')) {
    return { type: 'product', params }
  }
  if (api.includes('/activities')) {
    return { type: 'activity', params }
  }
  if (api.includes('/coupons')) {
    return { type: 'coupon', params }
  }
  if (api.includes('/appointment-services')) {
    return { type: 'appointment_service', params }
  }

  const mappedType = DS_COMPONENT_DEFAULT_TYPE[component.type]
  if (mappedType) {
    return { type: mappedType, params } as ComponentDataSource
  }

  return { ...raw, params }
}

function capPageSize(limit: number) {
  return Math.min(Math.max(Number(limit) || 1, 1), 100)
}

async function fetchDataSourceList(dataSource: ComponentDataSource, limit: number): Promise<any[]> {
  let apiPath = ''
  if (dataSource.type === 'api' && dataSource.config?.api?.startsWith('/api/v1/mp/')) {
    apiPath = dataSource.config.api
  } else {
    apiPath = DS_API_MAP[dataSource.type] || ''
  }

  if (!apiPath) return []

  const pageSize = capPageSize(Math.max(limit, 6))
  const params = new URLSearchParams({
    current: '1',
    size: String(pageSize),
    page: '1',
    page_size: String(pageSize),
  })
  Object.entries(dataSource.params || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '' || value === 'all') return
    params.set(key, String(value))
  })

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? window.setTimeout(() => controller.abort(), 6000) : 0
  let response: Response
  try {
    response = await fetch(`${apiPath}?${params.toString()}`, controller ? { signal: controller.signal } : undefined)
  } finally {
    if (timer) window.clearTimeout(timer)
  }
  const payload = await response.json()
  if (payload.code !== 200) {
    throw new Error(payload.message || '接口请求失败')
  }
  return pickList(payload.data)
}

function formatPublishDateTime(value: unknown): string {
  if (value == null || value === '') return ''
  const raw = String(value).trim()
  const matched = raw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/)
  if (matched) return `${matched[1]} ${matched[2]}`
  const normalized = raw.includes('T') || raw.includes('-')
    ? raw.replace(/-/g, '/')
    : raw
  const d = new Date(normalized)
  if (Number.isNaN(d.getTime())) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw} 00:00`
    return ''
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatArticleMeta(item: Record<string, any>): string {
  const date = item.publishedAt
    || item.publishTime
    || item.publish_time
    || item.createTime
    || item.createdAt
    || item.created_at
  return formatPublishDateTime(date) || ''
}

function mapArticleItems(list: any[], limit: number) {
  const seen = new Set<string>()
  const deduped: any[] = []
  for (const item of list || []) {
    const title = String(item?.title || item?.name || '').trim().toLowerCase()
    // 商品与内容 id 空间独立，去重键带来源前缀，避免同号互吞
    const kind = item?.isProduct === true || item?.productFlag === true ? 'p' : 'c'
    const idKey = item?.id != null ? `${kind}:id:${item.id}` : ''
    const titleKey = title ? `${kind}:t:${title}` : ''
    const key = idKey || titleKey || `i:${deduped.length}`
    // 同标题去重（导入脏数据常见）；保留先出现的
    if (titleKey && seen.has(titleKey)) continue
    if (idKey && seen.has(idKey)) continue
    if (titleKey) seen.add(titleKey)
    if (idKey) seen.add(idKey)
    deduped.push(item)
  }
  return deduped.slice(0, limit).map((item, index) => {
    const id = item.id || index + 1
    const published = item.publishedAt || item.publishTime || item.publish_time || ''
    const created = item.createdAt || item.created_at || item.createTime || ''
    // 批量导入同一时刻时，优先展示创建时间，避免信息流全是同一个导入戳
    const timeSource = published && created && String(published).slice(0, 16) !== String(created).slice(0, 16)
      ? published
      : (created || published)
    // 混排页签里的商品行：单独归一化，渲染层按 isProduct 出商品卡（价格而非作者/点赞）
    if (item?.isProduct === true || item?.productFlag === true) {
      const price = Number(item.price)
      return {
        id,
        title: item.name || item.title || '商品名称',
        meta: formatPublishDateTime(timeSource),
        cover: pickProductCoverUrl(item),
        viewCount: 0,
        publishedAt: timeSource,
        link_url: `/pkg-shop/product-detail/product-detail?id=${id}`,
        categoryId: item.categoryId ?? item.category_id,
        categoryName: item.categoryName || item.category_name || '',
        source: '',
        sourceTag: '',
        tags: item.tags,
        contentType: 'product',
        isProduct: true,
        images: [],
        summary: item.summary || item.description || item.desc || '',
        likeCount: 0,
        author: '',
        priceText: Number.isFinite(price) ? `¥${price.toFixed(2)}` : '',
      }
    }
    return {
      id,
      title: item.title || item.name || '文章标题',
      meta: formatPublishDateTime(timeSource) || formatArticleMeta({ ...item, publishedAt: timeSource }),
      cover: item.coverUrl || item.coverImage || item.cover || item.image || '',
      viewCount: Number(item.viewCount ?? item.view_count ?? 0) || 0,
      publishedAt: timeSource,
      link_url: item.link_url || item.linkUrl || `/pkg-content/content-detail/content-detail?id=${id}`,
      categoryId: item.categoryId ?? item.category_id,
      categoryName: item.categoryName || item.category_name || '',
      source: item.source || item.categoryName || item.category_name || '',
      sourceTag: item.sourceTag || item.source_tag || '',
      tags: item.tags,
      // 笔记瀑布流卡片字段透传（类型大Tab/文字卡/点赞依赖）
      contentType: String(item.contentType || item.content_type || 'article').toLowerCase(),
      images: Array.isArray(item.images) ? item.images : [],
      summary: item.summary || item.description || item.desc || '',
      likeCount: Number(item.likeCount ?? item.like_count ?? 0) || 0,
      author: item.author || item.authorName || '',
    }
  })
}

function mapMaterialItems(list: any[], limit: number, component: ComponentInstance) {
  let rows = (list || []).map((item, index) => mapMaterialRecord(item, index))
  const sort = String(component.props?.sort || 'newest')
  if (sort === 'downloads') {
    rows = [...rows].sort((a, b) => b.downloadCount - a.downloadCount)
  }
  const manualIds = Array.isArray(component.props?.manual_ids) ? component.props.manual_ids.map(String) : []
  if (manualIds.length) {
    const map = new Map(rows.map((r) => [String(r.id), r]))
    rows = manualIds.map((id) => map.get(id)).filter(Boolean) as typeof rows
  }
  return rows.slice(0, limit)
}

function formatPlanPrice(p: Record<string, unknown>) {
  if (p.priceText || p.price_text) return String(p.priceText || p.price_text)
  const display = p.displayPrice ?? p.display_price
  const original = p.originalPrice ?? p.original_price
  if (display == null || display === '') return '见选购页'
  let text = `¥${display}`
  if (original != null && Number(original) > Number(display)) {
    text += ` 原价¥${original}`
  }
  return text
}

function mapMembershipPlanItems(list: any[], limit: number, component: ComponentInstance) {
  const recommendId = component.props?.recommend_plan_id
  let rows = (list || [])
    .filter((p) => Number(p.status ?? 1) === 1)
    .map((p, index) => ({
      id: p.id || index + 1,
      name: p.name || '会员方案',
      description: p.description || '',
      rights: Array.isArray(p.rights) ? p.rights : [],
      icon: p.icon || '',
      recommend: recommendId != null && String(recommendId) === String(p.id),
      priceText: formatPlanPrice(p),
    }))
  if (recommendId != null) {
    rows = rows.map((r) => ({ ...r, recommend: String(r.id) === String(recommendId) }))
  }
  return rows.slice(0, Math.max(limit, 3))
}

function dayKeyFromValue(value: unknown): string {
  if (value == null || value === '') return ''
  const raw = String(value).trim()
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})/)
  if (m) return m[1]
  const normalized = raw.includes('T') || raw.includes('-') ? raw.replace(/-/g, '/') : raw
  const d = new Date(normalized)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function prepareHotNewsItems(list: any[], limit: number, params: Record<string, any>) {
  let rows = Array.isArray(list) ? [...list] : []
  const publishDate = String(params.publish_date || '').trim()
  if (publishDate) {
    rows = rows.filter((item) => {
      const key = dayKeyFromValue(
        item.publishedAt || item.publishTime || item.publish_time || item.createTime || item.createdAt,
      )
      return key === publishDate
    })
  }
  const sortBy = String(params.sort_by || 'popular')
  if (sortBy === 'popular') {
    rows.sort((a, b) => (Number(b.viewCount ?? b.view_count ?? 0) || 0) - (Number(a.viewCount ?? a.view_count ?? 0) || 0))
  } else if (sortBy === 'newest') {
    rows.sort((a, b) => {
      const ta = new Date(String(a.publishedAt || a.publishTime || a.createTime || 0).replace(/-/g, '/')).getTime() || 0
      const tb = new Date(String(b.publishedAt || b.publishTime || b.createTime || 0).replace(/-/g, '/')).getTime() || 0
      return tb - ta
    })
  } else if (sortBy === 'recommended') {
    rows.sort((a, b) => Number(!!b.isRecommended || !!b.is_recommended) - Number(!!a.isRecommended || !!a.is_recommended))
  }
  return mapArticleItems(rows, limit)
}

function mapProductItems(list: any[], limit: number, sortKey?: string, priceFilter?: ReturnType<typeof resolvePriceFilterConfig>) {
  let rows = list.filter((item) => item && String(item.status || 'on_sale') === 'on_sale')
  if (priceFilter) {
    rows = filterProductsByPrice(rows, priceFilter)
  }
  const sort = String(sortKey || '')
  if (sort.includes('sales')) {
    rows = [...rows].sort((a, b) => Number(b.sales ?? 0) - Number(a.sales ?? 0))
  } else if (sort.includes('price') && sort.includes('asc')) {
    rows = [...rows].sort((a, b) => Number(a.price ?? 0) - Number(b.price ?? 0))
  } else if (sort.includes('price')) {
    rows = [...rows].sort((a, b) => Number(b.price ?? 0) - Number(a.price ?? 0))
  }
  return rows.slice(0, limit).map((item, index) => ({
    id: item.id || index + 1,
    name: item.name || item.title || '商品名称',
    price: String(item.price ?? '0.00'),
    image: pickProductCoverUrl(item),
    sales: Number(item.sales ?? item.salesCount ?? 0) || 0,
  }))
}

function demoProductItems(limit = 2) {
  return [
    { id: 'demo-1', name: '示例商品 A', title: '示例商品 A', price: '99.00', sales: 128, image: '' },
    { id: 'demo-2', name: '示例商品 B', title: '示例商品 B', price: '199.00', sales: 86, image: '' },
  ].slice(0, Math.max(limit, 1))
}

function resolveProductIds(component: ComponentInstance): string[] {
  const raw =
    (Array.isArray(component.props?.manual_ids) && component.props.manual_ids.length
      ? component.props.manual_ids
      : component.props?.product_ids)
  if (Array.isArray(raw) && raw.length) return raw.map((id: any) => String(id))
  const ds = component.data_source || component.props?.data_source || {}
  const fromDs = ds.params?.ids ?? ds.query?.ids
  if (typeof fromDs === 'string' && fromDs.trim()) {
    return fromDs.split(',').map((s: string) => s.trim()).filter(Boolean)
  }
  if (Array.isArray(fromDs)) return fromDs.map((id: any) => String(id))
  return []
}

function pickProductsByIds(list: any[], ids: string[], limit: number) {
  if (!ids.length) return mapProductItems(list, limit)
  const map = new Map(list.map((item) => [String(item.id), item]))
  const ordered = ids.map((id) => map.get(id)).filter(Boolean)
  if (!ordered.length) {
    // 接口无匹配时，优先用组件内已保存的 items
    return []
  }
  return mapProductItems(ordered as any[], limit)
}

function manualProductItems(component: ComponentInstance, limit: number) {
  const ids = resolveProductIds(component)
  const saved = Array.isArray(component.props?.items) ? component.props.items : []
  const ordered = ids.length
    ? orderProductsByIds(ids, saved)
    : saved
  if (ordered.length) return mapProductItems(ordered as any[], limit)
  if (ids.length) {
    return mapProductItems(
      demoProductItems(20).filter((item) => ids.includes(String(item.id))),
      limit,
    )
  }
  return demoProductItems(Math.min(limit, 2))
}

function resolveManualProductItems(
  component: ComponentInstance,
  apiList: any[],
  limit: number,
) {
  const ids = resolveProductIds(component)
  const saved = Array.isArray(component.props?.items) ? component.props.items : []
  if (ids.length) {
    const fromApi = pickProductsByIds(apiList, ids, ids.length)
    // 🔴 必须先 saved 再 fromApi：后者覆盖前者，防止历史占位「商品 50 / price:""」覆盖接口真数据
    const ordered = orderProductsByIds(ids, saved, fromApi)
    if (ordered.length) return mapProductItems(ordered as any[], limit)
  }
  return manualProductItems(component, limit)
}

/**
 * 笔记瀑布流页签补拉：基础宽取（按最新排序）几乎总是被 article 霸占，
 * 页签配的 note/moment/product 目标数据一条都取不到 → 预览整块空白。
 * 这里按每个页签的「内容形式 + 筛选方式」分别补拉，合并后交渲染器客户端过滤。
 */
async function fetchNoteFeedTabExtras(component: ComponentInstance, limit: number): Promise<any[]> {
  const tabs = Array.isArray(component.props?.type_tabs) ? component.props.type_tabs : []
  const out: any[] = []
  /** 读页签的内容形式：新结构 content_types 多选；旧结构 content_type 单值 */
  const readContentTypes = (t: any): string[] => {
    const raw = Array.isArray(t?.content_types)
      ? t.content_types.map((v: any) => String(v).trim().toLowerCase()).filter(Boolean)
      : []
    if (raw.length) return raw
    const legacy = String(t?.content_type || '').trim().toLowerCase()
    return ['note', 'article', 'moment', 'product'].includes(legacy) ? [legacy] : []
  }
  /** 读页签的类别：新结构 category_ids 多选；旧结构 category_id 单值 */
  const readCategoryIds = (t: any): string[] => {
    const raw = Array.isArray(t?.category_ids) ? t.category_ids : []
    const legacy = String(t?.category_id ?? t?.categoryId ?? '').trim()
    return Array.from(new Set([
      ...raw.map((v: any) => String(v).trim()).filter((v: string) => /^\d+$/.test(v)),
      ...(legacy && /^\d+$/.test(legacy) ? [legacy] : []),
    ]))
  }
  for (const t of tabs) {
    const rawMode = String(t?.filter_type || 'all')
    const mode = (['all', 'category', 'tag', 'ids'] as string[]).includes(rawMode) ? rawMode : 'all'
    const allTypes = readContentTypes(t)
    const contentTypes = allTypes.filter((v) => v !== 'product')
    const wantProduct = allTypes.includes('product')
    const cids = readCategoryIds(t)
    const typeParam = contentTypes.length === 1
      ? { contentType: contentTypes[0] }
      : (contentTypes.length > 1 ? { contentTypes: contentTypes.join(',') } : {})
    const scopeParam = mode === 'category' && cids.length === 1
      ? { categoryId: cids[0] }
      : (mode === 'category' && cids.length > 1 ? { categoryIds: cids.join(',') } : {})
    const tagParam = mode === 'tag' && String(t?.tag || '').trim()
      ? { tag: String(t.tag).trim() }
      : {}
    try {
      if (mode === 'ids') {
        const ids = Array.isArray(t?.content_ids) ? t.content_ids : []
        if (ids.length) {
          const data = await fetchMpData('/api/v1/mp/contents', {
            current: 1, size: Math.max(ids.length, 1), status: 'published', ids: ids.join(','),
          })
          out.push(...pickList(data))
        }
        // 指定内容模式无商品语义，不参与混排（与小程序端一致）
        continue
      }
      if (mode === 'category' && !cids.length) continue
      if (mode === 'tag' && !tagParam.tag) continue
      // 内容 + 商品两条数据源各自补拉，合并后由渲染器按 is_product 穿插展示
      const tasks: Promise<any[]>[] = [
        fetchMpData('/api/v1/mp/contents', {
          current: 1, size: limit, status: 'published', ...typeParam, ...scopeParam, ...tagParam,
        }).then(pickList).catch(() => []),
      ]
      if (wantProduct) {
        tasks.push(
          fetchMpData('/api/v1/mp/products', {
            current: 1, size: limit, status: 'on_sale',
            ...(mode === 'category' && cids.length ? { categoryId: cids[0] } : {}),
          })
            // 打来源标记：商品与内容 id 空间独立，且归一化时要分流成商品卡
            .then((data) => pickList(data).map((row: any) => ({ ...row, isProduct: true })))
            .catch(() => []),
        )
      }
      const merged = await Promise.all(tasks)
      for (const rows of merged) {
        for (const row of rows) {
          if (row && row.id != null) out.push(row)
        }
      }
    } catch {
      // 单个页签补拉失败不阻塞整体预览
    }
  }
  return out
}

async function hydrateComponent(
  component: ComponentInstance,
  warnings: string[],
): Promise<ComponentInstance> {
  if (component.type === 'planet_hero' || component.type === 'planet_feed') {
    const label = COMPONENT_LABELS[component.type] || component.type
    try {
      return component.type === 'planet_hero'
        ? await hydratePlanetHero(component)
        : await hydratePlanetFeed(component)
    } catch (error: any) {
      warnings.push(`${label}：${error?.message || '加载失败，已使用与小程序一致的演示数据'}`)
      if (component.type === 'planet_hero') {
        return hydratePlanetHero({
          ...component,
          props: { ...component.props, source_mode: 'manual', _previewDataFailed: true },
        })
      }
      return {
        ...component,
        props: {
          ...component.props,
          segs: PLANET_DEFAULT_SEGS,
          items: PLANET_DEFAULT_FEED.map(mapPlanetFeedItem),
          footer_text: '—— 演示数据 ——',
          _previewDataDemo: true,
          _previewDataFailed: true,
        },
      }
    }
  }

  if (component.type === 'material_list' || component.type === 'qa_list' || component.type === 'member_plan') {
    const label = COMPONENT_LABELS[component.type] || component.type
    const limit = Math.max(Number(component.props?.limit) || 5, 1)
    const dataSource = resolveDataSource(component)
    try {
      if (component.type === 'material_list') {
        if (component.props?.source_mode === 'manual' && !(component.props?.manual_ids || []).length) {
          return {
            ...component,
            props: { ...component.props, items: demoMaterialItems(limit), _previewDataDemo: true },
          }
        }
        const list = dataSource ? await fetchDataSourceList(dataSource, limit) : []
        if (!list.length) {
          warnings.push(`${label}：暂无线上数据`)
          return {
            ...component,
            props: { ...component.props, items: demoMaterialItems(limit), _previewDataDemo: true },
          }
        }
        return {
          ...component,
          props: { ...component.props, items: mapMaterialItems(list, limit, component), _previewDataFailed: false },
        }
      }
      if (component.type === 'qa_list') {
        const list = dataSource ? await fetchDataSourceList(dataSource, limit) : []
        const rows = (list.length ? list : demoQaItems(limit)).map((item: any, i: number) => mapQaRecord(item, i))
        return {
          ...component,
          props: { ...component.props, items: rows.slice(0, limit), _previewDataFailed: !list.length },
        }
      }
      if (component.type === 'member_plan') {
        const list = dataSource ? await fetchDataSourceList(dataSource, 20) : []
        if (!list.length) {
          warnings.push(`${label}：暂无会员档位`)
          return { ...component, props: { ...component.props, items: [], _previewDataFailed: true } }
        }
        return {
          ...component,
          props: {
            ...component.props,
            items: mapMembershipPlanItems(list, limit, component),
            _previewDataFailed: false,
          },
        }
      }
    } catch (error: any) {
      warnings.push(`${label}：${error?.message || '加载失败'}`)
      if (component.type === 'material_list') {
        return {
          ...component,
          props: { ...component.props, items: demoMaterialItems(limit), _previewDataDemo: true },
        }
      }
      return { ...component, props: { ...component.props, items: [], _previewDataFailed: true } }
    }
  }

  if (!HYDRATE_COMPONENT_TYPES.has(component.type)) {
    return component
  }

  const label = COMPONENT_LABELS[component.type] || component.type
  const dataSource = resolveDataSource(component)
  if (!dataSource) return component

  const limit = component.type === 'article_feed' || component.type === 'note_feed'
    ? Math.max(Number(component.props?.page_size || 10), 1)
    : Math.max(Number(component.props?.limit || 6), 1)
  const isProductStream = component.type === 'product_list' && component.props?.display_mode === 'stream'
  const streamPageSize = Math.max(Number(component.props?.page_size || 10), 5)
  const productIds = component.type === 'product_list' ? resolveProductIds(component) : []
  const isManualProduct = component.type === 'product_list'
    && (component.props?.source_mode === 'manual' || productIds.length > 0)
  const displayCap = isProductStream && isManualProduct
    ? Math.max(productIds.length, Array.isArray(component.props?.items) ? component.props.items.length : 0, 50)
    : (isProductStream ? streamPageSize : limit)
  const tabsOn = component.type === 'article_feed' && component.props?.show_category_tabs === true
  // 笔记瀑布流：只要存在任何页签（哪怕只有 1 个）就要走补拉，
  // 否则基础宽取按最新排序会被 article 霸占，页签配的 note/moment/product 一条都取不到
  const noteFeedHasTabs = Array.isArray(component.props?.type_tabs) && component.props.type_tabs.length > 0
  const noteFeedWide = component.type === 'note_feed'
    && (component.props?.show_category_tabs === true || noteFeedHasTabs)
  const priceFilter = resolvePriceFilterConfig(component.props)
  const fetchLimit = capPageSize(
    component.type === 'hot_news'
      ? Math.max(limit, 12)
      : (tabsOn || noteFeedWide)
        ? Math.max(limit, 20)
        : (productIds.length ? Math.max(limit, productIds.length, 20) : (component.type === 'article_feed' ? Math.max(limit, 12) : limit)),
  )
  const productFetchLimit = component.type === 'product_list' && (priceFilterNeedsWideFetch(priceFilter) || isProductStream)
    ? capPageSize(Math.max(fetchLimit, limit * 5, isProductStream ? streamPageSize * 3 : 50, 50))
    : fetchLimit

  try {
    // 后端 ContentQueryDTO 用 categoryId；前端 props 常用 category_id
    const params = { ...(dataSource.params || {}) } as Record<string, any>
    if (params.category_id != null && params.categoryId == null) {
      params.categoryId = params.category_id
    }
    // publish_date / sort_by 由前端二次处理，避免后端未知参数干扰
    const clientParams = {
      publish_date: params.publish_date,
      sort_by: params.sort_by || (component.type === 'hot_news' ? 'popular' : undefined),
      is_recommended: params.is_recommended,
    }
    delete params.publish_date
    delete params.sort_by
    delete params.is_recommended
    delete params.category_id

    const list = await fetchDataSourceList({ ...dataSource, params }, capPageSize(
      component.type === 'product_list' ? productFetchLimit : fetchLimit,
    ))
    if (component.type === 'note_feed' && noteFeedWide) {
      const extras = await fetchNoteFeedTabExtras(component, fetchLimit)
      if (extras.length) {
        // 内容与商品 id 空间独立（都是自增数字），去重键必须带来源前缀，否则商品会被内容同号项吞掉
        const rowKey = (r: any) => `${r?.isProduct === true || r?.productFlag === true ? 'p' : 'c'}:${r?.id}`
        const seen = new Set(list.map((r: any) => rowKey(r)))
        for (const row of extras) {
          if (row && row.id != null && !seen.has(rowKey(row))) {
            seen.add(rowKey(row))
            list.push(row)
          }
        }
      }
    }
    if (!list.length) {
      if (component.type === 'product_list') {
        const items = isManualProduct
          ? manualProductItems(component, limit)
          : demoProductItems(Math.min(limit, 2))
        warnings.push(`${label}：暂无真实商品，已用预览占位数据`)
        return {
          ...component,
          props: {
            ...component.props,
            items,
            _previewDataFailed: false,
            _previewDataDemo: true,
          },
        }
      }
      warnings.push(`${label}：接口未返回数据，请确认内容已发布`)
      return {
        ...component,
        props: {
          ...component.props,
          items: [],
          _previewDataFailed: true,
        },
      }
    }

    if (component.type === 'hot_news') {
      return {
        ...component,
        props: {
          ...component.props,
          items: prepareHotNewsItems(list, limit, clientParams),
          _previewDataFailed: false,
        },
      }
    }

    if (component.type === 'article_list' || component.type === 'article_feed') {
      const itemLimit = component.type === 'article_feed'
        ? Math.max(Number(component.props?.page_size || 10), 1)
        : limit
      const storeLimit = tabsOn ? Math.min(list.length, fetchLimit) : itemLimit
      return {
        ...component,
        props: {
          ...component.props,
          items: mapArticleItems(list, storeLimit),
          _previewDataFailed: false,
        },
      }
    }

    if (component.type === 'note_feed') {
      if (noteFeedWide) {
        // 补拉的数据追加在基础池之后，若不按时间重排再截断，
        // 排在后面的 note/moment/product 会被 storeLimit 整段切掉（表现为「选了没内容」）
        const sortKey = String(
          (Array.isArray(component.props?.type_tabs) && component.props.type_tabs[0]?.sort) || 'new',
        )
        const dir = sortKey === 'oldest' ? 1 : -1
        const tsOf = (r: any) => {
          const raw = r?.publishedAt || r?.publishTime || r?.publish_time
            || r?.createdAt || r?.created_at || r?.createTime || r?.created_time || ''
          const t = new Date(String(raw).replace(/-/g, '/')).getTime()
          return Number.isFinite(t) ? t : 0
        }
        list.sort((a: any, b: any) => {
          const ta = tsOf(a)
          const tb = tsOf(b)
          if (!ta && !tb) return 0
          if (!ta) return 1
          if (!tb) return -1
          return ta < tb ? -dir : dir
        })
      }
      // 宽取后交给渲染器按类型/分类客户端过滤；池子要给够，否则补拉项被截断
      const storeLimit = noteFeedWide
        ? capPageSize(Math.max(list.length, fetchLimit, 60))
        : Math.max(Number(component.props?.page_size || 10), 1)
      return {
        ...component,
        props: {
          ...component.props,
          items: mapArticleItems(list, storeLimit),
          _previewDataFailed: false,
        },
      }
    }

    if (component.type === 'product_list') {
      const ids = productIds
      const sortKey = String(
        component.props?.sort
        || component.props?.sort_by
        || dataSource.params?.sort
        || '',
      )
      let items = isManualProduct
        ? resolveManualProductItems(component, list, limit)
        : (ids.length ? pickProductsByIds(list, ids, limit) : mapProductItems(list, limit, sortKey, priceFilter))
      if (priceFilter.mode !== 'all') {
        items = filterProductsByPrice(items as any[], priceFilter).slice(0, displayCap)
      } else {
        items = items.slice(0, displayCap)
      }
      if (!items.length && isManualProduct) {
        items = manualProductItems(component, limit)
      }
      return {
        ...component,
        props: {
          ...component.props,
          items,
          _previewDataFailed: false,
        },
      }
    }
  } catch (error: any) {
    if (component.type === 'product_list') {
      const items = isManualProduct
        ? manualProductItems(component, limit)
        : demoProductItems(Math.min(limit, 2))
      warnings.push(`${label}：接口不可用，已用预览/已选商品数据`)
      return {
        ...component,
        props: {
          ...component.props,
          items,
          _previewDataFailed: false,
          _previewDataDemo: items.some((x) => String(x.id).startsWith('demo-')),
        },
      }
    }
    warnings.push(`${label}：${error?.message || '数据加载失败'}`)
    return {
      ...component,
      props: {
        ...component.props,
        items: [],
        _previewDataFailed: true,
      },
    }
  }

  return component
}

export async function loadHydratedComponent(component: ComponentInstance): Promise<ComponentInstance> {
  return hydrateComponent(component, [])
}

export async function hydratePreviewDsl(dsl: PageDSL): Promise<HydratePreviewResult> {
  if (!dsl?.components?.length) {
    return { dsl, warnings: [] }
  }

  const warnings: string[] = []
  const components = await Promise.all(dsl.components.map((comp) => hydrateComponent(comp, warnings)))
  return { dsl: { ...dsl, components }, warnings }
}
