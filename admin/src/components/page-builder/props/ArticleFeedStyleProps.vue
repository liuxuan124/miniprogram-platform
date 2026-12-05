<template>
  <div class="afsp">
    <!--
      🔴 2026-10-07 文章流专属样式面板
      背景：原先「内容 / 样式」是同一个 .vue 里的两个内嵌 el-tab-pane，
      而 PropsPanel 的一级页签只渲染 stylePanelMap[type] + 通用分组，
      文章流没登记 stylePanelMap → 分类导航的 18 个外观维度**一个入口都没有**
      （全部硬编码在渲染器 <style scoped> 里）。现按项目范式抽出独立面板。

      导航形态（tab_style）从内容页**迁出**到这里的第一个分组 ——
      是「移动」不是「复制」：内容页那份已删除，同一属性只在一处可编辑。
    -->

    <!-- ==================== 分类导航 ==================== -->
    <StyleFoldGroup
      v-if="cfg.show_category_tabs"
      v-model:open="navOpen"
      title="分类导航"
      :summary="navSummary"
    >
      <el-form label-width="72px" size="small" class="afsp__form">
        <!-- ---------- 形态（从内容页迁入） ---------- -->
        <el-form-item label="展示形态">
          <div class="afsp-modes">
            <button
              v-for="opt in FEED_TAB_STYLE_OPTIONS"
              :key="opt.value"
              type="button"
              class="afsp-mode"
              :class="{ 'is-on': cfg.tab_style === opt.value }"
              @click="patch({ tab_style: opt.value })"
            >
              <span class="afsp-mode__demo" :class="`is-${opt.value}`"><i /><i /><i /></span>
              <span class="afsp-mode__label">{{ opt.label }}</span>
            </button>
          </div>
          <FieldHint :text="`${styleDesc}。导航的配色与文字与文章卡片**互相独立**，改这里不影响下方卡片。`" />
        </el-form-item>

        <!-- ---------- 导航整体 ---------- -->
        <el-form-item label="导航背景">
          <ColorPickerField
            :model-value="cfg.tab_bg"
            label=""
            placeholder="默认"
            default-value=""
            allow-empty
            @update:model-value="(v: string) => patch({ tab_bg: v })"
          />
          <FieldHint :text="navBgHint" />
        </el-form-item>

        <el-form-item label="内边距">
          <div class="afsp-row2">
            <CompactSliderRow
              :model-value="cfg.tab_padding_x"
              label="左右"
              :min="TAB_PADDING_X.min"
              :max="TAB_PADDING_X.max"
              :step="TAB_PADDING_X.step"
              :fallback="TAB_PADDING_X.fallback"
              @update:model-value="(v: number) => patch({ tab_padding_x: v })"
            />
          </div>
          <div class="afsp-row2">
            <CompactSliderRow
              :model-value="cfg.tab_padding_y"
              label="上下"
              :min="TAB_PADDING_Y.min"
              :max="TAB_PADDING_Y.max"
              :step="TAB_PADDING_Y.step"
              :fallback="TAB_PADDING_Y.fallback"
              @update:model-value="(v: number) => patch({ tab_padding_y: v })"
            />
          </div>
        </el-form-item>

        <el-form-item label="与列表间距">
          <CompactSliderRow
            :model-value="cfg.tab_margin_bottom"
            :min="TAB_MARGIN_BOTTOM.min"
            :max="TAB_MARGIN_BOTTOM.max"
            :step="TAB_MARGIN_BOTTOM.step"
            :fallback="TAB_MARGIN_BOTTOM.fallback"
            @update:model-value="(v: number) => patch({ tab_margin_bottom: v })"
          />
        </el-form-item>

        <el-form-item label="导航圆角">
          <CompactSliderRow
            :model-value="cfg.tab_radius"
            :min="TAB_RADIUS.min"
            :max="TAB_RADIUS.max"
            :step="TAB_RADIUS.step"
            :fallback="TAB_RADIUS.fallback"
            @update:model-value="(v: number) => patch({ tab_radius: v })"
          />
        </el-form-item>

        <el-form-item label="底部分割线">
          <ColorPickerField
            :model-value="cfg.tab_divider_color"
            label=""
            placeholder="不显示"
            default-value=""
            allow-empty
            @update:model-value="(v: string) => patch({ tab_divider_color: v })"
          />
        </el-form-item>

        <!-- ---------- 分类文字 ---------- -->
        <el-form-item label="字号">
          <CompactSliderRow
            :model-value="cfg.tab_font_size"
            :min="TAB_FONT_SIZE.min"
            :max="TAB_FONT_SIZE.max"
            :step="TAB_FONT_SIZE.step"
            :fallback="TAB_FONT_SIZE.fallback"
            @update:model-value="(v: number) => patch({ tab_font_size: v })"
          />
        </el-form-item>

        <el-form-item label="字重">
          <BuilderSegmented
            :model-value="cfg.tab_font_weight"
            block
            :options="FONT_WEIGHT_OPTIONS"
            @update:model-value="(v) => patch({ tab_font_weight: Number(v) })"
          />
        </el-form-item>

        <el-form-item label="未选中色">
          <ColorPickerField
            :model-value="cfg.tab_text_color"
            label=""
            placeholder="默认灰"
            default-value=""
            allow-empty
            @update:model-value="(v: string) => patch({ tab_text_color: v })"
          />
        </el-form-item>

        <!--
          「继承品牌色」开关（治理原来写死的 var(--theme-primary)）。
          开启时下面两行整体置灰并标注「继承中」—— 参考 PlanetFeedStyleProps 的做法。
        -->
        <el-form-item label="选中色">
          <div class="afsp-color-line" :class="{ 'is-inherited': cfg.tab_inherit_brand }">
            <el-switch
              :model-value="cfg.tab_inherit_brand"
              size="small"
              @change="(v) => patch({ tab_inherit_brand: !!v })"
            />
            <span class="afsp-color-line__lab">跟随品牌主色</span>
          </div>
          <FieldHint text="关闭后可给导航单独指定选中色，与品牌色解耦" />
        </el-form-item>

        <el-form-item v-if="!cfg.tab_inherit_brand" label="选中文字">
          <ColorPickerField
            :model-value="cfg.tab_active_color"
            label=""
            placeholder="同未选中"
            default-value=""
            allow-empty
            @update:model-value="(v: string) => patch({ tab_active_color: v })"
          />
        </el-form-item>

        <el-form-item v-if="!cfg.tab_inherit_brand" label="选中背景">
          <ColorPickerField
            :model-value="cfg.tab_active_bg"
            label=""
            placeholder="不铺底"
            default-value=""
            allow-empty
            @update:model-value="(v: string) => patch({ tab_active_bg: v })"
          />
        </el-form-item>

        <!-- ---------- 分类项 ---------- -->
        <el-form-item label="项目间距">
          <CompactSliderRow
            :model-value="cfg.tab_gap"
            :min="TAB_GAP.min"
            :max="TAB_GAP.max"
            :step="TAB_GAP.step"
            :fallback="TAB_GAP.fallback"
            @update:model-value="(v: number) => patch({ tab_gap: v })"
          />
        </el-form-item>

        <el-form-item label="项目内边距">
          <CompactSliderRow
            :model-value="cfg.tab_item_padding_x"
            :min="TAB_ITEM_PADDING_X.min"
            :max="TAB_ITEM_PADDING_X.max"
            :step="TAB_ITEM_PADDING_X.step"
            :fallback="TAB_ITEM_PADDING_X.fallback"
            @update:model-value="(v: number) => patch({ tab_item_padding_x: v })"
          />
        </el-form-item>

        <el-form-item label="项目圆角">
          <CompactSliderRow
            :model-value="cfg.tab_item_radius"
            :min="TAB_ITEM_RADIUS.min"
            :max="TAB_ITEM_RADIUS.max"
            :step="TAB_ITEM_RADIUS.step"
            :fallback="TAB_ITEM_RADIUS.fallback"
            @update:model-value="(v: number) => patch({ tab_item_radius: v })"
          />
        </el-form-item>

        <!--
          下划线专属字段：**只在 underline 形态出现**。
          需求「不同形态按需显示相关字段，避免展示不会生效的配置」。
        -->
        <template v-if="cfg.tab_style === 'underline'">
          <el-form-item label="指示线色">
            <ColorPickerField
              :model-value="cfg.tab_indicator_color"
              label=""
              placeholder="跟随选中文字色"
              default-value=""
              allow-empty
              @update:model-value="(v: string) => patch({ tab_indicator_color: v })"
            />
          </el-form-item>

          <el-form-item label="指示线粗">
            <CompactSliderRow
              :model-value="cfg.tab_indicator_size"
              :min="TAB_INDICATOR_SIZE.min"
              :max="TAB_INDICATOR_SIZE.max"
              :step="TAB_INDICATOR_SIZE.step"
              :fallback="TAB_INDICATOR_SIZE.fallback"
              @update:model-value="(v: number) => patch({ tab_indicator_size: v })"
            />
            <FieldHint text="指示线宽度跟随选中项宽度" />
          </el-form-item>
        </template>

        <!-- ============ 可视化预设（需求四.8） ============ -->
        <el-form-item label="快速预设">
          <div class="afsp-presets">
            <button
              v-for="pr in NAV_PRESETS"
              :key="pr.key"
              type="button"
              class="afsp-preset"
              :title="pr.desc"
              @click="applyPreset(pr)"
            >
              <span class="afsp-preset__name">{{ pr.label }}</span>
            </button>
          </div>
          <FieldHint text="预设只改导航样式，分类与文章数据不动；改完可用左上角撤销" />
        </el-form-item>
      </el-form>
    </StyleFoldGroup>

    <!-- 导航关闭时给一句说明，而不是让运营以为样式丢了 -->
    <div v-else class="afsp-offhint">
      <span>分类导航已关闭，外观配置暂时不生效</span>
      <span class="afsp-offhint__hint">在「内容」页开启「显示分类导航」后，这里会重新出现</span>
    </div>

    <!-- ==================== 文章排版 ==================== -->
    <StyleFoldGroup v-model:open="typoOpen" title="标题与辅助信息" :summary="typoSummary">
      <el-form label-width="72px" size="small" class="afsp__form">
        <el-form-item label="标题字号">
          <CompactSliderRow
            :model-value="cfg.title_font_size"
            :min="TITLE_FONT_SIZE.min"
            :max="TITLE_FONT_SIZE.max"
            :step="TITLE_FONT_SIZE.step"
            :fallback="TITLE_FONT_SIZE.fallback"
            @update:model-value="(v: number) => patch({ title_font_size: v })"
          />
        </el-form-item>

        <el-form-item label="标题加粗">
          <el-switch :model-value="cfg.title_bold" @change="patch({ title_bold: !!$event })" />
          <FieldHint v-if="isMagazine" text="杂志版式的首篇大图标题固定大号加粗，此开关仅影响其余条目" />
        </el-form-item>

        <el-form-item label="标题颜色">
          <ColorPickerField
            :model-value="cfg.title_color"
            label=""
            placeholder="默认"
            default-value=""
            allow-empty
            @update:model-value="(v: string) => patch({ title_color: v })"
          />
        </el-form-item>

        <el-form-item label="摘要颜色">
          <ColorPickerField
            :model-value="cfg.excerpt_color"
            label=""
            @update:model-value="(v: string) => patch({ excerpt_color: v })"
          />
          <FieldHint text="仅在「显示摘要」开启时可见" />
        </el-form-item>

        <el-form-item label="日期字号">
          <CompactSliderRow
            :model-value="cfg.subtitle_font_size"
            :min="SUBTITLE_FONT_SIZE.min"
            :max="SUBTITLE_FONT_SIZE.max"
            :step="SUBTITLE_FONT_SIZE.step"
            :fallback="SUBTITLE_FONT_SIZE.fallback"
            @update:model-value="(v: number) => patch({ subtitle_font_size: v })"
          />
        </el-form-item>

        <el-form-item label="日期颜色">
          <ColorPickerField
            :model-value="cfg.subtitle_color"
            label=""
            @update:model-value="(v: string) => patch({ subtitle_color: v })"
          />
          <FieldHint text="同时作用于日期、来源等辅助文字" />
        </el-form-item>
      </el-form>
    </StyleFoldGroup>

    <!-- ==================== 封面与卡片 ==================== -->
    <StyleFoldGroup v-model:open="coverOpen" title="封面与卡片" :summary="coverSummary">
      <el-form label-width="72px" size="small" class="afsp__form">
        <el-form-item label="封面比例">
          <GridSegmented
            :model-value="cfg.cover_aspect"
            :cols="2"
            aria-label="封面比例"
            :options="FEED_COVER_ASPECT_OPTIONS"
            @update:model-value="(v) => patch({ cover_aspect: v })"
          />
        </el-form-item>

        <el-form-item label="封面圆角">
          <CompactSliderRow
            :model-value="cfg.cover_radius"
            :min="0"
            :max="20"
            :step="1"
            :fallback="8"
            @update:model-value="(v: number) => patch({ cover_radius: v })"
          />
          <FieldHint text="仅作用于封面图；卡片自身圆角在下方单独设置" />
        </el-form-item>

        <!--
          🔴 卡片圆角：原先这里用的是 cover_radius（面板写「卡片圆角」，
          实际改的是**封面**圆角 —— 语义错配）。现新增独立字段 card_radius。
          ⚠️ 默认 12 = 原 CSS `.article-card { border-radius: var(--card-radius,12px) }` 的值。
        -->
        <el-form-item label="卡片圆角">
          <CompactSliderRow
            :model-value="cfg.card_radius"
            :min="0"
            :max="24"
            :step="1"
            :fallback="12"
            @update:model-value="(v: number) => patch({ card_radius: v })"
          />
        </el-form-item>

        <el-form-item label="卡片背景">
          <ColorPickerField
            :model-value="cfg.card_bg"
            label=""
            placeholder="默认"
            default-value=""
            allow-empty
            @update:model-value="(v: string) => patch({ card_bg: v })"
          />
          <FieldHint text="只改文章卡片，不影响上方导航栏背景" />
        </el-form-item>

        <el-form-item label="列表项间距">
          <CompactSliderRow
            :model-value="cfg.item_gap"
            :min="ITEM_GAP.min"
            :max="ITEM_GAP.max"
            :step="ITEM_GAP.step"
            :fallback="ITEM_GAP.fallback"
            @update:model-value="(v: number) => patch({ item_gap: v })"
          />
        </el-form-item>
      </el-form>
    </StyleFoldGroup>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import BuilderSegmented from '../BuilderSegmented.vue'
import GridSegmented from '../GridSegmented.vue'
import CompactSliderRow from '../CompactSliderRow.vue'
import ColorPickerField from '../ColorPickerField.vue'
import FieldHint from '../FieldHint.vue'
import StyleFoldGroup from '../StyleFoldGroup.vue'
import {
  FEED_COVER_ASPECT_OPTIONS,
  FEED_TAB_STYLE_DESC,
  FEED_TAB_STYLE_OPTIONS,
  ITEM_GAP,
  SUBTITLE_FONT_SIZE,
  TAB_FONT_SIZE,
  TAB_FONT_WEIGHT_OPTIONS,
  TAB_GAP,
  TAB_INDICATOR_SIZE,
  TAB_ITEM_PADDING_X,
  TAB_ITEM_RADIUS,
  TAB_MARGIN_BOTTOM,
  TAB_PADDING_X,
  TAB_PADDING_Y,
  TAB_RADIUS,
  TITLE_FONT_SIZE,
  normalizeArticleFeedProps,
  type ArticleFeedProps,
  type FeedTabStyle,
} from '../articleFeed/articleFeedSchema'

const props = defineProps<{ props: Record<string, any> }>()
const emit = defineEmits<{ update: [value: Record<string, any>] }>()

const cfg = computed<ArticleFeedProps>(() => normalizeArticleFeedProps(props.props))

function patch(partial: Record<string, unknown>) {
  emit('update', { ...partial })
}

const navOpen = ref(true)
const typoOpen = ref(false)
const coverOpen = ref(false)

// ⚠️ BuilderSegmented 的 options 是可变 `SegOption[]`，
//    而 schema 里的选项数组带 `as const`（readonly）→ 直接传会报 TS4104，
//    所以这里 map 一遍去掉只读。同 ArticleFeedProps 里的处理方式。
const FONT_WEIGHT_OPTIONS = TAB_FONT_WEIGHT_OPTIONS.map((o) => ({ ...o }))

const styleDesc = computed(() => FEED_TAB_STYLE_DESC[cfg.value.tab_style] || '')

const isMagazine = computed(() => cfg.value.layout === 'magazine')

/** 导航背景默认值按形态不同 —— 面板必须说清楚，否则「留空」看着像没生效 */
const navBgHint = computed(() => {
  if (cfg.value.tab_style === 'underline') return '当前形态默认透明（透出页面背景）；留空即透明'
  return '留空即白底；这里只改导航条，不影响下方文章卡片'
})

const navSummary = computed(() => {
  const p = cfg.value
  const shape = FEED_TAB_STYLE_OPTIONS.find((o) => o.value === p.tab_style)?.label || p.tab_style
  const bits = [`${shape}`, `${p.tab_font_size}px`]
  if (p.tab_bg) bits.push('自定义底色')
  if (!p.tab_inherit_brand) bits.push('自定义选中色')
  return bits.join(' · ')
})

const typoSummary = computed(() => {
  const p = cfg.value
  return `标题 ${p.title_font_size}px${p.title_bold ? ' 加粗' : ''} · 辅助 ${p.subtitle_font_size}px`
})

const coverSummary = computed(() => {
  const p = cfg.value
  const ratio = FEED_COVER_ASPECT_OPTIONS.find((o) => o.value === p.cover_aspect)?.label || p.cover_aspect
  return `${ratio} · 封面圆角 ${p.cover_radius}px · 卡片圆角 ${p.card_radius}px`
})

/* ------------------------------------------------------------------ *
 * 导航可视化预设（需求四.8「少量可视化预设」）
 * ------------------------------------------------------------------ */
type NavPreset = { key: string; label: string; desc: string; patch: Record<string, unknown> }
const NAV_PRESETS: NavPreset[] = [
  {
    key: 'warm-pill',
    label: '暖色胶囊',
    desc: '浅底 + 品牌色胶囊选中项（与站点暖色调一致）',
    patch: {
      tab_style: 'pill', tab_bg: '', tab_radius: 0, tab_padding_x: 12, tab_padding_y: 6,
      tab_gap: 8, tab_item_radius: 8, tab_item_padding_x: 14, tab_font_size: 14,
      tab_inherit_brand: true, tab_active_bg: '', tab_text_color: '', tab_divider_color: '',
    },
  },
  {
    key: 'minimal-underline',
    label: '极简下划线',
    desc: '透明底 + 选中文字下方一条指示线',
    patch: {
      tab_style: 'underline', tab_bg: '', tab_radius: 0, tab_padding_x: 12, tab_padding_y: 6,
      tab_gap: 14, tab_item_radius: 0, tab_item_padding_x: 10, tab_font_size: 14,
      tab_inherit_brand: true, tab_active_bg: '', tab_divider_color: '', tab_indicator_size: 2,
    },
  },
  {
    key: 'light-segmented',
    label: '浅色分段',
    desc: '整条浅灰凹槽 + 选中项为白色块',
    patch: {
      tab_style: 'segmented', tab_bg: '', tab_radius: 9, tab_padding_x: 6, tab_padding_y: 5,
      tab_gap: 6, tab_item_radius: 7, tab_item_padding_x: 12, tab_font_size: 13,
      tab_inherit_brand: true, tab_active_bg: '#ffffff', tab_text_color: '', tab_divider_color: '',
    },
  },
]

/**
 * 应用预设：**只改导航样式字段**，不碰 images/pinned/分类等业务数据。
 * 走同一个 `patch` → 同一个 `update` 通道 → 天然进撤销历史（需求四.8「支持撤销」）。
 */
function applyPreset(pr: NavPreset) {
  patch(pr.patch)
}
</script>

<style scoped>
.afsp__form {
  /* 设置项间距统一 12px */
  :deep(.el-form-item) {
    margin-bottom: 12px;
  }
  :deep(.el-form-item:last-child) {
    margin-bottom: 0;
  }
}

/* ---------- 形态选择：线框示意图 ---------- */
.afsp-modes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  width: 100%;
}
.afsp-mode {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: center;
  padding: 7px 4px 6px;
  cursor: pointer;
  background: var(--wb-soft, #fbf8f4);
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 6px;
  transition: border-color 0.15s, background 0.15s;
}
.afsp-mode:hover {
  border-color: color-mix(in srgb, var(--el-color-primary, #c08e6e) 40%, var(--wb-line, #e8dfd3));
}
.afsp-mode.is-on {
  background: color-mix(in srgb, var(--el-color-primary, #c08e6e) 9%, #fff);
  border-color: var(--el-color-primary, #c08e6e);
}
.afsp-mode__label {
  font-size: 11.5px;
  color: var(--text, #2a1f17);
}
.afsp-mode.is-on .afsp-mode__label {
  font-weight: 600;
  color: var(--el-color-primary, #b4430f);
}

/* 三个形态的线框示意：胶囊=圆角块 / 下划线=横条 / 分段=凹槽底板 */
.afsp-mode__demo {
  display: flex;
  gap: 3px;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 18px;
}
.afsp-mode__demo i {
  display: block;
  width: 16px;
  height: 8px;
  background: #ded5c9;
  border-radius: 2px;
}
.afsp-mode__demo.is-pill i {
  height: 11px;
  border-radius: 999px;
}
.afsp-mode__demo.is-pill i:nth-child(2) {
  background: var(--el-color-primary, #c08e6e);
}
.afsp-mode__demo.is-underline {
  position: relative;
  align-items: flex-end;
  padding-bottom: 3px;
}
.afsp-mode__demo.is-underline i {
  height: 4px;
  background: transparent;
  border-radius: 0;
  border-bottom: 2px solid #ded5c9;
}
.afsp-mode__demo.is-underline i:nth-child(2) {
  border-bottom-color: var(--el-color-primary, #c08e6e);
  background: transparent;
}
.afsp-mode__demo.is-segmented {
  padding: 2px;
  background: #efe9e1;
  border-radius: 5px;
}
.afsp-mode__demo.is-segmented i {
  height: 12px;
  background: #fff;
  border-radius: 3px;
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}
.afsp-mode__demo.is-segmented i:nth-child(2) {
  background: #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / 14%);
}

/* ---------- 继承品牌色行 ---------- */
.afsp-color-line {
  display: flex;
  align-items: center;
  gap: 7px;
}
.afsp-color-line__lab {
  font-size: 12px;
  color: var(--text, #2a1f17);
}
.afsp-color-line.is-inherited .afsp-color-line__lab {
  color: var(--text-muted, #a1897a);
}

/* ---------- 预设按钮 ---------- */
.afsp-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  width: 100%;
}
.afsp-preset {
  padding: 5px 10px;
  font-size: 12px;
  color: var(--text-secondary, #6b5b4e);
  cursor: pointer;
  background: #fff;
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 999px;
  transition: border-color 0.15s, color 0.15s;
}
.afsp-preset:hover {
  color: var(--el-color-primary, #b4430f);
  border-color: var(--el-color-primary, #c08e6e);
}

/* ---------- 导航关闭提示 ---------- */
.afsp-offhint {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 12px;
  padding: 9px 11px;
  font-size: 12px;
  color: var(--text, #2a1f17);
  background: var(--wb-soft, #fbf8f4);
  border: 1px dashed var(--wb-line, #e8dfd3);
  border-radius: 6px;
}
.afsp-offhint__hint {
  font-size: 11px;
  color: var(--text-muted, #a1897a);
}

/* ---------- 数值行 ---------- */
/*
 * 🔴 2026-10-07 改为**单列**（原来 grid 2 列并排 CompactSliderRow）：
 * 属性面板只有 380px，扣掉 76px 标签宽只剩约 260px，
 * 两列并排后每个滑杆只有 126px —— CompactSliderRow 的标签+输入框+滑杆
 * 挤不下，`scrollWidth` 变成 186px → **整面板横向溢出 61px**。
 * 「左右 / 上下」两行各自独占一行，与面板其它字段的单列排布一致。
 */
.afsp-row2 {
  width: 100%;
  min-width: 0;
}
</style>