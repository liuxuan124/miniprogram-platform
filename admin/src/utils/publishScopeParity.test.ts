/**
 * 「点发布报 401」修复契约（2026-10-12）
 *
 * 生产现场链条（三层叠加）：
 *   ① 工作台显示「未发布改动 2 项」= 页面 1 / 21 有未发布版本（**未被导航绑定**）
 *   ② 发布只发导航绑定页（`buildPreflight()` 遍历 boundIds）→ published=0；
 *      `site_builder_draft` 为空 → promoted=false → 抛 `BusinessException(100101, "没有可发布的改动…")`
 *   ③ `resolveHttpStatus(100101)` 走「6 位分段」分支：substring(2,4)="01" → TYPE_STATUS(1)=**401**
 *      → 前端只看到 "Request failed with status code 401"，真实原因被盖住
 *
 * 这里锁三件事：
 *   A. 100101 必须映射 400（且在「6 位分段」分支**之前**命中）
 *   B. 后端要能区分「会随发布上线」与「未绑定页的未发布版本」
 *   C. 前端发布可行性判断必须与后端同源，且失败提示用后端人话
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(HERE, '../../..')

const strip = (s: string) =>
  s
    .replace(/([\w-]+)\/\*/g, '$1/\uFF0A')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*(\/\/|\*).*$/gm, '')

const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8')

const HANDLER = strip(read('backend/src/main/java/com/miniprogram/common/GlobalExceptionHandler.java'))
const CONTROL = strip(read('backend/src/main/java/com/miniprogram/dto/mini/PendingChangeVO.java'))
const LIST_VO = strip(read('backend/src/main/java/com/miniprogram/dto/mini/PendingChangesVO.java'))
const SITE_SVC = strip(read('backend/src/main/java/com/miniprogram/service/mini/impl/MiniSiteServiceImpl.java'))
const FACTS = strip(read('admin/src/composables/useBuildWorkbench.ts'))
const HUB = strip(read('admin/src/views/mini/appearance-hub.vue'))

describe('A. 100101 不能再被当成「未登录」', () => {
  it('100101（PARAM_INVALID）显式映射为 400', () => {
    expect(HANDLER).toMatch(/Map\.entry\(100101,\s*400\)/)
  })

  it('该映射必须排在「6 位分段」判定之前 —— 否则先被 substring(2,4)="01" 截获成 401', () => {
    const explicitAt = HANDLER.indexOf('EXPLICIT_STATUS.get(code)')
    const sixDigitAt = HANDLER.indexOf('s.length() == 6')
    expect(explicitAt).toBeGreaterThan(-1)
    expect(sixDigitAt).toBeGreaterThan(-1)
    expect(explicitAt).toBeLessThan(sixDigitAt)
  })

  it('100101 确实是「参数校验失败」语义（不是认证错误）', () => {
    const codes = read('backend/src/main/java/com/miniprogram/common/ErrorCode.java')
    expect(codes).toMatch(/PARAM_INVALID\(100101/)
  })
})

describe('B. 后端区分「会随发布上线」与「未绑定页改动」', () => {
  it('PendingChangeVO 新增 publishable 字段', () => {
    expect(CONTROL).toMatch(/private Boolean publishable;/)
  })

  it('PendingChangesVO 新增 publishableTotal', () => {
    expect(LIST_VO).toMatch(/private int publishableTotal;/)
  })

  it('页面条目按「是否被底部导航绑定」标记（与 buildPreflight 同一判据）', () => {
    const fn = SITE_SVC.match(/public PendingChangesVO listPendingChanges\(\)\s*\{([\s\S]*?)\n    \}/)
    expect(fn).not.toBeNull()
    expect(fn![1]).toMatch(/setPublishable\(boundIds\.contains\(page\.getId\(\)\)\)/)
    expect(fn![1]).toMatch(/setPublishableTotal/)
    // 站点草稿（会提升）恒为可发布
    expect(fn![1]).toMatch(/site\.setPublishable\(true\)/)
  })

  it('发布范围确实只含绑定页（说明 publishable 的必要性）', () => {
    const rel = read('backend/src/main/java/com/miniprogram/service/impl/MiniappReleaseServiceImpl.java')
    expect(rel).toMatch(/for \(Long id : boundIds\)[\s\S]{0,200}PublishPreflightVO\.Item/)
  })
})

describe('C. 前端：判断同源 + 提示用后端人话', () => {
  it('facts 有 publishableCount，且后端未升级时回落成 pendingCount（前端可先上）', () => {
    expect(FACTS).toMatch(/publishableCount: number/)
    expect(FACTS).toMatch(/const pub = Number\(\(p as \{ publishableTotal\?: number \} \| null\)\?\.publishableTotal\)/)
    expect(FACTS).toMatch(/facts\.publishableCount = Number\.isFinite\(pub\) && pub >= 0 \? pub : facts\.pendingCount/)
  })

  it('发布按钮的可用性判断改用 publishableCount（不再用总数）', () => {
    const disabled = HUB.match(/:disabled="!preview\.canPublish\.value \|\| !preview\.wb\.facts\.value\.(\w+)/g) || []
    expect(disabled.length).toBeGreaterThanOrEqual(1)
    for (const d of disabled) expect(d).toMatch(/publishableCount/)
  })

  it('goPublish 的确认文案与前置值也用 publishableCount', () => {
    const fn = HUB.match(/async function goPublish\(\)\s*\{([\s\S]*?)\n\}/)
    expect(fn).not.toBeNull()
    expect(fn![1]).toMatch(/const pending = preview\.wb\.facts\.value\.publishableCount/)
  })

  it('发布失败提示优先展示后端 message（不再只显示 axios 状态码）', () => {
    const fn = HUB.match(/async function goPublish\(\)\s*\{([\s\S]*?)\n\}/)
    expect(fn![1]).toMatch(/apiErrorMessage\(e,/)
    expect(fn![1]).not.toMatch(/ElMessage\.error\(e instanceof Error \? e\.message/)
  })

  it('界面如实说明"另有 N 项未绑定页改动，不会随本次发布上线"', () => {
    expect(HUB).toMatch(/const unboundedPendingCount = computed/)
    expect(HUB).toMatch(/ap-pub__extra[\s\S]{0,160}unboundedPendingCount/)
    expect(HUB).toMatch(/不会随本次发布上线/)
  })

  it('保存导航草稿后刷新 preview，切到预览/发布步骤也会刷新，避免「去发布」沿用旧的 publishableCount=0', () => {
    const persistFn = HUB.match(/async function persistTabs\([\s\S]*?\n\}/)
    expect(persistFn).not.toBeNull()
    expect(persistFn![0]).toMatch(/preview\.load\(\)/)

    const goStepFn = HUB.match(/function goStep\([\s\S]*?\n\}/)
    expect(goStepFn).not.toBeNull()
    expect(goStepFn![0]).toMatch(/preview\.load\(\)/)

    // 并发保护：refresh(true) 在加载中不直接丢弃，等上一轮结束后补刷一次
    expect(FACTS).toMatch(/pendingForceRefresh/)
  })
})
