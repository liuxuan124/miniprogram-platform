#!/usr/bin/env node
/**
 * V4.2 商品详情页首屏轮播图（严格 1:1 正方形 1000×1000）：
 * 解决把 750×2800 竖版长图硬塞进 1:1 图片池轮播导致上下严重裁切的问题。
 * - id=51（入门工具包，深松墨绿+鎏金）：slide 2 / 3 / 4
 * - id=50（财税工具包，深藏青玄蓝+香槟金）：slide 2 / 3 / 4
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const DIR = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(DIR, 'v4')
fs.mkdirSync(OUT, { recursive: true })

function toDataUri(relPath) {
  const buf = fs.readFileSync(path.join(DIR, relPath))
  return `data:image/png;base64,${buf.toString('base64')}`
}

const SHOTS = {
  s_doc_modes: toDataUri('shots/doc_modes.png'),
  s_xls_sel: toDataUri('shots/2_selection.png'),
  s_xls_ads: toDataUri('shots/3_ads.png'),
  f_reconcile: toDataUri('fiscal-shots/f1_reconcile.png'),
  f_calc: toDataUri('fiscal-shots/f2_profit.png'),
  f_case: toDataUri('fiscal-shots/f7_case_doc.png'),
}

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1000px; height: 1000px; overflow: hidden;
    font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
`

/* ---------------- id=51 轮播图 2/3/4（深松墨绿 + 鎏金） ---------------- */

function starterSlide2() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  .c {
    width: 1000px; height: 1000px; padding: 56px 60px;
    background: linear-gradient(155deg, #F6F4EE 0%, #EFECE2 100%);
    color: #152B23; display: flex; flex-direction: column; justify-content: space-between;
  }
  .pill {
    display: inline-block; align-self: flex-start; padding: 8px 20px; border-radius: 999px;
    background: #0F4D3C; color: #F2D798; font-size: 20px; font-weight: 700; letter-spacing: 1px;
  }
  h1 { font-size: 52px; font-weight: 800; line-height: 1.2; color: #0C3229; margin-top: 18px; }
  .sub { font-size: 24px; color: #4F665E; margin-top: 10px; }
  .dual { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 28px; }
  .box {
    background: #fff; border-radius: 24px; padding: 30px 28px;
    border: 1.5px solid #E3DEC9; box-shadow: 0 12px 30px rgba(15, 45, 36, 0.08);
  }
  .num { font-size: 68px; font-weight: 800; color: #0F4D3C; line-height: 1; }
  .num span { font-size: 26px; color: #C28D2E; margin-left: 6px; }
  .b-h { font-size: 28px; font-weight: 800; margin: 14px 0 10px; }
  .b-p { font-size: 20px; color: #526860; line-height: 1.55; }
  .points { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 24px; }
  .pt {
    background: #0C3229; color: #fff; border-radius: 18px; padding: 20px 22px;
    font-size: 21px; line-height: 1.45;
  }
  .pt strong { color: #F2D798; display: block; font-size: 23px; margin-bottom: 4px; }
  </style></head><body>
  <div class="c">
    <div>
      <div class="pill">套装构成 · 50 份可编辑源文件</div>
      <h1>跨境起步全套实战工具<br>方法看指南 · 算账用表格</h1>
      <div class="sub">先用 Word 搞懂判断标准，再用 Excel 填数算清盈亏</div>
    </div>
    <div class="dual">
      <div class="box">
        <div class="num">41<span>份</span></div>
        <div class="b-h">Word 方法指南</div>
        <div class="b-p">逐节讲透选品、平台、供应链、广告、财税与合规，带真实案例与避坑红线。</div>
      </div>
      <div class="box">
        <div class="num">9<span>套</span></div>
        <div class="b-h">Excel 自动算账表</div>
        <div class="b-p">Excel / WPS 直接打开，黄色格填数自动出结果，每表首页附使用说明与示例。</div>
      </div>
    </div>
    <div class="points">
      <div class="pt"><strong>选品不拍脑袋</strong>七维罗盘打分 + 14 天验证止损线</div>
      <div class="pt"><strong>广告不盲烧钱</strong>开广告前 5 步自检 + ACoS 盈亏线</div>
    </div>
  </div>
  </body></html>`
}

function starterSlide3() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  .c {
    width: 1000px; height: 1000px; padding: 52px 56px;
    background: linear-gradient(155deg, #0B2E26 0%, #14493B 100%);
    color: #fff; display: flex; flex-direction: column; justify-content: space-between;
  }
  .pill {
    display: inline-block; align-self: flex-start; padding: 8px 20px; border-radius: 999px;
    background: rgba(242, 215, 152, 0.16); border: 1px solid rgba(242, 215, 152, 0.45);
    color: #F2D798; font-size: 20px; font-weight: 700;
  }
  h1 { font-size: 48px; font-weight: 800; margin-top: 14px; }
  .sub { font-size: 22px; color: #C9E4DA; margin-top: 6px; }
  .wins { display: flex; flex-direction: column; gap: 20px; margin-top: 22px; }
  .win {
    background: #fff; border-radius: 20px; overflow: hidden; color: #162B24;
    box-shadow: 0 18px 36px rgba(0,0,0,0.28);
  }
  .bar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px 20px; background: #103A2F; color: #F2D798; font-size: 18px; font-weight: 700;
  }
  .dots { display: flex; gap: 7px; }
  .dots i { width: 10px; height: 10px; border-radius: 50%; display: block; }
  .shot { height: 268px; overflow: hidden; background: #FAF8F2; }
  .shot img { width: 100%; height: 100%; object-fit: cover; object-position: top left; }
  </style></head><body>
  <div class="c">
    <div>
      <div class="pill">真实文件实拍 · 所见即所得</div>
      <h1>拒绝空壳表，每份自带示例与说明</h1>
      <div class="sub">以下均为 50 份交付包内真实 Word 正文与 Excel 表格节选</div>
    </div>
    <div class="wins">
      <div class="win">
        <div class="bar"><span class="dots"><i style="background:#F27970"></i><i style="background:#F4C462"></i><i style="background:#5CD08C"></i></span><span>Word 方法文档 · 三种核心模式解析</span></div>
        <div class="shot"><img src="${SHOTS.s_doc_modes}" /></div>
      </div>
      <div class="win">
        <div class="bar"><span class="dots"><i style="background:#F27970"></i><i style="background:#F4C462"></i><i style="background:#5CD08C"></i></span><span>Excel 工具表 · 七维罗盘选品打分卡</span></div>
        <div class="shot"><img src="${SHOTS.s_xls_sel}" /></div>
      </div>
    </div>
  </div>
  </body></html>`
}

function starterSlide4() {
  const list = [
    '01 五大平台起步对照表',
    '02 新兴渠道 90 天作战地图',
    '03 独立站启动评估清单',
    '04 选品验证工具包（七维罗盘）',
    '05 供应链交付与 ROP 补货表',
    '06 广告投放 5 步自检与复盘',
    '07 运营 SOP 与三层诊断模型',
    '08 财税合规与财务五指标仪表盘',
    '09 服务商选型与 SLA 对比表',
  ]
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  .c {
    width: 1000px; height: 1000px; padding: 52px 56px;
    background: linear-gradient(155deg, #F6F4EE 0%, #EFECE2 100%);
    color: #152B23; display: flex; flex-direction: column; justify-content: space-between;
  }
  .pill {
    display: inline-block; align-self: flex-start; padding: 8px 20px; border-radius: 999px;
    background: #0F4D3C; color: #F2D798; font-size: 20px; font-weight: 700;
  }
  h1 { font-size: 48px; font-weight: 800; color: #0C3229; margin-top: 14px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 20px; }
  .item {
    background: #fff; border: 1px solid #E2DDD0; border-radius: 14px;
    padding: 18px 20px; font-size: 22px; font-weight: 700; color: #152B23;
  }
  .item:last-child { grid-column: 1 / -1; background: #EAF5F0; border-color: #B4D9C9; color: #0D4B3A; }
  .foot {
    margin-top: 22px; background: #0C3229; color: #fff; border-radius: 20px;
    padding: 24px 28px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px;
    text-align: center;
  }
  .foot strong { display: block; color: #F2D798; font-size: 24px; margin-bottom: 4px; }
  .foot span { font-size: 18px; color: #D7EDE5; }
  </style></head><body>
  <div class="c">
    <div>
      <div class="pill">交付清单与保障 · 买得放心</div>
      <h1>9 套核心 Excel 表 + 41 份 Word 文档</h1>
    </div>
    <div class="grid">
      ${list.map((t) => `<div class="item">${t}</div>`).join('')}
    </div>
    <div class="foot">
      <div><strong>7 天无理由</strong><span>订单内可申请退款</span></div>
      <div><strong>持续免费更新</strong><span>规则变化同步升级</span></div>
      <div><strong>支持开具发票</strong><span>小程序客服联系领取</span></div>
    </div>
  </div>
  </body></html>`
}

/* ---------------- id=50 轮播图 2/3/4（深藏青玄蓝 + 香槟金） ---------------- */

function fiscalSlide2() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  .c {
    width: 1000px; height: 1000px; padding: 56px 60px;
    background: linear-gradient(155deg, #F4F7FC 0%, #EAF0FA 100%);
    color: #13223B; display: flex; flex-direction: column; justify-content: space-between;
  }
  .pill {
    display: inline-block; align-self: flex-start; padding: 8px 20px; border-radius: 999px;
    background: #143263; color: #F4CE84; font-size: 20px; font-weight: 700; letter-spacing: 1px;
  }
  h1 { font-size: 50px; font-weight: 800; line-height: 1.2; color: #0F2347; margin-top: 18px; }
  .sub { font-size: 24px; color: #4A5D7A; margin-top: 10px; }
  .dual { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 28px; }
  .box {
    background: #fff; border-radius: 24px; padding: 30px 28px;
    border: 1.5px solid #DCE4F2; box-shadow: 0 12px 30px rgba(15, 34, 68, 0.08);
  }
  .num { font-size: 68px; font-weight: 800; color: #163C7A; line-height: 1; }
  .num span { font-size: 26px; color: #C28A2A; margin-left: 6px; }
  .b-h { font-size: 28px; font-weight: 800; margin: 14px 0 10px; }
  .b-p { font-size: 20px; color: #4E5F7B; line-height: 1.55; }
  .points { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 24px; }
  .pt {
    background: #102447; color: #fff; border-radius: 18px; padding: 20px 22px;
    font-size: 21px; line-height: 1.45;
  }
  .pt strong { color: #F4CE84; display: block; font-size: 23px; margin-bottom: 4px; }
  </style></head><body>
  <div class="c">
    <div>
      <div class="pill">套装构成 · 139 份全链路源文件</div>
      <h1>不请顾问也能把账算清<br>覆盖开店到回款 13 大财税主题</h1>
      <div class="sub">带勾稽公式、带使用说明、带真实示例，改数即用</div>
    </div>
    <div class="dual">
      <div class="box">
        <div class="num">124<span>张</span></div>
        <div class="b-h">Excel 自动算账表</div>
        <div class="b-p">黄色格填数、绿色格自动出结果，Excel / WPS / 飞书均可打开，自带差额校验。</div>
      </div>
      <div class="box">
        <div class="num">15<span>份</span></div>
        <div class="b-h">案例证据与合同模板</div>
        <div class="b-p">含 E 集团案例四件套、F 公司证据包、采购合同与 CI/PI 发票模板、TRO 应急清单。</div>
      </div>
    </div>
    <div class="points">
      <div class="pt"><strong>三段自动对账</strong>平台结算→支付到账→银行提现差额一眼清</div>
      <div class="pt"><strong>出口退税合规</strong>美英德法各国税率对照 + 9710 申报规范</div>
    </div>
  </div>
  </body></html>`
}

function fiscalSlide3() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  .c {
    width: 1000px; height: 1000px; padding: 52px 56px;
    background: linear-gradient(155deg, #0A152B 0%, #172F59 100%);
    color: #fff; display: flex; flex-direction: column; justify-content: space-between;
  }
  .pill {
    display: inline-block; align-self: flex-start; padding: 8px 20px; border-radius: 999px;
    background: rgba(244, 206, 132, 0.16); border: 1px solid rgba(244, 206, 132, 0.48);
    color: #F4CE84; font-size: 20px; font-weight: 700;
  }
  h1 { font-size: 48px; font-weight: 800; margin-top: 14px; }
  .sub { font-size: 22px; color: #C9D8F2; margin-top: 6px; }
  .wins { display: flex; flex-direction: column; gap: 20px; margin-top: 22px; }
  .win {
    background: #fff; border-radius: 20px; overflow: hidden; color: #13223B;
    box-shadow: 0 18px 36px rgba(0,0,0,0.32);
  }
  .bar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px 20px; background: #12284E; color: #F4CE84; font-size: 18px; font-weight: 700;
  }
  .dots { display: flex; gap: 7px; }
  .dots i { width: 10px; height: 10px; border-radius: 50%; display: block; }
  .shot { height: 268px; overflow: hidden; background: #F8FAFE; }
  .shot img { width: 100%; height: 100%; object-fit: cover; object-position: top left; }
  </style></head><body>
  <div class="c">
    <div>
      <div class="pill">真实文件实拍 · 勾稽公式可查</div>
      <h1>每一张表都带真实示例与公式</h1>
      <div class="sub">以下均为 139 份财税工具包内真实表格与案例文档节选</div>
    </div>
    <div class="wins">
      <div class="win">
        <div class="bar"><span class="dots"><i style="background:#F27970"></i><i style="background:#F4C462"></i><i style="background:#5CD08C"></i></span><span>Excel 实拍 · 多平台回款三段对账表</span></div>
        <div class="shot"><img src="${SHOTS.f_reconcile}" /></div>
      </div>
      <div class="win">
        <div class="bar"><span class="dots"><i style="background:#F27970"></i><i style="background:#F4C462"></i><i style="background:#5CD08C"></i></span><span>Excel 实拍 · 订单税务与回款计算（美国站案例）</span></div>
        <div class="shot"><img src="${SHOTS.f_calc}" /></div>
      </div>
    </div>
  </div>
  </body></html>`
}

function fiscalSlide4() {
  const themes = [
    '01 证据链留存', '02 采购与进口核算',
    '03 各国税务要点', '04 主体与股权架构',
    '05 关联交易定价', '06 9710 出口退税',
    '07 SKU 成本核算', '08 多平台回款对账',
    '09 利润与现金流', '10 全球申报日历',
    '11 美国财税专区', '12 合规风控与案例',
  ]
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  .c {
    width: 1000px; height: 1000px; padding: 52px 56px;
    background: linear-gradient(155deg, #F4F7FC 0%, #EAF0FA 100%);
    color: #13223B; display: flex; flex-direction: column; justify-content: space-between;
  }
  .pill {
    display: inline-block; align-self: flex-start; padding: 8px 20px; border-radius: 999px;
    background: #143263; color: #F4CE84; font-size: 20px; font-weight: 700;
  }
  h1 { font-size: 48px; font-weight: 800; color: #0F2347; margin-top: 14px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 20px; }
  .item {
    background: #fff; border: 1px solid #DCE4F2; border-radius: 14px;
    padding: 22px 16px; font-size: 22px; font-weight: 700; color: #13223B; text-align: center;
  }
  .foot {
    margin-top: 22px; background: #0F2347; color: #fff; border-radius: 20px;
    padding: 24px 28px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px;
    text-align: center;
  }
  .foot strong { display: block; color: #F4CE84; font-size: 24px; margin-bottom: 4px; }
  .foot span { font-size: 18px; color: #D4E2FA; }
  </style></head><body>
  <div class="c">
    <div>
      <div class="pill">13 大财税主题全覆盖 · 付款即发</div>
      <h1>124 张算账表 + 15 份真实案例</h1>
    </div>
    <div class="grid">
      ${themes.map((t) => `<div class="item">${t}</div>`).join('')}
    </div>
    <div class="foot">
      <div><strong>付款自动发网盘</strong><span>下单立得下载链接</span></div>
      <div><strong>1 年内免费更新</strong><span>税率变动同步校准</span></div>
      <div><strong>全软件兼容</strong><span>Excel/WPS/飞书通用</span></div>
    </div>
  </div>
  </body></html>`
}

async function main() {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--disable-gpu'],
  })
  const jobs = [
    { name: 'starter-slide-2.png', html: starterSlide2() },
    { name: 'starter-slide-3.png', html: starterSlide3() },
    { name: 'starter-slide-4.png', html: starterSlide4() },
    { name: 'fiscal-slide-2.png', html: fiscalSlide2() },
    { name: 'fiscal-slide-3.png', html: fiscalSlide3() },
    { name: 'fiscal-slide-4.png', html: fiscalSlide4() },
  ]
  for (const job of jobs) {
    const page = await browser.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 2 })
    await page.setContent(job.html, { waitUntil: 'load' })
    const outPath = path.join(OUT, job.name)
    await page.screenshot({ path: outPath })
    console.log(`rendered ${job.name} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`)
    await page.close()
  }
  await browser.close()
}

main().catch((e) => { console.error(e); process.exit(1) })
