#!/usr/bin/env node
/**
 * 上传小程序体验版：构建时把仓库里的占位域名/AppID 注入为真实值，仓库本身始终保持占位符。
 *
 * 真实值来源（均不入 git）：
 *   API 域名：环境变量 MINIAPP_API_ORIGIN，或已 gitignore 的 miniapp/utils/dev-config.js 的 developBaseUrl
 *   AppID   ：环境变量 MINIAPP_APPID
 *
 * 用法：
 *   MINIAPP_APPID=wxxxxxxxx node miniapp/scripts/upload-with-real-domain.js -v 3.13.4 -d "描述"
 *
 * 原理：复制 miniapp 到临时目录 → 仅在副本里替换占位符 → 用微信开发者工具 CLI 上传副本 → 删除副本。
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const SRC = path.resolve(__dirname, '..')
const CLI = process.env.WX_DEVTOOLS_CLI || '/Applications/wechatwebdevtools.app/Contents/MacOS/cli'
const PLACEHOLDER_API = 'https://api.example.com'
const PLACEHOLDER_ROOT = 'https://example.com'
const PLACEHOLDER_APPID = 'wx0000000000000000'

function arg(name, short) {
  const argv = process.argv
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === name || argv[i] === short) return argv[i + 1] || ''
  }
  return ''
}

function fail(msg) {
  console.error(`[upload] ${msg}`)
  process.exit(1)
}

function resolveOrigin() {
  const env = String(process.env.MINIAPP_API_ORIGIN || '').trim()
  if (env) return env.replace(/\/+$/, '')
  try {
    const cfg = require(path.join(SRC, 'utils', 'dev-config.js'))
    const v = String(cfg.developBaseUrl || '').trim()
    if (/^https:\/\//.test(v)) return v.replace(/\/+$/, '')
  } catch (e) { /* ignore */ }
  return ''
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((ent) => {
    if (ent.name === 'node_modules' || ent.name === '.git') return
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, out)
    else if (/\.(js|json|wxml|wxss)$/.test(ent.name)) out.push(p)
  })
  return out
}

const version = arg('--version', '-v')
const desc = arg('--desc', '-d') || '体验版上传'
const origin = resolveOrigin()
const appid = String(process.env.MINIAPP_APPID || '').trim()
if (!version) fail('缺少 -v 版本号')
if (!origin) fail('缺少真实 API 域名：设置 MINIAPP_API_ORIGIN，或在 gitignore 的 dev-config.js 配置 https 地址')
if (!appid) fail('缺少 MINIAPP_APPID')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'miniapp-upload-'))
try {
  fs.cpSync(SRC, tmp, {
    recursive: true,
    filter: (s) => !/[\\/](\.git)([\\/]|$)/.test(s),
  })
  // dev-config.js 不进线上包（trial/release 不读取）
  try { fs.rmSync(path.join(tmp, 'utils', 'dev-config.js')) } catch (e) { /* ignore */ }

  let replaced = 0
  walk(tmp, []).forEach((f) => {
    const raw = fs.readFileSync(f, 'utf8')
    const next = raw
      .split(PLACEHOLDER_API).join(origin)
      .split(PLACEHOLDER_ROOT).join(origin)
      .split(PLACEHOLDER_APPID).join(appid)
    if (next !== raw) {
      fs.writeFileSync(f, next)
      replaced += 1
    }
  })
  console.log(`[upload] 已在临时副本中注入真实域名/AppID，改动文件 ${replaced} 个`)

  const r = spawnSync(CLI, ['upload', '--project', tmp, '-v', version, '-d', desc], { stdio: 'inherit' })
  process.exitCode = r.status === null ? 1 : r.status
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
