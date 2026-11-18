<template>
  <div class="template-center">
    <div class="ph">
      <!--
        🔴 2026-10-06 修「编辑跳过来却提示创建页面」：
        标题恒为「模板 · 创建页面时选用」，但从模板管理点「编辑」进来时
        语义完全不同 —— 用户以为自己要改模板，实际走的是"套用成新页面"。
        现在按模式切换标题与副标题，让入口与结果一致。
      -->
      <div class="pt">{{ centerMode === 'edit' ? '编辑模板' : '模板' }}</div>
      <div class="ps">
        {{
          centerMode === 'edit'
            ? '修改这个模板的布局。保存后只影响**以后**用它新建的页面，不会改动已创建的页面。'
            : '创建页面时选用。套用后就是普通页面，可继续在装修器里改。'
        }}
      </div>
    </div>

    <div class="toolbar">
      <input
        v-model="keyword"
        class="inp"
        placeholder="搜索模板名称"
      />
      <select v-model="selectedCategory" class="sel">
        <option value="">分类：全部</option>
        <option value="home">首页</option>
        <option value="activity">活动</option>
        <option value="content">内容</option>
        <option value="shop">商城</option>
        <option value="member">会员</option>
        <option value="planet">星球</option>
        <option value="booking">预约</option>
      </select>
      <select v-model="selectedIndustry" class="sel">
        <option value="">行业：全部</option>
        <option v-for="ind in industryOptions" :key="ind.code" :value="ind.code">{{ ind.label }}</option>
      </select>
      <select v-model="selectedScene" class="sel">
        <option value="">场景：全部</option>
        <option value="default">默认首页</option>
        <option value="campaign">营销活动</option>
        <option value="publish">内容发布</option>
        <option value="sales">商品销售</option>
        <option value="retention">会员运营</option>
        <option value="service">预约服务</option>
      </select>
      <select v-model="selectedStyle" class="sel">
        <option value="">风格：全部</option>
        <option value="minimal">简约</option>
        <option value="business">商务</option>
        <option value="vibrant">活力</option>
        <option value="premium">高端</option>
      </select>
      <button class="btn" @click="resetFilters">重置</button>
      <div class="mla actions">
        <button class="btn btn-p" @click="openCreateTemplateHint">+ 空白页</button>
      </div>
    </div>

    <div class="tabs">
      <button
        v-for="tab in categoryTabs"
        :key="tab.value"
        class="tab-btn"
        :class="{ active: selectedCategory === tab.value }"
        @click="selectedCategory = tab.value"
      >
        {{ tab.label }}
      </button>
    </div>

    <div class="grid-wrap" v-loading="loading">
      <div class="template-grid">
        <article
          v-for="tpl in filteredTemplates"
          :key="tpl.id"
          class="template-card"
          @click="handlePreviewTemplate(tpl)"
        >
          <div class="cover" :style="coverStyle(tpl)">
            <div class="cover-phone">
              <div class="cover-top"></div>
              <div class="cover-preview">
                <div
                  v-for="(chip, idx) in coverChips(tpl)"
                  :key="idx"
                  class="cover-chip"
                >{{ chip }}</div>
              </div>
            </div>
            <span class="cover-badge">{{ tpl.sceneLabel }}</span>
          </div>

          <div class="card-body">
            <div class="card-title-row">
              <h3>{{ tpl.name }}</h3>
              <span class="priority">{{ tpl.priority }}</span>
            </div>
            <p class="desc">{{ tpl.description }}</p>
            <div class="tags">
              <span v-for="tag in tpl.tags" :key="tag" class="tag">{{ tag }}</span>
            </div>
            <div class="meta">{{ tpl.dsl.components.length }} 个组件 · 推荐{{ tpl.recommendation }}</div>
          </div>

          <div class="card-actions">
            <button class="btn xs" @click.stop="handlePreviewTemplate(tpl)">预览</button>
            <button class="btn xs" @click.stop="openEditor(tpl)">编辑</button>
            <button class="btn xs btn-p" @click.stop="handleUseTemplate(tpl)">使用模板</button>
          </div>
        </article>
      </div>
      <div v-if="!loading && filteredTemplates.length === 0" class="empty-state">暂无匹配模板</div>
    </div>

    <div class="summary">共 {{ filteredTemplates.length }} 套模板</div>

    <!-- Preview dialog -->
    <el-dialog
      v-model="previewVisible"
      :title="`模板预览 - ${previewingTemplate?.name || ''}`"
      width="920px"
      destroy-on-close
      class="preview-dialog"
    >
      <div v-if="previewingTemplate" class="preview-dialog-body">
        <div class="preview-left">
          <PreviewPhone
            :page-title="previewingTemplate.dsl.page.name"
            :page-bg-color="previewingTemplate.dsl.page.background_color || '#f6f8fb'"
          >
            <ComponentItem
              v-for="(comp, index) in previewingTemplate.dsl.components"
              :key="comp.id"
              :component="comp"
              :index="index"
              :selected="false"
              @select="() => {}"
            />
          </PreviewPhone>
        </div>
        <div class="preview-right">
          <div class="info-item">
            <label>模板名称</label>
            <p>{{ previewingTemplate.name }}</p>
          </div>
          <div class="info-item">
            <label>适用场景</label>
            <p>{{ previewingTemplate.sceneLabel }}</p>
          </div>
          <div class="info-item">
            <label>包含组件</label>
            <p>{{ componentSummary(previewingTemplate) }}</p>
          </div>
          <div class="info-item">
            <label>推荐用途</label>
            <p>{{ previewingTemplate.recommendation }}</p>
          </div>
          <div class="info-item">
            <label>设计说明</label>
            <p>{{ previewingTemplate.description }}</p>
          </div>
          <div v-if="industryCombos[previewingTemplate.industryCode || '']" class="info-item">
            <label>行业推荐组件组合</label>
            <div class="combo-list">
              <div v-for="(combo, idx) in industryCombos[previewingTemplate.industryCode || '']" :key="idx" class="combo-chip">
                <span class="combo-num">{{ idx + 1 }}</span>
                <span>{{ combo.name }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="previewVisible = false">关闭</el-button>
        <el-button @click="handleExport(previewingTemplate?.dsl)">导出配置</el-button>
        <el-button type="primary" @click="confirmFromPreview">使用此模板</el-button>
      </template>
    </el-dialog>

    <!-- Quick editor dialog -->
    <el-dialog
      v-model="editorVisible"
      :title="'快速编辑：' + (editingTemplate?.name || '')"
      width="1200px"
      fullscreen
      destroy-on-close
      class="editor-dialog"
    >
      <TemplateQuickEditor
        v-if="editorVisible && editorDsl"
        :dsl="editorDsl"
        :editable-fields="editingTemplate?.editableFields || []"
        @save="onEditorSave"
        @export="handleExport"
      />
      <template #footer>
        <el-button @click="editorVisible = false">取消</el-button>
        <el-button @click="handleExport(editorDsl)">导出配置</el-button>
        <el-button type="primary" :loading="savingTemplate" @click="handleSaveAndApply">
              {{ centerMode === 'edit' ? '保存模板修改' : '保存并应用' }}
            </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { createPage, getPageTemplates, updateTemplate } from '@/api/page'
import { apiErrorMessage } from '@/utils/apiError'
import type { ComponentInstance, PageDSL, PageTemplate } from '@/types/page'
import { ComponentType, IndustryLabels } from '@/types/page'
import { getComponentDef, getDefaultProps, getDefaultStyle } from '@/components/page-builder/componentRegistry'
import PreviewPhone from '@/components/page-builder/PreviewPhone.vue'
import ComponentItem from '@/components/page-builder/ComponentItem.vue'
import TemplateQuickEditor from '@/components/page-templates/TemplateQuickEditor.vue'
import { applyPageTemplate, isUserCancelError } from '@/components/page-templates/applyPageTemplate'

type TemplateUI = Omit<PageTemplate, 'tags' | 'colors'> & {
  priority: 'P0' | 'P1'
  scene: 'default' | 'campaign' | 'publish' | 'sales' | 'retention' | 'service'
  sceneLabel: string
  tags: string[]
  recommendation: string
  colors: [string, string]
  style?: string
  editableFields?: any[]
  industryCode?: string
  components?: any[]
}

const router = useRouter()
const route = useRoute()

/**
 * 页面模式（2026-10-06）。
 *
 * 🔴 原来这个页面只有一种语义：「选一个模板 → 套用成新页面」。
 *   从模板管理点「编辑」带 editId 跳过来时，标题与副标题仍是创建语义，
 *   保存走的也是 handleUseTemplate —— **文案与结果不一致**。
 * 现在明确两种模式，标题、副标题、保存行为三者对齐。
 */
const centerMode = ref<'create' | 'edit'>('create')
/** 保存模板中的 loading（防重复提交） */
const savingTemplate = ref(false)
const loading = ref(false)
const keyword = ref('')
const selectedCategory = ref('')
const selectedIndustry = ref('')
const selectedScene = ref('')
const selectedStyle = ref('')
const templates = ref<TemplateUI[]>([])

const previewVisible = ref(false)
const previewingTemplate = ref<TemplateUI | null>(null)

const editorVisible = ref(false)
const editingTemplate = ref<TemplateUI | null>(null)
const editorDsl = ref<any>(null)

const categoryTabs = [
  { value: '', label: '全部' },
  { value: 'home', label: '首页' },
  { value: 'activity', label: '活动' },
  { value: 'content', label: '内容' },
  { value: 'shop', label: '商城' },
  { value: 'member', label: '会员' },
  { value: 'planet', label: '星球' },
  { value: 'booking', label: '预约' },
]

const industryOptions = Object.entries(IndustryLabels).map(([code, label]) => ({ code, label }))

const industryCombos: Record<string, Array<{ name: string; desc: string; components: string[] }>> = {
  clothing: [
    { name: '新品首发组合', desc: 'Banner展示 + 分类导航 + 限时秒杀', components: ['轮播Banner', '分类导航', '限时秒杀', '商品列表'] },
    { name: '会员专享组合', desc: '会员卡 + 专属优惠券 + 商品推荐', components: ['会员卡', '优惠券', '商品列表', '品牌介绍'] },
    { name: '穿搭推荐组合', desc: '图文组合 + 商品列表 + AI导购', components: ['图文组合', '商品列表', 'AI导购', '视频'] },
  ],
  food: [
    { name: '搜索驱动组合', desc: '搜索 + 分类导航 + 商品列表', components: ['搜索', '分类导航', '商品列表', '优惠券'] },
    { name: '品牌故事组合', desc: '品牌介绍 + 公告栏 + 商品列表 + AI导购', components: ['品牌介绍', '公告栏', '商品列表', 'AI导购'] },
  ],
  digital: [
    { name: '爆品秒杀组合', desc: '限时秒杀 + 倒计时 + 商品列表 + 优惠券', components: ['限时秒杀', '倒计时', '商品列表', '优惠券'] },
    { name: '视频种草组合', desc: '视频 + 图文组合 + 商品列表 + AI导购', components: ['视频', '图文组合', '商品列表', 'AI导购'] },
  ],
  home: [
    { name: '品牌展示组合', desc: '品牌介绍 + 图片 + 商品列表 + 优惠券', components: ['品牌介绍', '图片', '商品列表', '优惠券'] },
    { name: '预约体验组合', desc: '预约服务 + Banner + 品牌介绍 + 联系方式', components: ['预约服务', '轮播Banner', '品牌介绍', '联系方式'] },
  ],
  beauty: [
    { name: '品牌种草组合', desc: '品牌介绍 + 图文组合 + 商品列表 + AI导购', components: ['品牌介绍', '图文组合', '商品列表', 'AI导购'] },
    { name: '会员福利组合', desc: '会员卡 + 限时秒杀 + 优惠券 + 商品列表', components: ['会员卡', '限时秒杀', '优惠券', '商品列表'] },
  ],
  education: [
    { name: '课程展示组合', desc: '图文组合 + 视频 + 分类导航 + 预约服务', components: ['图文组合', '视频', '分类导航', '预约服务'] },
    { name: '招生转化组合', desc: 'Banner + 预约服务 + 表单入口 + 联系方式', components: ['轮播Banner', '预约服务', '表单入口', '联系方式'] },
  ],
  sports: [
    { name: '品牌运动组合', desc: '品牌介绍 + 视频 + 限时秒杀 + 商品列表', components: ['品牌介绍', '视频', '限时秒杀', '商品列表'] },
    { name: '赛事活动组合', desc: '活动列表 + Banner + 商品列表 + 优惠券', components: ['活动列表', '轮播Banner', '商品列表', '优惠券'] },
  ],
  travel: [
    { name: '目的地种草组合', desc: 'Banner + 图文组合 + 视频 + 活动列表', components: ['轮播Banner', '图文组合', '视频', '活动列表'] },
    { name: '定制咨询组合', desc: '预约服务 + 图文组合 + 联系方式 + 表单入口', components: ['预约服务', '图文组合', '联系方式', '表单入口'] },
  ],
  furniture: [
    { name: '样板间展示组合', desc: 'Banner + 图片 + 品牌介绍 + 预约服务', components: ['轮播Banner', '图片', '品牌介绍', '预约服务'] },
  ],
  medical: [
    { name: '科室展示组合', desc: '品牌介绍 + 图文组合 + 预约服务 + 资质证书', components: ['品牌介绍', '图文组合', '预约服务', '资质证书'] },
  ],
  wedding: [
    { name: '案例展示组合', desc: 'Banner + 视频 + 图文组合 + 预约服务', components: ['轮播Banner', '视频', '图文组合', '预约服务'] },
  ],
  pet: [
    { name: '宠物用品组合', desc: '搜索 + 分类导航 + 商品列表 + 优惠券', components: ['搜索', '分类导航', '商品列表', '优惠券'] },
  ],
  knowledge_pay: [
    { name: '课程转化组合', desc: 'Banner + 课程商品 + 会员卡 + 长文', components: ['轮播Banner', '商品列表', '会员卡', '文章列表'] },
    { name: '社群陪跑组合', desc: '动态 + 入群 + AI 助教', components: ['动态时间线', '加群', 'AI导购'] },
  ],
  local_life: [
    { name: '到店转化组合', desc: '分类 + 秒杀 + 预约 + 优惠券', components: ['分类导航', '限时秒杀', '预约服务', '优惠券'] },
  ],
  content_ip: [
    { name: '创作者主页组合', desc: '品牌头 + 笔记流 + 专栏商品', components: ['品牌头', '笔记瀑布流', '商品列表', '加群'] },
  ],
}

const filteredTemplates = computed(() => {
  return templates.value.filter((tpl) => {
    const byName = !keyword.value || tpl.name.includes(keyword.value.trim())
    const byCategory = !selectedCategory.value
      || tpl.category === selectedCategory.value
      || (selectedCategory.value === 'booking' && templateHasBooking(tpl))
    const byScene = !selectedScene.value || tpl.scene === selectedScene.value
    const industryCode = tpl.industryCode || (tpl as any).industry_code || ''
    const byIndustry = !selectedIndustry.value || !industryCode || industryCode === selectedIndustry.value
    const style = (tpl as any).style || ''
    const byStyle = !selectedStyle.value || !style || style === selectedStyle.value
    return byName && byCategory && byScene && byIndustry && byStyle
  })
})

function templateHasBooking(tpl: TemplateUI): boolean {
  if (tpl.category === 'booking') return true
  const comps = tpl.components || (tpl as any).dsl?.components || []
  return comps.some((c: any) => {
    const type = String(c?.type || '')
    return type === 'appointment_service' || type === ComponentType.AppointmentService
  })
}

function makeComp(id: string, type: ComponentType, propsOverride?: Record<string, any>, styleOverride?: Record<string, any>): ComponentInstance {
  return {
    id,
    type,
    props: { ...getDefaultProps(type), ...propsOverride },
    style: { ...getDefaultStyle(type), ...styleOverride },
  }
}

function makeDsl(name: string, type: string, path: string, components: ComponentInstance[], bgColor = '#f6f8fb'): PageDSL {
  return {
    schema_version: '1.0',
    page: { id: `tpl_${name}`, name, type, path, background_color: bgColor },
    components,
    global_config: { pull_refresh: false, reach_bottom_load: false },
  }
}

function fallbackTemplates(): TemplateUI[] {
  return [
    {
      id: 2000,
      name: '暖阁内容首页模板',
      description: '对齐系统自带暖阁首页：品牌顶栏、搜索、快捷入口、精选文章、专栏课、内容流。套用后绑定到底栏首页槽即可替换原生版式。',
      category: 'home',
      created_at: '',
      priority: 'P0',
      scene: 'publish',
      sceneLabel: '内容发布',
      tags: ['暖阁', '内容', '专栏', '星球'],
      recommendation: '内容优先',
      colors: ['#C2410C', '#EA580C'],
      style: 'minimal',
      industryCode: 'content_ip',
      dsl: (() => {
        const dsl = makeDsl('暖阁内容首页', 'home', 'pages/index/index', [
          makeComp('bh1', ComponentType.BrandHeader, {
            logo_text: '暖阁',
            title: '暖阁 · 慢一点，也很好',
            subtitle: '内容、专栏与星球',
            style_type: 'plain',
            background_color: '#FDF6EC',
            title_color: '#9A3412',
            subtitle_color: '#C2410C',
          }),
          makeComp('s1', ComponentType.Search, { placeholder: '搜索文章、笔记、专栏', scope: 'all' }),
          makeComp('n1', ComponentType.Nav, {
            columns: 5,
            items: [
              { icon: '📚', title: '内容列表', link_type: 'page', link_url: '/pkg-content/content-list/content-list' },
              { icon: '🎧', title: '专栏课', link_type: 'page', link_url: '/pages/shop/shop' },
              { icon: '🪐', title: '星球', link_type: 'page', link_url: '/pages/planet/planet' },
              { icon: '🛍', title: '商城', link_type: 'page', link_url: '/pages/shop/shop' },
              { icon: '🗂', title: '资料库', link_type: 'page', link_url: '/pkg-content/resources/resources' },
            ],
          }),
          makeComp('st1', ComponentType.SectionTitle, { title: '今日精选', subtitle: '深度内容' }),
          makeComp('al1', ComponentType.ArticleList, { limit: 1, columns: 1, layout: 'list' }),
          makeComp('st2', ComponentType.SectionTitle, { title: '精品专栏', subtitle: '连载课' }),
          makeComp('pl1', ComponentType.ProductList, {
            layout: 'list',
            columns: 1,
            limit: 4,
            source_mode: 'auto',
            data_source: {
              type: 'product',
              params: { status: 'on_sale', product_type: 'column' },
              query: { status: 'on_sale', product_type: 'column' },
            },
          }),
          makeComp('bi1', ComponentType.BrandIntro, {
            title: '我的星球',
            subtitle: '共读与连载陪伴',
            desc: '点底栏「星球」进入；也可在装修里把这块换成入群组件。',
          }),
          makeComp('af1', ComponentType.ArticleFeed, { layout: 'list', page_size: 10, show_cover: true, show_date: true }),
          makeComp('nf1', ComponentType.NoteFeed, { page_size: 8, show_category_tabs: false }),
        ], '#FDF6EC')
        dsl.global_config = { pull_refresh: true, reach_bottom_load: true }
        return dsl
      })(),
    },
    {
      id: 2002,
      name: '暖阁星球页模板',
      description: '对齐系统自带暖阁星球页：顶栏、数据看板、会员入口、加群、话题洞察、动态时间线、提问悬浮钮。套用后绑定到底栏星球槽即可替换原生版式。',
      category: 'planet',
      created_at: '',
      priority: 'P0',
      scene: 'retention',
      sceneLabel: '会员运营',
      tags: ['暖阁', '星球', '动态', '会员'],
      recommendation: '社群优先',
      colors: ['#C2410C', '#EA580C'],
      style: 'minimal',
      industryCode: 'content_ip',
      dsl: (() => {
        const dsl = makeDsl('暖阁星球', 'custom', 'pages/planet/planet', [
          makeComp('ph1', ComponentType.PlanetHero, {
            source_mode: 'auto',
            logo_emoji: '🪐',
            title: '暖阁星球',
            subtitle: '内容创作者的自留地 · 由 墨白 主理',
            join_text: '加入',
            join_link: '/pages/member-center/member-center',
            expire_text: '会员有效期至 2027-03-18 · 剩余 185 天 · 续费享 8 折',
            join_row_text: '👥 加入球友微信群，第一时间收到更新通知',
            join_row_go: '去加入 ›',
            kpis: [
              { value: '3,241', label: '球友' },
              { value: '1.2万', label: '沉淀内容' },
              { value: '27', label: '今日新增' },
            ],
          }),
          makeComp('pt1', ComponentType.PlanetTopics, {
            source_mode: 'auto',
            title: '本周星球话题预测',
            badge: 'AI 推演',
            note: '基于近 30 天星球发帖、提问与互动数据推演。预计下周「AI 写作工具」将持续升温，建议提前储备相关选题。',
            items: [
              { name: 'AI 写作工具', width: 88, pct: '↑ 62%' },
              { name: '小红书新规', width: 71, pct: '↑ 34%' },
              { name: '付费社群定价', width: 54, pct: '↑ 12%' },
              { name: '公众号流量主', width: 31, pct: '↓ 8%', down: true },
            ],
          }),
          makeComp('pf1', ComponentType.PlanetFeed, {
            source_mode: 'auto',
            page_size: 20,
            resources_url: '/pkg-content/resources/resources',
          }),
          makeComp('fb1', ComponentType.FloatButton, {
            title: '提问 / 打卡',
            icon_emoji: '🙋',
            color: '#EA580C',
            action_type: 'link',
            link_url: '/pkg-content/moment-detail/moment-detail',
            position: 'right_bottom',
            offset_x: 16,
            offset_y: 120,
            size: 56,
            show_text: true,
          }),
        ], '#FDF6EC')
        dsl.global_config = { pull_refresh: true, reach_bottom_load: true }
        return dsl
      })(),
    },
    {
      id: 2001,
      name: '电商增长首页模板',
      description: '搜索、公告、分类、秒杀、券、商品、内容与 AI 一体化首页，面向成交转化。',
      category: 'home',
      created_at: '',
      priority: 'P0',
      scene: 'sales',
      sceneLabel: '商品销售',
      tags: ['搜索', '秒杀', '优惠券', '商品转化'],
      recommendation: '成交优先',
      colors: ['#1d4ed8', '#06b6d4'],
      style: 'business',
      dsl: makeDsl('首页', 'home', 'pages/index/index', [
        makeComp('s1', ComponentType.Search, { placeholder: '搜索商品 / 文章 / 活动', scope: 'all' }),
        makeComp('nbar1', ComponentType.NoticeBar, { items: ['618大促满199减30', '新会员领券立减10元', '全国顺丰包邮活动进行中'] }),
        makeComp('b1', ComponentType.Banner, { images: [{ title: '全球优品限时专享', link_url: '/pages/activity-list/activity-list' }] }),
        makeComp('cat1', ComponentType.CategoryNav, { items: [{ icon: '🥩', title: '黑猪菜品', link_url: '/pkg-content/product-list/product-list' }, { icon: '🌿', title: '药食同源', link_url: '/pkg-content/product-list/product-list' }, { icon: '🎁', title: '礼盒专区', link_url: '/pkg-content/product-list/product-list' }] }),
        makeComp('flash1', ComponentType.FlashSale),
        makeComp('coupon1', ComponentType.Coupon),
        makeComp('pt1', ComponentType.SectionTitle, { title: '推荐商品', subtitle: '精选好物，持续上新' }),
        makeComp('p1', ComponentType.ProductList, { title: '人气商品', columns: 2, limit: 6 }),
        makeComp('at1', ComponentType.SectionTitle, { title: '精选内容', subtitle: '品牌故事与选品指南' }),
        makeComp('a1', ComponentType.ArticleList, { title: '热门文章', limit: 3, columns: 1 }),
        makeComp('ai1', ComponentType.AIEntry, { title: 'AI导购助手', description: '可推荐商品、文章、活动' }),
      ]),
    },
    {
      id: 2002,
      name: '活动裂变专题模板',
      description: '活动列表 + 预约服务 + 倒计时 + 图文种草，适合拉新报名与线下转化。',
      category: 'activity',
      created_at: '',
      priority: 'P0',
      scene: 'campaign',
      sceneLabel: '营销活动',
      tags: ['活动列表', '报名预约', '倒计时', '裂变转化'],
      recommendation: '报名优先',
      colors: ['#0ea5e9', '#22c55e'],
      style: 'vibrant',
      dsl: makeDsl('活动专题', 'activity', 'pages/activity/topic', [
        makeComp('nbar2', ComponentType.NoticeBar, { title: '活动通知', items: ['报名名额有限，先到先得', '到场可领专属礼包', '支持扫码签到核销'] }),
        makeComp('b2', ComponentType.Banner, { images: [{ title: '年度品牌开放日', link_url: '/pages/activity-detail/activity-detail?id=1' }] }),
        makeComp('cd2', ComponentType.Countdown),
        makeComp('alist2', ComponentType.ActivityList),
        makeComp('service2', ComponentType.AppointmentService, { services: [{ name: '活动报名', desc: '快速提交报名信息', link_url: '/pages/activity-list/activity-list' }, { name: '到店体验', desc: '预约门店专属体验', link_url: '/pages/appointment-list/appointment-list' }] }),
        makeComp('imgtxt2', ComponentType.ImageText, { title: '活动亮点', content: '报名预约、签到核销、活动内容一站式展示。' }),
        makeComp('f2', ComponentType.FormEntry, { title: '填写报名信息', buttonText: '立即报名' }),
      ]),
    },
    {
      id: 2003,
      name: '品牌馆展示模板',
      description: '品牌介绍、资质证书、图文组合、联系方式、视频增强，适合产业馆和品牌馆展示。',
      category: 'member',
      created_at: '',
      priority: 'P0',
      scene: 'retention',
      sceneLabel: '会员运营',
      tags: ['品牌故事', '证书资质', '联系方式', '视频'],
      recommendation: '品牌信任',
      colors: ['#0f172a', '#1d4ed8'],
      style: 'premium',
      dsl: makeDsl('品牌馆', 'custom', 'pages/brand/index', [
        makeComp('brand3', ComponentType.BrandIntro, { title: 'RCEP国家馆全球优品库运营中心', subtitle: '湖南"湘品甄选-药食同源"产业联合体', desc: '围绕品牌内容、优品交易、活动运营与会员服务，构建全链路数字化运营体系。' }),
        makeComp('cert3', ComponentType.Certificate, { items: [{ name: '有机认证证书' }, { name: '质量检测报告' }, { name: '授权合作证明' }] }),
        makeComp('imgtxt3', ComponentType.ImageText, { title: '药食同源产业带', content: '聚焦地标产品与药食同源优品，打造从产地到门店的标准化体系。' }),
        makeComp('video3', ComponentType.Video, { title: '品牌馆介绍视频' }),
        makeComp('contact3', ComponentType.ContactInfo, { phone: '400-888-0000', address: '湖南省长沙市品牌中心', service_time: '周一至周日 09:00-21:00' }),
        makeComp('ai3', ComponentType.AIEntry, { title: 'AI品牌顾问', description: '咨询商品、文章与活动推荐' }),
      ]),
    },
    {
      id: 2010,
      name: '商城成交首页模板',
      description: '面向成交转化的商城首页：搜索、轮播、分类导航、秒杀、优惠券、商品列表与会员卡。',
      category: 'home',
      created_at: '',
      priority: 'P0',
      scene: 'sales',
      sceneLabel: '商品销售',
      tags: ['商城', '成交', '秒杀', '优惠券'],
      recommendation: '成交优先',
      colors: ['#1d4ed8', '#06b6d4'],
      style: 'business',
      industryCode: 'retail',
      dsl: makeDsl('商城成交首页', 'home', 'pages/index/index', [
        makeComp('s1', ComponentType.Search, { placeholder: '搜索商品 / 活动 / 优惠', scope: 'all' }),
        makeComp('b1', ComponentType.Banner, { images: [{ title: '爆款限时专场', link_url: '/pkg-content/product-list/product-list' }, { title: '新客专享礼包', link_url: '/pages/activity-list/activity-list' }] }),
        makeComp('cn1', ComponentType.CategoryNav, { title: '分类导航', columns: 4, categories: [{ name: '热卖', icon: 'hot' }, { name: '新品', icon: 'new' }, { name: '礼盒', icon: 'gift' }, { name: '会员', icon: 'vip' }] }),
        makeComp('fs1', ComponentType.FlashSale, { title: '限时秒杀', limit: 4 }),
        makeComp('cp1', ComponentType.Coupon, { title: '领券中心', coupons: [{ name: '满99减10', threshold: 9900 }, { name: '满199减30', threshold: 19900 }] }),
        makeComp('pl1', ComponentType.ProductList, { title: '人气商品', columns: 2, limit: 8 }),
        makeComp('mc1', ComponentType.MemberCard, { title: '会员专享', benefits: ['会员价', '积分翻倍', '包邮权益'] }),
      ]),
    },
    {
      id: 2011,
      name: '内容发现流模板',
      description: '内容发现页：品牌顶栏、分区标题、文章流、笔记流与热门资讯，适合内容发布场景。',
      category: 'discover',
      created_at: '',
      priority: 'P0',
      scene: 'publish',
      sceneLabel: '内容发布',
      tags: ['内容', '发现', '资讯', '笔记'],
      recommendation: '内容优先',
      colors: ['#C2410C', '#EA580C'],
      style: 'minimal',
      industryCode: 'content_ip',
      dsl: makeDsl('内容发现流', 'discover', 'pages/discover/discover', [
        makeComp('bh1', ComponentType.BrandHeader, { logo_text: '发现', title: '内容发现', subtitle: '精选文章与热门资讯', style_type: 'plain' }),
        makeComp('st1', ComponentType.SectionTitle, { title: '精选文章', subtitle: '深度阅读' }),
        makeComp('af1', ComponentType.ArticleFeed, { layout: 'list', page_size: 10, show_cover: true, show_date: true }),
        makeComp('st2', ComponentType.SectionTitle, { title: '灵感笔记', subtitle: '轻内容' }),
        makeComp('nf1', ComponentType.NoteFeed, { page_size: 8, show_category_tabs: false }),
        makeComp('st3', ComponentType.SectionTitle, { title: '今日热门', subtitle: '资讯速览' }),
        makeComp('hn1', ComponentType.HotNews, { title: '今日热门资讯', limit: 6 }),
      ], '#FFF8F1'),
    },
    {
      id: 2012,
      name: '会员权益页模板',
      description: '会员权益落地页：会员卡、优惠券、卖点卡片与品牌介绍，适合留存运营。',
      category: 'member',
      created_at: '',
      priority: 'P0',
      scene: 'retention',
      sceneLabel: '会员运营',
      tags: ['会员', '权益', '优惠券', '留存'],
      recommendation: '留存优先',
      colors: ['#0f172a', '#1d4ed8'],
      style: 'premium',
      industryCode: 'content_ip',
      dsl: makeDsl('会员权益页', 'member', 'pages/member-center/member-center', [
        makeComp('mc1', ComponentType.MemberCard, { title: '会员中心', benefits: ['专属折扣', '积分加速', '优先客服'] }),
        makeComp('cp1', ComponentType.Coupon, { title: '会员专属券', coupons: [{ name: '会员满减券', threshold: 9900 }, { name: '生日礼券', threshold: 0 }] }),
        makeComp('fc1', ComponentType.FeatureCards, { title: '会员特权', cards: [{ title: '专属价', desc: '全场会员折扣' }, { title: '积分翻倍', desc: '消费加速累积' }, { title: '优先服务', desc: '专属客服通道' }] }),
        makeComp('bi1', ComponentType.BrandIntro, { title: '关于会员计划', subtitle: '持续成长的权益体系', desc: '加入会员即可解锁优惠券、积分与专属内容权益。' }),
      ], '#f8fafc'),
    },
    {
      id: 2013,
      name: '知识资料库落地页模板',
      description: '知识资料库落地页：品牌顶栏、分区标题、文章列表、表单入口与联系方式。',
      category: 'custom',
      created_at: '',
      priority: 'P1',
      scene: 'service',
      sceneLabel: '服务预约',
      tags: ['知识', '资料库', '教育', '表单'],
      recommendation: '获客优先',
      colors: ['#0d9488', '#14b8a6'],
      style: 'minimal',
      industryCode: 'education',
      dsl: makeDsl('知识资料库', 'custom', 'pages/resources/resources', [
        makeComp('bh1', ComponentType.BrandHeader, { logo_text: '资料库', title: '知识资料库', subtitle: '课程讲义与学习资料', style_type: 'plain' }),
        makeComp('st1', ComponentType.SectionTitle, { title: '精选资料', subtitle: '按主题浏览' }),
        makeComp('al1', ComponentType.ArticleList, { title: '资料列表', limit: 8, columns: 1, layout: 'list' }),
        makeComp('fm1', ComponentType.FormEntry, { title: '领取完整资料', form_title: '填写信息获取资料包', button_text: '立即领取' }),
        makeComp('ct1', ComponentType.ContactInfo, { title: '联系顾问', phone: '400-888-6666', service_time: '工作日 09:00-18:00' }),
      ], '#f0fdfa'),
    },
    {
      id: 2014,
      name: '轻量开店首页模板',
      description: '组件精简的开店首页：轮播、商品列表、公告与 AI 入口，适合三栏轻量店。',
      category: 'home',
      created_at: '',
      priority: 'P1',
      scene: 'sales',
      sceneLabel: '商品销售',
      tags: ['轻量', '开店', '三栏', '简洁'],
      recommendation: '轻量开店',
      colors: ['#334155', '#64748b'],
      style: 'minimal',
      industryCode: 'general',
      dsl: makeDsl('轻量开店首页', 'home', 'pages/index/index', [
        makeComp('b1', ComponentType.Banner, { images: [{ title: '欢迎光临', link_url: '/pkg-content/product-list/product-list' }] }),
        makeComp('pl1', ComponentType.ProductList, { title: '在售商品', columns: 2, limit: 6 }),
        makeComp('n1', ComponentType.NoticeBar, { title: '公告', items: ['新店开业', '满额包邮', '欢迎咨询'] }),
        makeComp('ai1', ComponentType.AIEntry, { title: 'AI导购', description: '快速推荐商品与活动' }),
      ], '#ffffff'),
    },
  ]
}

function normalizeRemoteTemplate(item: PageTemplate): TemplateUI {
  const rawDsl = (item as any).dsl || (item as any).dslContent || (item as any).dsl_content
  let parsedDsl = rawDsl as PageDSL | undefined
  if (typeof rawDsl === 'string') {
    try {
      parsedDsl = JSON.parse(rawDsl) as PageDSL
    } catch {
      parsedDsl = undefined
    }
  }
  const fallback = fallbackTemplates().find((tpl) => tpl.name === item.name || tpl.category === item.category)
  const scene = String((item as any).scene || fallback?.scene || 'default')
  const sceneLabelMap: Record<string, string> = {
    default: '默认首页',
    campaign: '营销活动',
    publish: '内容发布',
    sales: '商品销售',
    retention: '会员运营',
    service: '预约服务',
  }
  return {
    ...item,
    priority: fallback?.priority || 'P1',
    scene: scene as TemplateUI['scene'],
    sceneLabel: (item as any).sceneLabel || sceneLabelMap[scene] || fallback?.sceneLabel || '默认首页',
    tags: Array.isArray((item as any).tags) && (item as any).tags.length
      ? (item as any).tags
      : (fallback?.tags || ['通用']),
    recommendation: (item as any).recommendation || fallback?.recommendation || '快速搭建',
    colors: fallback?.colors || ['var(--color-primary)', '#20b7ff'],
    style: (item as any).style || fallback?.style || 'minimal',
    description: item.description || fallback?.description || '预设组件与样式',
    dsl: parsedDsl || fallback?.dsl || fallbackTemplates()[0].dsl,
    industryCode: (item as any).industryCode || (item as any).industry_code || '',
  }
}

async function fetchTemplates() {
  loading.value = true
  try {
    const res = await getPageTemplates()
    const payload = res.data as any
    const rows = Array.isArray(payload)
      ? (payload as any[])
      : ((payload?.records || []) as any[])
    const remote = rows
      .filter((item) => !!(item?.dsl || item?.dslContent || item?.dsl_content))
      .map((item) => normalizeRemoteTemplate(item as PageTemplate))
    if (!remote.length) {
      templates.value = fallbackTemplates()
    } else {
      const names = new Set(remote.map((tpl) => tpl.name))
      const extras = fallbackTemplates().filter((tpl) => !names.has(tpl.name))
      templates.value = extras.length ? [...extras, ...remote] : remote
    }
  } catch {
    templates.value = fallbackTemplates()
  } finally {
    loading.value = false
  }
}

function resetFilters() {
  keyword.value = ''
  selectedCategory.value = ''
  selectedIndustry.value = ''
  selectedScene.value = ''
  selectedStyle.value = ''
}

function coverStyle(tpl: TemplateUI) {
  return {
    background: `linear-gradient(135deg, ${tpl.colors[0]}, ${tpl.colors[1]})`,
  }
}

function componentSummary(tpl: TemplateUI) {
  return tpl.dsl.components.map((comp) => getComponentDef(comp.type as ComponentType)?.label || comp.type).join(' / ')
}

function openCreateTemplateHint() {
  ElMessageBox.confirm(
    '将创建一个空白自定义页面并进入装修器，是否继续？',
    '新建空白页面',
    { confirmButtonText: '继续', cancelButtonText: '取消', type: 'info' },
  ).then(async () => {
    try {
      const suffix = Date.now().toString(36)
      const payload = {
        name: `自定义页面-${suffix.slice(-6)}`,
        type: 3,
        path: `pages/custom/page-${suffix}`,
        shareTitle: `自定义页面-${suffix.slice(-6)}`,
      }
      const res = await createPage(payload as any)
      const newPageId = (res.data as any)?.id || (res.data as any)?.pageId
      ElMessage.success('已创建空白页面，正在进入装修器')
      if (newPageId) {
        router.push({ name: 'PageBuilderEditor', params: { id: newPageId } })
      } else {
        router.push({ name: 'PageBuilderList' })
      }
    } catch (err: any) {
      ElMessage.error(err?.message || '创建空白页面失败')
    }
  }).catch(() => {})
}

function handlePreviewTemplate(tpl: TemplateUI) {
  previewingTemplate.value = tpl
  previewVisible.value = true
}

function coverChips(tpl: TemplateUI) {
  const labels = (tpl.dsl?.components || [])
    .map((comp) => getComponentDef(comp.type as ComponentType)?.label || '')
    .filter(Boolean)
  const unique = Array.from(new Set(labels))
  return unique.slice(0, 4)
}

async function handleUseTemplate(tpl: TemplateUI) {
  try {
    await ElMessageBox.confirm(
      `确认使用「${tpl.name}」创建页面并进入装修器？`,
      '使用模板',
      {
        confirmButtonText: '创建并进入装修器',
        cancelButtonText: '取消',
        type: 'info',
      },
    )

    const newPageId = await applyPageTemplate({
      name: tpl.name,
      category: tpl.category,
      dsl: tpl.dsl,
    })
    ElMessage.success('模板已应用，正在进入装修器')
    router.push({ name: 'PageBuilderEditor', params: { id: newPageId } })
  } catch (err: any) {
    if (isUserCancelError(err)) return
    ElMessage.error(err?.message || '使用模板失败')
  }
}

function confirmFromPreview() {
  if (!previewingTemplate.value) return
  const tpl = previewingTemplate.value
  previewVisible.value = false
  handleUseTemplate(tpl)
}

async function openEditor(tpl: TemplateUI) {
  // 🔴 2026-10-06 进入编辑模式：标题、副标题与保存行为都要跟着变。
  //    原来这里不切模式 → 从模板管理点「编辑」跳过来，标题仍写「创建页面时选用」，
  //    保存走的还是 handleUseTemplate（创建普通页面）—— 文案与结果不一致。
  centerMode.value = 'edit'
  const fields = tpl.editableFields || []
  if (!fields.length) {
    try {
      await ElMessageBox.confirm(
        '该模板暂无快速编辑字段，将基于模板创建页面并进入完整装修器，是否继续？',
        '编辑模板',
        { confirmButtonText: '进入装修器', cancelButtonText: '取消', type: 'info' },
      )
      const newPageId = await applyPageTemplate({
        name: tpl.name,
        category: tpl.category,
        dsl: tpl.dsl,
      })
      ElMessage.success('已创建页面，正在进入装修器')
      router.push({ name: 'PageBuilderEditor', params: { id: newPageId } })
    } catch (err: any) {
      if (isUserCancelError(err)) return
      ElMessage.error(err?.message || '进入装修器失败')
    }
    return
  }
  editingTemplate.value = tpl
  editorDsl.value = JSON.parse(JSON.stringify(tpl.dsl))
  editorVisible.value = true
}

function onEditorSave(updatedDsl: any) {
  editorDsl.value = updatedDsl
  ElMessage.success('修改已暂存')
}

function handleExport(dsl: any) {
  if (!dsl) return
  const blob = new Blob([JSON.stringify(dsl, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'template-config.json'
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success('配置已导出')
}

/**
 * 🔴 2026-10-06 修「编辑模板却创建了页面」。
 *
 * 原来 `handleSaveAndApply` 无论从哪进来都调 `handleUseTemplate` ——
 * 也就是「套用模板 → 创建普通页面」。
 * 从模板管理点「编辑」跳过来时，用户预期是**改这个模板**，
 * 实际却新建了一个页面 —— 按钮文案与结果不一致（任务书第 1.2 条）。
 *
 * 现在分两条路：
 *   编辑模式 → 调updateTemplate 真正保存模板布局，并说明影响范围
 *   创建模式 → 保持原来的「套用为新页面」
 *
 * ⚠️ 已创建的页面**不会被覆盖**（接口只改模板本身），
 *    这一点必须写在提示里，否则用户会以为改模板等于改所有实例。
 */
async function handleSaveAndApply() {
  if (editingTemplate.value && editorDsl.value) {
    editorVisible.value = false
    if (centerMode.value === 'edit') {
      await saveTemplateLayoutOnly(editingTemplate.value, editorDsl.value)
      return
    }
    const tplWithEditedDsl = { ...editingTemplate.value, dsl: editorDsl.value }
    await handleUseTemplate(tplWithEditedDsl)
  }
}

/** 编辑模式下的保存：只更新模板本身 */
async function saveTemplateLayoutOnly(tpl: any, dsl: any) {
  const id = Number(tpl?.id)
  if (!id) {
    ElMessage.error('模板缺少 ID，无法保存')
    return
  }
  try {
    await ElMessageBox.confirm(
      `将把修改保存到模板「${tpl.name || id}」。\n\n` +
        `· 之后用这个模板**新建**的页面会带上新布局\n` +
        `· **已经创建**的页面不会被改动` +
        (tpl.usageCount ? `\n· 已知有 ${tpl.usageCount} 处引用了它` : ''),
      '保存模板修改',
      { confirmButtonText: '保存模板', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  savingTemplate.value = true
  try {
    await updateTemplate(id, { dslContent: JSON.stringify(dsl), dsl })
    ElMessage.success('模板已保存（已创建的页面不受影响）')
    await fetchTemplates()
  } catch (e: unknown) {
    ElMessage.error(apiErrorMessage(e, '保存模板失败'))
  } finally {
    savingTemplate.value = false
  }
}

onMounted(async () => {
  await fetchTemplates()
  const editId = String(route.query.editId || '').trim()
  if (!editId) return
  const tpl = templates.value.find((t) => String(t.id) === editId)
  if (tpl) openEditor(tpl)
})
</script>

<style lang="scss" scoped>
.template-center {
  color: var(--text);
}

.ph {
  margin-bottom: 12px;
}

.pt {
  font-size: 24px;
  font-weight: 800;
}

.ps {
  margin-top: 4px;
  color: var(--text-muted);
  font-size: 13px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.inp,
.sel {
  height: 36px;
  padding: 0 10px;
  color: var(--text);
  font-size: 13px;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 8px;
  outline: none;
}

.inp {
  width: 200px;
}

.sel {
  min-width: 140px;
}

.mla {
  margin-left: auto;
}

.actions {
  display: flex;
  gap: 8px;
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.tab-btn {
  height: 32px;
  padding: 0 12px;
  color: #607187;
  font-size: 12px;
  background: #fff;
  border: 1px solid #d9e2ef;
  border-radius: 99px;
  cursor: pointer;

  &.active {
    color: #fff;
    background: var(--brand);
    border-color: var(--brand);
  }
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 14px;
  color: var(--text);
  font-size: 13px;
  font-family: inherit;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 8px;
  cursor: pointer;
}

.btn-p {
  color: #fff;
  background: var(--brand);
  border-color: var(--brand);
}

.xs {
  height: 30px;
  padding: 0 12px;
  font-size: 12px;
}

.grid-wrap {
  padding: 12px;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 12px;
}

.template-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.template-card {
  overflow: hidden;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 12px;
  cursor: pointer;
  transition: 0.16s;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08);

  &:hover {
    border-color: var(--brand);
    box-shadow: 0 8px 24px rgba(23, 105, 255, 0.12);
    transform: translateY(-2px);
  }
}

.cover {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 168px;
}

.cover-phone {
  width: 115px;
  height: 148px;
  overflow: hidden;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 0 0 5px rgba(17, 24, 39, 0.88), 0 8px 18px rgba(17, 24, 39, 0.28);
}

.cover-top {
  height: 16px;
  background: #111827;
}

.cover-preview {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 8px;
}

.cover-chip {
  height: 18px;
  padding: 0 6px;
  overflow: hidden;
  color: #334155;
  font-size: 10px;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: #eef2ff;
  border-radius: 4px;
}

.cover-lines {
  display: none;
}

.cover-blocks {
  display: none;
}

.cover-badge {
  position: absolute;
  right: 10px;
  top: 10px;
  padding: 3px 8px;
  color: #fff;
  font-size: 11px;
  background: rgba(15, 23, 42, 0.35);
  border-radius: 99px;
}

.card-body {
  padding: 12px;
}

.card-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  h3 {
    font-size: 15px;
    font-weight: 800;
  }
}

.priority {
  color: var(--brand);
  font-size: 11px;
  font-weight: 700;
  background: var(--brand-soft);
  border: 1px solid #bfdbfe;
  border-radius: 99px;
  padding: 2px 8px;
}

.desc {
  min-height: 36px;
  margin-top: 8px;
  color: #607187;
  font-size: 12px;
  line-height: 1.5;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.tag {
  padding: 2px 8px;
  color: #607187;
  font-size: 11px;
  border: 1px solid #d9e2ef;
  border-radius: 99px;
  background: var(--bg-page);
}

.meta {
  margin-top: 8px;
  color: var(--text-muted);
  font-size: 11px;
}

.card-actions {
  display: flex;
  gap: 8px;
  padding: 0 12px 12px;
}

.empty-state {
  padding: 24px 0;
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}

.summary {
  margin-top: 10px;
  color: var(--text-muted);
  font-size: 12px;
}

.preview-dialog-body {
  display: grid;
  grid-template-columns: 430px 1fr;
  gap: 12px;
}

.preview-left {
  overflow: auto;
  max-height: 640px;
  padding: 8px;
  border: 1px solid #edf1f7;
  border-radius: 8px;
  background: var(--bg-page);
}

.preview-right {
  padding: 8px 4px;
}

.info-item {
  margin-bottom: 14px;

  label {
    display: block;
    margin-bottom: 6px;
    color: var(--text-muted);
    font-size: 12px;
    font-weight: 700;
  }

  p {
    color: var(--text);
    font-size: 13px;
    line-height: 1.6;
  }
}

.combo-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.combo-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  font-size: 12px;
  color: var(--text);
}

.combo-num {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  display: grid;
  place-items: center;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  background: var(--brand);
  flex-shrink: 0;
}

.editor-dialog :deep(.el-dialog__body) {
  padding: 0 !important;
  height: calc(90vh - 110px);
  overflow: hidden;
}

@media (max-width: 1320px) {
  .template-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .toolbar {
    flex-wrap: wrap;
  }

  .mla {
    margin-left: 0;
  }

  .template-grid {
    grid-template-columns: 1fr;
  }

  .preview-dialog-body {
    grid-template-columns: 1fr;
  }
}
</style>
