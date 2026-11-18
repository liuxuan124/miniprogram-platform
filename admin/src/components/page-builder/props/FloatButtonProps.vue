<template>
  <div class="fb-props">
    <!-- ① 用途：最高频，放最前 -->
    <div class="fb-sec">
      <div class="fb-sec__title">用途</div>
      <p class="fb-sec__hint">选一个用途会带出合适的图标、文案与动作，之后仍可逐项修改；已上传的图片与已选的目标页不会被清掉。</p>
      <div class="fb-purposes">
        <button
          v-for="p in FLOAT_BUTTON_PURPOSES"
          :key="p.key"
          type="button"
          class="fb-purpose"
          :class="{ 'is-active': purposeKey === p.key }"
          @click="onPurpose(p.key)"
        >
          <span class="fb-purpose__name">{{ p.label }}</span>
          <span class="fb-purpose__desc">{{ p.desc }}</span>
        </button>
      </div>
    </div>

    <!-- ② 展示与命名（三者含义不同，必须分开说） -->
    <div class="fb-sec">
      <div class="fb-sec__title">展示与命名</div>
      <el-form label-width="92px" size="small">
        <el-form-item label="组件名称">
          <el-input :model-value="d.name" placeholder="悬浮按钮" @input="patch({ name: $event })" />
          <div class="fb-hint">只用于编辑器里的组件标识，不展示给用户。</div>
        </el-form-item>
        <el-form-item label="展示文案">
          <el-input
            :model-value="d.label"
            placeholder="留空则只显示图标"
            @input="patch({ label: $event })"
          />
          <div class="fb-hint">
            显示在按钮上的文字。仅「图标＋文字胶囊」形态可见；圆形形态会忽略它。
          </div>
        </el-form-item>
        <el-form-item label="无障碍名称">
          <el-input
            :model-value="d.aria_label"
            placeholder="如：在线客服"
            @input="patch({ aria_label: $event })"
          />
          <div class="fb-hint">读屏软件念出的名称，不影响视觉。</div>
        </el-form-item>
      </el-form>
    </div>

    <!-- ③ 图标 -->
    <div class="fb-sec">
      <div class="fb-sec__title">图标</div>
      <div class="fb-origin">
        <button
          v-for="s in ICON_SOURCES"
          :key="s.value"
          type="button"
          class="fb-origin__btn"
          :class="{ 'is-active': d.icon_source === s.value }"
          @click="patch({ icon_source: s.value })"
        >
          {{ s.label }}
        </button>
      </div>

      <!-- 当前图标预览（与画布同一个解析函数，避免"面板显示 A、画布显示 B"） -->
      <div class="fb-iconnow">
        <span class="fb-iconnow__box">
          <img v-if="icon.src" :src="icon.src" alt="" @error="imageBroken = true" @load="imageBroken = false" />
          <span v-else class="fb-iconnow__emoji">{{ icon.emoji || '—' }}</span>
        </span>
        <span class="fb-iconnow__text">
          <template v-if="d.icon_source === 'image'">
            <template v-if="!icon.src">尚未选择图片</template>
            <template v-else-if="imageBroken">图片加载失败，请检查地址或重新上传</template>
            <template v-else>自定义图片已生效</template>
          </template>
          <template v-else>内置图标：{{ builtinLabel || '未选择' }}</template>
        </span>
      </div>

      <!-- 内置图标库（项目统一图标库，可搜索） -->
      <template v-if="d.icon_source === 'builtin'">
        <el-input
          v-model="iconKeyword"
          size="small"
          clearable
          placeholder="搜索图标（内容 / 客服 / 会员…）"
        />
        <div class="fb-icons">
          <button
            v-for="ic in filteredIcons"
            :key="ic.id"
            type="button"
            class="fb-icon"
            :class="{ 'is-active': d.icon_key === ic.id }"
            :title="ic.label"
            @click="patch({ icon_key: ic.id })"
          >
            <img :src="navIconDisplaySrc(ic.src)" :alt="ic.label" />
          </button>
        </div>
        <div v-if="!filteredIcons.length" class="fb-hint">没有匹配的图标，换个关键词试试。</div>
      </template>

      <!-- 自定义图片 -->
      <template v-else>
        <div class="fb-img">
          <div v-if="d.icon_image" class="fb-img__thumb">
            <img :src="normalizeUploadUrl(d.icon_image)" alt="" @error="imageBroken = true" />
            <el-button text type="danger" size="small" @click="patch({ icon_image: '' })">移除</el-button>
          </div>
          <div class="fb-img__ops">
            <label class="fb-img__upload">
              {{ uploading ? '上传中…' : (d.icon_image ? '替换图片' : '本地上传') }}
              <input type="file" accept="image/*" hidden :disabled="uploading" @change="onUpload" />
            </label>
            <AssetPickerButton @select="(url: string) => patch({ icon_image: normalizeUploadUrl(url) })" />
          </div>
          <el-input
            :model-value="d.icon_image"
            size="small"
            placeholder="图片地址"
            @input="patch({ icon_image: $event })"
          />
        </div>
      </template>
    </div>

    <!-- ④ 点击动作：选什么动作只显示什么字段 -->
    <div class="fb-sec">
      <div class="fb-sec__title">点击动作</div>
      <el-form label-width="92px" size="small">
        <el-form-item label="动作">
          <el-select :model-value="d.action_type" style="width: 100%" @change="onAction">
            <el-option v-for="a in FLOAT_BUTTON_ACTIONS" :key="a.value" :label="a.label" :value="a.value">
              <span>{{ a.label }}</span>
              <span class="fb-opt-desc">{{ a.desc }}</span>
            </el-option>
          </el-select>
        </el-form-item>

        <!-- 只有 link 才显示目标资源 -->
        <el-form-item v-if="actionDef.fields.includes('link_url')" label="目标页面">
          <el-select
            :model-value="d.link_url"
            style="width: 100%"
            filterable
            remote
            clearable
            :remote-method="searchPages"
            :loading="pageLoading"
            placeholder="搜索页面名称"
            @change="onPickLink"
            @visible-change="(v: boolean) => v && searchPages('')"
          >
            <el-option v-for="o in pageOptions" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
          <div class="fb-hint">
            <template v-if="!d.link_url">还没选目标页面，点击后不会有反应。</template>
            <template v-else-if="!pageNames.includes(d.link_url)">当前路径不在可选页面列表里（可能是外链或已下线页面）。</template>
            <template v-else>已选：{{ d.link_name || d.link_url }}</template>
          </div>
        </el-form-item>

        <!-- 只有 phone 才显示号码 -->
        <el-form-item v-if="actionDef.fields.includes('phone')" label="电话号码">
          <el-input :model-value="d.phone" placeholder="如 400-000-0000" @input="patch({ phone: $event })" />
        </el-form-item>

        <!-- 手填路径：低频，收进高级设置 -->
        <el-collapse v-if="actionDef.fields.includes('link_url')" class="fb-adv">
          <el-collapse-item name="adv" title="高级设置（手填路径 / 补充信息）">
            <el-form-item label="页面路径">
              <el-input :model-value="d.link_url" placeholder="/pages/xxx/xxx" @input="patch({ link_url: $event })" />
            </el-form-item>
            <el-form-item label="补充信息">
              <el-input :model-value="d.link_name" placeholder="用于摘要显示，可留空" @input="patch({ link_name: $event })" />
            </el-form-item>
          </el-collapse-item>
        </el-collapse>
      </el-form>

      <!-- 就地提示 -->
      <div v-if="problems.length" class="fb-problems">
        <div v-for="(p, i) in problems" :key="i" class="fb-problems__row">⚠️ {{ p }}</div>
      </div>

      <!-- 结果摘要 -->
      <div class="fb-summary" :class="{ 'fb-summary--bad': problems.length }">
        点击后：<b>{{ summary }}</b>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 悬浮按钮 · 内容面板
 * ============================================================================
 * 只放「是什么 / 点了做什么」：用途、展示与命名、图标、点击动作与目标资源。
 * 「长什么样 / 怎么动」在样式页签的 FloatButtonStyleProps（stylePanelMap）。
 *
 * 🔴 三条硬约束
 *  1. **图标解析走 `resolveFloatIcon()`** —— 面板、画布、端上同一份口径。
 *     重构前面板只看 `icon`、渲染器只看 `icon_emoji`，于是出现
 *     「面板选中客服、画布显示写作图标」。
 *  2. **打开面板不改写任何原值**：归一化只用于「读」，写回一律走局部 patch。
 *  3. **用途切换保留用户资产**：`icon_image`（已上传的图）与 `link_url`（已选目标）不会被清掉。
 */
import { computed, ref } from 'vue'
import { normalizeUploadUrl } from '@/api/system'
import { useImageUpload } from '../composables/useImageUpload'
import AssetPickerButton from '@/components/AssetPickerButton.vue'
import { navIconDisplaySrc, NAV_FLAT_ICONS } from '../navIconSet'
import { loadAllPages, isBuiltinShellPath } from '@/composables/usePageCatalog'
import { partitionNavTargets } from '@/utils/navTargets'
import type { PageRecord } from '@/types/page'
import {
  FLOAT_BUTTON_ACTIONS,
  FLOAT_BUTTON_PURPOSES,
  FLOAT_BUILTIN_ICONS,
  applyFloatPurpose,
  describeFloatAction,
  normalizeFloatButtonProps,
  resolveFloatIcon,
  resolveFloatPurpose,
  validateFloatAction,
} from '../floatButton/floatButtonSchema'

const props = defineProps<{ props: Record<string, any> }>()
const emit = defineEmits<{ update: [value: Record<string, any>] }>()

const { uploadImage, uploading } = useImageUpload()

/** 读：走归一化（兼容旧字段），**不写回** */
const d = computed(() => normalizeFloatButtonProps(props.props))
const purposeKey = computed(() => resolveFloatPurpose(d.value))
const icon = computed(() => resolveFloatIcon(d.value))
const actionDef = computed(
  () => FLOAT_BUTTON_ACTIONS.find((a) => a.value === d.value.action_type) || FLOAT_BUTTON_ACTIONS[0],
)
const summary = computed(() => describeFloatAction(d.value))
const problems = computed(() => validateFloatAction(d.value))

const ICON_SOURCES = [
  { value: 'builtin' as const, label: '内置图标' },
  { value: 'image' as const, label: '自定义图片' },
]

const iconKeyword = ref('')
const imageBroken = ref(false)
const builtinLabel = computed(
  () => FLOAT_BUILTIN_ICONS.find((i) => i.id === d.value.icon_key)?.label || '',
)
const filteredIcons = computed(() => {
  const kw = iconKeyword.value.trim().toLowerCase()
  if (!kw) return FLOAT_BUILTIN_ICONS
  return FLOAT_BUILTIN_ICONS.filter(
    (i) => i.label.toLowerCase().includes(kw) || i.id.toLowerCase().includes(kw),
  )
})

function patch(p: Record<string, unknown>) {
  emit('update', p)
}

function onPurpose(key: string) {
  patch(applyFloatPurpose(props.props || {}, key))
}

function onAction(type: string) {
  const next: Record<string, unknown> = { action_type: type }
  // 切到不需要某字段的动作时，把该字段清空 —— 否则会留下「已禁用却仍保存在配置里」的幽灵值
  if (type !== 'phone') next.phone = ''
  if (type !== 'link') {
    next.link_url = ''
    next.link_name = ''
  }
  patch(next)
}

/* ── 页面选择器（复用项目已有目录接口 + 已有的目标过滤规则） ── */
const pageLoading = ref(false)
const pages = ref<PageRecord[]>([])
const pageOptions = computed(() => {
  const { candidates } = partitionNavTargets(pages.value, isBuiltinShellPath)
  return candidates.map((c) => ({ value: String((c.page as PageRecord).path || ''), label: String((c.page as PageRecord).name || '') }))
})
const pageNames = computed(() => pageOptions.value.map((o) => o.value))

let searchToken = 0
async function searchPages(keyword: string) {
  const token = ++searchToken
  pageLoading.value = true
  try {
    const catalog = await loadAllPages(keyword || undefined)
    if (token !== searchToken) return
    pages.value = (catalog.pages || []) as PageRecord[]
  } catch {
    if (token === searchToken) pages.value = []
  } finally {
    if (token === searchToken) pageLoading.value = false
  }
}

function onPickLink(value: string) {
  const hit = pageOptions.value.find((o) => o.value === value)
  patch({ link_url: value || '', link_name: hit ? hit.label : '' })
}

async function onUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  await uploadImage(file, {
    maxSizeMB: 2,
    onSuccess: (url: string) => patch({ icon_image: normalizeUploadUrl(url), icon_source: 'image' }),
  })
}
</script>

<style scoped>
.fb-props {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.fb-sec {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.fb-sec__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
}
.fb-sec__hint {
  margin: 0 0 2px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--saas-ink-3);
}
.fb-hint {
  width: 100%;
  margin-top: 4px;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--saas-ink-3);
}

/* 用途预设 */
.fb-purposes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.fb-purpose {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  text-align: left;
  cursor: pointer;
  appearance: none;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  background: var(--saas-surface);
  transition: border-color var(--saas-t-fast) var(--saas-ease), box-shadow var(--saas-t-fast) var(--saas-ease);
}
.fb-purpose:hover {
  border-color: var(--saas-border-strong);
}
.fb-purpose.is-active {
  border-color: #e65308;
  box-shadow: 0 0 0 1px #e65308;
}
.fb-purpose__name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--saas-ink);
}
.fb-purpose__desc {
  font-size: 11px;
  line-height: 1.5;
  color: var(--saas-ink-3);
}

/* 图标来源切换 */
.fb-origin {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-sunken, #f8fafc);
  width: fit-content;
}
.fb-origin__btn {
  padding: 4px 12px;
  font-size: 12px;
  cursor: pointer;
  appearance: none;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--saas-ink-2);
}
.fb-origin__btn.is-active {
  background: var(--saas-surface);
  color: var(--saas-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.fb-iconnow {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-sunken, #f8fafc);
}
.fb-iconnow__box {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 8px;
  background: #fff;
  border: 1px solid var(--saas-border);
  overflow: hidden;
}
.fb-iconnow__box img {
  width: 22px;
  height: 22px;
  object-fit: contain;
}
.fb-iconnow__emoji {
  font-size: 18px;
}
.fb-iconnow__text {
  font-size: 12px;
  color: var(--saas-ink-2);
  line-height: 1.5;
}

.fb-icons {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
  max-height: 190px;
  overflow-y: auto;
  padding: 2px;
}
.fb-icon {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  cursor: pointer;
  appearance: none;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-surface);
  transition: border-color var(--saas-t-fast) var(--saas-ease);
}
.fb-icon img {
  width: 22px;
  height: 22px;
  object-fit: contain;
}
.fb-icon:hover {
  border-color: var(--saas-border-strong);
}
.fb-icon.is-active {
  border-color: #e65308;
  box-shadow: 0 0 0 1px #e65308;
}

/* 自定义图片 */
.fb-img {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.fb-img__thumb {
  display: flex;
  align-items: center;
  gap: 8px;
}
.fb-img__thumb img {
  width: 40px;
  height: 40px;
  object-fit: contain;
  border: 1px solid var(--saas-border);
  border-radius: 8px;
  background: #fff;
}
.fb-img__ops {
  display: flex;
  align-items: center;
  gap: 8px;
}
.fb-img__upload {
  display: inline-flex;
  padding: 4px 10px;
  font-size: 12px;
  color: var(--color-primary);
  border: 1px dashed #93c5fd;
  border-radius: 4px;
  cursor: pointer;
}

.fb-opt-desc {
  float: right;
  margin-left: 12px;
  font-size: 11px;
  color: var(--saas-ink-3);
}

.fb-adv {
  margin-top: 4px;
  border-top: 1px dashed var(--saas-border);
}
.fb-adv :deep(.el-collapse-item__header) {
  font-size: 12px;
  color: var(--saas-ink-2);
  height: 36px;
  line-height: 36px;
}
.fb-adv :deep(.el-collapse-item__wrap) {
  border-bottom: 0;
}

.fb-problems {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--saas-warn-line);
  border-radius: var(--saas-r-sm);
  background: var(--saas-warn-bg);
}
.fb-problems__row {
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-warn);
}

.fb-summary {
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-2);
  border: 1px solid var(--saas-success-line);
  border-radius: var(--saas-r-sm);
  background: var(--saas-success-bg);
}
.fb-summary--bad {
  border-color: var(--saas-warn-line);
  background: var(--saas-warn-bg);
  color: var(--saas-warn);
}
</style>
