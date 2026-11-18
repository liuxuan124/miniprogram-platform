<template>
  <div class="mine-page-preview" :style="pageRootStyle">
    <!-- 机内「编辑资料」假页（非真实跳转） -->
    <div v-if="showProfileEdit" class="profile-edit">
      <div class="profile-edit-nav">
        <button type="button" class="profile-edit-back" @click="closeProfileEdit">‹</button>
        <span class="profile-edit-title">编辑资料</span>
        <span class="profile-edit-nav-spacer" />
      </div>
      <div class="profile-edit-body">
        <button type="button" class="profile-edit-avatar-btn" @click="triggerAvatarPick">
          <img
            v-if="editAvatar"
            class="profile-edit-avatar-img"
            :src="editAvatar"
            alt=""
          />
          <span v-else class="profile-edit-avatar-fallback">👤</span>
          <span class="profile-edit-avatar-cam" aria-hidden="true">📷</span>
          <input
            ref="avatarFileInput"
            class="profile-edit-avatar-file"
            type="file"
            accept="image/*"
            @change="onAvatarFileChange"
          />
        </button>
        <div class="profile-edit-field">
          <label class="profile-edit-label">昵称</label>
          <input
            class="profile-edit-input"
            :class="{ 'profile-edit-input--error': nicknameError }"
            type="text"
            :value="editNickname"
            placeholder="请输入昵称"
            @input="onNicknameInput"
          />
          <div v-if="nicknameError" class="profile-edit-tip">{{ nicknameError }}</div>
          <div v-else class="profile-edit-hint">最多 {{ NICKNAME_MAX_LEN }} 个字</div>
        </div>
        <div class="profile-edit-field">
          <label class="profile-edit-label">手机号</label>
          <input
            class="profile-edit-input"
            :class="{ 'profile-edit-input--warn': phoneSoftTip }"
            type="tel"
            :value="editPhone"
            placeholder="请输入手机号"
            @input="onPhoneInput"
          />
          <div v-if="phoneSoftTip" class="profile-edit-soft">{{ phoneSoftTip }}</div>
        </div>
        <div class="profile-edit-field">
          <label class="profile-edit-label">邮箱</label>
          <input
            class="profile-edit-input"
            :class="{ 'profile-edit-input--warn': emailSoftTip }"
            type="email"
            :value="editEmail"
            placeholder="请输入邮箱"
            @input="onEmailInput"
          />
          <div v-if="emailSoftTip" class="profile-edit-soft">{{ emailSoftTip }}</div>
        </div>
        <button
          type="button"
          class="profile-edit-save"
          :disabled="!canSaveProfile"
          @click="saveProfileEdit"
        >保存</button>
      </div>
    </div>

    <template v-else>
      <div
        v-if="showDecorBackground && layoutKey !== 'simple'"
        class="mine-decor"
        :class="`mine-decor--${styleKey}`"
        aria-hidden="true"
      />
      <div
        :class="[
          'mine-page-body',
          `mine-page-body--${styleKey}`,
          `mine-layout--${layoutKey}`,
          { 'mine-page-body--decor': showDecorBackground && layoutKey !== 'simple' },
          `mine-header--${headerStyle}`,
          `mine-card--${cardStyle}`,
        ]"
      >
        <!-- 紧凑头像区（2026-10-11 改版）：不再有大面积品牌色头图 -->
        <div
          v-if="modules.userHeader"
          class="profile-row profile-row--clickable"
          :class="{
            'profile-row--plain': true,
            [`profile-row--${styleKey}`]: true,
            'profile-row--compact': layoutKey !== 'creator',
          }"
          role="button"
          tabindex="0"
          @click="openProfileEdit"
          @keydown.enter.prevent="openProfileEdit"
        >
          <div v-if="mineConfig.userProfile.showAvatar" class="user-avatar">
            <img
              v-if="mineConfig.previewAvatar"
              class="user-avatar-img"
              :src="mineConfig.previewAvatar"
              alt=""
            />
            <template v-else>👤</template>
          </div>
          <div class="user-info">
            <template v-if="effectiveLoggedIn">
              <div class="user-name-row">
                <strong class="user-title">{{
                  mineConfig.userProfile.showNickname !== false
                    ? (mineConfig.previewNickname || '微信用户')
                    : '用户'
                }}</strong>
                <span
                  v-if="mineConfig.userProfile.showMemberLevel"
                  class="user-level"
                  :class="`user-level--${styleKey}`"
                >
                  {{ loggedInLevelLabel }}
                </span>
              </div>
              <div v-if="loggedInSubtitle" class="user-expire-row">
                <span class="user-subtitle">{{ loggedInSubtitle }}</span>
                <span class="user-expire-chevron" aria-hidden="true">›</span>
              </div>
            </template>
            <template v-else>
              <strong class="user-title">{{ mineConfig.loginTitle || '登录后同步阅读记录' }}</strong>
              <span v-if="mineConfig.loginSubtitle" class="user-subtitle">{{ mineConfig.loginSubtitle }}</span>
            </template>
          </div>
          <!-- 独立橙色登录按钮：未登录唯一入口（登录后让位给设置） -->
          <button
            v-if="!effectiveLoggedIn"
            type="button"
            class="login-cta"
            @click.stop="openLoginSheet"
          >{{ mineConfig.loginButtonText || '登录' }}</button>
          <button
            v-else
            type="button"
            class="profile-set"
            aria-label="设置"
            @click.stop="onSettingsTap"
          >{{ settingsIconText }}</button>
        </div>

        <!-- 数据行：与小程序 mine.wxml 的 .mn-st 对齐 -->
        <!--
          数据条落点**随版式变**（与端上 mine.wxml 逐条对齐）：
            · classic → 头部下方**独立成条**（`.mn-st`）
            · creator → 挪进头卡内（`.mn-st--inline`），所以外层不渲染
            · simple  → 真机两个分支都没有数据条，这里也不渲染
          🔴 2026-10-11：**未登录不渲染**（改前渲染成四个「—」，占一整条卡片，
             首屏像坏掉了）。端上 mine.wxml 同步加了 `isLoggedIn` 条件。
        -->
        <div v-if="modules.stats && effectiveLoggedIn && layoutKey === 'creator'" class="mine-stats mine-stats--inline">
          <div v-for="s in MINE_STAT_LABELS" :key="s" class="mine-stats__item">
            <span class="mine-stats__v">{{ statValue(s) }}</span>
            <span class="mine-stats__l">{{ s }}</span>
          </div>
        </div>

        <div v-if="modules.stats && effectiveLoggedIn && layoutKey === 'classic'" class="mine-stats">
          <div v-for="s in MINE_STAT_LABELS" :key="s" class="mine-stats__item">
            <span class="mine-stats__v">{{ statValue(s) }}</span>
            <span class="mine-stats__l">{{ s }}</span>
          </div>
        </div>

        <!-- 绿区：会员信息卡片（搭建侧可关）
             ⚠️ 三种版式**完全一样**：端上 `mn-vip` 没有按 mineTemplate 分支。
                不要照 `system.js` 注释写成「simple 无会员卡 / creator 换权益网格」。 -->
        <div
          v-if="modules.memberCard && mineConfig.showMemberCard !== false"
          class="member-info-card"
          :class="[
            `member-info-card--${styleKey}`,
            { 'mine-card--outline': cardStyle === 'outline' || mineAccentColors.outline },
          ]"
          :style="memberCardStyle"
        >
          <!--
            会员卡图标：与小程序 `mine.wxml` 的 `.mn-vip__ic` 一致（emoji 🎫）。
            原先这里画的是内联 SVG 皇冠（line:crown 语义），而真机硬编码 🎫，
            两端永不一致 —— 后台预览必须展示小程序真能渲染出来的东西。
          -->
          <div
            v-if="showMemberCardIcon"
            class="member-info-icon"
            aria-hidden="true"
          >{{ memberCardIconText }}</div>
          <div class="member-info-main">
            <div class="member-info-title">{{ mineConfig.memberCardTitle || '会员中心' }}</div>
            <!--
              2026-10-29（lx：未登录态渲染了无意义的「会员等级」标签）：
              等级只在**已登录**且开启「显示等级」时才有意义；未登录态直接不渲染，
              避免出现「会员等级」这种对访客没有任何信息量的占位胶囊。
            -->
            <div
              v-if="effectiveLoggedIn && mineConfig.userProfile.showMemberLevel"
              class="member-info-level"
            >
              {{ loggedInLevelLabel }}
            </div>
            <div class="member-info-benefits">{{ memberBenefitsLine }}</div>
          </div>
          <!-- 会员卡 CTA：次级权益引导样式（与顶部主登录按钮拉开层级） -->
          <button
            v-if="memberCtaText"
            class="member-cta"
            :class="{ 'member-cta--login': !effectiveLoggedIn }"
            type="button"
            @click="onMemberCtaClick"
          >{{ memberCtaText }}<span v-if="!effectiveLoggedIn" class="member-cta__arrow" aria-hidden="true">›</span></button>
        </div>

        <!--
          以下三块与小程序 `miniapp/pages/mine/mine.wxml` 一一对应：
          快捷四宫格 .mn-quick / 继续学习 .mn-cont / 我的星球 .mn-pl。
          「我的」是固定模板，后台只改文案与开关，所以预览必须照着真机的版式画；
          改 mine.wxml 时请同步这里，否则后台与真机又会漂开。
        -->
        <div v-if="modules.quickAccess" class="mine-quick">
          <div v-for="q in MINE_QUICK_ITEMS" :key="q.label" class="mine-quick__it">
            <span v-if="mineConfig.showMenuIcons" class="mine-quick__ic">{{ q.icon }}</span>
            <span class="mine-quick__tx">{{ q.label }}</span>
          </div>
        </div>

        <div v-if="modules.continueLearn" class="mine-block">
          <div class="mine-block__t"><span class="mine-block__h">继续学习</span></div>
          <div v-if="effectiveLoggedIn && previewLearnItem" class="mine-cont__it">
            <span class="mine-cont__im" />
            <span class="mine-cont__main">
              <span class="mine-cont__name">{{ previewLearnItem.title }}</span>
              <span class="mine-cont__pt">已购买 · 点此继续</span>
            </span>
            <span class="mine-cont__go">继续</span>
          </div>
          <div v-else class="mine-block__empty">
            {{ effectiveLoggedIn ? '还没有在学的课程' : '登录后同步学习进度' }}
          </div>
        </div>

        <div v-if="modules.myPlanet" class="mine-block">
          <div class="mine-block__t">
            <span class="mine-block__h">我的星球</span>
            <span class="mine-block__a">进入 ›</span>
          </div>
          <div v-if="effectiveLoggedIn && previewPlanetItem" class="mn-pl__it mine-pl__it--preview">
            <span class="mn-pl__lg">{{ planetIconText }}</span>
            <span class="mn-pl__meta">
              <span class="mn-pl__name">{{ previewPlanetItem.title || '暖阁星球' }}</span>
              <span class="mn-pl__p">本星球会员有效</span>
            </span>
            <span v-if="previewPlanetItem.remainDays != null" class="mn-pl__rt">
              <span class="mn-pl__rb">剩余 {{ previewPlanetItem.remainDays }} 天</span>
            </span>
          </div>
          <div v-else class="mine-block__empty">
            {{ effectiveLoggedIn ? '尚未开通本星球会员' : '登录后查看已加入的星球' }}
          </div>
        </div>

        <!-- 菜单：每个分组一张独立卡片，与小程序 mine.wxml 的 .mn-menu 循环一致 -->
        <div
          v-for="group in visibleMenuGroups"
          :key="group.name"
          class="menu-card"
        >
          <div class="preview-menu-list">
            <div
              v-for="item in group.items"
              :key="item.id"
              class="preview-menu-row"
              :class="{ 'preview-menu-row--clickable': isSettingsMenuItem(item) && effectiveLoggedIn }"
              @click="onMenuItemClick(item)"
            >
              <MenuIconDisplay
                v-if="mineConfig.showMenuIcons"
                class="menu-icon"
                :icon="item.icon"
                :size="26"
              />
              <span class="menu-text">{{ item.title }}</span>
              <span class="menu-chevron">›</span>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { PREVIEW_LOGIN_SHEET_API } from '@/utils/preview-phone-overlay'
import type { MinePageConfig, MineMenuItem, ThemeConfig, OrderTabKey } from '@/types/miniapp'
import {
  ORDER_TAB_KEYS,
  ORDER_TAB_ICONS,
  DEFAULT_ORDER_QUICK_ACCESS,
  resolveMineStyleKey,
  resolveMineModules,
  resolveMineEffectiveTheme,
  normalizeMineVisibleOn,
  normalizeMineHeaderStyle,
  normalizeMineCardStyle,
} from '@/types/miniapp'
import MenuIconDisplay from './MenuIconDisplay.vue'
import { resolveMenuIconEmoji } from './menuIconEmoji'
// 页面视觉令牌（唯一真相源，与 miniapp/pages/mine/mine.wxss 的 AUTO 块对锁）
import { MINE_ICON_KEYS, minePaletteVars } from './minePalette'
// 页面版式目录（结构维度：classic / simple / creator）
import { normalizeMinePageStyle } from './minePageStyles'

/**
 * 预览身份态（1.30 新增）。
 * 与小程序端 `isLoggedIn` + `memberActive` 两个布尔量一一对应：
 * guest=都没登录；loggedin=已登录非会员；member=已登录且会员有效。
 */
export type MineIdentity = 'guest' | 'loggedin' | 'member'

/** 与 miniapp/pages/mine/mine.js 的 EMPTY_STATS、mine.wxml 的 .mn-quick 保持一致 */
const MINE_STAT_LABELS = ['收藏', '笔记', '关注', '暖豆']
/**
 * 快捷四宫格。
 * 🔴 2026-10-11：图标不再**写死 emoji**（原为 ⭐️/🕘/📘/💬，与菜单图标两套来源、
 *    字号与视觉重量都不齐 —— 需求说的「混杂 Emoji」）。
 *    现在 key 取自 `MINE_ICON_KEYS`，经与端上同一张表 `MENU_ICON_EMOJI` 降级，
 *    并与端上一样套统一的圆角图标容器。
 */
const MINE_QUICK_ITEMS = [
  { iconKey: MINE_ICON_KEYS.quickFavorite, label: '我的收藏' },
  { iconKey: MINE_ICON_KEYS.quickHistory, label: '浏览历史' },
  { iconKey: MINE_ICON_KEYS.quickLibrary, label: '已购内容' },
  { iconKey: MINE_ICON_KEYS.quickNotice, label: '消息' },
].map((q) => ({ ...q, icon: resolveMenuIconEmoji(q.iconKey) }))

const NICKNAME_MAX_LEN = 10

const props = defineProps<{
  mineConfig: MinePageConfig
  theme: Pick<ThemeConfig, 'primaryColor' | 'secondaryColor'>
  /**
   * 预览身份态（1.30 新增）：
   * - guest：未登录
   * - loggedin：已登录非会员
   * - member：会员
   * 不传时回落到旧的 previewLoggedIn 双态模型，保证 pages.vue 等既有调用方不受影响。
   */
  identity?: MineIdentity
  /** 已登录态的统计数值预览（仅预览用，真机读 /mp/mine/overview） */
  previewStats?: Record<string, string>
  /** 已登录态的「继续学习」条目 */
  previewLearnItem?: { title?: string } | null
  /** 已登录态的「我的星球」条目 */
  previewPlanetItem?: { title?: string; remainDays?: number | null } | null
}>()

const emit = defineEmits<{
  'update:previewNickname': [value: string]
  'update:previewAvatar': [value: string]
  'update:previewPhone': [value: string]
  'update:previewEmail': [value: string]
}>()

/** 仅预览态切换，非真实登录；由外层 chrome 控制 */
const previewLoggedIn = defineModel<boolean>('previewLoggedIn', { default: false })

/** 三态身份：guest / loggedin / member。显式传 identity 时优先。 */
const identity = computed<MineIdentity>(() => {
  const raw = String(props.identity || '')
  if (raw === 'guest' || raw === 'loggedin' || raw === 'member') return raw
  return previewLoggedIn.value ? 'loggedin' : 'guest'
})

/** 会员态：会员卡的权益文案与 CTA 走会员口径 */
const isMemberIdentity = computed(() => identity.value === 'member')

/**
 * 「是否已登录」的实际取值。
 * 旧的 `previewLoggedIn` 是 defineModel（外层可 v-model 写回），
 * 这里收敛成一个 computed：identity 显式传值优先，否则回落到旧双态模型，
 * 保证 pages.vue / pages.vue 悬停预览等既有调用方不传 identity 也照常工作。
 */
const effectiveLoggedIn = computed(() => identity.value !== 'guest')

watch(
  effectiveLoggedIn,
  (v) => {
    // 外部切到 guest 时把旧 model 一起归位，避免两套状态打架
    if (!v && previewLoggedIn.value) previewLoggedIn.value = false
    // 登录成功回调：从任意态切到「已登录非会员」
    if (v && identity.value === 'guest') previewLoggedIn.value = true
  },
  { immediate: true },
)

const showProfileEdit = ref(false)
const loginSheetApi = inject(PREVIEW_LOGIN_SHEET_API, null)

onMounted(() => {
  loginSheetApi?.setCompleteHandler(() => {
    previewLoggedIn.value = true
  })
})

onUnmounted(() => {
  loginSheetApi?.setCompleteHandler(null)
})
const editNickname = ref('')
const editAvatar = ref('')
const editPhone = ref('')
const editEmail = ref('')
const avatarFileInput = ref<HTMLInputElement | null>(null)

/**
 * 生效主题色 —— 与小程序端 `system.js` 的 resolveMineEffectiveTheme 同源同语义。
 * themeSource=inherit（默认）时忽略 mineConfig.themeColor，一律用全局品牌色。
 */
const effectiveTheme = computed(() =>
  resolveMineEffectiveTheme(
    {
      themeSource: props.mineConfig.themeSource,
      themeColor: props.mineConfig.themeColor,
      themeColorSecondary: props.mineConfig.themeColorSecondary,
    },
    props.theme,
  ),
)

/** 模块显隐：缺字段按 true（= 线上现状） */
const modules = computed(() => resolveMineModules(props.mineConfig.modules))

/** 头部配色：gradient（线上现状）| solid */
const headerStyle = computed(() => normalizeMineHeaderStyle(props.mineConfig.headerStyle))

/** 卡片样式：shadow（线上现状）| flat | outline */
const cardStyle = computed(() => normalizeMineCardStyle(props.mineConfig.cardStyle))

/**
 * 页面根节点：注入生效品牌色变量（用于**强调**）+ 页面视觉令牌。
 *
 * 🔴 2026-10-11 修：`--mn-page-bg` 原来是**死变量** ——
 *    `.mine-page-body` 写了 `background: var(--mn-page-bg, #f7f4f1)`，
 *    但全文件没有任何地方注入它 → 预览**永远**显示 `#f7f4f1`，
 *    而真机是 `--bg` = `#fdf6ec`（或页面级 `pageBackgroundColor`）。
 *    同一份配置，两端底色就不一样。
 *    现在：默认由令牌给出（#FCF5EA），页面级背景色显式配了才覆盖 —— 与端上
 *    「pageBackgroundColor 为空则跟随底色」的口径一致。
 */
const pageRootStyle = computed(() => {
  const pageBg = String(props.mineConfig.pageBackgroundColor || '').trim()
  return {
    '--mine-brand': effectiveTheme.value.primary,
    '--mine-brand-2': effectiveTheme.value.secondary,
    // 页面令牌（底色/卡片/文字/辅助/强调/圆角/间距）—— 与端上同名同值
    ...minePaletteVars(),
    ...(pageBg ? { '--mn-page-bg': pageBg } : {}),
  }
})

/** 统计数值：已登录时可由外部注入预览值，未登录/未注入显示占位「—」 */
function statValue(label: string): string {
  if (!effectiveLoggedIn.value) return '—'
  const v = props.previewStats?.[label]
  return v == null || v === '' ? '—' : String(v)
}

/**
 * 可见菜单：先过 enabled，再过条件显示（visibleOn）。
 * 端上 `_menuGroupsFromConfig` 用同一套口径（always/login/member）；
 * 两边都只做「界面隐藏」，needLogin 的登录校验仍保留在端上 onMenuRowTap 里。
 */
const visibleMenuGroups = computed(() => {
  const groups: Array<{ name: string; items: MineMenuItem[] }> = []
  const map = new Map<string, MineMenuItem[]>()
  for (const item of props.mineConfig.menuItems || []) {
    if (item.enabled === false) continue
    const rule = normalizeMineVisibleOn(item.visibleOn)
    if (rule === 'login' && !effectiveLoggedIn.value) continue
    if (rule === 'member' && !isMemberIdentity.value) continue
    const name = String(item.group || '').trim() || '更多'
    if (!map.has(name)) {
      map.set(name, [])
      groups.push({ name, items: map.get(name)! })
    }
    map.get(name)!.push(item)
  }
  return groups
})

/** 扁平菜单列表（部分旧逻辑只需要平铺结果时用） */
const visibleMenuItems = computed(() => visibleMenuGroups.value.flatMap((g) => g.items))

const showDecorBackground = computed(() => props.mineConfig.showDecorBackground !== false)

const styleKey = computed(() => resolveMineStyleKey(props.mineConfig))

/**
 * 页面**版式**键 —— 结构维度（classic / simple / creator）。
 *
 * 🔴 与上一行的 `styleKey`（**配色皮肤** warm / basic / member）完全不是一回事：
 *    `styleKey` 管配色，`layoutKey` 管结构；两者可任意组合。
 * 端上 `mine.wxml` 按 `mineTemplate` 走三个真实结构分支，预览必须跟着走 ——
 * 否则运营选了「简约版式」，右侧还是渐变大头图，等于所见非所得。
 */
const layoutKey = computed(() => normalizeMinePageStyle(props.mineConfig.template))

const loggedInLevelLabel = computed(() => {
  const custom = (props.mineConfig.userProfile.memberLevelLabel || '').trim()
  if (custom && custom !== '会员等级') return custom
  return styleKey.value === 'member' ? '黄金会员' : (styleKey.value === 'warm' ? '常读者' : '普通会员')
})

const loggedInSubtitle = computed(() => '会员至：2027-02-03')

const nicknameError = computed(() => {
  if (editNickname.value.length > NICKNAME_MAX_LEN) {
    return `昵称不能超过${NICKNAME_MAX_LEN}个字`
  }
  return ''
})

const phoneSoftTip = computed(() => {
  const p = editPhone.value.trim()
  if (!p) return ''
  const digits = p.replace(/\D/g, '')
  if (/[a-zA-Z]/.test(p) || digits.length < 7 || digits.length > 15) {
    return '手机号格式可能不正确'
  }
  return ''
})

const emailSoftTip = computed(() => {
  const e = editEmail.value.trim()
  if (!e) return ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
    return '邮箱格式可能不正确'
  }
  return ''
})

const canSaveProfile = computed(() => {
  const nick = editNickname.value.trim()
  return nick.length > 0 && nick.length <= NICKNAME_MAX_LEN && !nicknameError.value
})

/** 配置面板「预览昵称」变更时，若未在编辑态则保持本地草稿一致 */
watch(
  () => props.mineConfig.previewNickname,
  (v) => {
    if (!showProfileEdit.value) {
      editNickname.value = String(v ?? '微信用户')
    }
  },
)

watch(
  () => [props.mineConfig.previewAvatar, props.mineConfig.previewPhone, props.mineConfig.previewEmail] as const,
  ([avatar, phone, email]) => {
    if (!showProfileEdit.value) {
      editAvatar.value = String(avatar ?? '')
      editPhone.value = String(phone ?? '')
      editEmail.value = String(email ?? '')
    }
  },
)

function openProfileEdit() {
  if (!effectiveLoggedIn.value) {
    openLoginSheet()
    return
  }
  editNickname.value = String(props.mineConfig.previewNickname ?? '微信用户')
  editAvatar.value = String(props.mineConfig.previewAvatar ?? '')
  editPhone.value = String(props.mineConfig.previewPhone ?? '')
  editEmail.value = String(props.mineConfig.previewEmail ?? '')
  showProfileEdit.value = true
}

function openLoginSheet() {
  loginSheetApi?.open()
}

function closeProfileEdit() {
  showProfileEdit.value = false
}

function onNicknameInput(e: Event) {
  editNickname.value = (e.target as HTMLInputElement).value
}

function onPhoneInput(e: Event) {
  editPhone.value = (e.target as HTMLInputElement).value
}

function onEmailInput(e: Event) {
  editEmail.value = (e.target as HTMLInputElement).value
}

function triggerAvatarPick() {
  avatarFileInput.value?.click()
}

function onAvatarFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files && input.files[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    editAvatar.value = String(reader.result || '')
  }
  reader.readAsDataURL(file)
  input.value = ''
}

function saveProfileEdit() {
  if (!canSaveProfile.value) return
  const nick = editNickname.value.trim()
  emit('update:previewNickname', nick)
  emit('update:previewAvatar', editAvatar.value)
  emit('update:previewPhone', editPhone.value.trim())
  emit('update:previewEmail', editEmail.value.trim())
  editNickname.value = nick
  showProfileEdit.value = false
}

function isSettingsMenuItem(item: MineMenuItem): boolean {
  const title = (item.title || '').trim()
  const icon = (item.icon || '').toLowerCase()
  const url = (item.url || '').toLowerCase()
  return (
    title === '设置' ||
    title.includes('设置') ||
    icon.includes('gear') ||
    icon.includes('setting') ||
    url.includes('setting')
  )
}

/** 预览专用：已登录时点「设置」切到未登录（只改预览态，非真实退出） */
function onMenuItemClick(item: MineMenuItem) {
  if (effectiveLoggedIn.value && isSettingsMenuItem(item)) {
    previewLoggedIn.value = false
  }
}

/**
 * 会员卡权益文案：会员身份走会员口径，
 * 已登录非会员走成长值口径，未登录走引导开通口径。
 */
const memberBenefitsLine = computed(() => {
  if (isMemberIdentity.value) {
    if (styleKey.value === 'member') {
      return '专属折扣 · 积分加速 · 优先预约'
    }
    if (styleKey.value === 'warm') {
      return '星球通行 · 精选资料 · 共读陪伴'
    }
    return '专属折扣 · 积分加速 · 优先预约'
  }
  if (effectiveLoggedIn.value) {
    if (styleKey.value === 'member') {
      return '专属折扣 · 积分加速 · 优先预约'
    }
    if (styleKey.value === 'warm') {
      return '星球通行 · 精选资料 · 共读陪伴'
    }
    return '成长值 320 · 距下一等级还差 180'
  }
  if (styleKey.value === 'member') {
    return '专属折扣 · 积分加速 · 优先预约'
  }
  if (styleKey.value === 'warm') {
    return '开通会员解锁星球与精选资料'
  }
  return '登录后查看会员权益与成长进度'
})

/**
 * 会员卡图标：与小程序 `mine.wxml` 的 `.mn-vip__ic` 保持一致。
 * 小程序是**硬编码 emoji 🎫**，不读配置；这里跟随它，保证预览 = 真机。
 */
/** 会员卡图标：与端上同一张图标表（改前这里写死 🎫，端上也写死 🎫 —— 现在同源） */
const memberCardIconText = resolveMenuIconEmoji(MINE_ICON_KEYS.memberCard)
const planetIconText = resolveMenuIconEmoji(MINE_ICON_KEYS.planet)
const settingsIconText = resolveMenuIconEmoji(MINE_ICON_KEYS.settings)
const showMemberCardIcon = computed(() => modules.value.memberCard && props.mineConfig.showMemberCard !== false)

/**
 * 会员卡右侧 CTA 文案。
 *
 * 🔴 2026-10-29（lx：未登录预览出现两个一模一样的「登录」按钮）：
 *   改前未登录分支直接复用 `mineConfig.loginButtonText` —— 而该字段同时驱动
 *   顶部「用户头部」的主登录按钮，于是上下相邻渲染出两个同款橙色实心「登录」。
 *   现在**只读 `memberCardButtonText`**，缺省 `去开通`；
 *   ⛔ 无论如何都不回落登录按钮文案（那是顶部唯一主 CTA 的专属文案）。
 */
const memberCtaText = computed(() => {
  // 已登录 / 会员身份：引导看权益
  if (isMemberIdentity.value || effectiveLoggedIn.value) return '查看权益'
  const raw = (props.mineConfig.memberCardButtonText || '').trim()
  return raw || '去开通'
})

/** 预览与真机一致：点登录唤起半屏 login-sheet */
function onMemberCtaClick() {
  if (!effectiveLoggedIn.value) {
    openLoginSheet()
  }
}

/**
 * 头像区的设置入口。
 * 端上 `catchtap="onSettingsTap"` 跳到设置页；预览没有真跳转，
 * 这里与菜单里「设置」项走同一套点击行为（保持「预览 = 真机」的语义一致）。
 */
function onSettingsTap() {
  const item = visibleMenuItems.value.find((it) => isSettingsMenuItem(it))
  if (item) {
    onMenuItemClick(item)
    return
  }
  ElMessage.info('预览：设置页在小程序里由菜单里的「设置」项进入')
}

function tabLabel(key: OrderTabKey): string {
  const labels = props.mineConfig.orderQuickAccess.tabLabels as Partial<Record<OrderTabKey, string>> & { refund?: string }
  if (key === 'completed') {
    const raw = labels.completed || labels.refund
    if (!raw || raw === '退换/售后') return DEFAULT_ORDER_QUICK_ACCESS.tabLabels.completed
    return raw
  }
  return labels[key] || DEFAULT_ORDER_QUICK_ACCESS.tabLabels[key]
}

const mineAccentColors = computed(() => {
  const mc = props.mineConfig as unknown as Record<string, unknown>
  return {
    primary: effectiveTheme.value.primary || props.theme.primaryColor,
    secondary: effectiveTheme.value.secondary || props.theme.secondaryColor,
    flat: mc.style === 'flat',
    outline: mc.style === 'outline',
  }
})

/**
 * 会员卡内联样式。
 *
 * 🔴 2026-10-11 改版：会员中心必须是**独立浅色卡片**，不再与头部融为一体。
 *    改前这里在 `flat` 档下把会员卡背景铺成品牌主色（`background: primary`），
 *    `outline` 档写死 `#ffffff` + `#d7dde6` 描边 —— 都是**绕过页面令牌的写死值**，
 *    与端上 `.mn-vip`（深色渐变 + 金色 CTA）又是第三套。
 *    现在：只下发两个强调色变量，底色/描边/阴影/圆角一律由页面令牌决定
 *    （与端上 `.mn-vip` 逐条对齐）。
 */
const memberCardStyle = computed(() => {
  const { primary, secondary } = mineAccentColors.value
  return {
    '--mine-accent': primary,
    '--mine-accent-2': secondary,
  }
})
</script>

<style scoped lang="scss">
.mine-page-preview {
  position: relative;
  animation: fadeIn 0.2s;
}

/*
 * 顶部装饰（2026-10-11 改版）
 * -----------------------------------------------------------------------
 * 🔴 改前是 220px 高的**整片渐变块**，且按皮肤写死三套色
 *    （warm `#7c2d12→#b45309→#d97706` / basic 蓝紫 / member 铂金），
 *    端上又是第四套（`linear-gradient(150deg, brand-dark, brand 58%, accent)`）——
 *    同一份配置，两端头部完全是两种东西。
 *    现在：装饰只剩顶部一条**极轻的强调色柔光**（令牌驱动），
 *    不再承担「头部底色」的角色；`showDecorBackground` 仍有意义（开/关这层柔光）。
 */
.mine-decor {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 120px;
  z-index: 0;
  pointer-events: none;
  user-select: none;
  background: linear-gradient(
    180deg,
    var(--mn-accent-soft) 0%,
    rgba(252, 235, 223, 0.45) 46%,
    rgba(252, 245, 234, 0) 100%
  );
}

/* 皮肤差异交给强调色令牌，装饰层不再各自写死色板 */
.mine-decor--basic,
.mine-decor--warm,
.mine-decor--member {
  background: linear-gradient(
    180deg,
    var(--mn-accent-soft) 0%,
    color-mix(in srgb, var(--mn-accent-soft) 45%, transparent) 46%,
    transparent 100%
  );
}

.mine-page-body {
  position: relative;
  z-index: 1;
  overflow: visible;
  /*
   * 顶部避让带 = 状态栏 + 导航栏（胶囊所在）；左右 = 页面留白。
   * 🔴 端上顶部量由 `getNavLayout().totalHeight` 实测给出（pages/mine/mine 是
   *    navigationStyle:"custom"，胶囊浮在页面上）；预览里没有真实胶囊，
   *    用同一量级的常量表达这条避让带 —— 改端上口径时这里要同步。
   * 🔴 这类「横向上距离」统一记在**容器 padding**上，卡片自身不再带左右 margin ——
   *    两处都留就是双重留白（本仓已记录过同类事故）。
   */
  padding: 64px var(--mn-gutter) 0;
  min-height: 100%;
  /* 页面底色：令牌默认值；页面级 pageBackgroundColor 由 pageRootStyle 覆盖同名变量 */
  background: var(--mn-page-bg);
  color: var(--mn-ink);
}

/* 装饰背景开启时：顶部避让带略高，给柔光留出空间 */
.mine-page-body--decor {
  padding-top: 72px;
}

/* ===== 1.30 主题继承 / 卡片样式 ===== */
/*
 * 头部 solid：**不再铺品牌色**（改前是 `background: var(--mine-brand)` ——
 * 正是需求要干掉的「大面积深橙色头部」）。现在它只决定头像区
 * 「是一张浅色卡还是一片留白」，与端上 `.mn-header--solid .mn-hero` 同步。
 */
.mine-header--solid .profile-row {
  padding: 14px;
  background: var(--mn-card-bg) !important;
  background-image: none !important;
  border: 1px solid var(--mn-line);
  border-radius: var(--mn-radius);
  box-shadow: var(--mn-card-shadow);
}
/* 卡片 flat：去掉阴影，仅靠底色与描边分区（与端上 .mn-card--flat 同） */
.mine-card--flat .member-info-card,
.mine-card--flat .menu-card,
.mine-card--flat .mine-quick,
.mine-card--flat .mine-block,
.mine-card--flat .mine-stats,
.mine-card--flat .profile-row {
  box-shadow: none !important;
}
/* 卡片 outline：浅底 + 弱描边、无阴影（令牌驱动，不再写死 #e3e8f0） */
.mine-card--outline .menu-card,
.mine-card--outline .mine-quick,
.mine-card--outline .mine-block,
.mine-card--outline .mine-stats,
.mine-card--outline .member-info-card {
  background: var(--mn-card-bg);
  border: 1px solid var(--mn-line);
  box-shadow: none;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

.profile-edit {
  min-height: 100%;
  background: #f5f6f8;
  animation: fadeIn 0.2s;
}

.profile-edit-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 44px;
  padding: 0 8px;
  background: #fff;
  border-bottom: 1px solid #eef0f3;
}

.profile-edit-back {
  width: 36px;
  height: 36px;
  border: none;
  background: transparent;
  font-size: 28px;
  line-height: 1;
  color: #1f2937;
  cursor: pointer;
  display: grid;
  place-items: center;
  padding: 0;
}

.profile-edit-title {
  flex: 1;
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  color: #1f2937;
}

.profile-edit-nav-spacer {
  width: 36px;
  flex-shrink: 0;
}

.profile-edit-body {
  padding: 28px 20px 24px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 20px;
}

.profile-edit-avatar-btn {
  position: relative;
  width: 72px;
  height: 72px;
  margin: 0 auto;
  padding: 0;
  border: 2px solid var(--mn-line);
  border-radius: 50%;
  background: var(--mn-card-bg-soft);
  cursor: pointer;
  overflow: hidden;
  display: grid;
  place-items: center;
}

.profile-edit-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.profile-edit-avatar-fallback {
  font-size: 34px;
  line-height: 1;
}

.profile-edit-avatar-cam {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgba(23, 105, 255, 0.92);
  color: #fff;
  font-size: 12px;
  display: grid;
  place-items: center;
  line-height: 1;
  border: 2px solid #fff;
}

.profile-edit-avatar-file {
  display: none;
}

.profile-edit-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.profile-edit-label {
  font-size: 13px;
  font-weight: 600;
  color: #475569;
}

.profile-edit-input {
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--mn-line);
  border-radius: 8px;
  font-size: 14px;
  color: var(--mn-ink);
  background: var(--mn-card-bg);
  outline: none;

  &:focus {
    border-color: var(--color-primary);
  }
}

.profile-edit-input--error {
  border-color: #ef4444;

  &:focus {
    border-color: #ef4444;
  }
}

.profile-edit-input--warn {
  border-color: #f59e0b;

  &:focus {
    border-color: #f59e0b;
  }
}

.profile-edit-tip {
  font-size: 12px;
  color: #ef4444;
  line-height: 1.3;
}

.profile-edit-soft {
  font-size: 12px;
  color: var(--mn-accent);
  line-height: 1.3;
}

.profile-edit-hint {
  font-size: 12px;
  color: #94a3b8;
  line-height: 1.3;
}

.profile-edit-save {
  margin-top: 8px;
  height: 42px;
  border: none;
  border-radius: 99px;
  background: var(--color-primary);
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

/* =====================================================================
 * 紧凑头像区（2026-10-11 改版）
 * ---------------------------------------------------------------------
 * 🔴 改前：`.profile-row--on-decor` 走白字、叠在 220px 品牌色装饰块上；
 *    `--plain` 又是写死的 `#1f2937` + `#e8eef7` 头像底 —— 两套值都与真机无关。
 *    现在统一为紧凑头像区：坐在页面底色上、文字与描边走令牌（--mn-*），
 *    强调色只给「独立登录按钮」一处。
 * ===================================================================== */
.profile-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 0 0;
  color: var(--mn-ink);
}

.profile-row--clickable {
  cursor: pointer;
  user-select: none;
}

/* 头部容器形态由 headerStyle 决定（见 .mine-header--solid）：
   两个历史类名都收敛到同一套令牌值，避免「同选择器两份定义」。 */
.profile-row--on-decor,
.profile-row--plain {
  color: var(--mn-ink);
}

.profile-row--on-decor.profile-row--member .user-title,
.profile-row--on-decor.profile-row--member .user-subtitle,
.profile-row--on-decor.profile-row--member .user-expire-chevron,
.profile-row--on-decor.profile-row--warm .user-title,
.profile-row--on-decor.profile-row--warm .user-subtitle,
.profile-row--on-decor.profile-row--warm .user-expire-chevron {
  color: var(--mn-ink);
}

.user-avatar {
  width: 52px;
  height: 52px;
  background: var(--mn-card-bg-soft);
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 24px;
  flex-shrink: 0;
  border: 1px solid var(--mn-line);
  box-shadow: none;
  overflow: hidden;
}

/* 紧凑版头像小一号（simple 版式 + 非 creator 的头部） */
.profile-row--compact .user-avatar {
  width: 46px;
  height: 46px;
  font-size: 21px;
}

.user-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.profile-row--plain .user-avatar {
  background: var(--mn-card-bg-soft);
  border-color: var(--mn-line);
  box-shadow: none;
}

.user-info {
  min-width: 0;
  flex: 1;
}

.user-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex-wrap: wrap;
}

.user-title {
  font-size: 16px;
  font-weight: 700;
  display: block;
  line-height: 1.3;
  color: var(--mn-ink);
}

.user-nickname {
  font-size: 12px;
  font-weight: 600;
  margin-top: 3px;
  display: block;
  color: var(--mn-mute);
}

.user-expire-row {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-top: 3px;
  min-width: 0;
}

.user-subtitle {
  font-size: 11px;
  display: block;
  line-height: 1.4;
  color: var(--mn-mute);
}

.user-expire-chevron {
  font-size: 12px;
  line-height: 1;
  flex-shrink: 0;
  color: var(--mn-mute);
}

.profile-row--plain .user-subtitle { color: var(--mn-mute); }

.profile-row--plain .user-expire-chevron { color: var(--mn-mute); }

/* 等级标签：不再按皮肤给 6 套写死配色，统一用页面强调色的浅底 */
.user-level {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  font-size: 10px;
  background: var(--mn-accent-soft);
  color: var(--mn-accent);
  padding: 1px 7px;
  border-radius: 99px;
  font-weight: 600;
  line-height: 1.4;
}

.user-level--basic,
.user-level--warm,
.user-level--member,
.profile-row--plain .user-level,
.profile-row--plain .user-level--basic,
.profile-row--plain .user-level--member {
  background: var(--mn-accent-soft);
  color: var(--mn-accent);
}

/* 独立橙色登录按钮（未登录唯一入口） */
.login-cta {
  flex: none;
  padding: 7px 16px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  color: #fff;
  background: var(--mn-accent);
  border: none;
  border-radius: 999px;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(230, 83, 8, 0.22);
}

/* 头像区的设置入口（已登录时显示，与端上 .mn-hero__set 对齐） */
.profile-set {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  font-family: inherit;
  font-size: 16px;
  color: var(--mn-mute);
  background: var(--mn-card-bg);
  border: 1px solid var(--mn-line);
  border-radius: 999px;
  cursor: pointer;
}

/* =====================================================================
 * 会员中心 = 独立浅色卡片（2026-10-11 改版）
 * ---------------------------------------------------------------------
 * 🔴 改前按皮肤给三套**深色/金属渐变卡**（warm 深棕、basic 蓝紫、member 铂金），
 *    还带 `0 0 6px 2px` 白色内光圈 —— 与「会员中心使用独立浅色卡片，
 *    不与头部融为一体」直接冲突，且和端上 `.mn-vip`（又是第四套）对不上。
 *    现在：一张浅色卡（令牌驱动），强调色只用在 CTA 上；皮肤差异由主题色体现。
 * ===================================================================== */
.member-info-card,
.member-info-card--basic,
.member-info-card--warm,
.member-info-card--member {
  position: relative;
  margin: var(--mn-gap) 0 0;
  padding: 16px;
  border-radius: var(--mn-radius);
  border: 1px solid var(--mn-line);
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--mn-ink);
  background: var(--mn-card-bg);
  box-shadow: var(--mn-card-shadow);
  min-height: 0;
  overflow: hidden;
}

/* 会员版的流光装饰层：浅色卡上不再需要，关闭（保留选择器以覆盖旧规则） */
.member-info-card--member::before {
  content: none;
}

/*
 * 会员卡图标：与端上 `.mn-vip__ic`（68rpx 圆角方 + 图标底，2026-10-11 改版）对齐。
 * ⚠️ 改前这里是「流内的裸 emoji」，端上是「裸 emoji 44rpx」——
 *    两端虽然都是 emoji，但没有统一的承载容器，视觉重量参差。
 */
.member-info-icon,
.member-info-card--basic .member-info-icon,
.member-info-card--warm .member-info-icon,
.member-info-card--member .member-info-icon {
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  font-size: 17px;
  line-height: 1;
  align-self: center;
  margin-right: 0;
  border-radius: 10px;
  background: var(--mn-icon-chip-bg);
}

.member-info-main {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
}

.member-info-title,
.member-info-card--member .member-info-title {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: var(--mn-ink);
  background: none;
  -webkit-text-fill-color: currentColor;
}

.member-info-level,
.member-info-card--member .member-info-level {
  display: inline-block;
  margin-top: 6px;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 99px;
  background: var(--mn-accent-soft);
  color: var(--mn-accent);
}

.member-info-benefits,
.member-info-card--member .member-info-benefits,
.member-info-card--warm .member-info-benefits {
  margin-top: 8px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--mn-mute);
  opacity: 1;
}

.member-cta,
.member-info-card--member .member-cta,
.member-info-card--warm .member-cta {
  position: relative;
  z-index: 2;
  flex-shrink: 0;
  margin-top: 0;
  padding: 7px 14px;
  background: var(--mn-accent);
  color: #fff;
  border: none;
  border-radius: 99px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 2px 8px rgba(230, 83, 8, 0.2);
}

/*
 * 2026-10-29（lx：未登录态两个一模一样的「登录」按钮、主次不分）：
 * 未登录时会员卡 CTA 降级为**次级权益引导**——
 * 暖金浅底 + 细描边 + 深字 + 右侧箭头，与顶部品牌主色实心胶囊形成明确层级差。
 * 只在未登录分支生效（已登录/会员态仍走上面的实心样式）。
 */
.member-cta--login,
.member-info-card--warm .member-cta--login,
.member-info-card--member .member-cta--login {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 6px 12px;
  color: #8a5a1e;
  background: rgba(255, 252, 245, 0.92);
  border: 1px solid rgba(180, 130, 60, 0.42);
  box-shadow: none;
  font-weight: 600;
}

.member-cta--login:hover {
  background: #fff8ec;
  border-color: rgba(180, 130, 60, 0.68);
}

.member-cta__arrow {
  font-size: 13px;
  line-height: 1;
  opacity: 0.72;
}

.mine-card--outline {
  background: var(--mn-card-bg) !important;
  color: var(--mn-ink) !important;
  border: 1px solid var(--mn-line) !important;
  box-shadow: var(--mn-card-shadow) !important;
}

.mine-card--outline .member-info-level {
  background: #f1f5f9;
  color: #475569;
}

.mine-card--outline .member-info-benefits {
  opacity: 1;
  color: #64748b;
}

.mine-card--outline .member-cta {
  background: #fff;
  border: 1.5px solid var(--mine-accent, #334155);
  color: var(--mine-accent, #334155);
  box-shadow: none;
}

.order-card {
  margin: 12px;
  padding: 14px 12px 10px;
  background: var(--mn-card-bg);
  border-radius: var(--mn-radius);
  box-shadow: var(--mn-card-shadow);
  border: 1px solid var(--mn-line);
}

.order-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  padding: 0 4px;
}

.order-card-title {
  font-size: 14px;
  font-weight: 600;
  color: #1f2937;
}

.all-orders-link {
  font-size: 12px;
  color: var(--color-primary);
  white-space: nowrap;
}

.order-tabs {
  display: flex;
  gap: 4px;
}

.order-tab-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 4px 2px 8px;
}

.order-tab-icon {
  line-height: 1;
}

.order-tab-label {
  font-size: 11px;
  color: #607187;
  text-align: center;
}

/* 卡片统一：圆角 / 间距 / 弱描边 / 弱阴影（2026-10-11 改版） */
.menu-card {
  margin: var(--mn-gap) 0 0;
  padding: 0 14px;
  background: var(--mn-card-bg);
  border-radius: var(--mn-radius);
  border: 1px solid var(--mn-line);
  box-shadow: var(--mn-card-shadow);
}

.preview-menu-list {
  display: flex;
  flex-direction: column;
}

.preview-menu-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 0;
  border-bottom: 1px solid var(--mn-line);

  &:last-child {
    border-bottom: none;
  }
}

.preview-menu-row--clickable {
  cursor: pointer;
}

/* 菜单图标：与端上 `.mn-menu__ic`（60rpx 圆角方 + 图标底）对齐 */
.menu-icon {
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: var(--mn-icon-chip-bg);
}

.menu-text {
  flex: 1;
  font-size: 14px;
  color: var(--mn-ink);
  text-align: left;
}

.menu-chevron {
  flex-shrink: 0;
  font-size: 16px;
  color: var(--mn-mute);
  line-height: 1;
}

/* 与小程序 mine.wxml 对齐的版式：数据行 / 快捷四宫格 / 内容块 */
.mine-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin-top: var(--mn-gap);
  padding: 12px 4px;
  background: var(--mn-card-bg);
  border: 1px solid var(--mn-line);
  border-radius: var(--mn-radius);
  box-shadow: var(--mn-card-shadow);
}
.mine-stats__item { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.mine-stats__v { font-size: 15px; font-weight: 700; color: var(--mn-ink); }
.mine-stats__l { font-size: 11px; color: var(--mn-mute); }

.mine-quick {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  background: var(--mn-card-bg);
  border: 1px solid var(--mn-line);
  border-radius: var(--mn-radius);
  box-shadow: var(--mn-card-shadow);
  padding: 14px 8px;
  margin: var(--mn-gap) 0 0;
}
.mine-quick__it { display: flex; flex-direction: column; align-items: center; gap: 6px; }
/* 统一图标容器：与端上 `.mn-quick__ic`（76rpx 圆角方 + 图标底）对齐，
   不同 emoji 也有同一尺寸与留白 —— 这就是需求要的「统一图标风格」。 */
.mine-quick__ic {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  background: var(--mn-icon-chip-bg);
  font-size: 18px;
  line-height: 1;
}
.mine-quick__tx { font-size: 11px; color: var(--mn-ink); }

.mine-block {
  background: var(--mn-card-bg);
  border: 1px solid var(--mn-line);
  border-radius: var(--mn-radius);
  box-shadow: var(--mn-card-shadow);
  padding: 14px;
  margin: var(--mn-gap) 0 0;
}
.mine-block__t { display: flex; align-items: center; justify-content: space-between; }
.mine-block__h { font-size: 14px; font-weight: 700; color: var(--mn-ink); }
.mine-block__a { font-size: 12px; color: var(--mn-mute); }
.mine-block__empty {
  margin-top: 10px;
  padding: 18px 0;
  text-align: center;
  font-size: 12px;
  color: var(--mn-mute);
  background: var(--mn-card-bg-soft);
  border-radius: var(--mn-radius-inner);
}

/* ===== 1.30 已登录态：继续学习 / 我的星球 的条目形态 =====
   照着小程序 mine.wxml 的 .mn-cont__it / .mn-pl__it 画，
   后台勾了「已登录」才有机会看到这两个块的真实内容。 */
.mine-cont__it {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}
.mine-cont__im {
  width: 52px;
  height: 40px;
  border-radius: var(--mn-radius-inner);
  flex: none;
  background: var(--mn-card-bg-soft);
}
.mine-cont__main { flex: 1; min-width: 0; }
.mine-cont__name {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: var(--mn-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mine-cont__pt { display: block; margin-top: 4px; font-size: 11px; color: var(--mn-mute); }
.mine-cont__go {
  flex: none;
  font-size: 12px;
  color: #fff;
  background: var(--mn-accent);
  padding: 6px 14px;
  border-radius: 999px;
  font-weight: 600;
}
.mn-pl__it--preview {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--mn-line);
}
.mn-pl__lg {
  width: 40px;
  height: 40px;
  border-radius: var(--mn-radius-inner);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  background: var(--mn-icon-chip-bg);
  flex: none;
}
.mn-pl__meta { flex: 1; min-width: 0; }
.mn-pl__name { display: block; font-size: 13px; font-weight: 600; color: var(--mn-ink); }
.mn-pl__p { display: block; margin-top: 3px; font-size: 11px; color: var(--mn-mute); }
.mn-pl__rt { margin-left: auto; text-align: right; flex: none; }
.mn-pl__rb { display: block; font-size: 11px; font-weight: 700; color: var(--mn-accent); }

/* ═══════════════════════════════════════════════════════════════════════
 * 页面版式（**结构**维度，2026-10-07 补充需求；2026-10-11 随紧凑头部调整）
 * -----------------------------------------------------------------------
 * 🔴 这里的 `mine-layout--*` 与上面的 `styleKey`（配色皮肤 warm/basic/member）
 *    是两个独立维度，别互相顶替。
 *
 * 结构差异**逐条对齐端上 mine.wxml / mine.wxss 的实际实现**：
 *   · classic → 紧凑头像区 + 数据条独立成条
 *   · simple  → 紧凑单行头（无卡、头像更小）+ **无数据条**
 *   · creator → 横向头卡 + 数据条内嵌卡内
 * 🔴 2026-10-11：三套版式都**不再铺品牌色头图**（需求「去掉大面积深橙色头部」），
 *    头部统一坐在页面底色上；颜色一律令牌化，不再有「给渐变写的白字」。
 * ═══════════════════════════════════════════════════════════════════════ */

/* 简约：紧凑单行、头像小一号；头部无底色（与端上 .mn-hero--simple 同） */
.mine-layout--simple .profile-row {
  padding: 2px 0 0;
  gap: 10px;
}

/* 创作者：横向头卡（浅色卡 + 弱描边），与端上 .mn-hero--creator 的卡对齐 */
.mine-layout--creator .profile-row {
  margin: 0;
  padding: 12px;
  background: var(--mn-card-bg);
  border: 1px solid var(--mn-line);
  border-radius: var(--mn-radius);
  box-shadow: var(--mn-card-shadow);
}

/* 内嵌数据条：与头卡连成一块（上分隔线），仅 creator 使用 */
.mine-stats--inline {
  display: flex;
  margin: var(--mn-gap) 0 0;
  padding: 10px 0 0;
  background: transparent;
  border: none;
  border-top: 1px solid var(--mn-line);
  border-radius: 0;
  box-shadow: none;
}

.mine-stats--inline .mine-stats__v {
  color: var(--mn-ink);
  opacity: 1;
}
.mine-stats--inline .mine-stats__l {
  color: var(--mn-mute);
}

</style>
