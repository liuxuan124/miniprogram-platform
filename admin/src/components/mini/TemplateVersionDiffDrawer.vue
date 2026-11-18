<!--
  模板版本差异弹窗（需求十「升级前能看清改了什么」）

  🔴 三个设计约束，都是为了避免"看起来能升，实际丢了东西"：

  1. **truncated 必须显式提示。**
     后端差异上限 300 条，超出会截断并置 `truncated=true`。
     只渲染前 300 条而不提示，用户会以为"就这些改动"→ 误判影响范围。

  2. **只读。不提供任何"改一下再合并"的入口。**
     逐字合并 JSON 是伪需求：用户无法判断合并结果对不对。
     升级决策只有"保留我的改动"或"用模板覆盖"两种，见升级面板。

  3. **默认值展示要能看出「之前是什么 / 现在是什么」。**
     只显示 `after` 的话，用户无法判断这个改动是否值得接受。
-->
<template>
  <el-drawer
    :model-value="modelValue"
    :title="title"
    size="880px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="loading" class="tvd-loading">
      <span class="tvd-spinner" />
      正在比对两个版本…
    </div>

    <div v-else-if="errorMsg" class="tvd-error">
      <MiniIcon name="warn" :size="16" />
      <span>{{ errorMsg }}</span>
      <button type="button" class="btn sm" @click="load">重试</button>
    </div>

    <template v-else-if="diff">
      <!-- 无差异 -->
      <div v-if="!diff.hasChanges" class="tvd-empty">
        <MiniIcon name="check" :size="20" />
        <p>两个版本内容完全一致，没有任何改动。</p>
      </div>

      <template v-else>
        <!-- 🔴 截断提示：必须在最顶部，不能藏在底部 -->
        <div v-if="diff.truncated" class="tvd-truncated">
          <MiniIcon name="warn" :size="16" />
          <span>
            改动共 <b>{{ diff.totalCount }}</b> 条，已截断显示前
            <b>{{ shownCount }}</b> 条。
            <b>这不是全部改动</b>——升级前请到编辑器逐项确认。
          </span>
        </div>

        <div class="tvd-summary">
          <span class="tvd-chip tvd-chip--added">新增 {{ diff.added.length }}</span>
          <span class="tvd-chip tvd-chip--removed">删除 {{ diff.removed.length }}</span>
          <span class="tvd-chip tvd-chip--modified">修改 {{ diff.modified.length }}</span>
          <span class="tvd-summary__spacer" />
          <input
            v-model="keyword"
            class="tvd-search"
            type="search"
            placeholder="按字段路径筛选，如 components"
            aria-label="按字段路径筛选差异"
          />
        </div>

        <div v-if="!allItems.length" class="tvd-empty">
          <p>没有匹配「{{ keyword }}」的差异项。</p>
        </div>

        <ul v-else class="tvd-list">
          <li
            v-for="(it, idx) in allItems"
            :key="`${it.kind}-${it.path}-${idx}`"
            class="tvd-item"
            :class="`is-${it.kind}`"
          >
            <div class="tvd-item__head">
              <span class="tvd-kind">{{ KIND_LABEL[it.kind] || it.kind }}</span>
              <code class="tvd-path">{{ it.path }}</code>
            </div>
            <!-- 修改项才有两个值；新增/删除只显示一个 -->
            <div v-if="it.kind === 'modified'" class="tvd-pair">
              <div class="tvd-val is-before">
                <span class="tvd-val__tag">之前</span>
                <code>{{ fmt(it.before) }}</code>
              </div>
              <div class="tvd-val is-after">
                <span class="tvd-val__tag">之后</span>
                <code>{{ fmt(it.after) }}</code>
              </div>
            </div>
            <div v-else class="tvd-pair">
              <div
                class="tvd-val"
                :class="it.kind === 'added' ? 'is-after' : 'is-before'"
              >
                <span class="tvd-val__tag">{{ it.kind === 'added' ? '新增为' : '原为' }}</span>
                <code>{{ fmt(it.kind === 'added' ? it.after : it.before) }}</code>
              </div>
            </div>
          </li>
        </ul>
      </template>
    </template>
  </el-drawer>
</template>

<script setup lang="ts">
/**
 * 模板版本差异抽屉。
 *
 * 只读展示，**不做任何合并编辑** —— 见文件头约束 2。
 */
import { computed, ref, watch } from 'vue'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import { diffTemplateVersions, type DiffItem, type TemplateDiff } from '@/api/templateVersion'

const props = defineProps<{
  modelValue: boolean
  templateId: number | null
  from: number | null
  to: number | null
}>()

const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>()

const loading = ref(false)
const errorMsg = ref('')
const diff = ref<TemplateDiff | null>(null)
const keyword = ref('')

const KIND_LABEL: Record<string, string> = {
  added: '新增',
  removed: '删除',
  modified: '修改',
}

const title = computed(() => {
  if (props.from == null || props.to == null) return '版本差异'
  return `版本差异：v${props.from} → v${props.to}`
})

const allItems = computed<DiffItem[]>(() => {
  const d = diff.value
  if (!d) return []
  const kw = keyword.value.trim().toLowerCase()
  const list = [...d.added, ...d.removed, ...d.modified]
  if (!kw) return list
  return list.filter((i) => i.path.toLowerCase().includes(kw))
})

const shownCount = computed(() => {
  const d = diff.value
  if (!d) return 0
  return d.added.length + d.removed.length + d.modified.length
})

/**
 * 值格式化。
 *
 * 🔴 长值必须截断：DSL 里可能整段 HTML / 长文本塞在一个字段里，
 * 不截断的话一条差异能刷掉整个屏幕，真正的改动被推到看不见的地方。
 */
function fmt(v: unknown): string {
  if (v === undefined) return '（不存在）'
  if (v === null) return 'null'
  const s = typeof v === 'string' ? v : JSON.stringify(v)
  const flat = s.replace(/\s+/g, ' ').trim()
  return flat.length > 160 ? `${flat.slice(0, 160)}…（共 ${flat.length} 字）` : flat
}

async function load() {
  if (props.templateId == null || props.from == null || props.to == null) {
    diff.value = null
    return
  }
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await diffTemplateVersions(props.templateId, props.from, props.to)
    diff.value = res?.data ?? null
  } catch (e) {
    // 🔴 失败不能只弹 toast 后留空白 —— 用户会以为是「没有差异」
    errorMsg.value = e instanceof Error ? e.message : '差异读取失败'
    diff.value = null
  } finally {
    loading.value = false
  }
}

// 🔴 每次打开都要重置筛选：上次的关键词留在框里会让用户以为"只有这些改动"
watch(
  () => [props.modelValue, props.templateId, props.from, props.to],
  ([open]) => {
    if (open) {
      keyword.value = ''
      void load()
    }
  },
)
</script>

<style scoped>
.tvd-loading,
.tvd-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 48px 16px;
  color: var(--saas-ink-3);
  font-size: 13px;
}
.tvd-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--saas-border);
  border-top-color: var(--saas-accent);
  border-radius: 50%;
  animation: tvd-spin 0.7s linear infinite;
}
@keyframes tvd-spin {
  to {
    transform: rotate(360deg);
  }
}

.tvd-error {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 16px;
  color: var(--saas-danger);
  font-size: 13px;
  background: var(--saas-danger-bg);
  border-radius: var(--saas-r-sm);
}

.tvd-truncated {
  display: flex;
  gap: 8px;
  padding: 11px 14px;
  margin-bottom: 14px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--saas-warn);
  background: var(--saas-warn-bg);
  border: 1px solid var(--saas-warn-line);
  border-radius: var(--saas-r-sm);
}

.tvd-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.tvd-summary__spacer {
  flex: 1;
}
.tvd-search {
  width: 240px;
  height: 28px;
  padding: 0 9px;
  font-size: 12px;
  color: var(--saas-ink-2);
  background: var(--saas-surface);
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
}

.tvd-chip {
  padding: 2px 9px;
  font-size: 12px;
  border-radius: 10px;
}
.tvd-chip--added {
  color: var(--saas-success);
  background: var(--saas-success-bg);
}
.tvd-chip--removed {
  color: var(--saas-danger);
  background: var(--saas-danger-bg);
}
.tvd-chip--modified {
  color: var(--saas-warn);
  background: var(--saas-warn-bg);
}

.tvd-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.tvd-item {
  padding: 10px 12px;
  margin-bottom: 8px;
  border: 1px solid var(--saas-border);
  border-left-width: 3px;
  border-radius: var(--saas-r-sm);
  background: var(--saas-surface);
}
.tvd-item.is-added {
  border-left-color: var(--saas-success);
}
.tvd-item.is-removed {
  border-left-color: var(--saas-danger);
}
.tvd-item.is-modified {
  border-left-color: var(--saas-warn);
}

.tvd-item__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 7px;
}
.tvd-kind {
  padding: 1px 7px;
  font-size: 11px;
  border-radius: 9px;
  background: var(--saas-neutral-bg);
  color: var(--saas-ink-2);
}
.tvd-path {
  font-size: 12px;
  color: var(--saas-ink-2);
  word-break: break-all;
}

.tvd-pair {
  display: grid;
  grid-template-columns: 1fr;
  gap: 5px;
}
.tvd-val {
  display: flex;
  gap: 7px;
  padding: 6px 9px;
  font-size: 12px;
  line-height: 1.6;
  border-radius: var(--saas-r-xs);
  background: var(--saas-neutral-bg);
}
.tvd-val.is-before {
  color: var(--saas-ink-3);
  /* 删除线让"这个值没了"一眼可辨 —— 只靠颜色区分对色弱用户不可靠 */
  text-decoration: line-through;
  text-decoration-color: var(--saas-ink-3);
}
.tvd-val.is-after {
  color: var(--saas-ink);
  background: var(--saas-accent-subtle);
}
.tvd-val__tag {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--saas-ink-3);
}
.tvd-val code {
  word-break: break-all;
}
</style>