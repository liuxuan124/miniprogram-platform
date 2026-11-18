<template>
  <div class="wch-props">
    <el-form label-width="72px" size="small">
      <el-form-item label="展示模式">
        <div class="field-col">
          <GridSegmented
            :model-value="cfg.mode"
            :options="MODE_OPTS"
            :cols="3"
            aria-label="视频号展示模式"
            @update:model-value="(v) => patch({ mode: v as WeChatChannelMode })"
          />
          <div class="field-hint">{{ MODE_HINTS[cfg.mode] }}</div>
        </div>
      </el-form-item>

      <!-- 链接解析：profile 模式不需要 feedId -->
      <el-form-item v-if="!isProfile" label="链接解析">
        <div class="field-col">
          <div class="parse-row">
            <el-input
              v-model="linkInput"
              placeholder="粘贴视频号分享链接，自动提取"
              @keyup.enter="onParse"
            />
            <el-button size="small" @click="onParse">解析</el-button>
          </div>
          <div class="field-hint" :class="{ 'hint-err': parseState === 'err' }">{{ parseHint }}</div>
        </div>
      </el-form-item>

      <el-form-item label="视频号ID">
        <div class="field-col">
          <el-input
            :model-value="cfg.finderUserName"
            :class="{ 'is-err': sphInvalid }"
            placeholder="sphXXXXXX"
            @input="(v: string) => patch({ finderUserName: v.trim() })"
          />
          <div class="field-hint" :class="{ 'hint-err': sphInvalid }">
            {{ sphInvalid ? '格式有误：应以 sph 开头（视频号助手首页可查）' : '以 sph 开头 · 视频号助手首页可查 · 须与小程序同主体' }}
          </div>
        </div>
      </el-form-item>

      <el-form-item v-if="!isProfile" label="视频ID">
        <div class="field-col">
          <el-input
            :model-value="cfg.feedId"
            placeholder="视频号助手 → 动态管理 → 复制 feedId"
            @input="(v: string) => patch({ feedId: v.trim() })"
          />
          <div class="field-hint">feedId 每条视频唯一；微信不提供内容列表接口，需人工复制</div>
        </div>
      </el-form-item>

      <el-form-item label="封面图">
        <div class="field-col">
          <div v-if="coverUrl" class="poster-thumb">
            <img :src="coverUrl" alt="" />
          </div>
          <el-input
            :model-value="cfg.cover"
            placeholder="选填，画布预览与低版本降级卡使用"
            @paste="onPasteCover"
            @input="(v: string) => patch({ cover: v.trim() })"
          />
          <label class="upload-btn">
            {{ coverUploading ? '上传中…' : '本地上传封面' }}
            <input type="file" accept="image/*" style="display: none" @change="onUploadCover" />
          </label>
          <AssetPickerButton style="margin-left: 8px" @select="(url: string) => patch({ cover: url })" />
          <div class="field-hint">{{ isProfile ? '主页卡片头像取自封面图（圆形裁剪）' : '画布预览与端上降级卡均依赖封面图' }}</div>
        </div>
      </el-form-item>

      <el-form-item v-if="!isProfile" label="卡片标题">
        <el-input
          :model-value="cfg.title"
          placeholder="选填"
          @input="(v: string) => patch({ title: v })"
        />
      </el-form-item>

      <template v-if="isEmbed">
        <el-form-item label="自动播放">
          <div class="field-col">
            <el-switch :model-value="cfg.autoplay" @change="(v: any) => patch({ autoplay: v === true })" />
            <div class="field-hint">仅同主体视频号支持自动播放（官方强制约束）</div>
          </div>
        </el-form-item>
        <el-form-item label="循环播放">
          <el-switch :model-value="cfg.loop" @change="(v: any) => patch({ loop: v === true })" />
        </el-form-item>
        <el-form-item label="静音播放">
          <el-switch :model-value="cfg.muted" @change="(v: any) => patch({ muted: v === true })" />
        </el-form-item>
        <el-form-item label="填充方式">
          <div class="field-col">
            <GridSegmented
              :model-value="cfg.objectFit"
              :options="FIT_OPTS"
              :cols="3"
              aria-label="视频填充方式"
              @update:model-value="(v) => patch({ objectFit: v as WeChatChannelFit })"
            />
            <div class="field-hint">视频与容器尺寸不一致时的表现（对应 channel-video 的 object-fit）</div>
          </div>
        </el-form-item>
      </template>

      <template v-if="isProfile">
        <el-form-item label="视频号名称">
          <el-input
            :model-value="cfg.profileName"
            placeholder="主页卡片展示的名称"
            @input="(v: string) => patch({ profileName: v })"
          />
        </el-form-item>
        <el-form-item label="简介">
          <el-input
            type="textarea"
            :rows="2"
            :model-value="cfg.profileDesc"
            placeholder="一句话简介（选填）"
            @input="(v: string) => patch({ profileDesc: v })"
          />
        </el-form-item>
      </template>
    </el-form>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import AssetPickerButton from '@/components/AssetPickerButton.vue'
import { normalizeUploadUrl } from '@/api/system'
import GridSegmented from '../GridSegmented.vue'
import { useImageUpload } from '../composables/useImageUpload'
import {
  isValidFinderUserName,
  normalizeWeChatChannelProps,
  parseChannelsLink,
  type WeChatChannelFit,
  type WeChatChannelMode,
} from '../wechatChannel/wechatChannelSchema'

const { props: data } = defineProps<{ props: Record<string, any> }>()
const emit = defineEmits<{ update: [value: Record<string, any>] }>()

const { uploadImage, uploading: coverUploading } = useImageUpload()

// 面板显示一律走归一化（单一真相源），输入即时 emit、由上层落库
const cfg = computed(() => normalizeWeChatChannelProps(data))
const isProfile = computed(() => cfg.value.mode === 'profile')
const isEmbed = computed(() => cfg.value.mode === 'embed')

const coverUrl = computed(() => normalizeUploadUrl(cfg.value.cover || ''))
const sphInvalid = computed(() => !!cfg.value.finderUserName && !isValidFinderUserName(cfg.value.finderUserName))

const MODE_OPTS: Array<{ label: string; value: WeChatChannelMode }> = [
  { label: '内嵌播放', value: 'embed' },
  { label: '跳转观看', value: 'jump' },
  { label: '主页入口', value: 'profile' },
]

const FIT_OPTS: Array<{ label: string; value: WeChatChannelFit }> = [
  { label: 'contain', value: 'contain' },
  { label: 'cover', value: 'cover' },
  { label: 'fill', value: 'fill' },
]

const MODE_HINTS: Record<WeChatChannelMode, string> = {
  embed: '小程序内直接播放（channel-video，基础库 2.25.1+；低版本自动降级为跳转）',
  jump: '点击跳出小程序打开视频（openChannelsActivity，无主体限制）',
  profile: '头像+名称引导卡，点击打开视频号主页（openChannelsUserProfile）',
}

function patch(p: Record<string, any>) {
  emit('update', p)
}

/* ---- 链接解析：channels.weixin.qq.com/web/pages/feed/<feedId> ---- */
const linkInput = ref('')
const parseState = ref<'' | 'ok' | 'err'>('')
const parseHint = ref('支持 channels.weixin.qq.com 分享链接，解析成功自动回填视频ID')

function onParse() {
  const feedId = parseChannelsLink(linkInput.value)
  if (feedId) {
    patch({ feedId })
    parseState.value = 'ok'
    parseHint.value = `解析成功：已回填 feedId = ${feedId}`
    ElMessage.success('已回填视频 ID')
  } else {
    parseState.value = 'err'
    parseHint.value = '未能从链接中提取视频 ID，请手动填写，或确认是视频号分享链接'
  }
}

/* ---- 封面上传（照 VideoProps 通道） ---- */
async function onUploadCover(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  await uploadImage(file, {
    maxSizeMB: 5,
    onSuccess: (url: string) => patch({ cover: url }),
  })
}

async function onPasteCover(event: ClipboardEvent) {
  const items = event.clipboardData?.items
  if (!items) return
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) {
        event.preventDefault()
        await uploadImage(file, { maxSizeMB: 5, onSuccess: (url: string) => patch({ cover: url }) })
      }
      return
    }
  }
}
</script>

<style lang="scss" scoped>
.field-col {
  width: 100%;

  .poster-thumb {
    width: 100%;
    height: 72px;
    margin-bottom: 4px;
    border-radius: 6px;
    overflow: hidden;
    background: #f1f5fb;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
  }

  .parse-row {
    display: flex;
    gap: 6px;
    width: 100%;

    .el-input {
      flex: 1;
    }
  }

  .upload-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 26px;
    margin-top: 4px;
    padding: 0 12px;
    font-size: 12px;
    background: #fff;
    border: 1px solid #e3e8f0;
    border-radius: 6px;
    cursor: pointer;

    &:hover {
      border-color: var(--el-color-primary);
      color: var(--el-color-primary);
    }
  }

  .field-hint {
    margin-top: 2px;
    font-size: 11px;
    color: #98a2b3;
    line-height: 1.4;

    &.hint-err {
      color: var(--el-color-danger);
    }
  }
}

.is-err {
  :deep(.el-input__wrapper) {
    box-shadow: 0 0 0 1px var(--el-color-danger) inset;
  }
}
</style>
