<!--
  模板版本历史（升版 + 选两版比差异）

  🔴「新增版本」必须强制填变更说明：
  后端会校验 `changeSummary` 非空，前端再挡一层 ——
  因为空说明一旦入库，事后没人能想起来这次改了什么，
  「升级前能看清改了什么」这个目的就废了。
-->
<template>
  <el-drawer
    :model-value="modelValue"
    :title="`版本历史${templateName ? ' · ' + templateName : ''}`"
    size="560px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="vh">
      <!-- 操作区 -->
      <div class="vh__act">
        <button
          type="button"
          class="btn sm soft"
          :disabled="!canCompare"
          :title="canCompare ? '' : '勾选两个版本才能比对差异'"
          @click="emitCompare"
        >
          <MiniIcon name="merge" :size="14" />
          比对选中的两版
        </button>
        <span class="vh__act-hint">
          {{ selected.length === 2 ? `已选 v${selected.join(' 与 v')}` : '勾选两个版本' }}
        </span>
        <span style="flex: 1" />
        <button type="button" class="btn sm primary" @click="openCreate">
          <MiniIcon name="plus" :size="14" />记录新版本
        </button>
      </div>

      <div v-if="loading" class="vh-loading"><span class="vh-spin" />正在读取版本…</div>
      <div v-else-if="errorMsg" class="vh-error">
        <MiniIcon name="warn" :size="16" />
        <span>{{ errorMsg }}</span>
        <button type="button" class="btn sm" @click="load">重试</button>
      </div>
      <div v-else-if="!versions.length" class="vh-empty">
        <MiniIcon name="info" :size="18" />
        <p>这个模板还没有版本记录。改动模板后点「记录新版本」留痕。</p>
      </div>

      <ul v-else class="vh-list">
        <li
          v-for="v in versions"
          :key="v.id"
          class="vh-item"
          :class="{ 'is-selected': selected.includes(v.version) }"
        >
          <label class="vh-item__check">
            <input
              type="checkbox"
              :checked="selected.includes(v.version)"
              @change="toggle(v.version)"
            />
          </label>
          <div class="vh-item__body">
            <div class="vh-item__top">
              <span class="vh-item__ver">v{{ v.version }}</span>
              <span class="vh-kind" :class="`is-${v.changeKind}`">{{ KIND_LABEL[v.changeKind] || v.changeKind }}</span>
              <span v-if="v.status === 1" class="vh-badge">当前</span>
            </div>
            <div class="vh-item__sum">{{ v.changeSummary }}</div>
            <div class="vh-item__meta">
              <span v-if="v.publishedAt">{{ fmtTime(v.publishedAt) }}</span>
              <span v-if="v.changeCount != null">{{ v.changeCount }} 项改动</span>
              <span v-if="v.dslSize != null">{{ kb(v.dslSize) }}</span>
            </div>
          </div>
        </li>
      </ul>

      <!-- 新增版本表单 -->
      <div v-if="creating" class="vh-create">
        <div class="vh-create__head">
          <b>记录新版本</b>
          <span>快照取当前模板内容，不改动页面</span>
        </div>
        <label class="vh-field">
          <span class="vh-field__label">
            这次改了什么 <b class="is-req">必填</b>
          </span>
          <textarea
            v-model="summary"
            class="vh-textarea"
            rows="3"
            maxlength="120"
            placeholder="例：首页加了会员卡位；修复轮播图在 iOS 上的抖动"
          />
          <span class="vh-field__count">{{ summary.length }}/120</span>
        </label>
        <label class="vh-field">
          <span class="vh-field__label">改动幅度</span>
          <el-radio-group v-model="kind" size="small">
            <el-radio-button value="patch">小改</el-radio-button>
            <el-radio-button value="minor">功能</el-radio-button>
            <el-radio-button value="major">大改</el-radio-button>
          </el-radio-group>
        </label>
        <label class="vh-check">
          <input v-model="markStale" type="checkbox" />
          <span>把引用此模板的页面标记为「待确认」（推荐）</span>
        </label>
        <div class="vh-create__act">
          <button type="button" class="btn sm" @click="creating = false">取消</button>
          <button
            type="button"
            class="btn sm primary"
            :disabled="!summary.trim() || saving"
            @click="submitCreate"
          >
            {{ saving ? '提交中…' : '确认记录' }}
          </button>
        </div>
      </div>
    </div>
  </el-drawer>
</template>

<script setup lang="ts">
/**
 * 模板版本历史抽屉。
 *
 * 勾选两版 → 抛给父级打开差异抽屉（这里不做差异渲染，
 * 差异组件比较重，混在一个抽屉里会让两个职责都做不好）。
 */
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import {
  createTemplateVersion,
  listTemplateVersions,
  type TemplateVersion,
} from '@/api/templateVersion'

const props = defineProps<{
  modelValue: boolean
  templateId: number | null
  templateName?: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void
  (e: 'compare', payload: { from: number; to: number }): void
  (e: 'changed'): void
}>()

const KIND_LABEL: Record<string, string> = {
  major: '大改',
  minor: '功能',
  patch: '小改',
}

const loading = ref(false)
const errorMsg = ref('')
const versions = ref<TemplateVersion[]>([])
/** 🔴 勾选顺序即 from→to；只保留 2 个，第 3 个勾选时挤掉最早的那个 */
const selected = ref<number[]>([])

const creating = ref(false)
const saving = ref(false)
const summary = ref('')
const kind = ref<'major' | 'minor' | 'patch'>('minor')
const markStale = ref(true)

const canCompare = computed(() => selected.value.length === 2)

function toggle(version: number) {
  const i = selected.value.indexOf(version)
  if (i >= 0) selected.value.splice(i, 1)
  else selected.value.push(version)
  // 三个以上时丢最早选的：否则用户不知道哪两个才是"要比的"
  if (selected.value.length > 2) selected.value.shift()
}

function emitCompare() {
  if (!canCompare.value) return
  const [a, b] = selected.value
  // 🔴 版本号小的在前（差异方向不能反，否则用户看反了改动）
  emit('compare', { from: Math.min(a, b), to: Math.max(a, b) })
}

function openCreate() {
  summary.value = ''
  kind.value = 'minor'
  markStale.value = true
  creating.value = true
}

async function submitCreate() {
  if (!props.templateId || !summary.value.trim()) return
  saving.value = true
  try {
    const res = await createTemplateVersion(props.templateId, {
      dslContent: '',
      changeSummary: summary.value.trim(),
      changeKind: kind.value,
      markStale: markStale.value,
    })
    ElMessage.success(`已记录 v${res?.data?.version ?? ''}`)
    creating.value = false
    emit('changed')
    await load()
  } catch (e) {
    ElMessage.error(e instanceof Error ? e.message : '记录失败')
  } finally {
    saving.value = false
  }
}

function fmtTime(s: string): string {
  // 🔴 iOS 不认 '2026-10-07 10:00:00' 这种带横杠的格式
  const d = new Date(String(s).replace(/-/g, '/'))
  if (Number.isNaN(d.getTime())) return String(s)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function kb(n: number): string {
  return n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`
}

async function load() {
  if (props.templateId == null) {
    versions.value = []
    return
  }
  loading.value = true
  errorMsg.value = ''
  try {
    versions.value = await listTemplateVersions(props.templateId)
  } catch (e) {
    errorMsg.value = e instanceof Error ? e.message : '读取失败'
    versions.value = []
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.modelValue, props.templateId],
  ([open]) => {
    if (open) {
      // 🔴 重置勾选：上一次勾的两版留在这里会让人"顺手"比错
      selected.value = []
      creating.value = false
      void load()
    }
  },
)
</script>

<style scoped>
.vh {
  padding: 0 4px;
}

.vh__act {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--saas-border);
}
.vh__act-hint {
  font-size: 12px;
  color: var(--saas-ink-3);
}

.vh-loading,
.vh-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  padding: 44px 14px;
  font-size: 13px;
  color: var(--saas-ink-3);
}
.vh-spin {
  width: 14px;
  height: 14px;
  border: 2px solid var(--saas-border);
  border-top-color: var(--saas-accent);
  border-radius: 50%;
  animation: vh-s 0.7s linear infinite;
}
@keyframes vh-s {
  to {
    transform: rotate(360deg);
  }
}

.vh-error {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 13px 15px;
  font-size: 13px;
  color: var(--saas-danger);
  background: var(--saas-danger-bg);
  border-radius: var(--saas-r-sm);
}

.vh-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.vh-item {
  display: flex;
  gap: 9px;
  padding: 11px 12px;
  margin-bottom: 8px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-surface);
}
.vh-item.is-selected {
  border-color: var(--saas-accent);
  background: var(--saas-accent-subtle);
}
.vh-item__check {
  flex-shrink: 0;
  padding-top: 2px;
}
.vh-item__body {
  flex: 1;
  min-width: 0;
}
.vh-item__top {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 5px;
}
.vh-item__ver {
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
}
.vh-kind {
  padding: 1px 7px;
  font-size: 11px;
  border-radius: 9px;
  background: var(--saas-neutral-bg);
  color: var(--saas-ink-2);
}
.vh-kind.is-major {
  color: var(--saas-danger);
  background: var(--saas-danger-bg);
}
.vh-kind.is-minor {
  color: var(--saas-accent);
  background: var(--saas-accent-subtle);
}
.vh-badge {
  padding: 1px 7px;
  font-size: 11px;
  color: var(--saas-success);
  background: var(--saas-success-bg);
  border-radius: 9px;
}
.vh-item__sum {
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-ink-2);
}
.vh-item__meta {
  display: flex;
  gap: 11px;
  margin-top: 5px;
  font-size: 11px;
  color: var(--saas-ink-3);
}

.vh-create {
  padding: 13px;
  margin-top: 14px;
  border: 1px solid var(--saas-accent);
  border-radius: var(--saas-r-sm);
  background: var(--saas-accent-subtle);
}
.vh-create__head {
  margin-bottom: 11px;
  font-size: 13px;
  color: var(--saas-ink);
}
.vh-create__head span {
  display: block;
  margin-top: 3px;
  font-size: 12px;
  color: var(--saas-ink-3);
}
.vh-field {
  display: block;
  margin-bottom: 12px;
}
.vh-field__label {
  display: block;
  margin-bottom: 5px;
  font-size: 12px;
  color: var(--saas-ink-2);
}
.vh-field__label .is-req {
  color: var(--saas-danger);
}
.vh-textarea {
  width: 100%;
  padding: 8px 10px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--saas-ink);
  background: var(--saas-surface);
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  resize: vertical;
}
.vh-field__count {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: var(--saas-ink-3);
  text-align: right;
}
.vh-check {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
  font-size: 12px;
  color: var(--saas-ink-2);
}
.vh-create__act {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>