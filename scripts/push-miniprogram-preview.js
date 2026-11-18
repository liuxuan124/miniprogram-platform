#!/usr/bin/env node
/**
 * 上传小程序代码到微信体验版（供后台一键推送调用）
 *
 * 🔴 私钥来源（三选一，按优先级）：
 *   1. 参数 `--key-file <路径>`  —— 推荐。私钥放本地文件，不进环境变量
 *   2. 环境变量 `WX_UPLOAD_KEY`  —— PEM 全文（多行）
 *   3. 环境变量 `WX_UPLOAD_KEY_FILE` —— 指向私钥文件
 *
 *   私钥从微信公众平台获取：登录 mp.weixin.qq.com → 开发管理 → 开发设置
 *   → 「小程序代码上传」→ 生成上传密钥（下载得到 `private.xxx.key`）。
 *   ⚠️ 它是**代码上传权限**，不是 AppSecret，两者不能互换。
 *   ⚠️ 不要提交进 git，也不要贴进聊天窗口。
 *
 * 参数:
 *   --project   miniapp 目录绝对路径
 *   --appid     微信小程序 AppID（本项目已固定 wx0000000000000000，可省略）
 *   --version   上传版本号（可省略，默认取 project.config.json 里的版本递增）
 *   --desc      版本描述
 *   --key-file  私钥文件路径
 */

const fs = require('fs')
const os = require('os')
const path = require('path')

function parseArgs(argv) {
  const args = {}
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i]
    const value = argv[i + 1]
    if (key.startsWith('--') && value && !value.startsWith('--')) {
      args[key.slice(2)] = value
      i += 1
    }
  }
  return args
}

function fail(message, detail) {
  const payload = { ok: false, message, detail: detail || '' }
  console.log(JSON.stringify(payload))
  process.exit(1)
}

async function main() {
  const args = parseArgs(process.argv)
  // 🔴 参数默认值：appid / project 其实是固定值，每次手打只会打错。
  //    version 不给就用「当前版本 +1」，但仍允许显式覆盖。
  const DEFAULT_PROJECT = path.join(__dirname, '..', 'miniapp')
  const projectPath = args.project ? path.resolve(args.project) : DEFAULT_PROJECT
  // ⚠️ 必须是 let：下面要从 project.config.json 兜底赋值（用 const 会 TypeError）
  let appid = args.appid || ''
  const version = args.version || ''
  const desc = args.desc || '后台一键推送体验版'
  // 🔴 三种来源，任一即可。优先文件 —— 环境变量在 shell 历史里容易留痕。
  const keyFileArg = args['key-file'] || process.env.WX_UPLOAD_KEY_FILE || ''
  let uploadKey = ''
  if (keyFileArg) {
    if (!fs.existsSync(keyFileArg)) {
      fail(`私钥文件不存在: ${keyFileArg}`)
    }
    uploadKey = fs.readFileSync(keyFileArg, 'utf8').trim()
  } else if (process.env.WX_UPLOAD_KEY) {
    // 允许用字面量 \\n 传多行 PEM
    uploadKey = String(process.env.WX_UPLOAD_KEY).replace(/\\n/g, '\n').trim()
  }

  if (!fs.existsSync(projectPath)) {
    fail(
      `miniapp 目录不存在: ${projectPath}\n` +
        `（默认取仓库内 miniapp/，也可用 --project 指定绝对路径）`,
    )
  }

  // 从 project.config.json 兜底 appid
  const cfgPath0 = path.join(projectPath, 'project.config.json')
  if (!appid && fs.existsSync(cfgPath0)) {
    try {
      appid = JSON.parse(fs.readFileSync(cfgPath0, 'utf8')).appid || ''
    } catch { /* 坏 JSON 留给下面的校验报错 */ }
  }
  if (!version) {
    fail(
      '缺少 --version。\n' +
        '微信要求版本号严格递增，脚本不猜（猜错会被平台拒）。\n' +
        `当前生产版本请查库：SELECT config_value FROM mp_system_config WHERE config_key='wx_version'\n` +
        '例：--version 1.0.28-m1-preview',
    )
  }
  if (!appid) {
    fail('缺少 --appid，且 project.config.json 里也没读到 appid')
  }
  if (!uploadKey || !uploadKey.includes('PRIVATE KEY')) {
    fail(
      [
        '未配置有效的代码上传私钥。',
        '获取方式：微信公众平台 → 开发管理 → 开发设置 → 小程序代码上传 → 生成上传密钥。',
        '',
        '然后任选一种传法：',
        '  npm run push:miniapp-preview -- --key-file /绝对路径/private.xxx.key',
        '  WX_UPLOAD_KEY_FILE=/绝对路径/private.xxx.key npm run push:miniapp-preview',
      ].join('\n'),
    )
  }
  let ci
  try {
    ci = require('miniprogram-ci')
  } catch (error) {
    fail('未安装 miniprogram-ci，请在项目根目录执行 npm install', error.message)
  }

  const keyFile = path.join(os.tmpdir(), `wx-upload-key-${Date.now()}.pem`)
  fs.writeFileSync(keyFile, uploadKey, 'utf8')

  const configPath = path.join(projectPath, 'project.config.json')
  let originalConfig = null
  if (fs.existsSync(configPath)) {
    originalConfig = fs.readFileSync(configPath, 'utf8')
    try {
      const config = JSON.parse(originalConfig)
      config.appid = appid
      fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
    } catch (error) {
      fail('读取 project.config.json 失败', error.message)
    }
  }

  try {
    const project = new ci.Project({
      appid,
      type: 'miniProgram',
      projectPath,
      privateKeyPath: keyFile,
      ignores: ['node_modules/**/*'],
    })

    const uploadResult = await ci.upload({
      project,
      version,
      desc,
      setting: {
        es6: true,
        es7: true,
        minify: true,
        autoPrefixWXSS: true,
      },
      onProgressUpdate: () => {},
    })

    const payload = {
      ok: true,
      version,
      desc,
      subPackageInfo: uploadResult.subPackageInfo || [],
      pluginInfo: uploadResult.pluginInfo || [],
      devPluginInfo: uploadResult.devPluginInfo || [],
      uploadTime: new Date().toISOString(),
    }
    console.log(JSON.stringify(payload))
  } catch (error) {
    fail(error.message || '上传失败', error.stack || '')
  } finally {
    if (originalConfig !== null) {
      fs.writeFileSync(configPath, originalConfig, 'utf8')
    }
    try {
      fs.unlinkSync(keyFile)
    } catch (_) {
      // ignore
    }
  }
}

main()
