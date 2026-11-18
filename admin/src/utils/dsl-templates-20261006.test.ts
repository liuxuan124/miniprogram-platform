/**
 * 模板管理回归（2026-10-06）
 *
 * 覆盖本轮修的四个真问题（都是用户可直接复现的）：
 *   1. 页面模板预览失败 →面板被关掉，看起来"点了没反应"
 *   2. 模板「编辑」实际走的是"创建普通页面"，文案与结果不一致
 *   3. 「我的模板」沿用整店模板的场景计数
 *   4. 未知场景编码被静默归为「内容社区」
 *
 * ⚠️ 断言原则：能按代码结构锚点定位的，不要用滑动窗口正则
 *    （今天在别处已经因此连续误判三次）。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import {
  normalizeTemplateScene,
  resolveStoreTemplateScene,
  resolvePageTemplateScene,
  TEMPLATE_SCENE_LABEL,
  TEMPLATE_SCENE_CHIPS,
} from '../constants/templateScenes'

const TPL = readFileSync(resolve(__dirname, '../views/mini/templates.vue'), 'utf-8')
const PANEL = readFileSync(resolve(__dirname, '../components/mini/TemplatePreviewPanel.vue'), 'utf-8')
const CENTER = readFileSync(resolve(__dirname, '../views/page-builder/template-center.vue'), 'utf-8')
const SCENE_SRC = readFileSync(resolve(__dirname, '../constants/templateScenes.ts'), 'utf-8')

describe('🔴 页面模板预览失败不能关面板（2026-10-06）', () => {
  it('失败时不调用 closeSidePanel / 关弹窗', () => {
    // 取 openPagePreview 函数体
    const i = TPL.indexOf('async function openPagePreview')
    const body = TPL.slice(i, TPL.indexOf('function onPreviewDialogClosed'))
    expect(body).toMatch(/previewError\.value =/)
    expect(body).not.toMatch(/closeSidePanel\(\)/)
    expect(body).not.toMatch(/previewDialogVisible\.value = false\s*\n\s*\}\s*catch/)
  })

  it('面板保持打开，只把错误写进状态', () => {
    const i = TPL.indexOf('async function openPagePreview')
    const body = TPL.slice(i, TPL.indexOf('function onPreviewDialogClosed'))
    // 打开面板发生在加载**之前**
    expect(body.indexOf("sidePanel.value = 'preview'")).toBeLessThan(body.indexOf('createPreviewDraft'))
  })

  it('提供重试', () => {
    expect(TPL).toMatch(/async function retryPreview/)
  })

  it('三态都有 UI：加载 / 失败 / 空', () => {
    expect(TPL).toMatch(/正在准备预览/)
    expect(TPL).toMatch(/预览加载失败/)
    expect(TPL).toMatch(/没有可显示的预览内容/)
  })

  it('预览面板组件同样支持 error + retry', () => {
    expect(PANEL).toMatch(/error\?: string/)
    expect(PANEL).toMatch(/retry: \[\]/)
    expect(PANEL).toMatch(/emit\('retry'\)|\$emit\('retry'\)/)
  })

  it('关闭时清理临时预览对象（不留服务端垃圾）', () => {
    expect(TPL).toMatch(/deletePreviewDraft/)
    expect(TPL).toMatch(/cleanupPagePreviewToken/)
  })

  it('🔴 不声称是微信小程序体验版（实际是 H5）', () => {
    expect(TPL).not.toMatch(/扫码看真机/)
    expect(TPL).toMatch(/扫码看 H5 预览/)
  })
})

describe('🔴 模板编辑 ≠ 创建页面（2026-10-06）', () => {
  it('有明确的模式区分', () => {
    expect(CENTER).toMatch(/centerMode/)
    expect(CENTER).toMatch(/'create' \| 'edit'/)
  })

  it('标题随模式变化', () => {
    expect(CENTER).toMatch(/centerMode === 'edit' \? '编辑模板' : '模板'/)
  })

  it('编辑模式的保存分路：编辑走 saveTemplateLayoutOnly，创建才走 handleUseTemplate', () => {
    const i = CENTER.indexOf('async function handleSaveAndApply')
    expect(i, '未找到 handleSaveAndApply').toBeGreaterThan(-1)
    // ⚠️ 用「下一个顶层 function 声明」作边界，不要猜具体函数名 ——
    //    onEditorSave 在它**之前**，我第一次取边界就取反了（今天第 10 次）。
    const rest = CENTER.slice(i)
    const nextFn = rest.slice(1).search(/\n(?:async )?function /)
    const body = nextFn > 0 ? rest.slice(0, nextFn + 1) : rest
    expect(body).toMatch(/saveTemplateLayoutOnly/)
    expect(body).toMatch(/handleUseTemplate/)
    // 编辑模式必须**先于**创建模式判断（早返回）
    expect(body.indexOf('saveTemplateLayoutOnly')).toBeLessThan(body.indexOf('handleUseTemplate'))
  })

  it('编辑保存真的写回模板（用真实接口 updateTemplate）', () => {
    expect(CENTER).toMatch(/saveTemplateLayoutOnly/)
    expect(CENTER).toMatch(/await updateTemplate\(/)
  })

  it('明确说明不会影响已创建的页面', () => {
    expect(CENTER).toMatch(/已经创建.*不会被改动/)
  })

  it('保存按钮文案随模式变，且有 loading 防重复提交', () => {
    expect(CENTER).toMatch(/保存模板修改/)
    expect(CENTER).toMatch(/:loading="savingTemplate"/)
  })
})

describe('🔴 场景计数按当前 Tab 算（2026-10-06）', () => {
  it('三个 Tab 各自取自己的集合', () => {
    const i = TPL.indexOf('const sceneChipViews = computed')
    const body = TPL.slice(i, TPL.indexOf('watch(tab,'))
    expect(body).toMatch(/kind === 'page' \? pageTemplates\.value : kind === 'mine' \? myTemplates\.value : storeListBase\.value/)
  })

  it('不再只有 usePage 两个分支', () => {
    const i = TPL.indexOf('const sceneChipViews = computed')
    const body = TPL.slice(i, TPL.indexOf('watch(tab,'))
    expect(body).not.toMatch(/usePage \? pageTemplates : storeListBase/)
  })
})

describe('🔴 未知场景不再静默归类（2026-10-06）', () => {
  it('normalize 对未知的显式中文仍能识别（保留旧编码兼容）', () => {
    expect(normalizeTemplateScene('知识付费')).toBe('knowledge')
    expect(normalizeTemplateScene('knowledge_pay')).toBe('knowledge')
    expect(normalizeTemplateScene('content_ip')).toBe('content')
  })

  it('任务书点名的编码都已登记', () => {
    expect(SCENE_SRC).toMatch(/planet:/)
    expect(SCENE_SRC).toMatch(/discover:/)
    expect(SCENE_SRC).toMatch(/content_ip:/)
    expect(SCENE_SRC).toMatch(/home:/)
  })

  it('🔴 识别不到时返回 unknown，**不是 content**', () => {
    const st = resolveStoreTemplateScene({ id: 1, templateCode: 'zzz-unknown-code' })
    expect(st).toBe('unknown')

    const pt = resolvePageTemplateScene({ id: 2, category: 'zzz-unknown' })
    expect(pt).toBe('unknown')
  })

  it('unknown 有独立的标签与筛选项', () => {
    expect(TEMPLATE_SCENE_LABEL.unknown).toBe('未识别场景')
    expect(TEMPLATE_SCENE_CHIPS.some((c) => c.key === 'unknown')).toBe(true)
  })

  it('界面上显示原始值而不是伪装成某个场景', () => {
    expect(TPL).toMatch(/未识别场景（/)
    expect(TPL).toMatch(/rawTemplateScene/)
  })

  it('⚠️ 不得靠模板名称自动归类（任务书明令）', () => {
    // 只允许按结构化字段判定；中文正则兜底只能用于 scene 字段本身的值
    const i = SCENE_SRC.indexOf('export function normalizeTemplateScene')
    const body = SCENE_SRC.slice(i, SCENE_SRC.indexOf('export function resolveStoreTemplateScene'))
    expect(body).not.toMatch(/item\.name|tpl\.name|templateName/)
  })
})

describe('🔴 封面比例统一（2026-10-06）', () => {
  it('容器用固定宽高比，不再只有 min-height', () => {
    /*
     * ⚠️ 2026-10-09：原来写的是 `.tpl-art {[\s\S]{0,400}?}` ——
     * 用「块内字符数上限」来截 CSS 块，注释一长（本轮加了收敛重复定义的说明）
     * `aspect-ratio` 就被推到 400 字符之外，正则转而匹配到后面窄屏媒体查询里的
     * `4 / 3`，报了一个与设计意图无关的假失败。
     * 改成不依赖字符数：直接要求「.tpl-art 块里出现 16/10」。
     */
    expect(TPL).toMatch(/\.tpl-art \{[\s\S]*?aspect-ratio:\s*16\s*\/\s*10/)
    // 仍然是"固定宽高比"，而不是退回只有 min-height
    expect(TPL).toMatch(/\.tpl-art \{[\s\S]*?min-height/)
  })

  it('窄屏降为 4:3', () => {
    expect(TPL).toMatch(/aspect-ratio:\s*4\s*\/\s*3/)
  })

  it('无结构无图时明确标注「示意封面」', () => {
    const cover = readFileSync(
      resolve(__dirname, '../components/mini/TemplateSkeletonCover.vue'),
      'utf-8',
    )
    expect(cover).toMatch(/示意封面/)
    // 🔴 类名是 `tpl-cover-none`，不是 `tpl-skel__none`。
    //    之前这条断言写的是 tpl-skel__none —— 全仓**只有这一行**含它，
    //    组件里从来没有过这个类，所以这条断言从写下起就一直是红的
    //    （被上一行 `toMatch(/示意封面/)` 先失败挡住，没人看到第二行）。
    //    按实际实现校准。
    expect(cover).toMatch(/tpl-cover-none/)
    expect(cover).toMatch(/该模板暂无结构与封面图/)
  })

  it('🔴 同一选择器不得出现两份定义（后者会静默覆盖前者）', () => {
    // 真实事故：`.tpl-cover-none` 被改过两遍，一份调颜色、一份加副标题，
    // SCSS 不报错、后一份胜出 → 前一份的 color/font-size 全丢，
    // 界面上表现为"斜纹底上的文字颜色莫名变了"，且没有任何报错。
    const cover = readFileSync(
      resolve(__dirname, '../components/mini/TemplateSkeletonCover.vue'),
      'utf-8',
    )
    const selectors = [...cover.matchAll(/^\.([a-zA-Z][\w-]*)\s*\{/gm)].map((m) => m[1])
    const counts: Record<string, number> = {}
    for (const s of selectors) counts[s] = (counts[s] || 0) + 1
    const dupes = Object.entries(counts)
      .filter(([, n]) => n > 1)
      .map(([s, n]) => `${s} x${n}`)
    expect(dupes, `存在重复定义的类：${dupes.join('、')}`).toEqual([])
  })
})