<template>
  <el-dialog
    :model-value="modelValue"
    class="mini-wb-overlay"
    :title="title"
    width="440px"
    destroy-on-close
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="qr-body">
      <!--
        当前预览类型。
        🔴 2026-10-12：原来弹窗里完全没有「这是草稿还是线上」的信息，
        用户在预览区切了「线上」再扫码，拿到的却是草稿码，无从判断。
      -->
      <p class="qr-kind">
        <span class="qr-kind__tag" :class="`is-${source}`">{{ sourceLabel }}</span>
        <span class="faint">{{ activeHint }}</span>
      </p>

      <el-segmented
        v-if="showChannelSwitch"
        v-model="channel"
        :options="channelOptions"
        size="small"
        style="margin-bottom: 4px"
      />

      <div v-if="loading" class="qr-loading">
        <span class="qr-loading__dot" aria-hidden="true" />
        生成预览中…
      </div>

      <template v-else-if="channel === 'wechat'">
        <img
          v-if="wxDataUrl"
          class="qr-img"
          :src="wxDataUrl"
          alt="体验版草稿预览小程序码"
        />
        <p v-else class="muted">{{ wxFallback }}</p>
        <p v-if="launchPath" class="url-text">进入页：{{ launchPath }}</p>
        <p v-if="expiresAt" class="faint">预览约 2 小时内有效</p>
        <el-button v-if="launchPath" type="primary" link @click="copyLaunchPath">
          复制带 pt 的路径
        </el-button>
      </template>

      <template v-else>
        <img v-if="dataUrl" class="qr-img" :src="dataUrl" alt="预览二维码" />
        <div v-else class="qr-fail">
          <p class="muted">{{ h5Error || '二维码生成失败' }}</p>
          <button type="button" class="qr-retry" @click="retry">
            <MiniIcon name="undo" :size="13" />重试
          </button>
        </div>
        <a
          v-if="url"
          class="link"
          :href="url"
          target="_blank"
          rel="noopener noreferrer"
        >在电脑浏览器打开预览</a>
        <!-- 手动复制兜底：复制失败时用户仍能自己选走这段文本 -->
        <p v-if="url" class="url-text" :title="url">{{ url }}</p>
      </template>
    </div>
    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">关闭</el-button>
      <el-button type="primary" :disabled="!primaryCopyText" @click="copyPrimary">
        {{ channel === 'wechat' ? '复制启动路径' : '复制预览链接' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { useRouter } from 'vue-router'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import { createMiniPreviewToken } from '@/api/miniSite'
import { lightToast } from '@/utils/lightToast'

const props = withDefaults(defineProps<{
  modelValue: boolean
  /** draft=H5 | miniapp-draft=微信体验版+pt | live | release */
  mode?: 'draft' | 'miniapp-draft' | 'live' | 'release'
  releaseId?: number | string | null
  title?: string
  hint?: string
  /** 指定 H5 预览要落到哪个页面（去掉前导斜杠的页面路径），不传则进默认首页 */
  screenPath?: string
  /**
   * 当前预览口径（草稿/线上），只用于**展示**与选择默认频道。
   * 与 mode 的区别：mode 决定「怎么生成」，source 描述「这是哪一份」。
   */
  source?: 'draft' | 'live'
  /**
   * 外部传入的完整预览链接。
   * 🔴 2026-10-12：传了就**不再自己拼 URL** —— 工作台预览区的
   * 「复制预览链接」与二维码必须同源，否则会出现
   * 「复制的是带 embed=1 的地址、二维码里是另一个地址」。
   * 不传时保持原行为（自己按 mode 拼），其余 5 个调用点不受影响。
   */
  link?: string
}>(), {
  mode: 'draft',
  title: '扫码预览',
  hint: '',
  screenPath: '',
  source: 'draft',
  link: '',
})

defineEmits<{ 'update:modelValue': [boolean] }>()

const router = useRouter()
const loading = ref(false)
const dataUrl = ref('')
const url = ref('')
const h5Error = ref('')
const wxDataUrl = ref('')
const wxFallback = ref('未生成微信码：请确认已配置 AppID/Secret 并上传过体验版代码。')
const launchPath = ref('')
const expiresAt = ref('')
const channel = ref<'wechat' | 'h5'>('h5')

const showChannelSwitch = computed(() => props.mode === 'miniapp-draft')

const channelOptions = [
  { label: '微信体验版', value: 'wechat' },
  { label: '浏览器 H5', value: 'h5' },
]

/** 当前预览口径的展示名 —— 与工作台预览区的草稿/线上切换保持一致 */
const sourceLabel = computed(() =>
  props.mode === 'release'
    ? '线上版本'
    : props.source === 'live' ? '线上预览' : '草稿预览',
)

const activeHint = computed(() => {
  if (props.hint) return props.hint
  if (props.mode === 'miniapp-draft') {
    return channel.value === 'wechat'
      ? '用微信扫下方小程序码，进入体验版并加载「待发布草稿」（顶部会有草稿角标）。'
      : '手机浏览器扫码查看 H5 草稿（与体验版真机效果可能略有差异）。'
  }
  return '手机浏览器扫码，看的是当前站点 H5 预览，不是微信官方小程序码。'
})

const primaryCopyText = computed(() => {
  if (channel.value === 'wechat' && launchPath.value) return launchPath.value
  return url.value
})

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) return
    channel.value = props.mode === 'miniapp-draft' ? 'wechat' : 'h5'
    await load()
  },
)

/** 打开与「重试」共用 —— 重试不必关掉弹窗再开一次 */
async function load() {
  loading.value = true
  dataUrl.value = ''
  h5Error.value = ''
  wxDataUrl.value = ''
  wxFallback.value = '未生成微信码：请确认已配置 AppID/Secret 并上传过体验版代码。'
  url.value = ''
  launchPath.value = ''
  expiresAt.value = ''
  try {
    await Promise.all([
      loadH5(),
      props.mode === 'miniapp-draft' ? loadWechat() : Promise.resolve(),
    ])
  } finally {
    loading.value = false
  }
}

function retry() {
  void load()
}

async function loadH5() {
  // 外部传了链接就照用 —— 与工作台「复制预览链接」严格同源
  const provided = String(props.link || '').trim()
  if (provided) {
    url.value = provided
  } else {
    const query: Record<string, string> = { view: 'config' }
    if (props.mode === 'release' && props.releaseId != null) {
      query.releaseId = String(props.releaseId)
    } else {
      query.source = props.mode === 'live' ? 'live' : 'draft'
    }
    const screen = String(props.screenPath || '').replace(/^\//, '')
    if (screen) query.screen = screen
    const { href } = router.resolve({ path: '/h5/miniapp-preview', query })
    url.value = `${window.location.origin}${href}`
  }
  try {
    dataUrl.value = await QRCode.toDataURL(url.value, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
    })
  } catch {
    h5Error.value = '二维码生成失败（链接仍可用，可复制后手动打开）'
    lightToast('二维码生成失败', 'error')
  }
}

async function loadWechat() {
  try {
    const vo = await createMiniPreviewToken(true)
    expiresAt.value = vo.expiresAt || ''
    const page = vo.pagePath || 'pages/index/index'
    const q = vo.launchQuery || (vo.token ? `pt=${vo.token}` : '')
    launchPath.value = q ? `${page}?${q}` : page
    if (vo.wxQrcodeBase64) {
      wxDataUrl.value = `data:image/png;base64,${vo.wxQrcodeBase64}`
    } else {
      wxFallback.value =
        '微信未返回小程序码（检查 AppID/Secret 与体验版是否已上传）。仍可用「复制启动路径」在开发者工具或带 query 的体验入口调试。'
    }
  } catch (e: any) {
    wxFallback.value = e?.message || '预览令牌签发失败'
  }
}

async function copyPrimary() {
  const text = primaryCopyText.value
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    lightToast(channel.value === 'wechat' ? '启动路径已复制' : '预览链接已复制')
  } catch {
    // 复制失败必须给出可执行的下一步，而不是只报一句失败
    lightToast('复制失败，请手动复制下方链接', 'warning')
  }
}

/** 微信体验版专用：只复制带 pt 的启动路径（与 footer 的语义不同，保留原入口） */
async function copyLaunchPath() {
  if (!launchPath.value) return
  try {
    await navigator.clipboard.writeText(launchPath.value)
    lightToast('启动路径已复制')
  } catch {
    lightToast('复制失败，请手动复制下方路径', 'warning')
  }
}
</script>

<style scoped>
.qr-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  text-align: center;
}
/* 当前预览类型：与工作台预览区口径对齐 */
.qr-kind {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  margin: 0;
}
.qr-kind__tag {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid transparent;
}
.qr-kind__tag.is-draft {
  color: var(--saas-warn, #b45309);
  background: var(--saas-warn-bg, #fffbeb);
  border-color: var(--saas-warn-line, #fde68a);
}
.qr-kind__tag.is-live {
  color: var(--saas-success, #15803d);
  background: var(--saas-success-bg, #f0fdf4);
  border-color: var(--saas-success-line, #bbf7d0);
}
.qr-img {
  width: 220px;
  height: 220px;
  border: 1px solid var(--saas-border, #e2e8f0);
  border-radius: 12px;
  padding: 8px;
  background: #fff;
}
.qr-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #6b5b4e;
  padding: 40px 0;
  font-size: 13px;
}
.qr-loading__dot {
  width: 14px;
  height: 14px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: qr-spin 0.7s linear infinite;
}
@keyframes qr-spin { to { transform: rotate(360deg); } }
.qr-fail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
/* 失败态的重试：小按钮，与「关闭 / 复制」区分开 */
.qr-retry {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--saas-border, #e2e8f0);
  border-radius: 6px;
  background: #fff;
  color: var(--saas-ink-2, #475569);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}
.qr-retry:hover { border-color: var(--saas-border-strong, #cbd5e1); }
.qr-retry:focus-visible { outline: 2px solid var(--saas-accent, #c2410c); outline-offset: 2px; }
.url-text {
  font-size: 11px;
  color: #7a6a5c;
  word-break: break-all;
  margin: 0;
  max-width: 100%;
  /* 复制失败时用户要能一键选中整段 */
  user-select: all;
}
.faint { color: #7a6a5c; font-size: 12.5px; margin: 0; line-height: 1.5; }
.muted { color: #6b5b4e; font-size: 13px; line-height: 1.5; margin: 0; }
.link { color: var(--el-color-primary); font-weight: 500; text-decoration: none; font-size: 12.5px; }
</style>
