/**
 * 三端验收截图（2026-10-07）
 *
 * 跑**生产环境**（admin.example.com），不是本地预览 ——
 * 验收的意义就是验证线上真实状态，本地绿了线上白屏的情况本项目已发生过一次。
 *
 * 🔴 三个必须守住的判据：
 *
 * 1. **必须注入真 token 后再导航。**直接 goto 会跳登录页，
 *    截出来全是登录页 —— 这种"看起来跑了"的验收等于没跑。
 *    判据：截图前检查 URL 不含 /login。
 *
 * 2. **「页面有内容」不等于「本页正常」。**
 *    SPA 路由跳错时也会渲染出壳子。所以每张截图后都记录
 *    `document.title` + 主区域是否存在 + 是否有 Element 的错误提示。
 *
 * 3. **控制台报错要收集而不是忽略。**
 *    白屏前一定有 console error；只截图不看报错等于放弃了最关键的线索。
 *
 * 用法：
 *   node scripts/verify-prod-shots.mjs [输出目录]
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'https://admin.example.com'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT = process.argv[2] || '/tmp/prod-shots'
const TOKEN_FILE = '/tmp/wb_tk.txt'

/** 要验收的页面。path 用 router 路径，name 用于日志。 */
const TARGETS = [
  // ⚠️ 工作台必须等 `.ap-panel`（**真正的内容面板**），不能等 `.mini-wb` 外壳：
  //    外壳在数据加载完成前就挂载，等了它会出现「壳在、面板空白」的**假绿**
  //    （2026-10-07 实测：等外壳时工作台仅 260 字、第①步区域全空，
  //      根因是 `v-if="!loading && ..."` 尚未满足）。
  { name: '工作台', path: '/mini/workbench', wait: '.ap-panel' },
  { name: '页面管理', path: '/mini/pages', wait: '.pd-shell, .page-list, .saas-panel' },
  { name: '模板管理', path: '/mini/templates', wait: '.mw-card, .mini-wb, .saas-panel' },
  { name: '版本管理', path: '/mini/versions', wait: '.saas-panel, .mini-wb' },
  { name: '搜索页配置', path: '/page-builder/search-config', wait: '.sc-page' },
  { name: '内容详情页配置', path: '/page-builder/detail-config', wait: '.dc-page' },
]

const results = []

/** 只量主区域文字量（判空白用）。单独抽出来是为了重试时复用。 */
async function measureChars(page) {
  return page.evaluate(() => {
    const main =
      document.querySelector('.app-main, .main-container, main, .layout-main, #app > div') ||
      document.body
    return (main?.innerText || '').trim().length
  })
}

async function shoot(page, name, path, waitSel, needsReload = false) {
  const errors = []
  /**
   * 🔴 外网字体 CDN 白名单（2026-10-07）
   *
   * `src/styles/mini-workbench.scss` 里 `@import` 了一个 fonts.googleapis.com
   * 字体链接（**历史遗留，非本轮引入**）。国内网络访问该域名必被拒 →
   * 每个页面控制台恒定一条 `Failed to load resource: net::ERR_CONNECTION_CLOSED`
   * → 6/6 全红。实测：curl 与页面本身均 200，属**环境外因**，不是页面缺陷。
   *
   * 只对这两个 host 的**网络失败**放行；其它 console error 一律照旧计入，
   * 判据严肃性不变。定位手段是 `ConsoleMessage.location().url`（实测可精确到失败资源）。
   */
  const EXTERNAL_FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com']
  const isExternalFontFailure = (m) => {
    const u = (m.location && m.location().url) || ''
    return EXTERNAL_FONT_HOSTS.some((h) => u.includes(h))
  }
  const onErr = (e) => errors.push(String(e.message || e).slice(0, 300))
  const onConsole = (m) => {
    if (m.type() !== 'error') return
    if (isExternalFontFailure(m)) return
    errors.push(`console: ${m.text().slice(0, 240)}`)
  }
  page.on('pageerror', onErr)
  page.on('console', onConsole)

  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 45000 })
  if (needsReload) {
    // 让 SPA 重新初始化，getToken() 这时才读得到刚写入的 token
    await page.reload({ waitUntil: 'networkidle2', timeout: 45000 })
  }
  // 🔴 多等一拍：401 触发的 router.push('/login') 是异步的，
  //    networkidle2 之后才发生。只看 goto 结束瞬间会漏判。
  await new Promise((r) => setTimeout(r, 1200))

  // 🔴 判据 1：不能停在登录页。
  //    ⚠️ 必须带上 redirect 判定：`/login?redirect=/mini/pages` 也是登录页；
  //    只匹配 `/login` 会把「URL 里含 login」误当已登录。
  const url = page.url()
  if (/\/login(\?|$)/.test(url)) {
    page.off('pageerror', onErr)
    page.off('console', onConsole)
    // 🔴 把首因打出来：401 跳登录和「守卫直接拦」处理方式不同，
    //    只报"token 失效"会让人去查 token（而 token 是好的）。
    const firstErr = errors[0] || '(无控制台报错)'
    return {
      name,
      path,
      ok: false,
      reason: `被跳到登录页 · 首因：${firstErr}`,
      url,
      errors,
    }
  }

  // 等目标选择器；等不到不立刻失败 —— 可能是选择器过时，如实记录
  let waited = ''
  try {
    await page.waitForSelector(waitSel, { timeout: 12000 })
    waited = waitSel
  } catch {
    waited = '(等待超时)'
  }
  await new Promise((r) => setTimeout(r, 1200))

  // 🔴 首屏数据可能还没到（工作台要并发拉多个接口）。
  //    「0 字」时**再等一轮**再判，而不是直接判失败 ——
  //    否则验收结果随网络快慢随机绿红，这种脚本没人敢信。
  let charsNow = await measureChars(page)
  if (charsNow < 40) {
    for (let i = 0; i < 3; i += 1) {
      await new Promise((r) => setTimeout(r, 2000))
      charsNow = await measureChars(page)
      if (charsNow >= 40) break
    }
  }

  // 🔴 判据 2：检查主区域是否真的有内容（空壳不算通过）
  const info = await page.evaluate(() => {
    const main =
      document.querySelector('.app-main, .main-container, main, .layout-main, #app > div') ||
      document.body
    const text = (main?.innerText || '').trim()
    // Element 的错误提示条
    const elMsg = document.querySelector('.el-message--error, .el-alert--error')
    return {
      title: document.title,
      chars: text.length,
      head: text.slice(0, 120).replace(/\s+/g, ' '),
      hasElError: !!elMsg,
      elErrorText: elMsg ? (elMsg.textContent || '').trim().slice(0, 100) : '',
      // 整页几乎空白 = 白屏
      // 🔴 不能闭包引用外层的 charsNow —— evaluate 回调在浏览器上下文执行，
      //    外层 Node 变量不可见（实测直接 ReferenceError）。
      blank: text.length < 40,
    }
  })

  const file1 = `${OUT}/${name}.png`
  await page.screenshot({ path: file1, fullPage: false })

  page.off('pageerror', onErr)
  page.off('console', onConsole)

  const fail = []
  if (info.blank) fail.push('页面几乎空白')
  if (info.hasElError) fail.push(`Element 错误提示：${info.elErrorText}`)
  if (errors.length) fail.push(`${errors.length} 条控制台报错`)

  return {
    name,
    path,
    ok: fail.length === 0,
    reason: fail.join('；') || '',
    url,
    waited,
    title: info.title,
    chars: info.chars,
    head: info.head,
    errors: errors.slice(0, 5),
  }
}

async function main() {
  if (!fs.existsSync(TOKEN_FILE)) {
    console.error(`✗ 缺少 token 文件 ${TOKEN_FILE}，先跑：node scripts/gen-admin-token.mjs ${TOKEN_FILE}`)
    process.exit(1)
  }
  const token = fs.readFileSync(TOKEN_FILE, 'utf8').trim()
  fs.mkdirSync(OUT, { recursive: true })

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })

  // 🔴 判据 1 的前提：写入 token。
  //    键名是 `access_token`（admin/src/utils/auth.ts: ACCESS_TOKEN_KEY），
  //    同时写 refresh_token（顺带，避免首帧 401 刷新）。
  //    ⚠️ 项目**没有路由守卫**，登录跳转发生在 request.ts 收到 401 时，
  //    所以 token 有效就能直接进页面，不必构造用户信息。
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.evaluate((tk) => {
    localStorage.setItem('access_token', tk)
    localStorage.setItem('refresh_token', tk)
  }, token)
  // 🔴 必须在**同源**页面写 localStorage 才生效，且写完要重新加载一次：
  //    先 goto /login 拿到 origin → 写 token → 再 goto 目标页。
  //    若直接 goto 目标页再写，页面的首屏请求已经带着空 token 发出去了，
  //    收到 401 立刻跳登录 —— 表现为"token 明明有效却被踢出来"。
  const probe = await page.evaluate(() => localStorage.getItem('access_token'))
  if (!probe) {
    console.error('✗ token 写入 localStorage 失败（跨源或隐私模式）')
    process.exit(1)
  }
  // 🔴🔴 首个目标页必须 reload，否则 100% 误判为"token 失效"。
  //    根因（实测三轮复现）：admin 的 `getToken()` 在模块初始化时就把
  //    localStorage 读进内存（utils/auth.ts 的模块级变量）。
  //    /login 那一页的 JS 早已跑完并缓存了「无 token」，
  //    之后写 localStorage 对它无效 → 首个目标页请求不带 Authorization
  //    → 401 → request.ts 跳登录。症状极具误导性：
  //    token 用 curl 明明 200，脚本却报"token 失效"。
  //
  //    ⚠️ 在**目标页** reload 而不是 /login —— reload /login 会触发
  //    未登录态的重定向，偶发把整个脚本带偏（实测第 1 轮因此超时）。
  //    所以这里只 goto 一次 /login 写 token，之后每个目标页自己 reload。
  //
  // 下方 shoot() 里对首屏做了 `needsReload` 标记。

  for (const [idx, t] of TARGETS.entries()) {
    try {
      const r = await shoot(page, t.name, t.path, t.wait, idx === 0)
      results.push(r)
      const mark = r.ok ? '✓' : '✗'
      console.log(`${mark} ${t.name.padEnd(12)} ${t.path}`)
      console.log(`   ${r.ok ? `${r.chars} 字 · ${r.title}` : r.reason}`)
      if (r.errors?.length) console.log(`   报错: ${r.errors[0]}`)
    } catch (e) {
      results.push({ name: t.name, path: t.path, ok: false, reason: String(e).slice(0, 200) })
      console.log(`✗ ${t.name} — ${String(e).slice(0, 160)}`)
    }
  }

  await browser.close()

  const pass = results.filter((r) => r.ok).length
  console.log(`\n═══ ${pass}/${results.length} 通过 · 截图在 ${OUT} ═══`)
  fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(results, null, 2), 'utf8')

  // 有失败就 exit 1，方便进 CI
  if (pass !== results.length) process.exit(1)
}

main().catch((e) => {
  console.error('验收脚本异常:', e)
  process.exit(1)
})