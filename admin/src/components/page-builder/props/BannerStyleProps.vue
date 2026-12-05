<template>
  <div class="bnr-style">
    <!--
      🔴 2026-10-06 23:20 轮播图专属样式面板（从 BannerProps.vue 内嵌页签抽出）
      抽出原因（信息架构问题，不是能力缺失）：那22 项样式原先内嵌在
      BannerProps 的**二级** tab 里，而 PropsPanel 一级「样式」页签只渲染
      `stylePanelMap[type]` + 通用分组 —— 轮播图没登记，于是运营在一级页签里
      **只能看到外边距 + 正文颜色/字号**，22 项专属样式一项都看不到，
      必须切回「内容」页签去找内嵌的二级标签。
      抽出后进入 PropsPanel 的 stylePanelMap 契约：`:props` + `@update`。
    -->
    <StyleFoldGroup v-model:open="layoutOpen" title="布局与尺寸" :summary="layoutSummary">
      <el-form label-width="76px" size="small" class="bnr-style__form">
        <el-form-item label="预设形态">
          <div class="bnr-modes">
            <button
              v-for="opt in LAYOUT_OPTIONS"
              :key="opt.value"
              type="button"
              class="bnr-mode-card"
              :class="{ 'is-on': cfg.layout_mode === opt.value }"
              @click="patch({ layout_mode: opt.value })"
            >
              <span class="bnr-mode-card__label">{{ opt.label }}</span>
              <span class="bnr-mode-card__desc">{{ opt.desc }}</span>
            </button>
          </div>
        </el-form-item>

        <el-form-item v-if="cfg.layout_mode === 'card'" label="页面边距">
          <NumSliderRow
            :model-value="cfg.page_padding"
            :min="PADDING.min"
            :max="PADDING.max"
            :step="PADDING.step"
            @update:model-value="(v: number) => patch({ page_padding: v })"
          />
        </el-form-item>

        <el-form-item v-if="cfg.layout_mode === 'peek'" label="露边宽度">
          <NumSliderRow
            :model-value="cfg.peek_gutter"
            :min="GUTTER.min"
            :max="GUTTER.max"
            :step="GUTTER.step"
            @update:model-value="(v: number) => patch({ peek_gutter: v })"
          />
          <FieldHint text="两侧露出上一张/下一张的边缘宽度，越大景深越强" />
        </el-form-item>

        <!--
          比例与自定义高互斥（需求 3.1）：
          `aspect` 选「自定义」时才出现 custom_height，
          反之选具体比例时高度由比例决定，两者不会同时生效。
        -->
        <el-form-item label="宽高比">
          <GridSegmented
            :model-value="cfg.aspect"
            :cols="3"
            aria-label="宽高比"
            :options="ASPECT_OPTIONS"
            @update:model-value="(v) => patch({ aspect: v as BannerAspectKey })"
          />
        </el-form-item>

        <el-form-item v-if="cfg.aspect === 'custom'" label="自定义高">
          <NumSliderRow
            :model-value="cfg.custom_height"
            :min="HEIGHT.min"
            :max="HEIGHT.max"
            :step="HEIGHT.step"
            @update:model-value="(v: number) => patch({ custom_height: v })"
          />
          <FieldHint :text="`固定高度 ${cfg.custom_height}px，宽度自适应预览区；单位 px`" />
        </el-form-item>

        <el-form-item label="图片填充">
          <GridSegmented
            :model-value="cfg.object_fit"
            :options="OBJECT_FIT_OPTIONS"
            aria-label="图片填充模式"
            @update:model-value="(v) => patch({ object_fit: v as BannerObjectFit })"
          />
          <FieldHint :text="fillHint" />
        </el-form-item>

        <!--
          图片尺寸建议（需求 3.2）：
          按当前比例算出「当前预览宽度下建议上传的像素尺寸」，
          避免用户上传 1080×1080 却要塞进 2.35:1 的横条导致主体被裁掉。
        -->
        <div v-if="sizeAdvice" class="bnr-advice">
          <span class="bnr-advice__lab">建议尺寸</span>
          <span class="bnr-advice__val">{{ sizeAdvice }}</span>
          <FieldHint text="低于建议宽度时，高清屏上可能发虚；主体请放在画面中央" />
        </div>
      </el-form>
    </StyleFoldGroup>

    <StyleFoldGroup v-model:open="appearanceOpen" title="外观" :summary="appearanceSummary">
      <el-form label-width="76px" size="small" class="bnr-style__form">
        <el-form-item label="圆角">
          <BuilderSegmented
            :model-value="cfg.radius_preset"
            block
            :options="RADIUS_OPTIONS"
            @update:model-value="(v) => patch({ radius_preset: Number(v) as BannerRadiusKey })"
          />
        </el-form-item>

        <el-form-item v-if="cfg.radius_preset === 0" label="自定义圆角">
          <NumSliderRow
            :model-value="cfg.radius_custom"
            :min="0"
            :max="40"
            :step="1"
            @update:model-value="(v: number) => patch({ radius_custom: v })"
          />
        </el-form-item>

        <!--
          投影用**预设优先**（需求 3.3）：
          轮播图的投影只有 none/soft/float 三档，没有自定义四参数，
          所以不套通用阴影那套「自定义才展开」的交互 —— 避免给运营一个
          选「自定义」却无处可填的死路。
        -->
        <el-form-item label="投影效果">
          <BuilderSegmented
            :model-value="cfg.shadow"
            block
            :options="SHADOW_OPTIONS"
            @update:model-value="(v) => patch({ shadow: v as BannerShadowKey })"
          />
        </el-form-item>

        <el-form-item label="裂图占位">
          <el-input
            :model-value="cfg.image_error_placeholder"
            placeholder="图片加载失败时显示的图片地址，留空用内置占位"
            clearable
            @update:model-value="(v: string) => patch({ image_error_placeholder: v })"
          />
          <FieldHint text="小程序端已生效；编辑器画布也会用它（留空则显示「图片加载失败」提示）" />
        </el-form-item>
      </el-form>
    </StyleFoldGroup>

    <StyleFoldGroup v-model:open="indicatorOpen" title="指示器" :summary="indicatorSummary">
      <el-form label-width="76px" size="small" class="bnr-style__form">
        <el-form-item label="形态">
          <GridSegmented
            :model-value="cfg.indicator_type"
            :cols="2"
            aria-label="指示器形态"
            :options="INDICATOR_OPTIONS"
            @update:model-value="(v) => patch({ indicator_type: v as BannerIndicatorType })"
          />
        </el-form-item>

        <template v-if="cfg.indicator_type !== 'none'">
          <el-form-item label="位置">
            <BuilderSegmented
              :model-value="cfg.indicator_pos"
              block
              :options="INDICATOR_POS_OPTIONS"
              @update:model-value="(v) => patch({ indicator_pos: v as BannerIndicatorPos })"
            />
          </el-form-item>

          <el-form-item label="激活颜色">
            <ColorPickerField
              :model-value="cfg.indicator_active_color"
              label=""
              default-value="#ffffff"
              @update:model-value="(v: string) => patch({ indicator_active_color: v })"
            />
          </el-form-item>

          <el-form-item label="未激活色">
            <ColorPickerField
              :model-value="cfg.indicator_inactive_color"
              label=""
              default-value="#ffffff"
              @update:model-value="(v: string) => patch({ indicator_inactive_color: v })"
            />
          </el-form-item>

          <!--
            🔴 `unit=""` 必须传：NumSliderRow 的 unit 默认是 'px'，
            0~1 的透明度挂上「px」会显示成「0.45 px」—— 语义错误，
            运营会以为这是个长度值。
          -->
          <el-form-item label="未激活透明">
            <NumSliderRow
              :model-value="cfg.indicator_inactive_opacity"
              :min="0"
              :max="1"
              :step="0.05"
              unit=""
              :fallback="0.45"
              @update:model-value="(v: number) => patch({ indicator_inactive_opacity: v })"
            />
            <FieldHint text="0 = 完全透明（只剩激活项），1 = 与激活色同样明显" />
          </el-form-item>
        </template>

        <!-- 只有一张有效图时强制提示（需求 3.4） -->
        <el-alert
          v-if="effectiveCount <= 1 && cfg.indicator_type !== 'none'"
          type="info"
          :closable="false"
          show-icon
          title="只有 1 张可见图片，指示器不会显示"
          class="bnr-style__alert"
        />
      </el-form>
    </StyleFoldGroup>

    <StyleFoldGroup v-model:open="textOpen" title="文案与遮罩" :summary="textSummary">
      <el-form label-width="76px" size="small" class="bnr-style__form">
        <el-form-item label="底部蒙层">
          <el-switch :model-value="cfg.overlay" @change="patch({ overlay: $event as boolean })" />
          <FieldHint text="浅色图片上白字会看不清，开启底部渐变暗蒙层可保证可读性" />
        </el-form-item>

        <el-form-item v-if="cfg.overlay" label="蒙层浓度">
          <NumSliderRow
            :model-value="cfg.overlay_opacity"
            :min="0"
            :max="1"
            :step="0.05"
            unit=""
            :fallback="0.45"
            @update:model-value="(v: number) => patch({ overlay_opacity: v })"
          />
        </el-form-item>

        <el-form-item label="标题字号">
          <NumSliderRow
            :model-value="cfg.title_size"
            :min="10"
            :max="28"
            :step="1"
            @update:model-value="(v: number) => patch({ title_size: v })"
          />
        </el-form-item>

        <el-form-item label="标题对齐">
          <BuilderSegmented
            :model-value="cfg.title_align"
            block
            :options="TEXT_ALIGN_OPTIONS"
            @update:model-value="(v) => patch({ title_align: v as BannerTextAlign })"
          />
        </el-form-item>

        <el-form-item label="标题颜色">
          <ColorPickerField
            :model-value="cfg.title_color"
            label=""
            default-value="#ffffff"
            @update:model-value="(v: string) => patch({ title_color: v })"
          />
        </el-form-item>

        <el-form-item label="描述字号">
          <NumSliderRow
            :model-value="cfg.desc_size"
            :min="9"
            :max="20"
            :step="1"
            @update:model-value="(v: number) => patch({ desc_size: v })"
          />
        </el-form-item>

        <el-form-item label="描述颜色">
          <ColorPickerField
            :model-value="cfg.desc_color"
            label=""
            @update:model-value="(v: string) => patch({ desc_color: v })"
          />
        </el-form-item>

        <!--
          全局气泡文案（需求 3.5）：单张可覆盖，留空则跟随这里。
          把继承关系写清楚 —— 原来只有 placeholder 一句「留空跟随全局」，
          运营不知道「全局」在哪配。
        -->
        <el-form-item label="全局气泡">
          <el-input
            :model-value="cfg.action_label"
            placeholder="如 查看详情（留空则所有图片都不显示气泡）"
            clearable
            @update:model-value="(v: string) => patch({ action_label: v })"
          />
          <FieldHint text="所有轮播图共用的气泡文案。在「内容」页签的单张卡片里填写气泡文案可单独覆盖本图" />
        </el-form-item>
      </el-form>
    </StyleFoldGroup>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import BuilderSegmented from '../BuilderSegmented.vue'
import GridSegmented from '../GridSegmented.vue'
import FieldHint from '../FieldHint.vue'
import ColorPickerField from '../ColorPickerField.vue'
import NumSliderRow from './NumSliderRow.vue'
import StyleFoldGroup from '../StyleFoldGroup.vue'
import {
  BANNER_ASPECT_OPTIONS,
  BANNER_ASPECT_RATIO,
  BANNER_CUSTOM_HEIGHT,
  BANNER_INDICATOR_OPTIONS,
  BANNER_INDICATOR_POS_OPTIONS,
  BANNER_LAYOUT_OPTIONS,
  BANNER_OBJECT_FIT_OPTIONS,
  BANNER_PAGE_PADDING,
  BANNER_PEEK_GUTTER,
  BANNER_RADIUS_OPTIONS,
  BANNER_SHADOW_OPTIONS,
  normalizeBannerProps,
  visibleBannerImages,
  type BannerAspectKey,
  type BannerImageItem,
  type BannerIndicatorPos,
  type BannerIndicatorType,
  type BannerObjectFit,
  type BannerProps,
  type BannerRadiusKey,
  type BannerShadowKey,
  type BannerTextAlign,
} from '../banner/bannerSchema'

/** 与 PropsPanel 的 stylePanelMap 契约一致：只吃 props、只发 update */
const props = defineProps<{ props: Record<string, any> }>()
const emit = defineEmits<{ update: [value: Record<string, any>] }>()

const PADDING = BANNER_PAGE_PADDING
const GUTTER = BANNER_PEEK_GUTTER
const HEIGHT = BANNER_CUSTOM_HEIGHT
const LAYOUT_OPTIONS = BANNER_LAYOUT_OPTIONS
const ASPECT_OPTIONS = BANNER_ASPECT_OPTIONS
const OBJECT_FIT_OPTIONS = BANNER_OBJECT_FIT_OPTIONS
const RADIUS_OPTIONS = BANNER_RADIUS_OPTIONS
const SHADOW_OPTIONS = BANNER_SHADOW_OPTIONS
const INDICATOR_OPTIONS = BANNER_INDICATOR_OPTIONS
const INDICATOR_POS_OPTIONS = BANNER_INDICATOR_POS_OPTIONS
const TEXT_ALIGN_OPTIONS = [
  { value: 'left', label: '左对齐' },
  { value: 'center', label: '居中' },
]

/** 归一化后的配置：展示与写入都以它为准 */
const cfg = computed<BannerProps>(() => normalizeBannerProps(props.props))

/** 实际有效图片数（排除 hidden）—— 指示器/单图提示都按它算 */
const effectiveCount = computed<number>(() => visibleBannerImages(cfg.value.images).length)

function patch(partial: Record<string, unknown>) {
  emit('update', { ...partial })
}

/* ---------------- 折叠态 ---------------- */
const layoutOpen = ref(true)
const appearanceOpen = ref(false)
const indicatorOpen = ref(false)
const textOpen = ref(false)

const layoutSummary = computed(() => {
  const p = cfg.value
  const shape = LAYOUT_OPTIONS.find((o) => o.value === p.layout_mode)?.label || p.layout_mode
  const ratio = p.aspect === 'custom' ? `高 ${p.custom_height}px` : p.aspect
  return `${shape} · ${ratio}`
})

const appearanceSummary = computed(() => {
  const p = cfg.value
  const bits: string[] = []
  bits.push(p.radius_preset === 0 ? `圆角 ${p.radius_custom}px` : `圆角 ${p.radius_preset}px`)
  const shadow = SHADOW_OPTIONS.find((o) => o.value === p.shadow)?.label || p.shadow
  if (p.shadow !== 'none') bits.push(shadow)
  if (p.image_error_placeholder) bits.push('自定义裂图')
  return bits.join(' · ')
})

const indicatorSummary = computed(() => {
  const p = cfg.value
  if (p.indicator_type === 'none') return '已隐藏'
  const type = INDICATOR_OPTIONS.find((o) => o.value === p.indicator_type)?.label || p.indicator_type
  if (effectiveCount.value <= 1) return `${type}（单图不显示）`
  return type
})

const textSummary = computed(() => {
  const p = cfg.value
  const bits: string[] = []
  bits.push(p.overlay ? '带遮罩' : '无遮罩')
  bits.push(`标题 ${p.title_size}px`)
  if (p.action_label) bits.push('含气泡')
  return bits.join(' · ')
})

/** 图片填充模式的作用对象说明（需求 3.3「明确作用对象」） */
const fillHint = computed(() => (
  cfg.value.object_fit === 'cover'
    ? '铺满并裁切：等比缩放填满容器，超出部分被裁掉（不留黑边）'
    : '完整显示：整张图完整露出，高低不平时上下会留白'
))

/**
 * 按当前比例给出建议上传尺寸（需求 3.2）。
 * 基准取 750rpx 的常见 3 倍图宽度 1080px，再按比例算高；
 * 自定义高度模式直接用 custom_height。
 */
const sizeAdvice = computed(() => {
  const p = cfg.value
  if (p.layout_mode === 'peek') return '建议宽度 ≥ 900px（露边模式下会看到两侧相邻图）'
  if (p.aspect === 'custom') return `建议 ${Math.round(p.custom_height * 3)} × ${p.custom_height * 3}px（当前为固定高度 ${p.custom_height}px）`
  const ratio = BANNER_ASPECT_RATIO[p.aspect as BannerAspectKey]
  if (!ratio) return ''
  const w = 1080
  return `建议 ${w} × ${Math.round(w / ratio)}px（按 ${p.aspect} 比例）`
})
</script>

<style scoped>
.bnr-style__form {
  /* 表单项间距统一到 12px（需求 8：设置项间距 12px） */
  :deep(.el-form-item) {
    margin-bottom: 12px;
  }
  :deep(.el-form-item:last-child) {
    margin-bottom: 0;
  }
}

.bnr-style__alert {
  margin-top: 2px;
}

/* 建议尺寸：浅底 + 细边框，避免与输入框抢视觉重量 */
.bnr-advice {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: -2px 0 12px;
  padding: 6px 9px;
  font-size: 11.5px;
  line-height: 1.5;
  background: var(--wb-soft, #fbf8f4);
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 5px;
}
.bnr-advice__lab {
  flex: none;
  color: var(--text-muted, #a1897a);
}
.bnr-advice__val {
  font-weight: 600;
  color: var(--text, #2a1f17);
  font-variant-numeric: tabular-nums;
}

/* ---------- 预设形态卡片 ---------- */
.bnr-modes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  width: 100%;
}
.bnr-mode-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: center;
  padding: 7px 4px;
  text-align: center;
  cursor: pointer;
  background: var(--wb-soft, #fbf8f4);
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 6px;
  transition: border-color 0.15s, background 0.15s;
}
.bnr-mode-card:hover {
  border-color: color-mix(in srgb, var(--el-color-primary, #c08e6e) 40%, var(--wb-line, #e8dfd3));
}
.bnr-mode-card.is-on {
  background: color-mix(in srgb, var(--el-color-primary, #c08e6e) 10%, #fff);
  border-color: var(--el-color-primary, #c08e6e);
}
.bnr-mode-card__label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text, #2a1f17);
}
.bnr-mode-card__desc {
  font-size: 10px;
  line-height: 1.35;
  color: var(--text-muted, #a1897a);
}
.bnr-mode-card.is-on .bnr-mode-card__label {
  color: var(--el-color-primary, #b4430f);
}
</style>