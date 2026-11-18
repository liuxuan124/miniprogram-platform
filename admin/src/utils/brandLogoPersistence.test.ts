/**
 * 品牌 Logo 持久化契约（2026-10-12）
 *
 * 修的是「工作台设了 Logo，刷新就丢」：
 *   三个入口（上传 / 素材库 / 手填链接）原来**只改内存**，保存必须手点按钮；
 *   生产实证 `miniappBrandConfig.updated_at` 停在 2026-09-27（15 天没动过）——
 *   运营设过 Logo 却从没落过库。而页头写着「改动存入草稿」，用户以为已经存了。
 *
 * 这里锁四件事：
 *   1. 三个入口都是「一次完整动作 → 立即落库」（不等防抖）
 *   2. 连续输入（名称/标语/文字标/手填链接）走防抖自动保存
 *   3. 失败必须明确提示（常驻错误条 + 首次 toast），且不阻塞手动保存语义
 *   4. **跨层字段名对锁**：前端写的键、后端允许的键、归一化保留的字段必须是同一套
 *
 * ⚠️ 断言对象是「真代码」，一律读**剥掉注释**的版本（注释里会写旧实现的名字）。
 * ⚠️ 注释正文里不能出现真的「星斜线」，否则块注释会提前闭合（本项目反复踩过）。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
/** admin/src/utils → 仓库根 */
const REPO_ROOT = join(HERE, '../../..')

const strip = (s: string) =>
  s
    .replace(/([\w-]+)\/\*/g, '$1/\uFF0A')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')

const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8')

const HUB = strip(read('admin/src/views/mini/appearance-hub.vue'))
const BRAND_UTIL = strip(read('admin/src/utils/brand-config.ts'))
const BACKEND = strip(read('backend/src/main/java/com/miniprogram/service/impl/SystemConfigServiceImpl.java'))

describe('三个入口：一次完整动作即落库', () => {
  it('Logo 入口调的是 persistLogoChange（不是只标脏）', () => {
    // 上传成功回调
    expect(HUB).toMatch(/onSuccess:\s*\(url\)\s*=>\s*\{[\s\S]{0,200}persistLogoChange\(\)/)
    // 素材库选择
    expect(HUB).toMatch(/function onPickLogoAsset[\s\S]{0,240}persistLogoChange\(\)/)
    // 移除
    expect(HUB).toMatch(/function removeLogo[\s\S]{0,200}persistLogoChange\(\)/)
  })

  it('persistLogoChange = 标脏 + 立即保存', () => {
    const fn = HUB.match(/function persistLogoChange\(\)\s*\{([\s\S]*?)\n\}/)
    expect(fn).not.toBeNull()
    expect(fn![1]).toMatch(/brandDirty\.value = true/)
    expect(fn![1]).toMatch(/saveBrandNow\(\)/)
  })

  it('saveBrandNow 会取消防抖定时器并立刻保存（不给"输入中"留窗口）', () => {
    const fn = HUB.match(/function saveBrandNow\(\)\s*\{([\s\S]*?)\n\}/)
    expect(fn).not.toBeNull()
    expect(fn![1]).toMatch(/clearTimeout\(autoSaveTimer\)/)
    expect(fn![1]).toMatch(/saveBrand\(\{ auto: true \}\)/)
  })

  it('不再存在"只标脏不保存"的旧入口', () => {
    expect(HUB).not.toMatch(/function markLogoDirty/)
  })
})

describe('连续输入：防抖自动保存', () => {
  it('品牌表单的每个输入都接了 scheduleAutoSave', () => {
    const inputs = HUB.match(/@input="brandDirty = true[^"]*"/g) || []
    expect(inputs.length).toBeGreaterThanOrEqual(5)
    for (const i of inputs) expect(i).toMatch(/scheduleAutoSave\(\)/)
  })

  it('手填链接那一路也在其中（含 brokenLogo 复位）', () => {
    expect(HUB).toMatch(/@input="brandDirty = true; brokenLogo = false; scheduleAutoSave\(\)"/)
  })

  it('防抖时长 800ms，且输入过程中不写库', () => {
    expect(HUB).toMatch(/AUTO_SAVE_DEBOUNCE = 800/)
    const fn = HUB.match(/function scheduleAutoSave\(delay = AUTO_SAVE_DEBOUNCE\)\s*\{([\s\S]*?)\n\}/)
    expect(fn).not.toBeNull()
    expect(fn![1]).toMatch(/clearTimeout\(autoSaveTimer\)/)
    expect(fn![1]).toMatch(/setTimeout/)
  })
})

describe('保存语义：自动不打扰、失败要明确', () => {
  it('saveBrand 接受 auto 选项', () => {
    expect(HUB).toMatch(/async function saveBrand\(opts: \{ auto\?: boolean \} = \{\}\)/)
    expect(HUB).toMatch(/const isAuto = opts\.auto === true/)
  })

  it('自动保存成功不弹 toast；手动保存保留成功提示', () => {
    expect(HUB).toMatch(/if \(!isAuto\) \{\s*ElMessage\.success\('品牌配置已保存/)
  })

  it('失败一律有界面常驻错误态（不只弹 toast）', () => {
    expect(HUB).toMatch(/brandSaveState\.value = 'error'/)
    expect(HUB).toMatch(/brandSaveError\.value = e instanceof Error/)
  })

  it('自动保存失败只提示一次（防连挂刷屏），成功后复位', () => {
    expect(HUB).toMatch(/if \(!isAuto \|\| !autoSaveFailNotified\)/)
    expect(HUB).toMatch(/autoSaveFailNotified = true/)
    expect(HUB).toMatch(/autoSaveFailNotified = false/)
  })

  it('保存中再来的改动会排队补存（最后一次改动不被吞）', () => {
    expect(HUB).toMatch(/if \(brandSaving\.value\) \{[\s\S]{0,80}pendingAutoSave = true/)
    // ⚠️ 必须锚到 saveBrand 本体：文件里还有别的 `finally`（saveTabs 的），
    //    直接抓 `finally {...}` 会匹配到那一个（第一次就抓错了）
    const brandFn = HUB.match(
      /async function saveBrand\(opts: \{ auto\?: boolean \} = \{\}\)\s*\{([\s\S]*?)\n\}\n/,
    )
    expect(brandFn).not.toBeNull()
    expect(brandFn![1]).toMatch(/pendingAutoSave/)
    expect(brandFn![1]).toMatch(/scheduleAutoSave\(0\)/)
  })
})

describe('离开页面兜底', () => {
  it('路由守卫先 await flushAutoSave，再决定是否拦', () => {
    const g = HUB.match(/onBeforeRouteLeave\(async \(\) => \{([\s\S]*?)\n\}\)/)
    expect(g).not.toBeNull()
    expect(g![1]).toMatch(/await flushAutoSave\(\)/)
    // flush 必须在 hasUnsaved 判断之前
    expect(g![1].indexOf('await flushAutoSave()')).toBeLessThan(g![1].indexOf('hasUnsaved'))
  })

  it('flushAutoSave 真的把改动存下去（不是空实现）', () => {
    const fn = HUB.match(/async function flushAutoSave\(\)\s*\{([\s\S]*?)\n\}/)
    expect(fn).not.toBeNull()
    expect(fn![1]).toMatch(/brandDirty\.value\) await saveBrand\(\{ auto: true \}\)/)
  })

  it('onUnmounted 移除 beforeunload 监听（原来只移了 keydown，会漏到别的页面）', () => {
    const u = HUB.match(/onUnmounted\(\(\) => \{([\s\S]*?)\n\}\)/)
    expect(u).not.toBeNull()
    expect(u![1]).toMatch(/removeEventListener\('beforeunload'/)
    expect(u![1]).toMatch(/flushAutoSave\(\)/)
  })

  it('工作台在 keep-alive 里，补 onDeactivated 兜底', () => {
    expect(HUB).toMatch(/onDeactivated\(\(\) => \{\s*void flushAutoSave\(\)/)
  })
})

describe('跨层字段名对锁（前后端 + 归一化）', () => {
  it('前端写的三个键与后端白名单里的键逐字一致', () => {
    for (const key of ['miniappBrandConfig', 'site_name', 'site_logo']) {
      expect(BRAND_UTIL).toContain(`configKey: '${key}'`)
      expect(BACKEND).toContain(`"${key}"`)
    }
  })

  it('归一化必须保留 logoUrl（白名单式重建漏字段 = 保存后被静默丢弃）', () => {
    expect(BRAND_UTIL).toMatch(/const logoUrl = pickText\(src\.logoUrl \|\| legacyMap\.site_logo, ''\)/)
    expect(BRAND_UTIL).toMatch(/return \{\s*appName,\s*logoUrl,/)
  })

  it('兼容旧键：site_logo 会被当成 logoUrl 读回', () => {
    expect(BRAND_UTIL).toMatch(/legacy\.site_logo = value/)
  })

  it('后端 batchUpdate 不做键过滤（写了就会落库）', () => {
    const fn = BACKEND.match(/public void batchUpdateConfigs\(ConfigBatchUpdateDTO dto\)\s*\{([\s\S]*?)\n    \}/)
    expect(fn).not.toBeNull()
    // 不应出现任何白名单判断
    expect(fn![1]).not.toMatch(/PUBLIC_CONFIG_KEYS|RUNTIME_PUBLIC_CONFIG_KEYS/)
    expect(fn![1]).toMatch(/save\(config\)/)
    expect(fn![1]).toMatch(/updateById\(config\)/)
  })
})
