/**
 * 搭建工作台「预览区 / 待发布区」改造契约（2026-10-12）
 *
 * 这轮改的都是「看起来像 UI 调优、实际是行为契约」的点，所以逐条锁住：
 *   1. 预览框底部那个 width:100% 的大按钮在工作台被关掉（不再横跨整张卡）
 *   2. 扫码与复制是**两个**动作：扫码只开弹窗，不得隐式复制
 *   3. 复制链接与二维码必须同源（同一个绝对地址）
 *   4. 反馈是 2 秒轻量 Toast，不再用默认 3 秒的大提示
 *   5. 第⑤步不再放「去版本管理发布」——它与第⑥步重复且绕过发布前检查
 *
 * ⚠️ 断言对象是「真代码」，一律读**剥掉注释**的版本：
 *    注释里会写旧实现的名字（本项目反复踩过，见 MEMORY 的「断言前先剥注释」）。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
/** admin/src/utils → 仓库根 */
const REPO_ROOT = join(HERE, '../../..')

/**
 * 剥注释。
 * ⚠️ `accept="image/*"` 这类「字符串里的 /*」会被块注释正则当成注释开头，
 *    一路吞到下一个「星斜线」标记（实测吃掉数千字符 → 断言假红）。
 *    先把它们换成全角星，再剥。
 *    （本文件写注释时也要小心：注释正文里不能出现真的星斜线，否则这块注释会提前闭合。）
 */
const strip = (s: string) =>
  s
    .replace(/([\w-]+)\/\*/g, '$1/\uFF0A')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')

const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8')

const DEVICE_PREVIEW = strip(read('admin/src/components/mini/DevicePreview.vue'))
const HUB = strip(read('admin/src/views/mini/appearance-hub.vue'))
const DIALOG = strip(read('admin/src/components/mini/MiniH5QrDialog.vue'))
const LIGHT_TOAST = strip(read('admin/src/utils/lightToast.ts'))

/**
 * 第⑤步「预览检查」的面板区间。
 * ⚠️ 必须按区间断言：整个文件里 ElMessage.success 还用在保存品牌 / 发布等别处，
 *    对全文断言 `not.toMatch(/ElMessage\.success\(/)` 会把无关代码算进来（一开始就写错了）。
 */
const PREVIEW_STEP = (() => {
  const i = HUB.indexOf("tab === 'preview'")
  const j = HUB.indexOf("tab === 'publish'")
  return i > -1 && j > i ? HUB.slice(i, j) : ''
})()

describe('DevicePreview：大按钮可关 + 口径可外露', () => {
  it('新增 showQr prop，且默认 true（其它调用点行为不变）', () => {
    expect(DEVICE_PREVIEW).toMatch(/showQr\?:\s*boolean/)
    expect(DEVICE_PREVIEW).toMatch(/showQr:\s*true/)
  })

  it('底部按钮受 showQr 控制', () => {
    expect(DEVICE_PREVIEW).toMatch(/v-if="!frameOnly && showQr"/)
  })

  it('新增大按钮之外，不再有第二个「扫码」入口（避免两处做同一件事）', () => {
    const hits = DEVICE_PREVIEW.match(/扫码在手机上看/g) || []
    expect(hits.length).toBe(1)
  })

  it('向外同步当前口径（草稿/线上）', () => {
    expect(DEVICE_PREVIEW).toMatch(/modeChange:\s*\['draft' \| 'live'\]/)
    expect(DEVICE_PREVIEW).toMatch(/watch\(previewMode,[\s\S]{0,80}emit\('modeChange'/)
  })
})

describe('工作台预览区：紧凑操作行', () => {
  it('预览框关掉自带大按钮（改用操作行）', () => {
    expect(HUB).toMatch(/:show-qr="false"/)
  })

  it('操作行有两个并列按钮：扫码预览 / 复制链接', () => {
    expect(HUB).toMatch(/class="ap-actions"/)
    expect(HUB).toMatch(/class="saas-btn ap-actions__btn"[\s\S]{0,120}手机扫码预览/)
    expect(HUB).toMatch(/class="saas-btn ap-actions__btn"[\s\S]{0,120}复制预览链接/)
  })

  it('操作行按钮不撑满：`.ap-actions__btn` 不得 width:100%，且定为 40px 高', () => {
    const block = HUB.match(/\.ap-actions__btn\s*\{([^}]*)\}/)
    expect(block).not.toBeNull()
    expect(block![1]).toMatch(/height:\s*40px/)
    expect(block![1]).not.toMatch(/width:\s*100%/)
  })

  it('操作行下方有辅助文字（当前版本 + 未发布改动数量）', () => {
    // 🔴 刻意不用 previewHint：它在有阻断项时会返回「预览仅供参考」，
    //    把「草稿/线上 + 改动数」这条基本信息挤掉（实测踩到）
    expect(HUB).toMatch(/ap-actions__hint[\s\S]{0,80}previewScopeText/)
    const fn = HUB.match(/const previewScopeText = computed\(\(\) => \{([\s\S]*?)\n\}\)/)
    expect(fn).not.toBeNull()
    expect(fn![1]).toMatch(/草稿预览/)
    expect(fn![1]).toMatch(/未发布改动/)
  })

  it('旧的 panel 头部「手机预览」小按钮已移除（否则是两个入口）', () => {
    expect(HUB).not.toMatch(/saas-btn--sm"\s*@click="qrVisible = true"[\s\S]{0,60}手机预览</)
  })
})

describe('扫码与复制：两个动作，不互相隐式触发', () => {
  it('扫码按钮只开弹窗，不含任何 clipboard 调用', () => {
    const m = HUB.match(/<button[^>]*@click="qrVisible = true"[^>]*>([\s\S]{0,160}?)<\/button>/)
    expect(m).not.toBeNull()
    expect(m![0]).not.toMatch(/clipboard/)
  })

  it('复制按钮绑的是独立的 copyPreviewLink', () => {
    expect(HUB).toMatch(/@click="copyPreviewLink"/)
  })

  it('copyPreviewLink 只写剪贴板 + 轻量提示，不改其它状态', () => {
    const fn = HUB.match(/async function copyPreviewLink\(\)\s*\{([\s\S]*?)\n\}/)
    expect(fn).not.toBeNull()
    const body = fn![1]
    expect(body).toMatch(/navigator\.clipboard\.writeText/)
    expect(body).toMatch(/预览链接已复制/)
    // 不得顺手开弹窗 / 改 tab —— 「复制」就是复制
    expect(body).not.toMatch(/qrVisible\s*=/)
    expect(body).not.toMatch(/tab\.value\s*=/)
  })

  it('复制失败有明确提示（不是静默失败）', () => {
    const fn = HUB.match(/async function copyPreviewLink\(\)\s*\{([\s\S]*?)\n\}/)
    expect(fn![1]).toMatch(/catch[\s\S]{0,120}复制失败/)
  })

  it('链接与二维码同源：弹窗的 link 传的是同一份 previewLinkAbs', () => {
    expect(HUB).toMatch(/:link="previewLinkAbs"/)
    expect(HUB).toMatch(/const previewLinkAbs = computed/)
    // 且复制用的也是它
    expect(HUB).toMatch(/writeText\(previewLinkAbs\.value\)/)
  })

  it('链接跟随预览口径切换（草稿/线上）', () => {
    const m = HUB.match(/const previewLinkAbs = computed\(\(\) => \{([\s\S]*?)\n\}\)/)
    expect(m).not.toBeNull()
    expect(m![1]).toMatch(/previewShownMode\.value === 'live'[\s\S]{0,120}previewUrlLive/)
    expect(m![1]).toMatch(/window\.location\.origin/)
  })

  it('口径由 DevicePreview 同步上来', () => {
    expect(HUB).toMatch(/@mode-change="previewShownMode = \$event"/)
  })
})

describe('反馈：轻量 Toast', () => {
  it('lightToast 是 2 秒 + 紧凑 class', () => {
    expect(LIGHT_TOAST).toMatch(/duration:\s*2000/)
    expect(LIGHT_TOAST).toMatch(/customClass:\s*'wb-toast-mini'/)
  })

  it('紧凑样式在全局令牌表里有定义（不是凭空一个类名）', () => {
    const tokens = strip(read('admin/src/styles/saas-tokens.scss'))
    expect(tokens).toMatch(/\.el-message\.wb-toast-mini/)
  })

  it('预览区/弹窗不再用默认 ElMessage 大提示（改用轻量 Toast）', () => {
    // 只看第⑤步那一段：页面别处（保存品牌 / 发布）仍用 ElMessage.success，不在本轮范围
    expect(PREVIEW_STEP).not.toBe('')
    expect(PREVIEW_STEP).not.toMatch(/ElMessage\.success\(/)
    expect(PREVIEW_STEP).not.toMatch(/ElMessage\.error\(/)
    // 模板里只绑函数名；真正的 lightToast 调用在 script 函数体里
    expect(PREVIEW_STEP).toMatch(/copyPreviewLink/)
    expect(HUB).toMatch(/lightToast\('预览链接已复制'\)/)
    expect(DIALOG).not.toMatch(/ElMessage\.success\(/)
    expect(DIALOG).not.toMatch(/ElMessage\.error\(/)
  })
})

describe('二维码弹窗：类型可见 / 同源链接 / 可重试', () => {
  it('新增 source 与 link 两个 prop', () => {
    expect(DIALOG).toMatch(/source\?:\s*'draft' \| 'live'/)
    expect(DIALOG).toMatch(/link\?:\s*string/)
  })

  it('传了 link 就直接用，不再自己拼 URL（否则两处地址会分叉）', () => {
    const fn = DIALOG.match(/async function loadH5\(\)\s*\{([\s\S]*?)\n\}/)
    expect(fn).not.toBeNull()
    expect(fn![1]).toMatch(/const provided = String\(props\.link \|\| ''\)\.trim\(\)/)
    expect(fn![1]).toMatch(/if \(provided\)\s*\{[\s\S]{0,60}url\.value = provided/)
  })

  it('弹窗写明当前预览类型（草稿/线上）', () => {
    expect(DIALOG).toMatch(/qr-kind__tag/)
    expect(DIALOG).toMatch(/线上预览/)
    expect(DIALOG).toMatch(/草稿预览/)
  })

  it('生成失败有重试入口', () => {
    expect(DIALOG).toMatch(/class="qr-retry"/)
    expect(DIALOG).toMatch(/function retry\(\)\s*\{/)
  })

  it('复制失败提供手动复制兜底（链接可整段选中）', () => {
    expect(DIALOG).toMatch(/user-select:\s*all/)
    expect(DIALOG).toMatch(/复制失败，请手动复制下方链接/)
  })

  it('打开时重置状态（不残留上一次的二维码/错误）', () => {
    const fn = DIALOG.match(/async function load\(\)\s*\{([\s\S]*?)\n\}/)
    expect(fn).not.toBeNull()
    expect(fn![1]).toMatch(/dataUrl\.value = ''/)
    expect(fn![1]).toMatch(/h5Error\.value = ''/)
  })

  it('保留原有的微信体验版入口（`复制带 pt 的路径` 不能被顺手删掉）', () => {
    expect(DIALOG).toMatch(/复制带 pt 的路径/)
    expect(DIALOG).toMatch(/async function copyLaunchPath\(\)/)
  })
})

describe('第⑤步不再重复发布入口', () => {
  it('预览步骤里没有「去版本管理发布」', () => {
    expect(HUB).not.toMatch(/去版本管理发布/)
  })

  it('改成改动摘要 + 明确指向第 6 步', () => {
    expect(HUB).toMatch(/class="ap-summary"/)
    expect(HUB).toMatch(/待发布改动/)
    expect(HUB).toMatch(/发布入口在第 6 步/)
  })

  it('摘要数字来自既有事实，不编造明细', () => {
    expect(HUB).toMatch(/ap-summary__num[\s\S]{0,120}preview\.wb\.facts\.value\.pendingCount/)
  })

  it('第⑥步的发布入口仍在（不是两头都删掉）', () => {
    expect(HUB).toMatch(/@click="goPublish"/)
  })

  it('第⑤步的检查 CTA 只负责「进入第 6 步」，不直接跳版本管理', () => {
    expect(PREVIEW_STEP).toMatch(/@click="goStep\('publish'\)"/)
    expect(PREVIEW_STEP).not.toMatch(/router\.push\('\/mini\/versions'\)/)
    expect(PREVIEW_STEP).toMatch(/去检查与发布/)
  })
})

describe('手机预览内容：滚动条弱化', () => {
  it('工作台 iframe 版预览也隐藏滚动条（装修器那套规则覆盖不到它）', () => {
    const scss = strip(read('admin/src/styles/editor-scrollbars.scss'))
    expect(scss).toMatch(/\.full-preview \.fp-stage/)
    expect(scss).toMatch(/@include hide-scrollbar/)
  })

  it('hide-scrollbar 保留滚动能力（不是 overflow:hidden）', () => {
    const slim = strip(read('admin/src/styles/slim-scrollbar.scss'))
    const block = slim.match(/@mixin hide-scrollbar\s*\{([\s\S]*?)\n\}/)
    expect(block).not.toBeNull()
    expect(block![1]).toMatch(/scrollbar-width:\s*none/)
    expect(block![1]).not.toMatch(/overflow:\s*hidden/)
  })

  it('横向卡片列表本来就露出下一张（列宽明显小于容器）', () => {
    const pl = strip(read('admin/src/components/page-builder/renderers/ProductListRenderer.vue'))
    expect(pl).toMatch(/grid-auto-columns:\s*minmax\(132px,\s*42%\)/)
  })
})
