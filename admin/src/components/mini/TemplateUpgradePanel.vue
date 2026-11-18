<!--
  模板过期页面与逐页升级（需求十「逐页升级，不批量」）

  🔴 为什么不做「一键全部升级」：
  批量升级 = 用户没逐页看过差异就把线上内容改了。
  升级功能本身的意义就是"看清改了什么再决定"，加个批量按钮等于把这个意义作废。
  所以这里**只提供逐页操作**，且每页都要求显式选策略。

  🔴 策略默认 `keep`（更安全的一侧）：
  `keep` 只更新版本号、保留用户改动；`overwrite` 会用模板 DSL 覆盖。
  默认给不安全的那一侧，等于诱导误操作。
-->
<template>
  <el-drawer
    :model-value="modelValue"
    title="模板已升级，以下页面待确认"
    size="760px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="loading" class="sp-loading">
      <span class="sp-spinner" />
      正在读取受影响页面…
    </div>

    <div v-else-if="errorMsg" class="sp-error">
      <MiniIcon name="warn" :size="16" />
      <span>{{ errorMsg }}</span>
      <button type="button" class="btn sm" @click="load">重试</button>
    </div>

    <div v-else-if="!pages.length" class="sp-empty">
      <MiniIcon name="check" :size="20" />
      <p>该模板下的页面都已跟上最新版本，无需处理。</p>
    </div>

    <template v-else>
      <!-- 🔴 先说清约束，再给操作 -->
      <div class="sp-notice">
        <MiniIcon name="info" :size="16" />
        <div>
          <p>
            共 <b>{{ pages.length }}</b> 个页面还在用旧版本模板。
            升级<b>需要逐页确认</b>——这里刻意没有「一键全部升级」，
            因为每页的用户改动不一样，批量改会静默覆盖内容。
          </p>
        </div>
      </div>

      <ul class="sp-list">
        <li v-for="p in pages" :key="p.pageId" class="sp-item">
          <div class="sp-item__main">
            <div class="sp-item__name">{{ p.pageName || '(未命名)' }}</div>
            <code class="sp-item__path">{{ p.pagePath }}</code>
          </div>

          <div class="sp-item__ver">
            <span class="sp-ver sp-ver--old">v{{ p.templateVersion }}</span>
            <MiniIcon name="chev" :size="13" />
            <span class="sp-ver sp-ver--new">v{{ p.latestVersion }}</span>
            <span class="sp-item__behind">落后 {{ p.behindBy }} 版</span>
          </div>

          <!-- 🔴 改过内容的页面必须显眼提示，这是决策的关键信息 -->
          <div v-if="p.hasUserEdits" class="sp-item__edited">
            <MiniIcon name="warn" :size="13" />
            <span>此页面有用户改动</span>
          </div>

          <div class="sp-item__act">
            <el-radio-group v-model="policyOf[p.pageId]" size="small">
              <el-radio-button value="keep">保留我的改动</el-radio-button>
              <el-radio-button value="overwrite">用模板覆盖</el-radio-button>
            </el-radio-group>
            <button
              type="button"
              class="btn sm soft"
              :disabled="runningPageId === p.pageId"
              @click="doUpgrade(p)"
            >
              {{ runningPageId === p.pageId ? '升级中…' : '升级此页' }}
            </button>
          </div>

          <!-- 覆盖确认：只在选 overwrite 且页面有改动时出现 -->
          <div
            v-if="policyOf[p.pageId] === 'overwrite' && p.hasUserEdits"
            class="sp-item__confirm"
          >
            <span>
              将用模板 v{{ p.latestVersion }} 覆盖此页全部内容，
              <b>用户改动不可自动恢复</b>。升级后可在「版本管理」回滚。
            </span>
          </div>

          <div v-if="resultOf[p.pageId]" class="sp-item__result" :class="resultClass(p)">
            {{ resultOf[p.pageId] }}
          </div>
        </li>
      </ul>
    </template>
  </el-drawer>
</template>

<script setup lang="ts">
/**
 * 过期页面清单 + 逐页升级。
 *
 * 策略存 `policyOf[pageId]` 而不是全局一个值：
 * 不同页面的改动情况不一样，逐页独立选择才符合"逐页确认"的语义。
 */
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import { listStalePages, upgradePage, type StalePage } from '@/api/templateVersion'

const props = defineProps<{
  modelValue: boolean
  templateId: number | null
}>()

const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>()

const loading = ref(false)
const errorMsg = ref('')
const pages = ref<StalePage[]>([])
/** 🔴 每页独立策略；默认 keep（安全侧） */
const policyOf = ref<Record<number, 'keep' | 'overwrite'>>({})
const runningPageId = ref<number | null>(null)
const resultOf = ref<Record<number, string>>({})

async function load() {
  if (props.templateId == null) {
    pages.value = []
    return
  }
  loading.value = true
  errorMsg.value = ''
  try {
    pages.value = await listStalePages(props.templateId)
    // 🔴 每次打开重置：上次的策略若留在 overwrite，用户会"顺手"覆盖掉内容
    const next: Record<number, 'keep' | 'overwrite'> = {}
    for (const p of pages.value) next[p.pageId] = 'keep'
    policyOf.value = next
    resultOf.value = {}
  } catch (e) {
    errorMsg.value = e instanceof Error ? e.message : '读取失败'
    pages.value = []
  } finally {
    loading.value = false
  }
}

async function doUpgrade(p: StalePage) {
  const policy = policyOf.value[p.pageId] || 'keep'
  runningPageId.value = p.pageId
  resultOf.value = { ...resultOf.value, [p.pageId]: '' }
  try {
    const res = await upgradePage(p.pageId, policy, p.latestVersion)
    const r = res?.data
    if (!r?.success) {
      resultOf.value = {
        ...resultOf.value,
        [p.pageId]: r?.message || '升级失败',
      }
      return
    }
    // 🔴 覆盖成功必须明确说出来 —— 用户需要知道自己的改动没了
    const msg = r.overwroteEdits
      ? `已覆盖升级到 v${r.toVersion}（用户改动已被模板内容替换${r.recovery ? `；${r.recovery}` : ''}）`
      : `已升级到 v${r.toVersion}（保留了你的改动）`
    resultOf.value = { ...resultOf.value, [p.pageId]: msg }
    ElMessage.success(msg)
    // 从清单移除：已处理的页留着会让用户以为还没升
    pages.value = pages.value.filter((x) => x.pageId !== p.pageId)
  } catch (e) {
    const m = e instanceof Error ? e.message : '升级失败'
    resultOf.value = { ...resultOf.value, [p.pageId]: m }
  } finally {
    runningPageId.value = null
  }
}

function resultClass(p: StalePage): string {
  const t = resultOf.value[p.pageId] || ''
  return t.includes('失败') ? 'is-error' : 'is-ok'
}

watch(
  () => [props.modelValue, props.templateId],
  ([open]) => {
    if (open) void load()
  },
)
</script>

<style scoped>
.sp-loading,
.sp-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 48px 16px;
  color: var(--saas-ink-3);
  font-size: 13px;
}
.sp-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--saas-border);
  border-top-color: var(--saas-accent);
  border-radius: 50%;
  animation: sp-spin 0.7s linear infinite;
}
@keyframes sp-spin {
  to {
    transform: rotate(360deg);
  }
}

.sp-error {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 16px;
  color: var(--saas-danger);
  font-size: 13px;
  background: var(--saas-danger-bg);
  border-radius: var(--saas-r-sm);
}

.sp-notice {
  display: flex;
  gap: 9px;
  padding: 12px 14px;
  margin-bottom: 14px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--saas-ink-2);
  background: var(--saas-accent-subtle);
  border-radius: var(--saas-r-sm);
}
.sp-notice p {
  margin: 0;
}

.sp-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.sp-item {
  padding: 12px 14px;
  margin-bottom: 10px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-sm);
  background: var(--saas-surface);
}

.sp-item__main {
  display: flex;
  align-items: baseline;
  gap: 9px;
  margin-bottom: 7px;
}
.sp-item__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--saas-ink);
}
.sp-item__path {
  font-size: 12px;
  color: var(--saas-ink-3);
  word-break: break-all;
}

.sp-item__ver {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--saas-ink-3);
}
.sp-ver {
  padding: 1px 7px;
  font-weight: 600;
  border-radius: 9px;
}
.sp-ver--old {
  color: var(--saas-ink-3);
  background: var(--saas-neutral-bg);
  text-decoration: line-through;
}
.sp-ver--new {
  color: var(--saas-success);
  background: var(--saas-success-bg);
}
.sp-item__behind {
  margin-left: 4px;
}

.sp-item__edited {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 9px;
  font-size: 12px;
  color: var(--saas-warn);
}

.sp-item__act {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.sp-item__confirm {
  margin-top: 9px;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--saas-warn);
  background: var(--saas-warn-bg);
  border-left: 3px solid var(--saas-warn-line);
  border-radius: var(--saas-r-xs);
}

.sp-item__result {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.6;
}
.sp-item__result.is-ok {
  color: var(--saas-success);
}
.sp-item__result.is-error {
  color: var(--saas-danger);
}
</style>