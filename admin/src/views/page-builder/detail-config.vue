<script setup lang="ts">
/**
 * ============================================================================
 * 内容详情页配置（/page-builder/search-config）
 * ============================================================================
 *
 * 需求六：「内容列表/详情/搜索/空状态都要有模板」。
 *
 * ---------------------------------------------------------------------------
 * 🔴 为什么只有搜索页有这页，content-list 没有
 * ---------------------------------------------------------------------------
 * 实测：`content-list` 生产走 DSL（`dslMode` 分支渲染装修器内容），
 * 布局本来就是配置出来的 → 再加一层模板键 = **两个真相源**。
 * `search` 是硬编码原生页，没有 DSL 可依 → 只能靠配置下发版式。
 * 所以本页存在的唯一理由是「端侧没有 DSL 可依」。
 *
 * ---------------------------------------------------------------------------
 * 保存语义（与 mine/login 完全一致，不可混淆）
 * ---------------------------------------------------------------------------
 * 保存只写 site_builder_draft，**线上用户看到的仍是上一版**，
 * 需点「发布配置」。这一条在页头 help 里明写 —— 用户最常见的误解就是
 * 「保存了怎么没变」。
 */
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import PageHeader from '@/components/PageHeader.vue'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import { useMiniappConfig } from '@/components/miniapp-builder/composables/useMiniappConfig'
import {
  CONTENT_DETAIL_TEMPLATES,
  CONTENT_DETAIL_TEMPLATE_RESET_FIELDS,
  DEFAULT_CONTENT_DETAIL_CONFIG,
  buildContentDetailTemplateConfig,
  resolveContentDetailTemplateKey,
  resolveContentDetailTemplateName,
  inertSwitchesForDetail,
  type ContentDetailConfig,
} from '@/components/miniapp-builder/contentDetailTemplates'
import type { SaveState } from '@/components/SaveStateBar.vue'

defineOptions({ name: 'PageBuilderDetailConfig' })

const router = useRouter()
const {
  form, loading, saving, publishing,
  isDirty, hasPendingSiteDraft, saveError,
  loadConfig, handleSave, publishToMiniapp,
} = useMiniappConfig()

const saveState = computed<SaveState>(() => {
  if (saving.value) return 'saving'
  if (saveError.value) return 'error'
  if (isDirty.value) return 'dirty'
  if (hasPendingSiteDraft.value) return 'pending'
  return 'saved'
})

/** 当前配置（form 上是响应式的，计算里直接取即可保持联动） */
const cfg = computed<ContentDetailConfig>(() => form.contentDetailConfig)

const currentTemplate = computed(() => resolveContentDetailTemplateKey(cfg.value.template))
const currentTemplateName = computed(() => resolveContentDetailTemplateName(cfg.value))

/**
 * 当前模板下哪些开关无意义。
 *
 * 🔴 极简（simple）模板下三个区块**根本不渲染**，
 * 开关还显示成可调就是骗人 —— 用户取消勾选会发现界面毫无变化。
 * 这里把它们置灰并写清原因。
 */
const inertSwitches = computed(() => inertSwitchesForDetail(currentTemplate.value))

/** 模板库默认收起：三张卡片占首屏太多 */
const tplExpanded = ref(false)

/**
 * 区块显隐。
 *
 * 🔴 **刻意没有「评论」**：评论由「系统功能」的评论总开关控制
 *    （`getCommentEnabledSync()`）。本页再加一个就是两个真相源 ——
 *    关掉其中一个，另一个还开着，用户完全无法预测。
 */
const SWITCH_FIELDS = [
  { key: 'showAuthorCard', label: '作者卡' },
  { key: 'showTags', label: '标签区' },
  { key: 'showReadProgress', label: '阅读进度条' },
  { key: 'showRelatedReads', label: '相关阅读' },
  { key: 'showRelatedProducts', label: '商品推荐' },
  { key: 'showRecommend', label: '「你可能还想读」' },
] as const

function onSwitch(key: string, val: boolean) {
  // 无效开关直接忽略写入（面板已置灰，这里是第二道防线）
  if (inertSwitches.value[key]) return
  ;(cfg.value as unknown as Record<string, unknown>)[key] = val
}

/**
 * 套用模板。
 *
 * 🔴 必须让用户看清「哪些会被重置」再确认：
 *   区块显隐会被模板整体重置 —— 用户自己关掉某区块后套模板，
 *   那个开关会弹回 true，不说清楚会被当成"模板强行覆盖了我"。
 */
async function applyTemplate(key: string) {
  const tplName =
    CONTENT_DETAIL_TEMPLATES.find((t) => t.key === key)?.name || key
  const next = buildContentDetailTemplateConfig(key)
  const resetLines = CONTENT_DETAIL_TEMPLATE_RESET_FIELDS.map((f) => f.label)

  try {
    await ElMessageBox.confirm(
      `即将套用「${tplName}」。\n\n` +
        `以下 ${resetLines.length} 项会被重置：\n${resetLines.join('、')}\n\n` +
        `不会动：正文内容、会员墙、评论（由系统功能控制）`,
      `套用详情页模板「${tplName}」？`,
      { confirmButtonText: '确认套用', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }

  // 逐字段赋值而不是 Object.assign：next 只含模板定义字段，
  // 整对象覆盖会抹掉未来新增但模板不管的字段。
  for (const f of CONTENT_DETAIL_TEMPLATE_RESET_FIELDS) {
    ;(cfg.value as unknown as Record<string, unknown>)[f.key] =
      (next as unknown as Record<string, unknown>)[f.key]
  }

  ElMessage.success(`已套用「${tplName}」到表单，记得点「保存草稿」`)
}

/** 恢复跟随全局默认 */
function resetToDefault() {
  Object.assign(cfg.value as object, { ...DEFAULT_CONTENT_DETAIL_CONFIG })
  ElMessage.info('已恢复为默认（标准详情结构）')
}

async function onSave() {
  await handleSave()
}

async function onPublish() {
  if (isDirty.value) {
    try {
      await ElMessageBox.confirm(
        '当前有未保存的改动。发布前要先保存草稿，否则改动不会生效。是否现在保存并继续？',
        '先保存再发布？',
        { confirmButtonText: '保存并发布', cancelButtonText: '取消', type: 'warning' },
      )
    } catch {
      return
    }
    await handleSave()
  }
  await publishToMiniapp()
}

loadConfig()
</script>

<template>
  <div class="dc-page">
    <PageHeader
      title="内容详情页配置"
      description="内容详情页的区块显隐与版式。改动自动存入草稿，发布后线上才生效。"
      :status="saveState"
      help-title="这个页面能改什么、不能改什么"
      :on-retry="onSave"
    >
      <template #actions>
        <el-button @click="router.push('/mini/pages')">页面列表</el-button>
        <el-button :loading="saving" @click="onSave">保存草稿</el-button>
        <el-button type="primary" :loading="publishing" @click="onPublish">发布配置</el-button>
      </template>

      <template #help>
        <ul class="rule-list">
          <li><b>不能改结构</b>：详情页是内置原生页（不进装修器）。可改的是各区块的显隐与阅读版式。</li>
          <li><b>路径固定</b>：<code>/pkg-content/content-detail/content-detail</code>，由 app.json 注册。</li>
          <li>
            <b>评论不在这里开关</b>：评论由「系统功能」里的评论总开关控制 ——
            本页再加一个开关会出现两个真相源（关掉一个另一个还开着）。
          </li>
          <li><b>保存 ≠ 生效</b>：保存只写草稿，线上用户看到的仍是上一版，需点「发布配置」。</li>
          <li>
            <b>内容列表页不在这里</b>：它生产走装修器 DSL，版式由页面搭建决定；
            本页管的是详情页（原生页），两者不要混。
          </li>
        </ul>
      </template>
    </PageHeader>

    <div v-loading="loading" class="sc-layout">
      <div class="sc-form">
        <!-- 模板库 -->
        <div class="section-head">
          <div class="section-label">详情页模板</div>
          <span class="section-badge">当前：{{ currentTemplateName }}</span>
        </div>
        <p class="section-hint">
          {{ CONTENT_DETAIL_TEMPLATES.length }} 套方案，差异在<b>区块有无</b>（不是换色）。
          套用后可继续微调。
        </p>

        <button type="button" class="tpl-toggle" @click="tplExpanded = !tplExpanded">
          <span class="tpl-toggle__label">
            {{ tplExpanded ? '收起模板库' : `展开 ${CONTENT_DETAIL_TEMPLATES.length} 套模板` }}
          </span>
          <span class="tpl-toggle__hint">
            {{ tplExpanded ? '收起以腾出首屏空间' : '默认收起，不占首屏' }}
            <span class="tpl-toggle__arrow" :class="{ open: tplExpanded }">▾</span>
          </span>
        </button>

        <div v-if="tplExpanded" class="tpl-grid">
          <button
            v-for="tpl in CONTENT_DETAIL_TEMPLATES"
            :key="tpl.key"
            type="button"
            class="tpl-card"
            :class="{ selected: currentTemplate === tpl.key }"
            @click="applyTemplate(tpl.key)"
          >
            <!-- 结构示意：按该模板真实渲染的区块画，不是装饰图 -->
            <div class="tpl-thumb" :style="{ background: tpl.cover }">
              <div class="tpl-thumb__inner">
                <div class="mock-title" />
                <div v-if="tpl.showAuthorCard" class="mock-author"><i /><i /></div>
                <div class="mock-body"><i /><i /><i /><i /></div>
                <div v-if="tpl.showRelatedReads" class="mock-rel"><i /><i /></div>
                <div v-if="tpl.showRelatedProducts" class="mock-rel"><i /><i /></div>
              </div>
              <span v-if="currentTemplate === tpl.key" class="tpl-thumb__flag">使用中</span>
            </div>
            <div class="tpl-card__body">
              <div class="tpl-card__name">{{ tpl.name }}</div>
              <div class="tpl-card__desc">{{ tpl.desc }}</div>
              <div class="tpl-card__scene">{{ tpl.scene }}</div>
            </div>
          </button>
        </div>

        <!-- 区块显隐 -->
        <div class="section-head">
          <div class="section-label">区块显隐</div>
        </div>
        <p v-if="Object.keys(inertSwitches).length" class="sc-inert-note">
          <MiniIcon name="info" :size="14" />
          <span>「{{ currentTemplateName }}」模板下部分区块不渲染，对应开关已置灰。</span>
        </p>
        <div class="sc-switches">
          <label
            v-for="f in SWITCH_FIELDS"
            :key="f.key"
            class="sc-switch"
            :class="{ 'is-inert': inertSwitches[f.key] }"
          >
            <input
              type="checkbox"
              :checked="cfg[f.key]"
              :disabled="!!inertSwitches[f.key]"
              @change="onSwitch(f.key, ($event.target as HTMLInputElement).checked)"
            />
            <span class="sc-switch__label">{{ f.label }}</span>
            <span v-if="inertSwitches[f.key]" class="sc-switch__why">
              {{ inertSwitches[f.key] }}
            </span>
          </label>
        </div>

        <!-- 🔴 评论不在这里：明写归属，避免用户在这里找开关 -->
        <div class="sc-note-row">
          <MiniIcon name="info" :size="14" />
          <span>
            <b>评论不在本页开关</b>：评论由「系统功能」里的评论总开关统一控制。
            本页再加一个会出现两个真相源（关掉一个另一个还开着）。
          </span>
        </div>

        <div class="sc-actions">
          <el-button size="small" @click="resetToDefault">恢复默认</el-button>
        </div>
      </div>

      <!-- 结构示意：不是截图，是按当前配置实时画的区块图 -->
      <aside class="sc-aside">
        <div class="section-label">当前结构</div>
        <div class="sc-mock">
          <div v-if="cfg.showReadProgress" class="sc-mock__progress"><i /></div>
          <div class="sc-mock__title">文章标题占位</div>

          <div v-if="cfg.showAuthorCard" class="sc-mock__block">
            <div class="sc-mock__author"><i /><em /></div>
          </div>

          <div class="sc-mock__body"><i /><i /><i /><i /><i /></div>

          <div v-if="cfg.showTags" class="sc-mock__tags">
            <i v-for="n in 3" :key="n" />
          </div>

          <div v-if="cfg.showRelatedReads" class="sc-mock__block">
            <div class="sc-mock__h">相关阅读</div>
            <div class="sc-mock__rows"><i /><i /></div>
          </div>

          <div v-if="cfg.showRelatedProducts" class="sc-mock__block">
            <div class="sc-mock__h">这篇内容相关的好物</div>
            <div class="sc-mock__rows"><i /><i /></div>
          </div>

          <div class="sc-mock__bar">
            <span class="sc-mock__act">赞</span>
            <span class="sc-mock__act">收藏</span>
            <span class="sc-mock__act">评论</span>
            <em class="sc-mock__fixed">固定</em>
          </div>
        </div>

        <p class="sc-aside__note">
          <MiniIcon name="info" :size="13" />
          <span>
            底部操作栏与正文<b>不可隐藏</b>；评论按钮是否可点由「系统功能」决定。
            要看真实内容与主题色，请到
            <a @click.prevent="router.push('/mini/workbench?tab=preview')">工作台预览</a>。
          </span>
        </p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.sc-page { padding: 16px 20px 32px; }
.sc-layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 20px; align-items: start; }
@media (max-width: 1100px) {
  /* 🔴 minmax(0,1fr)：不给它 min-width:0，右侧 320px + 左侧内容
     会在窄屏把整行撑破（grid item 默认 min-width:auto） */
  .sc-layout { grid-template-columns: minmax(0, 1fr); }
}

.sc-form { display: flex; flex-direction: column; gap: 14px; min-width: 0; }

.section-head { display: flex; align-items: center; gap: 10px; }
.section-label { font-size: 14px; font-weight: 600; color: var(--saas-ink); }
.section-badge {
  padding: 2px 8px; font-size: 12px; color: var(--saas-ink-2);
  background: var(--saas-neutral-bg); border-radius: 4px;
}
.section-hint { margin: 0; font-size: 12px; line-height: 1.6; color: var(--saas-ink-2); }

.rule-list { margin: 0; padding-left: 18px; }
.rule-list li { margin: 4px 0; font-size: 12px; line-height: 1.6; }

/* 模板卡片 */
.tpl-toggle {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  width: 100%; padding: 10px 12px; cursor: pointer;
  background: var(--saas-surface); border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
}
.tpl-toggle:hover { border-color: var(--saas-border-strong); }
.tpl-toggle__label { font-size: 13px; font-weight: 600; color: var(--saas-ink); }
.tpl-toggle__hint { font-size: 12px; color: var(--saas-ink-3); }
.tpl-toggle__arrow { display: inline-block; transition: transform 0.15s; }
.tpl-toggle__arrow.open { transform: rotate(180deg); }

.tpl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 10px; }
.tpl-card {
  padding: 0; overflow: hidden; text-align: left; cursor: pointer;
  background: var(--saas-surface); border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-lg);
}
.tpl-card:hover { border-color: var(--saas-border-strong); }
.tpl-card.selected { border-color: var(--saas-accent); box-shadow: 0 0 0 1px var(--saas-accent) inset; }
.tpl-thumb { position: relative; height: 120px; padding: 10px; }
.tpl-thumb__inner { display: flex; flex-direction: column; gap: 5px; height: 100%; }
.tpl-thumb__flag {
  position: absolute; top: 6px; right: 6px; padding: 1px 6px;
  font-size: 11px; color: #fff; background: var(--saas-accent); border-radius: 4px;
}
.mock-bar { height: 12px; background: rgba(255,255,255,.75); border-radius: 6px; }
.mock-block, .mock-list { display: flex; flex-direction: column; gap: 4px; }
.mock-block i, .mock-list i { display: block; height: 7px; background: rgba(255,255,255,.6); border-radius: 4px; }
.mock-block i:nth-child(2), .mock-list i:nth-child(2) { width: 82%; }
.mock-block i:nth-child(3) { width: 64%; }
.tpl-card__body { padding: 10px; }
.tpl-card__name { font-size: 13px; font-weight: 600; color: var(--saas-ink); }
.tpl-card__desc { margin-top: 3px; font-size: 12px; line-height: 1.5; color: var(--saas-ink-2); }
.tpl-card__scene { margin-top: 4px; font-size: 11px; color: var(--saas-ink-3); }

/* 开关 */
.sc-inert-note {
  display: flex; align-items: center; gap: 6px; margin: 0;
  padding: 8px 10px; font-size: 12px; color: var(--saas-ink-2);
  background: var(--saas-neutral-bg); border-radius: var(--saas-r-sm);
}
.sc-switches { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; }
.sc-switch {
  display: flex; align-items: center; gap: 8px; padding: 8px 10px;
  background: var(--saas-surface); border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
}
.sc-switch.is-inert { opacity: 0.6; background: var(--saas-neutral-bg); }
.sc-switch.is-inert input { cursor: not-allowed; }
.sc-switch__label { font-size: 13px; color: var(--saas-ink); }
.sc-switch__why { font-size: 11px; line-height: 1.4; color: var(--saas-warn); }

/* 文案 */
.sc-fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; }
.sc-field { display: flex; flex-direction: column; gap: 4px; position: relative; }
.sc-field__label { font-size: 12px; color: var(--saas-ink-2); }
.sc-input {
  height: 32px; padding: 0 10px; font-size: 13px; color: var(--saas-ink);
  background: var(--saas-surface); border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
}
.sc-input:focus { border-color: var(--saas-accent); outline: none; }
.sc-field__count { position: absolute; right: 8px; bottom: 8px; font-size: 11px; color: var(--saas-ink-3); }

.sc-actions { display: flex; gap: 8px; }

/* 结构示意 */
.sc-aside { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.sc-mock {
  display: flex; flex-direction: column; gap: 8px; padding: 12px;
  background: var(--saas-sunken); border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-lg);
}
.sc-mock__bar { display: flex; align-items: center; gap: 8px; }
.sc-mock__back { font-size: 16px; color: var(--saas-ink-2); }
.sc-mock__input {
  flex: 1; min-width: 0; height: 26px; padding: 0 10px;
  font-size: 12px; line-height: 26px; color: var(--saas-ink-3);
  background: var(--saas-surface); border: 1px solid var(--saas-border); border-radius: 13px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.sc-mock__go { font-size: 12px; color: var(--saas-accent); }
.sc-mock__block {
  padding: 9px; background: var(--saas-surface);
  border: 1px solid var(--saas-border); border-radius: var(--saas-r-sm);
}
.sc-mock__h {
  display: flex; align-items: center; margin-bottom: 7px;
  font-size: 12px; font-weight: 600; color: var(--saas-ink);
}
.sc-mock__h em { margin-left: auto; font-style: normal; font-size: 11px; font-weight: 400; color: var(--saas-ink-3); }
.sc-mock__chips { display: flex; gap: 5px; }
.sc-mock__chips i { width: 44px; height: 18px; background: var(--saas-neutral-bg); border-radius: 9px; }
.sc-mock__chips i.fire { background: var(--saas-accent-subtle); }
.sc-mock__rows { display: flex; flex-direction: column; gap: 5px; }
.sc-mock__rows i { display: block; height: 11px; background: var(--saas-sunken); border-radius: 4px; }
.sc-mock__rows i:nth-child(2) { width: 78%; }
.sc-mock__block--result { border-style: dashed; }
.sc-mock__empty {
  margin-top: 8px; padding-top: 8px; font-size: 11px; line-height: 1.5;
  color: var(--saas-ink-3); border-top: 1px dashed var(--saas-border);
}
.sc-mock__empty em { display: block; margin-top: 2px; font-style: normal; }
.sc-aside__note {
  display: flex; gap: 6px; margin: 0;
  font-size: 11px; line-height: 1.5; color: var(--saas-ink-3);
}
.sc-aside__note a { color: var(--saas-accent); cursor: pointer; }
/* ── 详情页模板特有（2026-10-07）───────────────────────────────── */
.sc-mock__title {
  height: 13px; margin-bottom: 8px;
  background: var(--saas-ink-3); border-radius: 4px; opacity: .5;
}
.sc-mock__progress { height: 3px; background: var(--saas-neutral-bg); border-radius: 2px; overflow: hidden; }
.sc-mock__progress i { display: block; width: 38%; height: 100%; background: var(--saas-accent); }
.sc-mock__author { display: flex; align-items: center; gap: 8px; }
.sc-mock__author i { width: 26px; height: 26px; background: var(--saas-neutral-bg); border-radius: 50%; flex-shrink: 0; }
.sc-mock__author em { flex: 1; height: 9px; background: var(--saas-sunken); border-radius: 4px; }
.sc-mock__body { display: flex; flex-direction: column; gap: 7px; padding: 4px 0; }
.sc-mock__body i { display: block; height: 9px; background: var(--saas-sunken); border-radius: 4px; }
.sc-mock__body i:nth-child(2) { width: 92%; }
.sc-mock__body i:nth-child(4) { width: 84%; }
.sc-mock__tags { display: flex; gap: 5px; }
.sc-mock__tags i { width: 52px; height: 16px; background: var(--saas-accent-subtle); border-radius: 8px; }
.sc-mock__bar {
  display: flex; align-items: center; gap: 10px; padding: 8px 10px;
  background: var(--saas-surface); border: 1px solid var(--saas-border); border-radius: var(--saas-r-sm);
}
.sc-mock__act { font-size: 12px; color: var(--saas-ink-2); }
.sc-mock__fixed {
  margin-left: auto; padding: 1px 6px;
  font-size: 11px; font-style: normal; color: var(--saas-ink-3);
  background: var(--saas-neutral-bg); border-radius: 4px;
}
/* 评论归属说明条 */
.sc-note-row {
  display: flex; gap: 6px; padding: 9px 11px;
  font-size: 12px; line-height: 1.6; color: var(--saas-ink-2);
  background: var(--saas-neutral-bg); border-radius: var(--saas-r-sm);
}
/* 模板缩略图里的结构示意 */
.mock-title { height: 9px; width: 70%; background: rgba(255,255,255,.85); border-radius: 4px; }
.mock-author { display: flex; gap: 4px; }
.mock-author i { height: 10px; width: 34px; background: rgba(255,255,255,.6); border-radius: 5px; }
.mock-author i:nth-child(2) { width: 22px; }
.mock-body { display: flex; flex-direction: column; gap: 3px; }
.mock-body i { height: 5px; background: rgba(255,255,255,.5); border-radius: 3px; }
.mock-body i:nth-child(2), .mock-body i:nth-child(4) { width: 78%; }
.mock-rel { display: flex; flex-direction: column; gap: 3px; }
.mock-rel i { height: 6px; background: rgba(255,255,255,.45); border-radius: 3px; }
.mock-rel i:nth-child(2) { width: 70%; }
</style>
