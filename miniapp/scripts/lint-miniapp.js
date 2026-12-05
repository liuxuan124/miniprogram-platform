#!/usr/bin/env node
/**
 * scripts/lint-miniapp.js — 小程序端静态质量与跨端契约门禁（纯 Node 零外部依赖）
 *
 * 检查项：
 *   1. 活跃 .js 语法校验（vm.Script）
 *   2. app.json 主包/分包页面存在性 + pages/ 零僵尸目录 + project.config.json 无失效忽略项
 *   3. 全量 .json usingComponents 目标组件存在性
 *   4. 全量活跃 .js require(...) 静态路径存在性
 *   5. utils/render.js COMPONENT_TYPES (81) 与 dsl-renderer.wxml 分支 1:1 对齐
 *   6. 词法作用域扫描检测未声明标识符引用（no-undef）
 *   7. 核心跨端契约与生命周期/网络层单测回归断言
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const assert = require('assert')

const ROOT = path.resolve(__dirname, '..')
const errors = []

function fail(msg) {
  errors.push(msg)
}

function walkFiles(dir, opts = {}, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === 'miniprogram_npm' || ent.name === '.DS_Store') continue
    const full = path.join(dir, ent.name)
    const rel = path.relative(ROOT, full).replace(/\\/g, '/')
    if (opts.skipScripts && rel.startsWith('scripts/')) continue
    if (ent.isDirectory()) walkFiles(full, opts, out)
    else out.push({ full, rel })
  }
  return out
}

/* ==========================================================================
 * 1. app.json 页面存在性 & pages/ 僵尸目录检查 & project.config.json 检查
 * ========================================================================== */
const appJsonPath = path.join(ROOT, 'app.json')
const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'))

const mainPageDirs = new Set()
for (const pagePath of appJson.pages || []) {
  const segs = pagePath.split('/')
  if (segs[0] === 'pages' && segs[1]) mainPageDirs.add(segs[1])
  for (const ext of ['.js', '.json', '.wxml']) {
    const target = path.join(ROOT, pagePath + ext)
    if (!fs.existsSync(target)) {
      fail(`[app.json] 主包页面缺失文件: ${pagePath}${ext}`)
    }
  }
}

for (const sp of appJson.subPackages || []) {
  for (const subPage of sp.pages || []) {
    const relBase = `${sp.root}/${subPage}`
    for (const ext of ['.js', '.json', '.wxml']) {
      const target = path.join(ROOT, relBase + ext)
      if (!fs.existsSync(target)) {
        fail(`[app.json] 分包页面缺失文件: ${relBase}${ext}`)
      }
    }
  }
}

const actualPageDirs = fs.readdirSync(path.join(ROOT, 'pages'))
  .filter((d) => d !== '.DS_Store' && fs.statSync(path.join(ROOT, 'pages', d)).isDirectory())
for (const d of actualPageDirs) {
  if (!mainPageDirs.has(d)) {
    fail(`[zombie-page] miniapp/pages/${d} 未在 app.json 主包注册，属于残留僵尸目录`)
  }
}

const projectCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'project.config.json'), 'utf8'))
const ignoreEntries = (projectCfg.packOptions && projectCfg.packOptions.ignore) || []
const ALLOWED_VIRTUAL_IGNORES = new Set(['node_modules', 'miniprogram_npm'])
for (const item of ignoreEntries) {
  if (!item || !item.value) continue
  if (item.value.startsWith('pages/')) {
    fail(`[project.config.json] packOptions.ignore 仍残留僵尸页面规则: ${item.value}`)
  }
  if ((item.type === 'file' || item.type === 'folder') && !ALLOWED_VIRTUAL_IGNORES.has(item.value)) {
    if (!fs.existsSync(path.join(ROOT, item.value))) {
      fail(`[project.config.json] packOptions.ignore 指向不存在的 ${item.type}: ${item.value}`)
    }
  }
}

/* ==========================================================================
 * 2. 全量活跃文件扫描：JS 语法 + require 路径 + JSON usingComponents
 * ========================================================================== */
const activeFiles = walkFiles(ROOT, { skipScripts: true })
const activeJsFiles = activeFiles.filter((f) => f.rel.endsWith('.js') && !f.rel.endsWith('.test.js') && f.rel !== 'utils/dev-config.example.js')
const allCheckJsFiles = activeFiles.filter((f) => f.rel.endsWith('.js'))

for (const f of allCheckJsFiles) {
  const code = fs.readFileSync(f.full, 'utf8')
  try {
    // eslint-disable-next-line no-new
    new vm.Script(code, { filename: f.rel })
  } catch (err) {
    fail(`[syntax] ${f.rel}: ${err.message}`)
  }
}

const OPTIONAL_REQUIRE_TARGETS = new Set(['utils/dev-config', 'utils/dev-config.js'])

function isOptionalRequire(fromFile, spec) {
  const base = spec.startsWith('/')
    ? path.join(ROOT, spec.slice(1))
    : path.resolve(path.dirname(fromFile), spec)
  const rel = path.relative(ROOT, base).replace(/\\/g, '/')
  return OPTIONAL_REQUIRE_TARGETS.has(rel)
}

function resolveRequireTarget(fromFile, spec) {
  const base = spec.startsWith('/')
    ? path.join(ROOT, spec.slice(1))
    : path.resolve(path.dirname(fromFile), spec)
  const candidates = [
    base,
    base + '.js',
    base + '.json',
    path.join(base, 'index.js'),
    path.join(base, 'index.json'),
  ]
  return candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile()) || null
}

for (const f of activeJsFiles) {
  const code = fs.readFileSync(f.full, 'utf8')
  const stripped = code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
  const reqRe = /\brequire\(\s*(['"])([^'"]+)\1\s*\)/g
  let m
  while ((m = reqRe.exec(stripped)) !== null) {
    const spec = m[2]
    if (!spec.startsWith('.') && !spec.startsWith('/')) continue
    if (isOptionalRequire(f.full, spec)) continue
    if (!resolveRequireTarget(f.full, spec)) {
      fail(`[require] ${f.rel} 引用了不存在的模块: ${spec}`)
    }
  }
}

const ROOT_CONFIG_JSONS = new Set([
  'project.config.json',
  'project.private.config.json',
  'package.json',
  'package-lock.json',
  'sitemap.json',
])

const jsonFiles = activeFiles.filter((f) => f.rel.endsWith('.json') && !f.rel.startsWith('data/') && !ROOT_CONFIG_JSONS.has(f.rel))
for (const f of jsonFiles) {
  let parsed
  try {
    parsed = JSON.parse(fs.readFileSync(f.full, 'utf8'))
  } catch (err) {
    fail(`[json] ${f.rel} JSON 解析失败: ${err.message}`)
    continue
  }
  const uc = parsed && parsed.usingComponents
  if (!uc || typeof uc !== 'object') continue
  for (const [tag, compPath] of Object.entries(uc)) {
    if (typeof compPath !== 'string' || compPath.startsWith('plugin://')) continue
    const base = compPath.startsWith('/')
      ? path.join(ROOT, compPath.slice(1))
      : path.resolve(path.dirname(f.full), compPath)
    for (const ext of ['.js', '.json', '.wxml']) {
      if (!fs.existsSync(base + ext)) {
        fail(`[usingComponents] ${f.rel} -> "${tag}": "${compPath}" 缺失 ${ext}`)
      }
    }
  }
}

/* ==========================================================================
 * 3. render.js COMPONENT_TYPES 与 dsl-renderer.wxml 分支 1:1 对齐
 * ========================================================================== */
global.wx = {
  getAccountInfoSync: () => ({ miniProgram: { envVersion: 'release' } }),
  getStorageSync: () => '',
  setStorageSync: () => {},
  removeStorageSync: () => {},
  getStorageInfoSync: () => ({ keys: [] }),
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 667, statusBarHeight: 20 }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667, statusBarHeight: 20 }),
  getMenuButtonBoundingClientRect: () => ({ top: 24, height: 32, right: 365, left: 278, width: 87 }),
}
global.getApp = () => ({ globalData: {} })
global.getCurrentPages = () => []

const renderEngine = require(path.join(ROOT, 'utils/render.js'))
const renderTypes = new Set(Object.values(renderEngine.COMPONENT_TYPES || {}))
const rendererWxml = fs.readFileSync(path.join(ROOT, 'components/dsl-renderer/dsl-renderer.wxml'), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '')
const wxmlTypes = new Set()
const wxmlTypeRe = /comp\.type\s*===\s*'([a-z0-9_]+)'/g
let tm
while ((tm = wxmlTypeRe.exec(rendererWxml)) !== null) {
  wxmlTypes.add(tm[1])
}

for (const t of wxmlTypes) {
  if (!renderTypes.has(t)) {
    fail(`[component-types] dsl-renderer.wxml 已实现 "${t}"，但 utils/render.js COMPONENT_TYPES 未注册`)
  }
}
for (const t of renderTypes) {
  if (!wxmlTypes.has(t)) {
    fail(`[component-types] utils/render.js COMPONENT_TYPES 注册了 "${t}"，但 dsl-renderer.wxml 缺少分支`)
  }
}
if (renderTypes.size < 81) {
  fail(`[component-types] COMPONENT_TYPES 数量不足 81（当前 ${renderTypes.size}）`)
}

/* ==========================================================================
 * 4. 词法与作用域扫描检测常见 no-undef
 * ========================================================================== */
const JS_KEYWORDS = new Set([
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
  'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false',
  'finally', 'for', 'function', 'if', 'implements', 'import', 'in', 'instanceof',
  'interface', 'let', 'new', 'null', 'package', 'private', 'protected', 'public',
  'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof',
  'var', 'void', 'while', 'with', 'yield', 'of', 'async', 'from', 'as', 'get', 'set',
])

const BUILTIN_GLOBALS = new Set([
  // ECMAScript / Node / WeChat MiniProgram globals
  'undefined', 'NaN', 'Infinity', 'globalThis', 'global', 'window', 'self',
  'Object', 'Function', 'Boolean', 'Symbol', 'Error', 'EvalError', 'RangeError',
  'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'AggregateError',
  'Number', 'BigInt', 'Math', 'Date', 'String', 'RegExp', 'Array',
  'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array',
  'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array', 'ArrayBuffer', 'DataView',
  'Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'Proxy', 'Reflect', 'JSON', 'Intl',
  'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'decodeURI', 'decodeURIComponent',
  'encodeURI', 'encodeURIComponent', 'escape', 'unescape', 'eval',
  'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'setImmediate', 'clearImmediate', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame',
  'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder', 'Buffer', 'process',
  'module', 'exports', 'require', '__dirname', '__filename', 'arguments',
  // MiniProgram runtime globals
  'wx', 'App', 'Page', 'Component', 'Behavior', 'getApp', 'getCurrentPages', 'requireMiniProgram', ' requirePlugin', 'requirePlugin',
])

const REGEX_PRECEDING_PUNCTS = new Set([
  '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '/', '%', '~', '^', '<', '>',
  '&&', '||', '??', '===', '!==', '==', '!=', '<=', '>=', '=>', '...', '+=', '-=', '*=', '/=', '%=', '&&=', '||=', '??=', '<<', '>>', '>>>',
])
const REGEX_PRECEDING_KEYWORDS = new Set([
  'return', 'throw', 'case', 'in', 'of', 'typeof', 'void', 'delete', 'new', 'instanceof', 'yield', 'await', 'else', 'do',
])

function tokenizeJs(src) {
  const tokens = []
  let i = 0
  let line = 1
  const len = src.length

  const canStartRegex = () => {
    const prev = tokens[tokens.length - 1]
    if (!prev) return true
    if (prev.type === 'punct') {
      if (REGEX_PRECEDING_PUNCTS.has(prev.value)) return true
      if (prev.value === ')') {
        // After `if (...)` / `while (...)` / `for (...)`, a `/` starts a regex literal
        let d = 1
        for (let k = tokens.length - 2; k >= 0; k--) {
          if (tokens[k].type === 'punct') {
            if (tokens[k].value === ')') d++
            else if (tokens[k].value === '(') {
              d--
              if (d === 0) {
                const kw = tokens[k - 1]
                return !!(kw && kw.type === 'ident' && ['if', 'while', 'for', 'with'].includes(kw.value))
              }
            }
          }
        }
      }
      return false
    }
    if (prev.type === 'ident') return REGEX_PRECEDING_KEYWORDS.has(prev.value)
    return false
  }

  function scanTemplate(startLine) {
    tokens.push({ type: 'punct', value: '`', line: startLine })
    while (i < len) {
      const ch = src[i]
      if (ch === '\n') { line++; i++; continue }
      if (ch === '\\') { i += 2; continue }
      if (ch === '`') {
        i++
        tokens.push({ type: 'punct', value: '`', line })
        return
      }
      if (ch === '$' && src[i + 1] === '{') {
        i += 2
        tokens.push({ type: 'punct', value: '(', line })
        let braceDepth = 1
        while (i < len && braceDepth > 0) {
          const innerStart = i
          scanOne(() => {
            const last = tokens[tokens.length - 1]
            if (last && last.type === 'punct') {
              if (last.value === '{') braceDepth++
              else if (last.value === '}') braceDepth--
            }
          }, true)
          if (i === innerStart) i++
        }
        // Replace closing '}' of ${...} with ')'
        if (tokens.length && tokens[tokens.length - 1].value === '}') {
          tokens[tokens.length - 1] = { type: 'punct', value: ')', line }
        }
        continue
      }
      i++
    }
  }

  function scanOne(onToken) {
    while (i < len) {
      const ch = src[i]
      if (ch === '\n') { line++; i++; continue }
      if (/\s/.test(ch)) { i++; continue }
      // Single-line comment
      if (ch === '/' && src[i + 1] === '/') {
        i += 2
        while (i < len && src[i] !== '\n') i++
        continue
      }
      // Block comment
      if (ch === '/' && src[i + 1] === '*') {
        i += 2
        while (i < len && !(src[i] === '*' && src[i + 1] === '/')) {
          if (src[i] === '\n') line++
          i++
        }
        i += 2
        continue
      }
      // String literal
      if (ch === '\'' || ch === '"') {
        const quote = ch
        const l = line
        i++
        while (i < len && src[i] !== quote) {
          if (src[i] === '\\') {
            if (src[i + 1] === '\n') line++
            i += 2
            continue
          }
          if (src[i] === '\n') line++
          i++
        }
        i++
        tokens.push({ type: 'string', value: '""', line: l })
        if (onToken) onToken()
        return
      }
      // Template literal
      if (ch === '`') {
        const l = line
        i++
        scanTemplate(l)
        if (onToken) onToken()
        return
      }
      // Regex literal
      if (ch === '/' && src[i + 1] !== '/' && src[i + 1] !== '*' && canStartRegex()) {
        const l = line
        i++
        let inClass = false
        while (i < len) {
          const rc = src[i]
          if (rc === '\\') { i += 2; continue }
          if (rc === '[') inClass = true
          else if (rc === ']') inClass = false
          else if (rc === '/' && !inClass) { i++; break }
          else if (rc === '\n') { line++; break }
          i++
        }
        while (i < len && /[gimsuy]/.test(src[i])) i++
        tokens.push({ type: 'regex', value: '//', line: l })
        if (onToken) onToken()
        return
      }
      // Number
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        const l = line
        while (i < len && /[0-9a-zA-Z._]/.test(src[i])) i++
        tokens.push({ type: 'number', value: '0', line: l })
        if (onToken) onToken()
        return
      }
      // Identifier
      if (/[A-Za-z_$]/.test(ch)) {
        const l = line
        let start = i
        i++
        while (i < len && /[A-Za-z0-9_$]/.test(src[i])) i++
        tokens.push({ type: 'ident', value: src.slice(start, i), line: l })
        if (onToken) onToken()
        return
      }
      // Multi-char punctuators
      const three = src.slice(i, i + 3)
      const two = src.slice(i, i + 2)
      if (['===', '!==', '...', '>>>', '**=', '&&=', '||=', '??='].includes(three)) {
        tokens.push({ type: 'punct', value: three, line })
        i += 3
        if (onToken) onToken()
        return
      }
      if (['==', '!=', '<=', '>=', '=>', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '<<', '>>'].includes(two)) {
        tokens.push({ type: 'punct', value: two, line })
        i += 2
        if (onToken) onToken()
        return
      }
      tokens.push({ type: 'punct', value: ch, line })
      i++
      if (onToken) onToken()
      return
    }
  }

  while (i < len) {
    const before = i
    scanOne(null)
    if (i === before) i++
  }
  return tokens
}

function collectPatternBindings(tokens, startIdx, endIdx, outSet) {
  // Collect declared variable names inside destructuring / parameter patterns between [startIdx, endIdx)
  // Handles: a, a = expr, { a, b: c = expr, [computed]: d, ...rest }, [a, , b = expr, ...rest]
  let i = startIdx
  let objDepth = 0
  let arrDepth = 0
  let parenDepth = 0

  const skipDefaultExpr = (idx) => {
    let p = 0
    let b = 0
    let a = 0
    while (idx < endIdx) {
      const tk = tokens[idx]
      if (tk.type === 'punct') {
        if (tk.value === '(') p++
        else if (tk.value === ')') { if (p === 0) break; p-- }
        else if (tk.value === '{') b++
        else if (tk.value === '}') { if (b === 0) break; b-- }
        else if (tk.value === '[') a++
        else if (tk.value === ']') { if (a === 0) break; a-- }
        else if ((tk.value === ',' || tk.value === ';') && p === 0 && b === 0 && a === 0) break
      }
      idx++
    }
    return idx
  }

  while (i < endIdx) {
    const tk = tokens[i]
    if (tk.type === 'punct') {
      if (tk.value === '{') { objDepth++; i++; continue }
      if (tk.value === '}') { objDepth = Math.max(0, objDepth - 1); i++; continue }
      if (tk.value === '[') {
        if (objDepth > 0 && (tokens[i - 1] && (tokens[i - 1].value === '{' || tokens[i - 1].value === ','))) {
          // Computed property key in destructuring: {[expr]: target} — skip [expr]
          let d = 1
          i++
          while (i < endIdx && d > 0) {
            if (tokens[i].value === '[') d++
            else if (tokens[i].value === ']') d--
            i++
          }
          continue
        }
        arrDepth++
        i++
        continue
      }
      if (tk.value === ']') { arrDepth = Math.max(0, arrDepth - 1); i++; continue }
      if (tk.value === '(') { parenDepth++; i++; continue }
      if (tk.value === ')') { parenDepth = Math.max(0, parenDepth - 1); i++; continue }
      if (tk.value === '=') {
        i = skipDefaultExpr(i + 1)
        continue
      }
      i++
      continue
    }
    if (tk.type === 'ident' && parenDepth === 0) {
      const next = tokens[i + 1]
      if (objDepth > 0 && next && next.type === 'punct' && next.value === ':') {
        // { propName: targetPattern } -> propName is property key, targetPattern follows ':'
        i += 2
        continue
      }
      if (!JS_KEYWORDS.has(tk.value)) {
        outSet.add(tk.value)
      }
    }
    i++
  }
}

function findMatchingClose(tokens, openIdx, openChar, closeChar) {
  let depth = 1
  for (let i = openIdx + 1; i < tokens.length; i++) {
    if (tokens[i].type === 'punct') {
      if (tokens[i].value === openChar) depth++
      else if (tokens[i].value === closeChar) {
        depth--
        if (depth === 0) return i
      }
    }
  }
  return tokens.length - 1
}

function checkNoUndefInFile(relPath, code) {
  const tokens = tokenizeJs(code)
  // Two-pass per scope: hoist function declarations and var declarations to enclosing function/module scope;
  // let/const/class/params/catch bind to their block/function scope.
  const moduleScope = { isFn: true, vars: new Set(), refs: [] }
  const scopeStack = [moduleScope]
  // Map token index -> extra bindings entering at '{' or arrow body
  const pendingBlockBindings = new Map()
  // Token indices that are declaration/property/label sites (NOT value references)
  const nonRefIndices = new Set()

  const currentFnScope = () => {
    for (let s = scopeStack.length - 1; s >= 0; s--) {
      if (scopeStack[s].isFn) return scopeStack[s]
    }
    return moduleScope
  }

  const markPatternNonRef = (startIdx, endIdx) => {
    // Only mark the binding identifiers themselves, NOT expressions inside default values `= expr` or computed `[expr]`!
    let i = startIdx
    let objDepth = 0
    while (i < endIdx) {
      const tk = tokens[i]
      if (tk.type === 'punct') {
        if (tk.value === '{') { objDepth++; i++; continue }
        if (tk.value === '}') { objDepth = Math.max(0, objDepth - 1); i++; continue }
        if (tk.value === '[') {
          if (objDepth > 0 && tokens[i - 1] && (tokens[i - 1].value === '{' || tokens[i - 1].value === ',')) {
            let d = 1; i++
            while (i < endIdx && d > 0) {
              if (tokens[i].value === '[') d++
              else if (tokens[i].value === ']') d--
              i++
            }
            continue
          }
          i++; continue
        }
        if (tk.value === '=') {
          // Default expression IS a real value reference — do NOT mark nonRef! Skip over it.
          let p = 0, b = 0, a = 0
          i++
          while (i < endIdx) {
            const t2 = tokens[i]
            if (t2.type === 'punct') {
              if (t2.value === '(') p++
              else if (t2.value === ')') { if (p === 0) break; p-- }
              else if (t2.value === '{') b++
              else if (t2.value === '}') { if (b === 0) break; b-- }
              else if (t2.value === '[') a++
              else if (t2.value === ']') { if (a === 0) break; a-- }
              else if ((t2.value === ',' || t2.value === ';') && p === 0 && b === 0 && a === 0) break
            }
            i++
          }
          continue
        }
        i++; continue
      }
      if (tk.type === 'ident') {
        nonRefIndices.add(i)
      }
      i++
    }
  }

  // Track object literal vs block braces so `{ key: value }` doesn't treat `key` as a label or shorthand wrong
  const braceKinds = new Map() // idx of '{' -> 'block' | 'object'

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i]
    const prev = tokens[i - 1]
    const next = tokens[i + 1]

    // Entering '(' ... ')' before '=>' (arrow function)
    if (tk.type === 'punct' && tk.value === '(') {
      const closeParen = findMatchingClose(tokens, i, '(', ')')
      const afterParen = tokens[closeParen + 1]
      if (afterParen && afterParen.type === 'punct' && afterParen.value === '=>') {
        const params = new Set()
        collectPatternBindings(tokens, i + 1, closeParen, params)
        markPatternNonRef(i + 1, closeParen)
        const bodyStart = closeParen + 2
        if (tokens[bodyStart] && tokens[bodyStart].type === 'punct' && tokens[bodyStart].value === '{') {
          braceKinds.set(bodyStart, 'fn')
          pendingBlockBindings.set(bodyStart, params)
        } else {
          // Concise arrow body `(x) => expr`: push scope until end of concise expression
          pendingBlockBindings.set(closeParen + 1, { conciseParams: params, start: bodyStart })
        }
      }
    }

    // Single-identifier arrow `x => ...`
    if (tk.type === 'ident' && !JS_KEYWORDS.has(tk.value) && next && next.type === 'punct' && next.value === '=>') {
      nonRefIndices.add(i)
      const params = new Set([tk.value])
      const bodyStart = i + 2
      if (tokens[bodyStart] && tokens[bodyStart].type === 'punct' && tokens[bodyStart].value === '{') {
        braceKinds.set(bodyStart, 'fn')
        pendingBlockBindings.set(bodyStart, params)
      } else {
        pendingBlockBindings.set(i + 1, { conciseParams: params, start: bodyStart })
      }
    }

    // `function [name](params) { ... }` or `class [Name]`
    if (tk.type === 'ident' && tk.value === 'function') {
      let idx = i + 1
      if (tokens[idx] && tokens[idx].value === '*') idx++
      let fnName = null
      if (tokens[idx] && tokens[idx].type === 'ident') {
        fnName = tokens[idx].value
        nonRefIndices.add(idx)
        // Named function declaration or expression: bind in current fn scope (hoisted) AND inner scope
        currentFnScope().vars.add(fnName)
        idx++
      }
      if (tokens[idx] && tokens[idx].value === '(') {
        const closeParen = findMatchingClose(tokens, idx, '(', ')')
        const params = new Set()
        if (fnName) params.add(fnName)
        collectPatternBindings(tokens, idx + 1, closeParen, params)
        markPatternNonRef(idx + 1, closeParen)
        const bodyBrace = closeParen + 1
        if (tokens[bodyBrace] && tokens[bodyBrace].value === '{') {
          braceKinds.set(bodyBrace, 'fn')
          pendingBlockBindings.set(bodyBrace, params)
        }
      }
    }

    if (tk.type === 'ident' && tk.value === 'class') {
      if (next && next.type === 'ident') {
        nonRefIndices.add(i + 1)
        scopeStack[scopeStack.length - 1].vars.add(next.value)
      }
    }

    // `catch (err) { ... }`
    if (tk.type === 'ident' && tk.value === 'catch') {
      if (next && next.value === '(') {
        const closeParen = findMatchingClose(tokens, i + 1, '(', ')')
        const params = new Set()
        collectPatternBindings(tokens, i + 2, closeParen, params)
        markPatternNonRef(i + 2, closeParen)
        const bodyBrace = closeParen + 1
        if (tokens[bodyBrace] && tokens[bodyBrace].value === '{') {
          braceKinds.set(bodyBrace, 'block')
          pendingBlockBindings.set(bodyBrace, params)
        }
      }
    }

    // `for (let/const/var ...)` -> let/const inside `for (...)` belong to the loop header + body
    if (tk.type === 'ident' && tk.value === 'for' && next && next.value === '(') {
      const closeParen = findMatchingClose(tokens, i + 1, '(', ')')
      const firstInFor = tokens[i + 2]
      const secondInFor = tokens[i + 3]
      const declTok = (firstInFor && firstInFor.value === 'await') ? secondInFor : firstInFor
      if (declTok && declTok.type === 'ident' && (declTok.value === 'let' || declTok.value === 'const' || declTok.value === 'var')) {
        const declIdx = tokens.indexOf(declTok, i + 2)
        // Find matching ';' or 'in' or 'of'
        let patEnd = closeParen
        let d = 0
        for (let k = declIdx + 1; k < closeParen; k++) {
          const t2 = tokens[k]
          if (t2.value === '(' || t2.value === '[' || t2.value === '{') d++
          else if (t2.value === ')' || t2.value === ']' || t2.value === '}') d--
          else if (d === 0 && (t2.value === ';' || t2.value === '=' || (t2.type === 'ident' && (t2.value === 'in' || t2.value === 'of')))) {
            patEnd = k
            break
          }
        }
        const loopVars = new Set()
        collectPatternBindings(tokens, declIdx + 1, patEnd, loopVars)
        markPatternNonRef(declIdx + 1, patEnd)
        if (declTok.value === 'var') {
          loopVars.forEach((v) => currentFnScope().vars.add(v))
        } else {
          // Push a loop scope that spans until end of loop statement/block
          const bodyStart = closeParen + 1
          let loopEnd = bodyStart
          if (tokens[bodyStart] && tokens[bodyStart].value === '{') {
            loopEnd = findMatchingClose(tokens, bodyStart, '{', '}')
          } else {
            while (loopEnd < tokens.length && tokens[loopEnd].value !== ';') loopEnd++
          }
          scopeStack.push({ isFn: false, vars: loopVars, refs: [], autoCloseAt: loopEnd })
        }
      }
    }

    // `var / let / const` declarations (outside `for (` header which already marked pattern nonRef)
    if (tk.type === 'ident' && (tk.value === 'var' || tk.value === 'let' || tk.value === 'const')) {
      const prevTok = tokens[i - 1]
      const inForHeader = prevTok && (prevTok.value === '(' && tokens[i - 2] && tokens[i - 2].value === 'for')
        || (prevTok && prevTok.value === 'await' && tokens[i - 2] && tokens[i - 2].value === '(' && tokens[i - 3] && tokens[i - 3].value === 'for')
      if (!inForHeader) {
        const targetScope = tk.value === 'var' ? currentFnScope() : scopeStack[scopeStack.length - 1]
        // Scan comma-separated declarators: `pattern [= init], pattern2 [= init2]`
        let cur = i + 1
        while (cur < tokens.length) {
          // Find `=` or `,` or end of declaration statement at depth 0
          let p = 0, b = 0, a = 0
          let eqOrEnd = cur
          while (eqOrEnd < tokens.length) {
            const t2 = tokens[eqOrEnd]
            if (t2.type === 'punct') {
              if (t2.value === '(') p++
              else if (t2.value === ')') { if (p === 0) break; p-- }
              else if (t2.value === '{') b++
              else if (t2.value === '}') { if (b === 0) break; b-- }
              else if (t2.value === '[') a++
              else if (t2.value === ']') { if (a === 0) break; a-- }
              else if (p === 0 && b === 0 && a === 0 && (t2.value === '=' || t2.value === ',' || t2.value === ';')) break
            }
            // ASI check: newline / statement boundary if next token cannot continue pattern
            if (p === 0 && b === 0 && a === 0 && eqOrEnd > cur && t2.line > tokens[eqOrEnd - 1].line) {
              const prevVal = tokens[eqOrEnd - 1].value
              if (prevVal !== ',' && prevVal !== ':' && prevVal !== '{' && prevVal !== '[' && t2.value !== '=' && t2.value !== ',') {
                break
              }
            }
            eqOrEnd++
          }
          collectPatternBindings(tokens, cur, eqOrEnd, targetScope.vars)
          markPatternNonRef(cur, eqOrEnd)
          if (tokens[eqOrEnd] && tokens[eqOrEnd].value === '=') {
            // Skip initializer expression to find `,` for multiple declarators `const a = 1, b = 2`
            let ip = 0, ib = 0, ia = 0
            let initIdx = eqOrEnd + 1
            while (initIdx < tokens.length) {
              const t3 = tokens[initIdx]
              if (t3.type === 'punct') {
                if (t3.value === '(') ip++
                else if (t3.value === ')') { if (ip === 0) break; ip-- }
                else if (t3.value === '{') ib++
                else if (t3.value === '}') { if (ib === 0) break; ib-- }
                else if (t3.value === '[') ia++
                else if (t3.value === ']') { if (ia === 0) break; ia-- }
                else if (ip === 0 && ib === 0 && ia === 0 && (t3.value === ',' || t3.value === ';')) break
              }
              if (ip === 0 && ib === 0 && ia === 0 && initIdx > eqOrEnd + 1 && t3.line > tokens[initIdx - 1].line) {
                const pv = tokens[initIdx - 1]
                const contPunct = new Set(['+', '-', '*', '/', '%', '&&', '||', '??', '?', ':', '.', '?.', ',', '(', '[', '{', '=', '=>', '===', '!==', '==', '!=', '<', '>', '<=', '>='])
                if (!contPunct.has(pv.value) && !contPunct.has(t3.value)) break
              }
              initIdx++
            }
            if (tokens[initIdx] && tokens[initIdx].value === ',') {
              cur = initIdx + 1
              continue
            }
          } else if (tokens[eqOrEnd] && tokens[eqOrEnd].value === ',') {
            cur = eqOrEnd + 1
            continue
          }
          break
        }
      }
    }

    // Concise arrow scope push at `=>`
    if (tk.type === 'punct' && tk.value === '=>' && pendingBlockBindings.has(i)) {
      const info = pendingBlockBindings.get(i)
      if (info && info.conciseParams) {
        // Find end of concise arrow expression
        let p = 0, b = 0, a = 0
        let end = info.start
        while (end < tokens.length) {
          const t2 = tokens[end]
          if (t2.type === 'punct') {
            if (t2.value === '(') p++
            else if (t2.value === ')') { if (p === 0) break; p-- }
            else if (t2.value === '{') b++
            else if (t2.value === '}') { if (b === 0) break; b-- }
            else if (t2.value === '[') a++
            else if (t2.value === ']') { if (a === 0) break; a-- }
            else if (p === 0 && b === 0 && a === 0 && (t2.value === ',' || t2.value === ';')) break
          }
          end++
        }
        scopeStack.push({ isFn: true, vars: info.conciseParams, refs: [], autoCloseAt: Math.max(i + 1, end - 1) })
      }
    }

    // Opening '{': determine whether object literal, function body, or block
    if (tk.type === 'punct' && tk.value === '{') {
      let kind = braceKinds.get(i)
      if (!kind) {
        // Check if object literal: preceded by '=', ':', '(', '[', ',', 'return', '=>', '?', '||', '&&', '??', '+'
        if (!prev) {
          kind = 'block'
        } else if (prev.type === 'punct' && ['=', ':', '(', '[', ',', '?', '&&', '||', '??', '+'].includes(prev.value)) {
          kind = 'object'
        } else if (prev.type === 'ident' && ['return', 'throw', 'yield', 'await', 'case', 'of', 'in'].includes(prev.value)) {
          kind = 'object'
        } else {
          kind = 'block'
        }
        braceKinds.set(i, kind)
      }

      if (kind === 'object') {
        scopeStack.push({ isFn: false, isObject: true, vars: new Set(), refs: [] })
      } else {
        const extra = pendingBlockBindings.get(i)
        const vars = extra instanceof Set ? extra : new Set()
        scopeStack.push({ isFn: kind === 'fn', isObject: false, vars, refs: [] })
      }
      continue
    }

    // Inside object literal at top of scopeStack: handle `{ prop: val, method(a, b) { ... }, async method(a) { ... }, get x() { ... }, shorthand }`
    const topScope = scopeStack[scopeStack.length - 1]
    if (topScope && topScope.isObject && tk.type === 'ident') {
      const prevIsPropBoundary = prev && prev.type === 'punct' && (prev.value === '{' || prev.value === ',')
      const prevIsMethodMod = prev && prev.type === 'ident' && ['async', 'get', 'set'].includes(prev.value)
        && tokens[i - 2] && tokens[i - 2].type === 'punct' && (tokens[i - 2].value === '{' || tokens[i - 2].value === ',')
      const prevIsStar = prev && prev.type === 'punct' && prev.value === '*'
        && ((tokens[i - 2] && (tokens[i - 2].value === '{' || tokens[i - 2].value === ','))
          || (tokens[i - 2] && tokens[i - 2].value === 'async'))

      if (prevIsPropBoundary || prevIsMethodMod || prevIsStar) {
        if ((tk.value === 'async' || tk.value === 'get' || tk.value === 'set') && next && (next.type === 'ident' || next.value === '*' || next.value === '[')) {
          nonRefIndices.add(i)
        } else if (next && next.type === 'punct' && next.value === ':') {
          // `{ key: expr }` -> `key` is property name, NOT variable reference!
          nonRefIndices.add(i)
        } else if (next && next.type === 'punct' && next.value === '(') {
          // Object method `{ foo(a, b) { ... } }` -> `foo` is method name, `(a, b)` are params!
          nonRefIndices.add(i)
          const closeParen = findMatchingClose(tokens, i + 1, '(', ')')
          const params = new Set()
          collectPatternBindings(tokens, i + 2, closeParen, params)
          markPatternNonRef(i + 2, closeParen)
          const bodyBrace = closeParen + 1
          if (tokens[bodyBrace] && tokens[bodyBrace].value === '{') {
            braceKinds.set(bodyBrace, 'fn')
            pendingBlockBindings.set(bodyBrace, params)
          }
        }
        // Note: `{ shorthand }` or `{ shorthand = 1 }` IS a real variable reference, so we do NOT mark nonRef!
      }
    }

    // String-keyed method in object literal: `{ 'a, b'(x, y) { ... } }`
    if (topScope && topScope.isObject && tk.type === 'string' && next && next.value === '(') {
      const closeParen = findMatchingClose(tokens, i + 1, '(', ')')
      const params = new Set()
      collectPatternBindings(tokens, i + 2, closeParen, params)
      markPatternNonRef(i + 2, closeParen)
      const bodyBrace = closeParen + 1
      if (tokens[bodyBrace] && tokens[bodyBrace].value === '{') {
        braceKinds.set(bodyBrace, 'fn')
        pendingBlockBindings.set(bodyBrace, params)
      }
    }

    // Computed method in object literal: `{ [expr](a, b) { ... } }`
    if (topScope && topScope.isObject && tk.type === 'punct' && tk.value === ']' && next && next.value === '(') {
      const closeParen = findMatchingClose(tokens, i + 1, '(', ')')
      const params = new Set()
      collectPatternBindings(tokens, i + 2, closeParen, params)
      markPatternNonRef(i + 2, closeParen)
      const bodyBrace = closeParen + 1
      if (tokens[bodyBrace] && tokens[bodyBrace].value === '{') {
        braceKinds.set(bodyBrace, 'fn')
        pendingBlockBindings.set(bodyBrace, params)
      }
    }

    // Closing '}'
    if (tk.type === 'punct' && tk.value === '}') {
      if (scopeStack.length > 1) {
        const popped = scopeStack.pop()
        const parent = scopeStack[scopeStack.length - 1]
        for (const ref of popped.refs) {
          if (!popped.vars.has(ref.name)) {
            parent.refs.push(ref)
          }
        }
      }
    } else if (tk.type === 'ident' && !JS_KEYWORDS.has(tk.value) && !nonRefIndices.has(i)) {
      // Skip member access `.prop` / `?.prop` and labeled statements `label:`
      const isMemberProp = prev && prev.type === 'punct' && (prev.value === '.' || prev.value === '?.')
      const isLabel = next && next.type === 'punct' && next.value === ':'
        && (!prev || (prev.type === 'punct' && ['{', '}', ';'].includes(prev.value)))
      if (!isMemberProp && !isLabel && !BUILTIN_GLOBALS.has(tk.value)) {
        scopeStack[scopeStack.length - 1].refs.push({ name: tk.value, line: tk.line })
      }
    }

    // Auto-close concise arrow / loop scopes when reaching their end token
    while (scopeStack.length > 1 && scopeStack[scopeStack.length - 1].autoCloseAt !== undefined && i >= scopeStack[scopeStack.length - 1].autoCloseAt) {
      const popped = scopeStack.pop()
      const parent = scopeStack[scopeStack.length - 1]
      for (const ref of popped.refs) {
        if (!popped.vars.has(ref.name)) {
          parent.refs.push(ref)
        }
      }
    }
  }

  while (scopeStack.length > 1) {
    const popped = scopeStack.pop()
    const parent = scopeStack[scopeStack.length - 1]
    for (const ref of popped.refs) {
      if (!popped.vars.has(ref.name)) parent.refs.push(ref)
    }
  }

  const seen = new Set()
  for (const ref of moduleScope.refs) {
    if (!moduleScope.vars.has(ref.name)) {
      const key = `${ref.line}:${ref.name}`
      if (!seen.has(key)) {
        seen.add(key)
        fail(`[no-undef] ${relPath}:${ref.line} 引用了未定义标识符 "${ref.name}"`)
      }
    }
  }
}

for (const f of activeJsFiles) {
  // Skip vendor minified mp-html bundle
  if (f.rel.includes('/mp-html/')) continue
  const code = fs.readFileSync(f.full, 'utf8')
  checkNoUndefInFile(f.rel, code)
}

/* ==========================================================================
 * 5. 核心修复单测回归（px×2 rpx / styleCapability 门禁 / loadingCount 引用计数）
 * ========================================================================== */
{
  const { normalizeCategoryNavProps } = require(path.join(ROOT, 'utils/category-nav-props.js'))
  assert.strictEqual(normalizeCategoryNavProps({}).subtitleSize, 20, 'category_nav 默认 10px 应输出 20rpx')
  assert.strictEqual(normalizeCategoryNavProps({ subtitle_size: 12 }).subtitleSize, 24, 'category_nav 12px 应输出 24rpx')

  const { normalizeProductListProps } = require(path.join(ROOT, 'utils/product-list-props.js'))
  assert.strictEqual(normalizeProductListProps({ show_title_in_card: false }).showTitleInCard, false, 'product_list show_title_in_card=false 必须隐藏标题')
  assert.strictEqual(normalizeProductListProps({ show_card_title: false }).showTitleInCard, false, 'product_list show_card_title=false 必须兼容隐藏标题')

  // parseDSL 82 组件不丢失
  const sample24 = [
    'audio', 'wechat_channel', 'planet_qa_card', 'planet_ask_banner', 'planet_members_strip',
    'planet_challenge_card', 'planet_benefit_card', 'op_creator_banner', 'op_quote_card',
    'op_smart_group_card', 'op_referral_banner', 'op_gated_download_card', 'h_peek_carousel',
    'h_comparison_card', 'h_metric_strip', 'h_filter_chips', 'h_split_banner',
    'content_faq_accordion', 'content_mini_audio', 'content_milestone_tracker',
    'layout_overlap_wrapper', 'layout_paper_sheet', 'layout_sticky_wrapper', 'layout_flexible_grid',
  ]
  const parsed = renderEngine.parseDSL({
    components: sample24.map((type, idx) => ({ id: `c_${idx}`, type, props: {} })),
  })
  assert.strictEqual(parsed.components.length, 24, '新增 24 种组件类型不得被 parseDSL 静默过滤')

  // parseStyle 门禁校验
  const noteStyle = renderEngine.parseStyle({
    padding_top: 16,
    background_color: '#ffffff',
    font_size: 16,
    text_color: '#333333',
    margin_top: 10,
    z_index: 5,
    opacity: 0.8,
  }, { type: 'note_feed' })
  assert.ok(!noteStyle.includes('padding'), '禁止外层残留 padding_* 生效')
  assert.ok(!noteStyle.includes('background'), '非 COMPONENT_BG_TYPES 组件禁止外层 background_color 生效')
  assert.ok(!noteStyle.includes('font-size') && !noteStyle.includes('color'), '非 GENERIC_TEXT_TYPES 组件禁止外层文字样式生效')
  assert.ok(noteStyle.includes('margin-top: 20rpx'), 'margin_top 必须 ×2 转 rpx')
  assert.ok(noteStyle.includes('z-index: 5') && !noteStyle.includes('z-index: 10rpx'), 'z-index 不得误转 rpx')
  assert.ok(noteStyle.includes('opacity: 0.8') && !noteStyle.includes('opacity: 1.6rpx'), 'opacity 不得误转 rpx')

  const videoStyle = renderEngine.parseStyle({
    background_color: '#111111',
    font_size: 14,
    text_color: '#eeeeee',
  }, { type: 'video' })
  assert.ok(videoStyle.includes('background-color: #111111'), 'COMPONENT_BG_TYPES (video) 允许外层 background_color')
  assert.ok(videoStyle.includes('font-size: 28rpx') && videoStyle.includes('color: #eeeeee'), 'GENERIC_TEXT_TYPES (video) 允许外层字号/颜色')

  // request.js loadingCount 引用计数与通用上传错误文案
  let showCalls = 0
  let hideCalls = 0
  const pendingReqCallbacks = []
  global.wx.showLoading = () => { showCalls++ }
  global.wx.hideLoading = () => { hideCalls++ }
  global.wx.request = (opts) => { pendingReqCallbacks.push(opts) }
  const reqMod = require(path.join(ROOT, 'utils/request.js'))
  assert.strictEqual(reqMod.uploadErrorMessage('file', {}), '文件已失效，请重新选择')
  assert.strictEqual(reqMod.uploadErrorMessage('other', {}), '文件上传失败，请重试')

  const p1 = reqMod.get('/api/test1', {}, { auth: false, loading: true, showError: false })
  const p2 = reqMod.get('/api/test2', {}, { auth: false, loading: true, showError: false })
  assert.strictEqual(showCalls, 1, '并发两个 loading:true 请求只应调用 1 次 wx.showLoading')
  pendingReqCallbacks[0].success({ statusCode: 200, data: { code: 0, data: 'ok1' } })
  assert.strictEqual(hideCalls, 0, '首个请求完成时仍有并发请求在途，不应提前调用 wx.hideLoading')
  pendingReqCallbacks[1].success({ statusCode: 200, data: { code: 0, data: 'ok2' } })
  assert.strictEqual(hideCalls, 1, '全部 loading:true 请求归零后才调用 wx.hideLoading')
  void Promise.all([p1, p2])
}

/* ==========================================================================
 * 汇总输出
 * ========================================================================== */
if (errors.length) {
  console.error(`\n✗ [lint-miniapp] 检测到 ${errors.length} 个问题：`)
  errors.forEach((e) => console.error('  · ' + e))
  process.exit(1)
}

console.log(
  `✓ [lint-miniapp] 全部通过：活跃 JS ${activeJsFiles.length} 个语法与 no-undef 零告警 / ` +
  `JSON 配置 ${jsonFiles.length} 个组件引用有效 / COMPONENT_TYPES ${renderTypes.size} 个 1:1 对齐 / 主包 pages ${actualPageDirs.length} 个零僵尸目录`
)
