<template>
  <div class="render-wch" :style="wrapStyle">
    <!--
      画布模拟卡：admin 是 WebView，渲染不了微信同层组件 channel-video，
      视频区一律用封面模拟；真实播放以真机为准（开发者工具同样不支持）。
      尺寸/圆角/留白与端上 dsl-wechat-channel 取同一组规则，
      保证「画布所见 ≈ 真机所得」。
    -->
    <!-- ============ 主页入口模式 ============ -->
    <div v-if="cfg.mode === 'profile'" class="wch-card wch-profile">
      <div class="wch-profile__ava">
        <img v-if="coverUrl" :src="coverUrl" alt="" />
        <span v-else class="wch-profile__ava-ph">{{ avatarChar }}</span>
      </div>
      <div class="wch-profile__mid">
        <div class="wch-profile__name">{{ cfg.profileName || '未命名视频号' }}</div>
        <div class="wch-profile__desc">{{ cfg.profileDesc || '点击进入视频号主页' }}</div>
      </div>
      <div class="wch-profile__btn">进入主页</div>
    </div>

    <!-- ============ 内嵌 / 跳转模式 ============ -->
    <div v-else class="wch-card">
      <div class="wch-media">
        <img v-if="coverUrl" :src="coverUrl" alt="" class="wch-media__cover" />
        <div v-else class="wch-media__ph">
          <span>{{ cfg.mode === 'embed' ? '内嵌播放' : '跳转观看' }} · 未设置封面</span>
        </div>
        <div class="wch-media__badge">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <rect x="1" y="2.5" width="14" height="11" rx="3.5" fill="none" stroke="#fff" stroke-width="1.3" />
            <path d="M6.6 6.2 L10.4 8 L6.6 9.8 Z" fill="#fff" />
          </svg>
          视频号
        </div>
        <div class="wch-media__play">
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <path d="M8 5.5 L19 12 L8 18.5 Z" fill="#fff" />
          </svg>
        </div>
        <div v-if="cfg.mode === 'jump'" class="wch-media__jump">▶ 点击跳转视频号观看</div>
        <div v-if="cfg.mode === 'embed' && cfg.autoplay" class="wch-media__auto">自动播放（同主体特权）</div>
      </div>
      <div class="wch-body">
        <div class="wch-body__title">{{ cfg.title || '（未填写标题）' }}</div>
        <div class="wch-source">
          <span class="wch-source__ava">{{ avatarChar }}</span>
          <span class="wch-source__name">{{ sourceName }}</span>
          <span class="wch-source__follow">去关注</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { normalizeUploadUrl } from '@/api/system'
import type { ComponentInstance } from '@/types/page'
import { normalizeWeChatChannelProps } from '../wechatChannel/wechatChannelSchema'

const props = defineProps<{
  component: ComponentInstance
  previewMode?: boolean
}>()

const cfg = computed(() => normalizeWeChatChannelProps(props.component.props || {}))
const coverUrl = computed(() => normalizeUploadUrl(cfg.value.cover || ''))

const avatarChar = computed(() => {
  const name = cfg.value.profileName || cfg.value.finderUserName || '号'
  return name.charAt(0)
})

const sourceName = computed(() => {
  const c = cfg.value
  return c.profileName || (c.finderUserName ? `${c.finderUserName} · ${c.feedId ? '单条视频' : ''}`.trim() : '未设置视频号 ID')
})

const wrapStyle = computed<Record<string, string>>(() => ({
  borderRadius: `${cfg.value.card_radius}px`,
}))
</script>

<style lang="scss" scoped>
.render-wch {
  overflow: hidden;
  background: #fff;
}

.wch-card {
  overflow: hidden;
  background: #fff;
}

/* ---------- 媒体区（16:9） ---------- */
.wch-media {
  position: relative;
  width: 100%;
  padding-top: 56.25%;
  background: #efe9e0;
}

.wch-media__cover {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.wch-media__ph {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: #b8b2a4;
}

.wch-media__badge {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px 3px 5px;
  background: rgba(0, 0, 0, 0.42);
  border-radius: 10px;
  color: #fff;
  font-size: 10px;
  line-height: 1;
}

.wch-media__play {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.42);
}

.wch-media__jump {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  padding: 4px 12px;
  background: rgba(0, 0, 0, 0.5);
  border-radius: 11px;
  color: #fff;
  font-size: 11px;
  white-space: nowrap;
}

.wch-media__auto {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 2px 8px;
  background: rgba(180, 67, 15, 0.9);
  border-radius: 9px;
  color: #fff;
  font-size: 10px;
  line-height: 1.4;
}

/* ---------- 卡片信息区 ---------- */
.wch-body {
  padding: 11px 13px 12px;
}

.wch-body__title {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.5;
  color: #2c2a26;
}

.wch-source {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.wch-source__ava {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #b4430f;
  color: #fff;
  font-size: 12px;
  flex: none;
}

.wch-source__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: #6f6b63;
}

.wch-source__follow {
  flex: none;
  padding: 2px 10px;
  border: 1px solid #b4430f;
  border-radius: 11px;
  color: #b4430f;
  font-size: 11px;
  line-height: 1.5;
}

/* ---------- 主页入口模式 ---------- */
.wch-profile {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 15px 13px;
}

.wch-profile__ava {
  width: 50px;
  height: 50px;
  border-radius: 50%;
  overflow: hidden;
  background: #efe9e0;
  flex: none;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.wch-profile__ava-ph {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 18px;
  color: #b8b2a4;
}

.wch-profile__mid {
  flex: 1;
  min-width: 0;
}

.wch-profile__name {
  font-size: 14px;
  font-weight: 600;
  color: #2c2a26;
}

.wch-profile__desc {
  margin-top: 3px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: #a09a8e;
}

.wch-profile__btn {
  flex: none;
  padding: 7px 15px;
  background: #b4430f;
  border-radius: 15px;
  color: #fff;
  font-size: 12px;
  line-height: 1.4;
}
</style>
