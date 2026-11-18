#!/usr/bin/env node
/**
 * 「我的页」跨端视觉令牌一致性门禁（2026-10-11）
 * ============================================================================
 *
 * ## 为什么需要
 *
 * 「我的页」有两份渲染实现（管理端预览 `.vue` + 小程序真机 `.wxss`），
 * 色板和图标表各存一份必然漂开 —— 实测到的漂移（改前）：
 *
 *   | 项 | 预览 | 真机 |
 *   |---|---|---|
 *   | 页面底色 | `#f7f4f1`（写死） | `#fdf6ec` |
 *   | 头部 | 写死 `#7c2d12→#b45309→#d97706` | `brand-dark/brand/accent` 渐变 |
 *   | 强调色 | 装饰色变量 | 主题辅色 |
 *   | 快捷图标 | 写死 emoji | 写死 emoji（另一组） |
 *
 * 这些差异**不会报错**，只会在上线后让运营觉得「预览骗人」。
 *
 * ## 判定
 *   ① `minePalette.ts` 的 `MINE_PALETTE_CSS_VARS` ↔ `mine.wxss` 的 AUTO 块，逐字一致
 *   ② `minePalette.ts` 的 `MINE_ICON_KEYS` ↔ `mine.js` 的 `MINE_ICON_KEYS`，逐字一致
 *   ③ 令牌覆盖的「角色色」在两端都**不得**再出现写死 hex
 *      （AUTO 块与 TS 定义处除外）
 *
 * 用法：node scripts/qa/check-mine-palette.js
 * 退出码 0 = 一致；1 = 有漂移（逐项打印差异）
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '../..')
const TS = path.join(ROOT, 'admin/src/components/miniapp-builder/minePalette.ts')
const MINI_WXSS = path.join(ROOT, 'miniapp/pages/mine/mine.wxss')
const MINI_JS = path.join(ROOT, 'miniapp/pages/mine/mine.js')
const PREVIEW = path.join(ROOT, 'admin/src/components/miniapp-builder/MinePagePreview.vue')

const AUTO_BEGIN = '/* AUTO: mine-palette */'
const AUTO_END = '/* /AUTO: mine-palette */'

let failed = 0
const fail = (msg) => { failed++; console.log('  XX ' + msg) }
const ok = (msg) => console.log('  OK ' + msg)

function read(p, label) {
  if (!fs.existsSync(p)) {
    console.error('XX 找不到文件：' + label + ' → ' + p)
    process.exit(1)
  }
  return fs.readFileSync(p, 'utf8')
}

/* ---------- ① 令牌 ---------- */

/** TS: `export const MINE_PALETTE = { pageBg: '#FCF5EA', ... radiusCard: 12, ... }` */
function parsePaletteTs(src) {
  const block = src.slice(
    src.indexOf('export const MINE_PALETTE'),
    src.indexOf('export const MINE_PALETTE_CSS_VARS'),
  )
  const out = {}
  const re = /^\s{2}(\w+):\s*(?:'([^']*)'|(\d+)),/gm
  let m
  while ((m = re.exec(block))) out[m[1]] = m[2] !== undefined ? m[2] : m[3]
  return out
}

/** TS: MINE_PALETTE_CSS_VARS 的 { name, value } 列表（value 里的引用用 palette 还原） */
function parseVarsTs(src, palette) {
  const block = src.slice(
    src.indexOf('export const MINE_PALETTE_CSS_VARS'),
    src.indexOf('export function minePaletteVars'),
  )
  const out = {}
  const re = /\{\s*name:\s*'(--[\w-]+)',\s*value:\s*(?:'([^']*)'|`\$\{MINE_PALETTE\.(\w+)\}px`|MINE_PALETTE\.(\w+))\s*\}/g
  let m
  while ((m = re.exec(block))) {
    if (m[2] !== undefined) out[m[1]] = m[2]
    // 模板字面量 `${MINE_PALETTE.xxx}px` → 补 px；裸引用 `MINE_PALETTE.xxx` → 原值
    else if (m[3] !== undefined) out[m[1]] = `${palette[m[3]]}px`
    else out[m[1]] = palette[m[4]]
  }
  return out
}

/** WXSS AUTO 块里的 `--mn-x: value;` */
function parseVarsWxss(src) {
  const i = src.indexOf(AUTO_BEGIN)
  const j = src.indexOf(AUTO_END)
  if (i < 0 || j < 0 || j < i) return null
  const block = src.slice(i, j)
  const out = {}
  const re = /(--[\w-]+):\s*([^;]+);/g
  let m
  while ((m = re.exec(block))) out[m[1]] = m[2].trim()
  return out
}

/* ---------- ② 图标表 ---------- */

function parseIconKeys(src, anchor) {
  const i = src.indexOf(anchor)
  const j = src.indexOf('}', i)
  if (i < 0 || j < 0) return null
  const block = src.slice(i, j)
  const out = {}
  const re = /(\w+):\s*'([^']+)'/g
  let m
  while ((m = re.exec(block))) out[m[1]] = m[2]
  return out
}

/** `'line:x': '📦',` 形式的映射表（MENU_ICON_EMOJI） */
function parseEmojiMap(src, anchor) {
  const i = src.indexOf(anchor)
  if (i < 0) return null
  const j = src.indexOf('\n}', i)
  if (j < 0) return null
  const block = src.slice(i, j)
  const out = {}
  const re = /'(line:[\w-]+)':\s*'([^']*)'/g
  let m
  while ((m = re.exec(block))) out[m[1]] = m[2]
  return out
}

console.log('「我的页」跨端视觉令牌一致性')
console.log('─────────────────────────────')

const tsSrc = read(TS, 'minePalette.ts')
const wxssSrc = read(MINI_WXSS, 'mine.wxss')
const jsSrc = read(MINI_JS, 'mine.js')
const previewSrc = read(PREVIEW, 'MinePagePreview.vue')

const palette = parsePaletteTs(tsSrc)
const tsVars = parseVarsTs(tsSrc, palette)
const wxssVars = parseVarsWxss(wxssSrc)

if (!Object.keys(palette).length) fail('未能从 minePalette.ts 解析出 MINE_PALETTE')
if (!Object.keys(tsVars).length) fail('未能从 minePalette.ts 解析出 MINE_PALETTE_CSS_VARS')
if (!wxssVars) fail('mine.wxss 缺少 AUTO 块（标记 ' + AUTO_BEGIN + ' / ' + AUTO_END + '）')

if (Object.keys(tsVars).length && wxssVars) {
  const names = new Set([...Object.keys(tsVars), ...Object.keys(wxssVars)])
  let diff = 0
  for (const n of [...names].sort()) {
    const a = tsVars[n]
    const b = wxssVars[n]
    if (a === undefined) { fail(`${n} 只有端上有（值 ${b}）`); diff++; continue }
    if (b === undefined) { fail(`${n} 只有后台有（值 ${a}）`); diff++; continue }
    if (a !== b) { fail(`${n} 两端不一致：admin=${a} / miniapp=${b}`); diff++ }
  }
  if (!diff) ok(`令牌逐字一致（${Object.keys(tsVars).length} 个变量）`)
}

/* 图标表 */
const tsIcons = parseIconKeys(tsSrc, 'export const MINE_ICON_KEYS')
const jsIcons = parseIconKeys(jsSrc, 'const MINE_ICON_KEYS')
if (!tsIcons || !jsIcons) fail('未能解析出 MINE_ICON_KEYS（检查两端是否都定义了）')
else {
  const keys = new Set([...Object.keys(tsIcons), ...Object.keys(jsIcons)])
  let diff = 0
  for (const k of [...keys].sort()) {
    if (tsIcons[k] !== jsIcons[k]) {
      fail(`MINE_ICON_KEYS.${k} 两端不一致：admin=${tsIcons[k]} / miniapp=${jsIcons[k]}`)
      diff++
    }
  }
  if (!diff) ok(`图标表逐字一致（${Object.keys(tsIcons).length} 项）`)
}

/* 图标 key → emoji 的降级表：两端也必须同解（key 一致但映射不同 = 图标还是不一样） */
const EMOJI_TS = path.join(ROOT, 'admin/src/components/miniapp-builder/menuIconEmoji.ts')
const emojiSrc = read(EMOJI_TS, 'menuIconEmoji.ts')
const tsEmoji = parseEmojiMap(emojiSrc, 'export const MENU_ICON_EMOJI')
const jsEmoji = parseEmojiMap(jsSrc, 'const MENU_ICON_EMOJI')
if (!tsEmoji || !jsEmoji) fail('未能解析出 MENU_ICON_EMOJI（检查两端映射表）')
else {
  const keys = new Set([...Object.keys(tsEmoji), ...Object.keys(jsEmoji)])
  let diff = 0
  for (const k of [...keys].sort()) {
    if (tsEmoji[k] !== jsEmoji[k]) {
      fail(`MENU_ICON_EMOJI['${k}'] 两端不一致：admin=${tsEmoji[k]} / miniapp=${jsEmoji[k]}`)
      diff++
    }
  }
  // 我的页用到的每个 key 都必须在表里（否则两端都落到 fallback，图标白改）
  for (const k of Object.values(tsIcons || {})) {
    if (!tsEmoji[k]) { fail(`MINE_ICON_KEYS 用了未登记的 key：${k}`); diff++ }
  }
  if (!diff) ok(`图标降级表逐字一致（${Object.keys(tsEmoji).length} 条），且我的页用到的 key 均已登记`)
}

/* ---------- ③ 不得再写死「角色色」 ---------- */

/* 令牌覆盖的角色在改前用过的写死值 —— 出现即视为漂移回归 */
const LEGACY_HEX = [
  '#f7f4f1', // 旧预览页面底色
  '#7c2d12', '#b45309', '#d97706', // 旧 warm 头部/装饰渐变
  '#fdf6ec', '#2a1c12', '#a1897a', '#6b5443', // 旧暖阁底色/文字
  '#f0f2f5', '#e3e8f0', '#d7dde6', // 旧卡片描边
]

function stripAuto(src) {
  const i = src.indexOf(AUTO_BEGIN)
  const j = src.indexOf(AUTO_END)
  return i >= 0 && j > i ? src.slice(0, i) + src.slice(j) : src
}

/**
 * 剥注释再扫「旧角色色」。
 * 🔴 本仓铁律：**写断言前先剥注释** —— 注释里会解释旧行为并引用旧色值，
 *    不剥就会永远误报（这类假阳性已经踩过）。
 */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
}

for (const [label, src] of [
  ['mine.wxss', stripComments(stripAuto(wxssSrc))],
  ['MinePagePreview.vue', stripComments(previewSrc)],
]) {
  const hits = LEGACY_HEX.filter((h) => src.toLowerCase().includes(h))
  if (hits.length) fail(`${label} 仍写死旧角色色：${hits.join(', ')}`)
  else ok(`${label} 未出现旧角色色写死值`)
}

/* ---------- 结果 ---------- */
console.log('─────────────────────────────')
if (failed) {
  console.log(`发现 ${failed} 处漂移：预览与真机可能又对不上了 ❌`)
  process.exit(1)
}
console.log('「我的页」两端令牌一致 ✅')
