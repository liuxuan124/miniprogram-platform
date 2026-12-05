<template>
  <div class="pdp">
    <div class="pdp__bar">
      <span class="pdp__title">{{ templateMeta ? `${templateMeta.groupLabel} · ${templateMeta.label}` : '自动判断' }}</span>
      <span class="pdp__hint">{{ templateMeta ? templateMeta.intent : '按商品类型自动选 *_classic' }}</span>
    </div>
    <div class="pdp__phone">
      <div class="pdp__screen">
        <div class="pdp__statusbar"><span>9:41</span><span class="pdp__sb-r">●●●</span></div>

        <!-- 专栏 column -->
        <template v-if="group === 'column'">
          <!-- column_classic -->
          <div v-if="templateId === 'column_classic'" class="pv pv-col pv-col--classic">
            <div class="pv__cover pv__cover--lg"><span class="pv__back">‹</span><span class="pv__tag">连载中</span><span class="pv__ctitle">{{ name || '课程标题' }}</span></div>
            <div class="pv__price pv__price--cd"><b>¥{{ price || '99' }}</b><span class="pv__cd">早鸟价剩余 02 天</span></div>
            <div class="pv__teacher"><div class="pv__ava"></div><div><b>讲师名</b><span class="pv__muted">资深从业者</span></div></div>
            <div class="pv__segs"><span class="pv__seg pv__seg--on">目录</span><span class="pv__seg">评价</span><span class="pv__seg">FAQ</span></div>
            <div class="pv__ch"><div v-for="n in 4" :key="n" class="pv__ch-li"><span class="pv__ch-no">{{ n }}</span><span class="pv__ch-tx">第 {{ n }} 章 标题</span><span class="pv__ch-ico">▶</span></div></div>
            <div class="pv__cta">立即加入</div>
          </div>
          <!-- column_compact -->
          <div v-else-if="templateId === 'column_compact'" class="pv pv-col pv-col--compact">
            <div class="pv__topbar"><span class="pv__back">‹</span><span class="pv__topbar-t">课程详情</span></div>
            <div class="pv__compact-head"><div class="pv__cover pv__cover--sm"></div><div class="pv__compact-info"><b>{{ name || '课程标题' }}</b><span class="pv__price-inline">¥{{ price || '99' }} <s>¥199</s></span></div></div>
            <div class="pv__ch pv__ch--tight"><div v-for="n in 6" :key="n" class="pv__ch-li"><span class="pv__ch-no">{{ n }}</span><span class="pv__ch-tx">第 {{ n }} 章 标题</span><span class="pv__ch-ico">▶</span></div></div>
            <div class="pv__cta">立即加入</div>
          </div>
          <!-- column_story -->
          <div v-else class="pv pv-col pv-col--story">
            <div class="pv__cover pv__cover--full"><span class="pv__back">‹</span><div class="pv__story-bd"><span class="pv__ctitle warm">{{ name || '课程标题' }}</span><span class="pv__muted on-dark">向下滚动看章节</span></div></div>
            <div class="pv__story-intro"><p>这是一段课程引言，建立故事氛围，弱化营销元素。</p></div>
            <div class="pv__ch"><div v-for="n in 3" :key="n" class="pv__ch-card"><span class="pv__muted">第 {{ n }} 章</span><b>章节标题</b><span class="pv__muted">时长 12:30</span></div></div>
            <div class="pv__cta pv__cta--ghost">开始学习</div>
          </div>
        </template>

        <!-- 电子书 ebook -->
        <template v-else-if="group === 'ebook'">
          <!-- ebook_classic -->
          <div v-if="templateId === 'ebook_classic'" class="pv pv-eb pv-eb--classic">
            <div class="pv__cover pv__cover--book"><span class="pv__back">‹</span><div class="pv__book"></div></div>
            <div class="pv__eb-tt"><b class="warm">{{ name || '电子书标题' }}</b><span class="pv__muted">作者 · 12 章</span></div>
            <div class="pv__price pv__price--cd"><b>¥{{ price || '49' }}</b><span class="pv__cd">首发价剩余 02:14</span></div>
            <div class="pv__try"><div class="pv__try-h">免费试读</div><div class="pv__try-bar"><i></i></div><span class="pv__muted">已试读 3/12 章</span></div>
            <div class="pv__toc"><div v-for="n in 4" :key="n" class="pv__toc-li"><span>{{ n }}.</span><span>章节标题</span><span class="pv__muted">可试读</span></div></div>
            <div class="pv__cta">购买后继续阅读</div>
          </div>
          <!-- ebook_reader -->
          <div v-else-if="templateId === 'ebook_reader'" class="pv pv-eb pv-eb--reader">
            <div class="pv__topbar"><span class="pv__back">‹</span><span class="pv__topbar-t">{{ name || '电子书标题' }}</span></div>
            <div class="pv__reader-cover"><div class="pv__book pv__book--md"></div></div>
            <div class="pv__reader-tt"><b>{{ name || '电子书标题' }}</b><span class="pv__muted">12 章 · 约 4 小时</span></div>
            <div class="pv__price-inline">¥{{ price || '49' }}</div>
            <div class="pv__toc pv__toc--plain"><div v-for="n in 8" :key="n" class="pv__toc-li"><span>{{ n }}.</span><span>章节标题</span></div></div>
            <div class="pv__cta pv__cta--ghost">开始阅读</div>
          </div>
          <!-- ebook_showcase -->
          <div v-else class="pv pv-eb pv-eb--showcase">
            <div class="pv__cover pv__cover--center"><span class="pv__back">‹</span><div class="pv__book pv__book--lg"></div></div>
            <div class="pv__showcase-tt"><b class="warm">{{ name || '电子书标题' }}</b></div>
            <div class="pv__gain-stack"><div v-for="n in 3" :key="n" class="pv__gain-card"><b>卖点 {{ n }}</b><span class="pv__muted">一句话描述</span></div></div>
            <div class="pv__rv-wall"><div v-for="n in 2" :key="n" class="pv__rv"><div class="pv__ava pv__ava--sm"></div><div><b>读者</b><span class="pv__muted">很有收获</span></div></div></div>
            <div class="pv__cta">立即获取</div>
          </div>
        </template>

        <!-- 虚拟资料包 digital -->
        <template v-else-if="group === 'digital'">
          <!-- digital_classic（2026-10-28：接真实数据，无数据回落示意） -->
          <div v-if="templateId === 'digital_classic'" class="pv pv-dg pv-dg--classic">
            <div class="pv__cover pv__cover--video">
              <template v-if="coverUrl">
                <img class="pv__cover-img" :src="coverUrl" alt="" />
                <span v-if="!gainList.length && !aboutLines.length" class="pv__play">▶</span>
              </template>
              <template v-else>
                <span class="pv__back">‹</span>
                <span class="pv__play">▶</span>
                <span class="pv__badge">视频</span>
              </template>
            </div>
            <div class="pv__eb-tt"><b class="warm">{{ name || '资料包标题' }}</b></div>
            <div class="pv__price">
              <b v-if="priceText">¥{{ priceText }}</b>
              <b v-else class="pv__price--pending">价格待定</b>
              <s v-if="Number(originalPrice) > Number(price || 0)">¥{{ originalPrice }}</s>
            </div>
            <!-- 与端上同口径：gains 为空整块不渲染，绝不放假权益误导运营 -->
            <div v-if="gainList.length" class="pv__gains">
              <div class="pv__gains-h">你将获得</div>
              <div class="pv__gains-card">
                <div v-for="(g, i) in gainList" :key="i" class="pv__gains-li">· {{ g }}</div>
              </div>
            </div>
            <!-- 商品详情：渲染 detail 富文本（与端上 richContent 同源同口径），无则回落简介 -->
            <div class="pv__about-h">商品详情</div>
            <template v-if="detailHtml">
              <div class="pv__rich-html" v-html="detailHtml"></div>
            </template>
            <template v-else-if="aboutLines.length">
              <div class="pv__about"><p v-for="(line, i) in aboutLines" :key="i">{{ line }}</p></div>
            </template>
            <p v-else class="pv__about-empty">商家暂未填写详情，可先咨询客服了解。</p>
            <div class="pv__notice">{{ typeLabel || '虚拟商品' }} · 支付后立即开通，虚拟内容不支持退款</div>
            <div class="pv__cta">立即购买</div>
          </div>
          <!-- digital_checklist -->
          <div v-else-if="templateId === 'digital_checklist'" class="pv pv-dg pv-dg--checklist">
            <div class="pv__nav-safe">
              <span class="pv__nav-back">‹</span>
              <span class="pv__nav-title">{{ name || '资料包详情' }}</span>
            </div>
            <div class="pv__compact-head">
              <div class="pv__cover pv__cover--sm">
                <img v-if="coverUrl" class="pv__swiper-img" :src="coverUrl" alt="" />
              </div>
              <div class="pv__compact-info">
                <b class="warm">{{ name || '资料包标题' }}</b>
                <div class="pv__price-inline">¥{{ priceText || '19.9' }}</div>
              </div>
            </div>
            <div class="pv__checklist">
              <div class="pv__checklist-card">
                <template v-if="gainList.length">
                  <div v-for="(g, i) in gainList" :key="i" class="pv__check-li">
                    <span class="pv__check">✓</span><span>{{ g }}</span>
                  </div>
                </template>
                <div v-else class="pv__check-li">
                  <span class="pv__check">✓</span><span>完整资料包内容</span>
                </div>
              </div>
            </div>
            <template v-if="detailHtml || aboutLines.length">
              <div class="pv__about-h">商品详情</div>
              <div v-if="detailHtml" class="pv__rich-html" v-html="detailHtml"></div>
              <div v-else class="pv__about"><p v-for="(line, i) in aboutLines" :key="i">{{ line }}</p></div>
            </template>
            <div class="pv__ph-bar">
              <div class="pv__ph-icon"><i>☏</i><span>客服</span></div>
              <div class="pv__ph-icon"><i>↗</i><span>分享</span></div>
              <span class="pv__ph-btn pv__ph-btn--buy">{{ priceText ? `¥${priceText} 立即获取` : '立即获取' }}</span>
            </div>
          </div>
          <!-- digital_video -->
          <div v-else class="pv pv-dg pv-dg--video">
            <div class="pv__cover pv__cover--video pv__cover--fullvideo"><span class="pv__back">‹</span><span class="pv__play pv__play--lg">▶</span><span class="pv__video-sub">卖点字幕一句话</span></div>
            <div class="pv__video-meta"><b class="warm">{{ name || '资料包标题' }}</b></div>
            <div class="pv__cta pv__cta--bottom">¥{{ price || '19.9' }} 立即购买</div>
          </div>
        </template>

        <!-- 实物 physical -->
        <template v-else>
          <!-- physical_classic（与小程序端 product-detail.wxml 1:1 对齐：独立顶部导航条 + 无遮罩轮播 + 虚拟/实物自适应栏） -->
          <div v-if="templateId === 'physical_classic'" class="pv pv-ph pv-ph--classic">
            <div class="pv__nav-safe">
              <span class="pv__nav-back">‹</span>
              <span class="pv__nav-title">{{ name || '商品详情' }}</span>
            </div>

            <div class="pv__swiper">
              <img v-if="coverUrl" class="pv__swiper-img" :src="coverUrl" alt="" />
              <template v-if="hasVideo">
                <span class="pv__badge pv__badge--bottom-left">视频</span>
                <span class="pv__swiper-play">▶</span>
              </template>
              <span v-if="slideTotal > 1" class="pv__pager">1 / {{ slideTotal }}</span>
            </div>

            <!-- 价格置顶 + 标题左对齐（与小程序 ph-price-top 顺序一致） -->
            <div class="pv__ph-head">
              <div class="pv__ph-price">
                <b v-if="priceText"><span class="pv__yen">¥</span>{{ priceText }}</b>
                <b v-else class="pv__price--pending">价格待定</b>
                <s v-if="Number(originalPrice) > Number(price || 0)">¥{{ originalPrice }}</s>
              </div>
              <div class="pv__ph-title">{{ name || '商品标题' }}</div>
            </div>

            <!-- 规格（多规格或实物展示） / 服务 -->
            <div class="pv__ph-card">
              <div v-if="!isDigital || hasMultiSpec" class="pv__pick"><span>规格</span><b>请选择规格</b><i>›</i></div>
              <div class="pv__pick pv__pick--last"><span>服务</span><b>{{ isDigital ? '自动发货 · 售后保障' : '快递发货 · 售后保障' }}</b><i>›</i></div>
            </div>

            <!-- 你将获得：与端上同口径，空数组不渲染 -->
            <div v-if="gainList.length" class="pv__gains">
              <div class="pv__gains-h">你将获得</div>
              <div class="pv__gains-card">
                <div v-for="(g, i) in gainList" :key="i" class="pv__gains-li">· {{ g }}</div>
              </div>
            </div>

            <!-- 商品详情：优先渲染真实富文本，无则回落商品简介 -->
            <div class="pv__about-h">商品详情</div>
            <div class="pv__ph-detail">
              <div v-if="detailHtml" class="pv__rich-html" v-html="detailHtml"></div>
              <div v-else-if="aboutLines.length" class="pv__about">
                <p v-for="(line, i) in aboutLines" :key="i">{{ line }}</p>
              </div>
              <p v-else class="pv__about-empty">商家暂未填写详情，可先咨询客服了解。</p>
            </div>

            <!-- 底部操作栏：虚拟商品精简一步转化，实物保留加购 -->
            <div v-if="isDigital" class="pv__ph-bar">
              <div class="pv__ph-icon"><i>☏</i><span>客服</span></div>
              <div class="pv__ph-icon"><i>↗</i><span>分享</span></div>
              <span class="pv__ph-btn pv__ph-btn--buy">{{ priceText ? `¥${priceText} 立即购买` : '立即购买' }}</span>
            </div>
            <div v-else class="pv__ph-bar">
              <div class="pv__ph-icon"><i>☏</i><span>客服</span></div>
              <div class="pv__ph-icon"><i>⊞</i><span>购物车</span></div>
              <span class="pv__ph-btn pv__ph-btn--cart">加入购物车</span>
              <span class="pv__ph-btn pv__ph-btn--buy">{{ priceText ? `¥${priceText} 立即购买` : '立即购买' }}</span>
            </div>
          </div>
          <!-- physical_minimal -->
          <div v-else-if="templateId === 'physical_minimal'" class="pv pv-ph pv-ph--minimal">
            <div class="pv__cover pv__cover--single"><span class="pv__back">‹</span></div>
            <div class="pv__min-tt"><b>{{ name || '商品标题' }}</b></div>
            <div class="pv__price pv__price--xl">¥{{ price || '88' }}</div>
            <div class="pv__pick"><span>规格</span><b>请选择</b><i>›</i></div>
            <div class="pv__min-desc">短描述，无长图。</div>
            <div class="pv__cta">立即购买</div>
          </div>
          <!-- physical_story -->
          <div v-else class="pv pv-ph pv-ph--story">
            <div class="pv__cover pv__cover--full"><span class="pv__back">‹</span><div class="pv__story-bd"><span class="pv__ctitle warm">{{ name || '商品标题' }}</span><span class="pv__muted on-dark">向下滚动看故事</span></div></div>
            <div class="pv__story-intro"><p>这是商品故事引言段落。</p><p>第二段品牌背景。</p></div>
            <div class="pv__rich pv__rich--story">rich-text 长图文（产品工艺、原料溯源、用户故事）</div>
            <div class="pv__cta pv__cta--bottom">¥{{ price || '88' }} 立即购买</div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { findTemplate, type ProductDetailTemplate } from '@/utils/product-templates'

const props = defineProps<{
  /** 已解析的模板 ID（空 = 自动判断，按 productType 推断） */
  templateId: string
  /** 商品名（预览用真实数据） */
  name?: string
  /** 售价 */
  price?: string | number
  /** 原价（划线价，可空） */
  originalPrice?: string | number
  /**
   * 2026-10-28 补真实数据通道（lx 反馈「预览没有正确展示内容」）：
   * 组件原本是纯模板样式示意（权益 1/2/3 等全为写死占位），运营以为是bug。
   * 现在传了真实数据就渲染真实数据；不传仍回落示意骨架（保住「看模板样式」用途）。
   */
  /** 商品简介（digital/ebook 模板的「关于本包」段） */
  description?: string
  /**
   * 详情富文本 HTML（product.detail）。与端上 richContent 同源：
   * 端上「商品详情」区优先渲染它（seamlessDetailImages 拼图去缝），无则回落 description 文本。
   * 这里渲染前做同款去缝处理（v-html，内容来自自家编辑器，无外部输入面）。
   */
  detailHtml?: string
  /** 卖点/权益列表（「你将获得」段；空数组 = 端上同样不渲染该区块） */
  gains?: string[]
  /** 轮播图（第 1 张作封面；端上口径 coverUrl = images[0] || mainImage） */
  images?: string[]
  /** 商品类型标签（如「资料包」「电子书」） */
  typeLabel?: string
  /** 是否上传了宣传视频（用于在首图显示视频标识，与端上第 0 项视频一致） */
  hasVideo?: boolean
  /** 是否为数字/虚拟商品（控制服务文案与一步转化底栏） */
  isDigital?: boolean
  /** 是否存在多规格（单规格数字商品自动隐藏冗余「规格」行） */
  hasMultiSpec?: boolean
  /** 无图占位字（如品牌字「暖」） */
  placeholderMark?: string
}>()

const templateMeta = computed<ProductDetailTemplate | null>(() => findTemplate(props.templateId))
const group = computed(() => templateMeta.value?.group || 'physical')

/* ---- 真实数据归一 ---- */
const coverUrl = computed(() => (props.images && props.images[0]) || '')
const slideTotal = computed(() => (props.hasVideo ? 1 : 0) + (Array.isArray(props.images) ? props.images.filter(Boolean).length : 0))
const gainList = computed(() => (Array.isArray(props.gains) ? props.gains.filter(Boolean) : []))
const aboutLines = computed(() => {
  const d = (props.description || '').trim()
  return d ? d.split(/\n+/).map((s) => s.trim()).filter(Boolean) : []
})
const priceText = computed(() => {
  const n = Number(props.price)
  return Number.isFinite(n) && n > 0 ? String(props.price) : ''
})

/**
 * 详情富文本：与端上 seamlessDetailImages 同款去缝（img 全宽、块级、零边距），
 * 保证 admin 预览和小程序看到的详情拼图一致。
 */
const detailHtml = computed(() => {
  const raw = (props.detailHtml || '').trim()
  if (!raw || !raw.includes('<')) return ''
  const seamless =
    'display:block;width:100%;max-width:100%;height:auto;margin:0;padding:0;border:0;border-radius:0;vertical-align:top;'
  let out = raw.replace(/<img\b([^>]*)>/gi, (_, attrs: string) => {
    const styleMatch = attrs.match(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i)
    if (styleMatch) {
      return `<img${attrs.replace(styleMatch[0], ` style="${seamless}${styleMatch[2] || styleMatch[3] || ''}"`)}>`
    }
    return `<img${attrs} style="${seamless}">`
  })
  out = out.replace(
    /<(p|div)(\s[^>]*)?>\s*(<img\b[^>]*>)\s*<\/\1>/gi,
    '<$1 style="margin:0;padding:0;line-height:0;font-size:0;">$3</$1>',
  )
  return out
})
</script>

<style scoped lang="scss">
.pdp {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pdp__bar {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 10px;
  background: #f8f5f0;
  border: 1px solid #ecd9c8;
  border-radius: 8px;
}

.pdp__title {
  color: #6b4a2b;
  font-size: 12px;
  font-weight: 600;
}

.pdp__hint {
  color: #9a8775;
  font-size: 11px;
  line-height: 1.4;
}

.pdp__phone {
  /* 2026-10-28：壳随内容自然撑高（此前屏固定 460px + 内部滚动，与右栏画布滚动双滚打架=晃）；
     屏高 auto + max-height 兜底，内容多时屏内滚、默认随右栏单滚看全。 */
  align-self: center;
  width: 280px;
  padding: 8px;
  background: #1f1f1f;
  border-radius: 22px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
}

.pdp__screen {
  position: relative;
  height: auto;
  max-height: 70vh;
  overflow-y: auto;
  background: #fff;
  border-radius: 14px;
  /*
   * 2026-10-29（lx：又出现两个滑动条）：
   * 预览区在右栏是「限高 + 内滚」模式，但内滚会再长一条滚动条。
   * 隐藏本屏区的滚动条（仍可滚轮滚动），视觉上只留页面唯一一条主滚动条。
   */
  scrollbar-width: none; /* Firefox */
}

.pdp__screen::-webkit-scrollbar {
  display: none; /* Chrome/Safari/Edge */
}

.pdp__statusbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 18px;
  padding: 0 10px;
  color: #999;
  font-size: 10px;
  background: #fafafa;
  border-bottom: 1px solid #f0f0f0;
}

.pdp__sb-r {
  font-size: 8px;
  letter-spacing: 1px;
}

/* 通用预览元素 */
.pv {
  display: flex;
  flex-direction: column;
  min-height: 100%;
}

.pv__back {
  position: absolute;
  top: 22px;
  left: 8px;
  z-index: 2;
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 18px;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 50%;
}

.pv__cover {
  position: relative;
  background: linear-gradient(135deg, #d9c4ae, #c08e6e);
}

.pv__cover--lg {
  height: 160px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: 10px 12px;
}

.pv__cover--sm {
  height: 70px;
  width: 70px;
  border-radius: 6px;
  flex-shrink: 0;
}

.pv__cover--full,
.pv__cover--fullvideo {
  height: 220px;
  display: flex;
  align-items: flex-end;
  padding: 12px;
  background: linear-gradient(160deg, #6b4a2b, #3c2818);
}

.pv__cover--book {
  height: 150px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.pv__cover--center {
  height: 170px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.pv__cover--single {
  height: 200px;
}

.pv__cover--video {
  /* 2026-10-29（lx：商品主图没完整展示）：主图是 1:1 正方形，原来固定 height:150px 的扁容器
     把 contain 的图缩到 150px 高、左右大片留白 → 主图看着被压小/不完整。改 1:1 等比容器。 */
  aspect-ratio: 1;
  height: auto;
  display: flex;
  align-items: center;
  justify-content: center;
}

.pv__tag {
  display: inline-block;
  width: fit-content;
  padding: 2px 8px;
  margin-bottom: 4px;
  color: #fff;
  font-size: 10px;
  background: rgba(192, 142, 110, 0.85);
  border-radius: 10px;
}

.pv__ctitle {
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
}

.warm {
  color: #c08e6e;
}

.pv__story-bd {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pv__muted {
  color: #9a8775;
  font-size: 11px;
}

.pv__muted.on-dark {
  color: rgba(255, 255, 255, 0.75);
}

.pv__price {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 8px 12px;
  color: #c08e6e;
  font-size: 13px;
}

.pv__price b {
  font-size: 18px;
}

.pv__price--cd {
  align-items: center;
  justify-content: space-between;
  background: #fdf6ec;
}

.pv__cd {
  color: #b45309;
  font-size: 10px;
}

.pv__price-inline {
  color: #c08e6e;
  font-size: 14px;
  font-weight: 600;
}

.pv__price-inline s {
  color: #bbb;
  font-size: 11px;
  font-weight: 400;
}

.pv__price--xl {
  padding: 6px 12px;
  font-size: 22px;
}

.pv__price-tag {
  padding: 1px 6px;
  color: #fff;
  font-size: 9px;
  background: #c08e6e;
  border-radius: 8px;
}

.pv__teacher {
  display: flex;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid #f5f0ea;
}

.pv__ava {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #e9d9c8;
  flex-shrink: 0;
}

.pv__ava--sm {
  width: 18px;
  height: 18px;
}

.pv__teacher b,
.pv__compact-info b {
  font-size: 12px;
}

.pv__segs {
  display: flex;
  gap: 16px;
  padding: 8px 12px;
  border-bottom: 1px solid #f5f0ea;
}

.pv__seg {
  color: #9a8775;
  font-size: 12px;
}

.pv__seg--on {
  color: #c08e6e;
  font-weight: 600;
  border-bottom: 2px solid #c08e6e;
  padding-bottom: 4px;
}

.pv__ch {
  padding: 6px 12px;
}

.pv__ch--tight {
  padding: 4px 12px;
}

.pv__ch-li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid #f5f0ea;
}

.pv__ch-no {
  color: #bbb;
  font-size: 11px;
}

.pv__ch-tx {
  flex: 1;
  font-size: 12px;
}

.pv__ch-ico {
  color: #c08e6e;
  font-size: 11px;
}

.pv__ch-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px;
  margin: 4px 0;
  background: #faf6f1;
  border-radius: 8px;
}

.pv__cta {
  margin-top: auto;
  padding: 10px;
  text-align: center;
  color: #fff;
  font-size: 13px;
  background: #c08e6e;
}

.pv__cta--ghost {
  color: #c08e6e;
  background: #fff;
  border: 1px solid #c08e6e;
}

.pv__cta--bottom {
  position: sticky;
  bottom: 0;
}

.pv__topbar {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px;
  background: #fff;
  border-bottom: 1px solid #f0f0f0;
}

.pv__topbar-t {
  flex: 1;
  font-size: 12px;
  font-weight: 600;
}

.pv__compact-head {
  display: flex;
  gap: 10px;
  padding: 10px 12px;
}

.pv__compact-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  justify-content: center;
}

.pv__story-intro {
  padding: 10px 12px;
  color: #5a4a3a;
  font-size: 11px;
  line-height: 1.6;
}

.pv__book {
  width: 56px;
  height: 78px;
  background: #c08e6e;
  border-radius: 3px;
  box-shadow: 2px 2px 0 #a06b4a;
}

.pv__book--md {
  width: 70px;
  height: 96px;
}

.pv__book--lg {
  width: 90px;
  height: 124px;
  box-shadow: 3px 3px 0 #a06b4a;
}

.pv__eb-tt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px;
}

.pv__eb-tt b {
  font-size: 13px;
}

.pv__try {
  padding: 8px 12px;
  background: #faf6f1;
}

.pv__try-h {
  color: #6b4a2b;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 6px;
}

.pv__try-bar {
  height: 4px;
  background: #ecd9c8;
  border-radius: 2px;
  overflow: hidden;
}

.pv__try-bar i {
  display: block;
  width: 25%;
  height: 100%;
  background: #c08e6e;
}

.pv__toc {
  padding: 6px 12px;
}

.pv__toc--plain {
  border-top: 1px solid #f5f0ea;
}

.pv__toc-li {
  display: flex;
  gap: 6px;
  padding: 5px 0;
  border-bottom: 1px solid #f5f0ea;
  font-size: 11px;
}

.pv__toc-li span:first-child {
  color: #bbb;
}

.pv__toc-li span:nth-child(2) {
  flex: 1;
}

.pv__toc-li .pv__muted {
  font-size: 10px;
}

.pv__reader-cover {
  display: flex;
  justify-content: center;
  padding: 16px 0 8px;
}

.pv__reader-tt {
  text-align: center;
  padding: 4px 12px;
}

.pv__reader-tt b {
  font-size: 13px;
}

.pv__showcase-tt {
  text-align: center;
  padding: 8px 12px;
  font-size: 13px;
}

.pv__gain-stack {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 12px;
}

.pv__gain-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  background: #faf6f1;
  border-radius: 6px;
}

.pv__gain-card b {
  font-size: 11px;
  color: #6b4a2b;
}

.pv__rv-wall {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 12px;
}

.pv__rv {
  display: flex;
  gap: 6px;
  align-items: center;
}

.pv__rv b {
  font-size: 11px;
}

.pv__gains {
  padding: 6px 12px;
}

.pv__gains-h {
  color: #6b4a2b;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 4px;
}

.pv__gains-card {
  background: #faf6f1;
  border-radius: 6px;
  padding: 6px 8px;
}

.pv__gains-li {
  color: #5a4a3a;
  font-size: 11px;
  padding: 2px 0;
}

.pv__notice {
  margin: 6px 12px;
  padding: 4px 8px;
  color: #9a8775;
  font-size: 10px;
  background: #faf6f1;
  border-radius: 4px;
}

/* 2026-10-28：真实数据渲染的补充样式 */
.pv__cover-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  /* 2026-10-28：cover 会把顶部标题裁掉（lx 截图），改 contain 完整显示；
     空隙用与图底色接近的暖白兜底，视觉上仍是整幅封面 */
  object-fit: contain;
  background: #f6f3ee;
}

.pv__price s {
  margin-left: 4px;
  color: #b9a897;
  font-size: 10px;
}

.pv__price--pending {
  color: #b9a897;
}

.pv__about-h {
  padding: 6px 12px 0;
  color: #6b4a2b;
  font-size: 12px;
  font-weight: 600;
}

.pv__about {
  padding: 4px 12px 6px;
}

.pv__about p {
  margin: 2px 0;
  color: #5a4a3a;
  font-size: 11px;
  line-height: 1.55;
}

/* 2026-10-28：详情富文本（与端上 rich-content 同口径：全宽拼图去缝，文本左对齐） */
.pv__rich-html {
  padding: 0 0 6px;
  color: #3a2e25;
  font-size: 11px;
  line-height: 1.6;
  text-align: left;
  word-break: break-word;
}

.pv__rich-html :deep(p) {
  margin: 0 12px 6px;
}

.pv__rich-html :deep(p:has(img)) {
  margin: 0;
  font-size: 0;
  line-height: 0;
}

.pv__rich-html :deep(img) {
  display: block;
  width: 100%;
  max-width: 100%;
  height: auto;
  margin: 0;
  border: 0;
  border-radius: 0;
  vertical-align: top;
}

.pv__about-empty {
  padding: 4px 12px 8px;
  color: #b9a897;
  font-size: 11px;
}

.pv__checklist-h {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px 4px;
}

.pv__checklist {
  padding: 4px 12px;
}

.pv__checklist-card {
  background: #faf6f1;
  border-radius: 8px;
  padding: 8px;
}

.pv__check-li {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 0;
  font-size: 11px;
}

.pv__check {
  color: #c08e6e;
  font-weight: 600;
}

.pv__spec-tight {
  display: flex;
  justify-content: space-between;
  padding: 6px 12px;
  font-size: 11px;
  color: #9a8775;
  border-top: 1px solid #f5f0ea;
}

.pv__video-meta {
  padding: 8px 12px;
}

.pv__video-meta b {
  font-size: 13px;
}

.pv__play {
  color: #fff;
  font-size: 24px;
}

.pv__play--lg {
  font-size: 36px;
}

.pv__badge {
  position: absolute;
  top: 12px;
  right: 12px;
  padding: 1px 6px;
  color: #fff;
  font-size: 9px;
  background: rgba(0, 0, 0, 0.5);
  border-radius: 4px;
}

.pv__video-sub {
  position: absolute;
  bottom: 12px;
  left: 12px;
  right: 12px;
  color: #fff;
  font-size: 11px;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}

.pv__swiper {
  position: relative;
  /* 2026-10-29（lx：商品主图没完整展示）：实物主图 1:1，原固定 height:180px 扁容器
     会把 contain 的图压小留白、cover 裁内容。改 1:1 等比容器，主图完整展示。 */
  aspect-ratio: 1;
  height: auto;
  background: linear-gradient(135deg, #e9d9c8, #c08e6e);
}

.pv__swiper-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background: #f6f3ee;
}

.pv__dots {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 4px;
}

.pv__dots i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.5);
}

.pv__dots i.on {
  background: #fff;
}

.pv__ph-tt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px;
}

.pv__ph-tt b {
  font-size: 13px;
}

.pv__picks {
  padding: 4px 12px;
  border-top: 1px solid #f5f0ea;
}

.pv__pick {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid #f5f0ea;
  font-size: 11px;
}

.pv__pick span {
  color: #9a8775;
  width: 40px;
}

.pv__pick b {
  flex: 1;
  color: #5a4a3a;
  font-weight: 400;
}

.pv__pick i {
  color: #ccc;
}

.pv__rich {
  margin: 6px 12px;
  padding: 20px 8px;
  text-align: center;
  color: #bbb;
  font-size: 10px;
  background: #faf6f1;
  border-radius: 4px;
}

.pv__rich--story {
  padding: 40px 8px;
}

.pv__review {
  padding: 8px 12px;
  color: #9a8775;
  font-size: 11px;
  border-top: 1px solid #f5f0ea;
}

.pv__ph-cta {
  display: flex;
  gap: 6px;
  margin-top: auto;
  padding: 8px 10px;
}

.pv__ph-cta .pv__cta {
  flex: 1;
  margin-top: 0;
  padding: 8px;
}

/* 2026-12-01：physical_classic 暖米宣纸风格（与小程序端 1:1 对齐） */
.pv-ph--classic,
.pv-dg--checklist {
  background: #fcf5ea;
}

.pv__nav-safe {
  position: sticky;
  top: 0;
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 56px 0 8px;
  background: #fdf6ec;
  border-bottom: 1px solid rgba(60, 30, 10, 0.06);
}

.pv__nav-back {
  width: 20px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #2c241d;
  font-size: 16px;
  line-height: 1;
  flex-shrink: 0;
}

.pv__nav-title {
  flex: 1;
  min-width: 0;
  color: #2c241d;
  font-size: 11px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pv__badge--bottom-left {
  top: auto;
  bottom: 8px;
  left: 8px;
  right: auto;
}

.pv__pager {
  position: absolute;
  right: 8px;
  bottom: 8px;
  z-index: 3;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(18, 16, 14, 0.58);
  color: #fff;
  font-size: 9px;
  font-weight: 600;
}

.pv__swiper-play {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding-left: 2px;
  color: #e65308;
  font-size: 14px;
  background: rgba(255, 255, 255, 0.9);
  border-radius: 50%;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
}

.pv__ph-head {
  margin: 8px 10px 6px;
  padding: 10px;
  background: #fffdf9;
  border-radius: 10px;
}

.pv__ph-price {
  display: flex;
  align-items: baseline;
  gap: 5px;
  margin-bottom: 5px;
}

.pv__ph-price b {
  color: #e65308;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.1;
}

.pv__yen {
  font-size: 12px;
  margin-right: 1px;
}

.pv__ph-price s {
  color: #a89888;
  font-size: 11px;
}

.pv__ph-title {
  color: #2c241d;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.45;
  text-align: left;
}

.pv__ph-card {
  margin: 0 10px 6px;
  padding: 2px 10px;
  background: #fffdf9;
  border-radius: 10px;
}

.pv__pick--last {
  border-bottom: none;
}

.pv__ph-detail {
  margin-top: 4px;
  background: #fffdf9;
}

.pv__ph-bar {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: auto;
  padding: 7px 8px;
  background: #fffaf2;
  border-top: 1px solid #efe4d6;
}

.pv__ph-icon {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  color: #6b5b4c;
  font-size: 9px;
  line-height: 1.2;
}

.pv__ph-icon i {
  font-style: normal;
  font-size: 13px;
}

.pv__ph-btn {
  flex: 1;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.pv__ph-btn--cart {
  color: #c84b0a;
  background: #fdebd8;
}

.pv__ph-btn--buy {
  color: #fff;
  background: #e65308;
}

.pv__min-tt {
  padding: 10px 12px 4px;
  font-size: 14px;
}

.pv__min-desc {
  padding: 6px 12px;
  color: #9a8775;
  font-size: 11px;
}
</style>
