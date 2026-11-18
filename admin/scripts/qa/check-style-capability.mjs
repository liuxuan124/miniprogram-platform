#!/usr/bin/env node
/**
 * 样式能力登记表 交叉校验门禁（2026-10-06 新增）
 * ============================================================================
 *
 * 🔴 这道门禁存在的理由
 * `styleCapability.ts` 是「面板允许暴露哪些样式项」的**单一真相源**。
 * 但登记本身很容易腐化：改了渲染器忘了改表，或图省事先登记能力、
 * 渲染器后补 —— 结果就是又造出一个「可编辑但不生效」的空转控件。
 *
 * 改造前就有这种真实案例：
 *   - `padding_*`：面板能改，全组件无效（外壳硬编码 0）
 *   - `item_gap`：4 个组件能改，渲染器从不读
 * 所以这里用**渲染器源码实际引用**反向校验登记表，
 * 不一致直接 exit 1，让「配了不生效」无法再溜进发布。
 *
 * 用法：node admin/scripts/qa/check-style-capability.mjs
 * ⚠️ 判据要选**不会被 terser 改名**的字符串（属性名/字段名），
 *    不要用变量名（上一轮吃过 `displayUnit` 被改名的亏）。
 */

import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..', '..')
const RENDERERS = join(ROOT, 'src', 'components', 'page-builder', 'renderers')

const capPath = join(ROOT, 'src', 'components', 'page-builder', 'styleCapability.ts')
const capSrc = readFileSync(capPath, 'utf8')

/** 读渲染器目录全部源码，拼成一个大字符串便于 includes 检索 */
const rendererSrc = readdirSync(RENDERERS)
  .filter((f) => f.endsWith('.vue'))
  .map((f) => {
    const body = readFileSync(join(RENDERERS, f), 'utf8')
    return { file: f, body }
  })

const allSrc = rendererSrc.map((r) => r.body).join('\n')

/** 哪些渲染器文件真的引用了某个字段 */
function filesReferencing(field) {
  return rendererSrc.filter((r) => r.body.includes(field)).map((r) => r.file.replace('.vue', ''))
}

const errors = []
const warns = []

// ---------------------------------------------------------------------------
// 1. item_gap：登记在名单里的组件，其渲染器必须真的引用 item_gap
// ---------------------------------------------------------------------------
const itemGapBlock = capSrc.match(/export const ITEM_GAP_TYPES:[\s\S]*?\n\]/)
const itemGapTypes = itemGapBlock ? [...itemGapBlock[0].matchAll(/ComponentType\.(\w+)/g)].map((m) => m[1]) : []
const gapFiles = filesReferencing('item_gap')
/** 类型名 → 渲染器文件名，精确匹配（防 Image ↔ ImageText 子串碰撞） */
const typeToRenderer = (t) => new RegExp(`^${t}Renderer\\.vue$`, 'i')
const rendererOf = (t) => rendererSrc.find((r) => typeToRenderer(t).test(r.file))

for (const t of itemGapTypes) {
  // FeatureCards 读的是 style.item_gap，BrandHeader 读 props.item_gap，都算
  const r = rendererOf(t)
  if (!r) {
    errors.push(`ITEM_GAP_TYPES 含 ${t}，但找不到 ${t}Renderer.vue（新增组件类型时请同步本表）`)
  } else if (!r.body.includes('item_gap')) {
    errors.push(`ITEM_GAP_TYPES 含 ${t}，但 ${r.file} 里没有 item_gap 引用 —— 配了不生效`)
  }
}

// ---------------------------------------------------------------------------
// 2. 反向：引用了 item_gap 的渲染器，其组件类型应登记（否则运营配不了）
// ---------------------------------------------------------------------------
for (const f of gapFiles) {
  const base = f.replace(/Renderer$/, '')
  const hit = itemGapTypes.some((t) => typeToRenderer(t).test(`${f}.vue`))
  if (!hit) warns.push(`${f} 读了 item_gap（组件类型约 ${base}），但未登记进 ITEM_GAP_TYPES —— 运营将无法配置该项`)
}

// ---------------------------------------------------------------------------
// 3. background_color：登记的组件必须**真的读 style.background_color**
// ⚠️ 这里必须区分**两条通道**（踩过的坑）：
//      style.background_color  ← 通用「组件背景」写的就是这条
//      props.background_color  ← 另一条，NoticeBar/Container/PromoBanner 走这条
//    grep 裸字段名会把两条一起捞出来，导致误判成「它支持通用背景」。
//    正解：`grep 'style\??\.background_color'`。
// ---------------------------------------------------------------------------
const bgBlock = capSrc.match(/export const COMPONENT_BG_TYPES:[\s\S]*?\n\]/)
const bgTypes = bgBlock ? [...bgBlock[0].matchAll(/ComponentType\.(\w+)/g)].map((m) => m[1]) : []
const styleBgFiles = rendererSrc
  .filter((r) => /style\??\.background_color/.test(r.body))
  .map((r) => r.file.replace('.vue', ''))
const propsBgFiles = rendererSrc
  .filter((r) => /props\??\.background_color|props\.value\.background_color|p\.value\.background_color/.test(r.body))
  .map((r) => r.file.replace('.vue', ''))

for (const t of bgTypes) {
  const hit = styleBgFiles.some((f) => typeToRenderer(t).test(`${f}.vue`))
  if (!hit) {
    errors.push(`COMPONENT_BG_TYPES 含 ${t}，但没有渲染器读 **style**.background_color（style 通道实测：${styleBgFiles.join(', ') || '无'}）`)
  }
}
// 反向：style 通道的消费方若未登记 → 运营配不了
for (const f of styleBgFiles) {
  const hit = bgTypes.some((t) => typeToRenderer(t).test(`${f}.vue`))
  if (!hit) warns.push(`${f} 读 style.background_color，但未登记进 COMPONENT_BG_TYPES —— 运营将无法配置通用背景`)
}

// ---------------------------------------------------------------------------
// 4. padding_*：通用分组**不得**暴露 —— BaseRenderer 外壳硬编码 0px
//    这条是硬约束：一旦有人把 padding 放回通用分组，门禁立刻拦。
// ⚠️ 判据只认**能力数组里真的登记了** padding，不能全文搜 'padding_*'：
//    否则文件里那句解释「为什么不给」的注释自己就把门禁触发��（自伤）。
// ---------------------------------------------------------------------------
const capabilityArrays = [
  'ITEM_GAP_TYPES',
  'COMPONENT_BG_TYPES',
  'SHADOW_TYPES',
  'GENERIC_TEXT_TYPES',
]
for (const name of capabilityArrays) {
  const blk = capSrc.match(new RegExp(`export const ${name}:[\\s\\S]*?\\n\\]`))
  if (blk && /padding_(top|bottom|left|right)/.test(blk[0])) {
    errors.push(`${name} 里出现了 padding_* —— 通用「内边距」对全部组件空转（外壳 padding 硬编码 0px），不得登记为通用能力`)
  }
}
if (/BaseRenderer[\s\S]{0,4000}paddingTop:\s*'0px'/.test(
  readFileSync(join(RENDERERS, 'BaseRenderer.vue'), 'utf8'),
)) {
  warns.push('BaseRenderer.surfaceStyle 仍硬编码 padding 0px —— 若将来让渲染器真正读 style.padding_*，需同步从本门禁移除 padding 禁令')
}

// ---------------------------------------------------------------------------
// 5. GENERIC_TEXT_TYPES 不得与 split-text-typography 交叉
//    （交叉 = 通用文字控件被 componentTextStyle.scss 的 :not(:has()) 排除，配了不生效）
// ---------------------------------------------------------------------------
const textBlock = capSrc.match(/export const GENERIC_TEXT_TYPES:[\s\S]*?\n\]/)
const genericText = textBlock ? [...textBlock[0].matchAll(/ComponentType\.(\w+)/g)].map((m) => m[1]) : []
const splitFiles = filesReferencing('split-text-typography')
for (const t of genericText) {
  const hit = !!rendererOf(t)?.body.includes('split-text-typography')
  if (hit) {
    errors.push(`GENERIC_TEXT_TYPES 含 ${t}，但其渲染器带 split-text-typography —— componentTextStyle.scss 会整条排除，通用文字色/字号配了不生效（带该类的渲染器：${splitFiles.length} 个）`)
  }
}

// ---------------------------------------------------------------------------
// 6. SHADOW_TYPES 不得含重复
// ---------------------------------------------------------------------------
const shBlock = capSrc.match(/export const SHADOW_TYPES:[\s\S]*?\n\]/)
const shTypes = shBlock ? [...shBlock[0].matchAll(/ComponentType\.(\w+)/g)].map((m) => m[1]) : []
const dupSh = shTypes.filter((t, i) => shTypes.indexOf(t) !== i)
if (dupSh.length) errors.push(`SHADOW_TYPES 有重复项：${[...new Set(dupSh)].join(', ')}`)

// ---------------------------------------------------------------------------
// 输出
// ---------------------------------------------------------------------------
console.log('样式能力门禁 —— 交叉校验渲染器实际消费情况')
console.log(`  item_gap 渲染侧引用方：${gapFiles.join(', ') || '（无）'}`)
console.log(`  style.background_color 通道：${styleBgFiles.join(', ') || '（无）'}`)
console.log(`  props.background_color 通道（另一条，不受通用项影响）：${propsBgFiles.join(', ') || '（无）'}`)
console.log(`  split-text-typography 渲染器：${splitFiles.length} 个`)
console.log(`  登记表：item_gap=${itemGapTypes.length} bg=${bgTypes.length} shadow=${shTypes.length} text=${genericText.length}`)
console.log('')
if (warns.length) {
  console.log('⚠️  提示（不阻断）：')
  warns.forEach((w) => console.log('   - ' + w))
  console.log('')
}
if (errors.length) {
  console.log('❌ 不一致（阻断）：')
  errors.forEach((e) => console.log('   - ' + e))
  process.exit(1)
}
console.log('✅ 登记表与渲染器实际消费一致')
