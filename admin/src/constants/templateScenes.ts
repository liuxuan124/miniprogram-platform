/** 模板库场景筛选（与后端 template_scene / page_template.scene 对齐） */
/**
 * 场景键。
 *
 * 🔴 2026-10-06 新增 'unknown'：原来未识别的编码被**静默归为 content**，
 *   用户看到的标签是「内容社区」，但这个模板根本不是内容社区 ——
 *   分类错了却看不出来（console.warn 在生产被抑制）。
 *   现在未识别一律归 unknown，在界面上**明确显示原始值**。
 */
export type TemplateSceneKey =
  | 'all'
  | 'knowledge'
  | 'retail'
  | 'local'
  | 'campaign'
  | 'content'
  | 'unknown'

export const TEMPLATE_SCENE_CHIPS: { key: TemplateSceneKey; label: string }[] = [
  { key: 'all', label: '全部场景' },
  { key: 'knowledge', label: '知识付费' },
  { key: 'retail', label: '电商零售' },
  { key: 'local', label: '本地门店' },
  { key: 'campaign', label: '活动营销' },
  { key: 'content', label: '内容社区' },
  // 🔴 未知分类单独成项：不把"识别不了"伪装成某个具体场景（任务书第 1.4 条）
  { key: 'unknown', label: '未识别场景' },
]

export const TEMPLATE_SCENE_LABEL: Record<Exclude<TemplateSceneKey, 'all'>, string> = {
  knowledge: '知识付费',
  retail: '电商零售',
  local: '本地门店',
  campaign: '活动营销',
  content: '内容社区',
  unknown: '未识别场景',
}

/**
 * 整店模板 code → 场景。
 *
 * 🔴 2026-10-06 补齐任务书点名的编码（此前缺失导致落unknown）：
 *   content_ip —— 库里真实值是 `content`，`content_ip` 是历史写法，两个都留
 *   planet / discover —— 星球与发现壳页
 * ⚠️ 只登记**确知**语义的编码；拿不准的**不要**硬塞进某个场景
 *   （那正是"分类与内容不符"的来源），让它落 unknown 由人判断。
 */
const STORE_CODE_SCENE: Record<string, Exclude<TemplateSceneKey, 'all'>> = {
  warm: 'content',
  content: 'content',
  lite: 'content',
  retail: 'retail',
  edu: 'knowledge',
  planet: 'content',
  discover: 'content',
}

const SCENE_ALIASES: Record<string, Exclude<TemplateSceneKey, 'all'>> = {
  knowledge: 'knowledge',
  knowledge_pay: 'knowledge',
  edu: 'knowledge',
  education: 'knowledge',
  publish: 'knowledge',
  home: 'knowledge',
  retail: 'retail',
  sales: 'retail',
  ecommerce: 'retail',
  local: 'local',
  local_life: 'local',
  'local-life': 'local',
  campaign: 'campaign',
  activity: 'campaign',
  content: 'content',
  content_ip: 'content',
  planet: 'content',
  discover: 'content',
  brand: 'content',
  retention: 'content',
  warm: 'content',
  lite: 'content',
  general: 'content',
  service: 'local',
  member: 'content',
}

export function normalizeTemplateScene(raw: unknown): Exclude<TemplateSceneKey, 'all'> | null {
  const key = String(raw ?? '').trim().toLowerCase()
  if (!key) return null
  if (key in TEMPLATE_SCENE_LABEL) return key as Exclude<TemplateSceneKey, 'all'>
  if (SCENE_ALIASES[key]) return SCENE_ALIASES[key]
  if (/知识/.test(String(raw))) return 'knowledge'
  if (/电商|零售|成交|商城/.test(String(raw))) return 'retail'
  if (/本地|门店|到店/.test(String(raw))) return 'local'
  if (/活动|营销|裂变|专题/.test(String(raw))) return 'campaign'
  if (/内容|社群|IP|暖阁|轻量/.test(String(raw))) return 'content'
  return null
}

/**
 * 解析整店模板的场景。
 *
 * 🔴 2026-10-06：识别不到时返回 **'unknown'**（原来返回 'content'）。
 *   原行为把"识别不了"伪装成"内容社区" —— 分类错得没有任何痕迹。
 *   现在界面上会显示「未识别场景」并附**原始值**，让人能判断该归哪类。
 */
export function resolveStoreTemplateScene(item: Record<string, unknown>): Exclude<TemplateSceneKey, 'all'> {
  const fromDb = normalizeTemplateScene(item.templateScene ?? item.template_scene)
  if (fromDb) return fromDb
  const code = String(item.templateCode ?? item.template_code ?? '').toLowerCase()
  if (code && STORE_CODE_SCENE[code]) return STORE_CODE_SCENE[code]
  const seed = normalizeTemplateScene(item.seed)
  if (seed) return seed
  //⚠️ 保留原始值，供界面如实展示（不改写数据）
  const rawScene = String(item.templateScene ?? item.template_scene ?? code ?? '')
  return 'unknown'
}

/** 取模板的**原始**场景值（未识别时展示用，不做任何映射） */
export function rawTemplateScene(item: Record<string, unknown>): string {
  return String(
    item.templateScene ?? item.template_scene ?? item.templateCode ?? item.template_code ?? item.seed ?? '',
  ).trim()
}

export function resolvePageTemplateScene(tpl: Record<string, unknown>): Exclude<TemplateSceneKey, 'all'> {
  const fromScene = normalizeTemplateScene(tpl.scene)
  if (fromScene) return fromScene
  const fromIndustry = normalizeTemplateScene(tpl.industryCode ?? tpl.industry_code)
  if (fromIndustry) return fromIndustry
  const cat = String(tpl.category ?? '').toLowerCase()
  if (cat === 'activity') return 'campaign'
  // 🔴 同上：识别不到就说识别不到，不伪装成 content
  return 'unknown'
}

export function matchesTemplateSceneFilter(
  filter: TemplateSceneKey,
  itemScene: Exclude<TemplateSceneKey, 'all'>,
): boolean {
  if (filter === 'all') return true
  return filter === itemScene
}

export function sceneChipLabel(key: TemplateSceneKey): string {
  if (key === 'all') return '全部场景'
  return TEMPLATE_SCENE_LABEL[key] ?? '未识别场景'
}
