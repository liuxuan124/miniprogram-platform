#!/usr/bin/env node
/**
 * V4 商品视觉升级：为 id=51（入门工具包）与 id=50（财税工具包）生成高转化主图 + 详情长图。
 * 使用本地 Chrome + Playwright 2x Retina 渲染，确保中文字体锐利、两款产品视觉区隔鲜明。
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
  s_doc_sel: toDataUri('shots/doc_selection.png'),
  s_doc_tax: toDataUri('shots/doc_tax.png'),
  s_xls_sel: toDataUri('shots/2_selection.png'),
  s_xls_ads: toDataUri('shots/3_ads.png'),
  s_xls_fin: toDataUri('shots/4_finance.png'),
  f_reconcile: toDataUri('fiscal-shots/f1_reconcile.png'),
  f_calc: toDataUri('fiscal-shots/f2_profit.png'),
  f_taxrate: toDataUri('fiscal-shots/f4_taxrate.png'),
  f_9710: toDataUri('fiscal-shots/f5_9710.png'),
  f_refund: toDataUri('fiscal-shots/f6_refund.png'),
  f_case: toDataUri('fiscal-shots/f7_case_doc.png'),
}

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif;
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }
`

/* ============================================================================
 * PRODUCT 1 (id=51): 跨境电商实战入门工具包（深松墨绿 + 鎏金 + 象牙白）
 * ============================================================================ */

function htmlStarterMain() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  body { width: 1000px; height: 1000px; overflow: hidden; background: #0C3229; }
  /* 1000×1000 主图，所有文字与核心卡片严格居中在 700px 安全区（左右各留 150px），
     无论 1:1 正方形还是 3:4 竖图（中心 750px 裁切）都能 100% 完整展示不裁字 */
  .canvas {
    position: relative; width: 1000px; height: 1000px; padding: 48px 150px 44px;
    background:
      radial-gradient(circle at 75% 16%, rgba(235, 198, 122, 0.24) 0%, transparent 45%),
      radial-gradient(circle at 24% 86%, rgba(34, 139, 108, 0.30) 0%, transparent 48%),
      linear-gradient(155deg, #0B2E26 0%, #124438 52%, #0A2720 100%);
    color: #fff; display: flex; flex-direction: column; justify-content: space-between;
    align-items: center; text-align: center;
  }
  .frame {
    position: absolute; top: 20px; bottom: 20px; left: 132px; right: 132px;
    border: 1.5px solid rgba(233, 198, 125, 0.28);
    border-radius: 24px; pointer-events: none;
  }
  .brand {
    display: inline-flex; align-items: center; gap: 10px;
    padding: 8px 22px; border-radius: 999px;
    background: rgba(233, 198, 125, 0.14); border: 1px solid rgba(233, 198, 125, 0.45);
    color: #F2D798; font-size: 21px; font-weight: 600; letter-spacing: 2px;
  }
  .hero { width: 100%; margin-top: 14px; }
  .title {
    font-size: 76px; font-weight: 800; line-height: 1.15; letter-spacing: 2px;
    background: linear-gradient(180deg, #FFFFFF 0%, #F7E9C8 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  }
  .sub-pill {
    display: inline-flex; align-items: center; justify-content: center;
    margin-top: 20px; padding: 12px 28px; border-radius: 999px;
    background: linear-gradient(135deg, #F0CE83 0%, #D9A94E 100%);
    color: #162E25; font-size: 25px; font-weight: 800; letter-spacing: 0.5px;
    box-shadow: 0 10px 26px rgba(217,169,78,0.28);
  }
  .grid {
    width: 100%; display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px;
    margin-top: 26px; text-align: left;
  }
  .card {
    background: #FAF8F2; border-radius: 20px; padding: 20px 18px 16px;
    color: #172B24; box-shadow: 0 16px 36px rgba(0,0,0,0.28);
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .card-tag {
    display: inline-block; align-self: flex-start; padding: 4px 12px; border-radius: 8px;
    font-size: 16px; font-weight: 700; margin-bottom: 10px;
  }
  .t-green { background: #DFF3EA; color: #0F5C45; }
  .t-amber { background: #FBF0D9; color: #9A6314; }
  .card-h { font-size: 26px; font-weight: 800; line-height: 1.25; margin-bottom: 6px; }
  .card-p { font-size: 18px; color: #52665E; line-height: 1.45; margin-bottom: 14px; }
  .mini-shot {
    width: 100%; height: 185px; border-radius: 10px; overflow: hidden;
    border: 1px solid #E5DFD2; background: #fff;
  }
  .mini-shot img { width: 100%; height: 100%; object-fit: cover; object-position: top left; }
  .footer {
    width: 100%; margin-top: 22px; padding: 15px 20px; border-radius: 14px;
    background: rgba(255,255,255,0.09); border: 1px solid rgba(233, 198, 125, 0.28);
    font-size: 21px; color: #E8F4EF; font-weight: 500; text-align: center;
  }
  .footer strong { color: #F2D798; font-weight: 700; }
  </style></head><body>
  <div class="canvas">
    <div class="frame"></div>
    <div class="brand">跨境墨太白 · 实战工具包</div>
    <div class="hero">
      <div class="title">跨境电商<br>实战入门工具包</div>
      <div class="sub-pill">41 份 Word 指南 + 9 套 Excel 表</div>
    </div>
    <div class="grid">
      <div class="card">
        <div>
          <span class="card-tag t-green">Word 方法指南</span>
          <div class="card-h">选品与模式心法</div>
          <div class="card-p">逐节讲清判断标准，先看懂再花钱</div>
        </div>
        <div class="mini-shot"><img src="${SHOTS.s_doc_sel}" /></div>
      </div>
      <div class="card">
        <div>
          <span class="card-tag t-amber">Excel 自动算账</span>
          <div class="card-h">七维罗盘与仪表盘</div>
          <div class="card-p">选品打分、广告盈亏、现金流一键算</div>
        </div>
        <div class="mini-shot"><img src="${SHOTS.s_xls_sel}" /></div>
      </div>
    </div>
    <div class="footer"><strong>50 份源文件</strong> · Excel / WPS 通用 · 持续免费更新</div>
  </div>
  </body></html>`
}

function htmlStarterDetail1() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  body { width: 750px; background: #F6F4EE; color: #162B24; }
  .wrap { width: 750px; padding-bottom: 44px; }
  .banner {
    padding: 52px 44px 48px;
    background: linear-gradient(155deg, #0C3229 0%, #164C3E 100%);
    color: #fff; position: relative;
  }
  .tag {
    display: inline-block; padding: 6px 16px; border-radius: 999px;
    background: rgba(240, 206, 131, 0.18); border: 1px solid rgba(240, 206, 131, 0.45);
    color: #F2D798; font-size: 18px; font-weight: 600; letter-spacing: 1.5px; margin-bottom: 18px;
  }
  .banner h1 { font-size: 46px; font-weight: 800; line-height: 1.22; margin-bottom: 14px; }
  .banner p { font-size: 22px; color: #CBE6DC; line-height: 1.6; }
  .sec { padding: 36px 36px 0; }
  .sec-title {
    display: flex; align-items: center; gap: 12px; font-size: 28px; font-weight: 800;
    color: #0E372D; margin-bottom: 20px;
  }
  .sec-title::before {
    content: ""; width: 8px; height: 28px; border-radius: 4px;
    background: linear-gradient(180deg, #165B49, #D9A94E);
  }
  .dual { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .d-card {
    background: #fff; border-radius: 20px; padding: 26px 24px;
    border: 1px solid #E6E1D5; box-shadow: 0 8px 24px rgba(15, 45, 36, 0.06);
  }
  .d-num { font-size: 52px; font-weight: 800; color: #0F4D3C; line-height: 1; }
  .d-num span { font-size: 22px; font-weight: 600; color: #C28D2E; margin-left: 4px; }
  .d-name { font-size: 24px; font-weight: 700; margin: 12px 0 8px; color: #162B24; }
  .d-desc { font-size: 18px; color: #546A62; line-height: 1.55; }
  .pain-list { display: flex; flex-direction: column; gap: 14px; }
  .pain {
    background: #fff; border-radius: 16px; padding: 20px 22px;
    border-left: 5px solid #D9A94E; box-shadow: 0 4px 16px rgba(15,45,36,0.05);
  }
  .pain-q { font-size: 21px; font-weight: 700; color: #162B24; margin-bottom: 6px; }
  .pain-a { font-size: 18px; color: #4E645C; line-height: 1.55; }
  .pain-a strong { color: #0F5C45; }
  </style></head><body>
  <div class="wrap">
    <div class="banner">
      <div class="tag">01 · 产品构成与核心价值</div>
      <h1>跨境起步全套实战工具<br>方法看指南 · 算账用表格</h1>
      <p>50 份可编辑源文件成一套：Word 讲透判断标准与避坑点，Excel 填数自动出结果，帮你把新手期最容易亏钱的 5 件事提前算清。</p>
    </div>
    <div class="sec">
      <div class="sec-title">50 份文件 · 黄金双轨构成</div>
      <div class="dual">
        <div class="d-card">
          <div class="d-num">41<span>份</span></div>
          <div class="d-name">Word 方法文档</div>
          <div class="d-desc">逐节讲清平台、选品、供应链、广告、财税与合规，带真实案例与判断标准，手机电脑都能看。</div>
        </div>
        <div class="d-card">
          <div class="d-num">9<span>套</span></div>
          <div class="d-name">Excel 自动工具表</div>
          <div class="d-desc">配套落地表格，Excel / WPS 直接打开，黄色格填数自动算；每表首页附使用说明与示例数据。</div>
        </div>
      </div>
    </div>
    <div class="sec">
      <div class="sec-title">帮你解决跨境起步最痛的 4 件事</div>
      <div class="pain-list">
        <div class="pain">
          <div class="pain-q">不知道去哪个平台开店，听别人说哪个火就冲？</div>
          <div class="pain-a">用<strong>《五大平台起步对照表》</strong>16 维度横向对比门槛、佣金、物流与客群，匹配自己资金量再下场。</div>
        </div>
        <div class="pain">
          <div class="pain-q">选品全凭感觉拍脑袋，首批货压在海外仓动不了？</div>
          <div class="pain-a">用<strong>《选品验证工具包》</strong>七维罗盘打分 + 14 天验证计划，先写好止损线再打款下单。</div>
        </div>
        <div class="pain">
          <div class="pain-q">广告越烧越亏，不知道该加预算还是直接停？</div>
          <div class="pain-a">用<strong>《广告投放工具包》</strong>开广告前 5 步自检 + ACoS 盈亏线核算，每一分钱花在刀刃上。</div>
        </div>
        <div class="pain">
          <div class="pain-q">卖了一堆货，年底一算账发现白干甚至倒贴？</div>
          <div class="pain-a">用<strong>《财税合规工具包》</strong>查清 SKU 成本 5 个易漏项 + 财务五指标仪表盘，守住现金流底线。</div>
        </div>
      </div>
    </div>
  </div>
  </body></html>`
}

function htmlStarterDetail2() {
  const items = [
    { badge: 'Word 正文实拍 · 01', title: '三种核心模式解析（B2C / B2B / D2C）', desc: '钱压在哪里、谁来兜风险，起步前先选对赛道', img: SHOTS.s_doc_modes },
    { badge: 'Word 正文实拍 · 02', title: '选品心法：建立可复用的判断框架', desc: '不给过期的“爆款清单”，只给能反复调用的底层方法', img: SHOTS.s_doc_sel },
    { badge: 'Excel 表格实拍 · 03', title: '选品验证工具包（七维罗盘打分卡）', desc: '需求/利润/竞争/差异化/供应链逐项打分，合格与危险信号写明', img: SHOTS.s_xls_sel },
    { badge: 'Excel 表格实拍 · 04', title: '广告投放工具包（开广告前 5 步自检）', desc: '过关标准与不过关动作一一对应，避免盲目烧钱', img: SHOTS.s_xls_ads },
    { badge: 'Excel 表格实拍 · 05', title: '财税合规工具包（财务仪表盘五指标）', desc: '可用现金、库存天数、SKU 净利率、TACoS 警戒线一目了然', img: SHOTS.s_xls_fin },
  ]
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  body { width: 750px; background: #F6F4EE; color: #162B24; }
  .wrap { width: 750px; padding: 40px 34px 48px; }
  .head { margin-bottom: 26px; }
  .tag {
    display: inline-block; padding: 6px 14px; border-radius: 999px;
    background: #0F4D3C; color: #F2D798; font-size: 17px; font-weight: 700; margin-bottom: 12px;
  }
  .head h2 { font-size: 38px; font-weight: 800; color: #0E372D; margin-bottom: 8px; }
  .head p { font-size: 20px; color: #546A62; }
  .list { display: flex; flex-direction: column; gap: 24px; }
  .win {
    background: #fff; border-radius: 20px; overflow: hidden;
    border: 1px solid #E4DFD2; box-shadow: 0 10px 28px rgba(15,45,36,0.08);
  }
  .win-bar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 13px 20px; background: #103A2F; color: #fff;
  }
  .dots { display: flex; gap: 7px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; }
  .d1 { background: #F27970; } .d2 { background: #F4C462; } .d3 { background: #5CD08C; }
  .win-badge { font-size: 16px; font-weight: 600; color: #F2D798; }
  .win-body { padding: 18px 20px 20px; }
  .win-title { font-size: 23px; font-weight: 800; color: #162B24; margin-bottom: 5px; }
  .win-desc { font-size: 17px; color: #586F67; margin-bottom: 14px; }
  .shot-box {
    border: 1px solid #EAE5D8; border-radius: 12px; overflow: hidden; background: #FAF8F3;
  }
  .shot-box img { width: 100%; display: block; }
  </style></head><body>
  <div class="wrap">
    <div class="head">
      <div class="tag">02 · 真实文件节选</div>
      <h2>所见即所得 · 拒绝空壳模板</h2>
      <p>以下均为 50 份交付包内的真实文档与表格节选，打开即用</p>
    </div>
    <div class="list">
      ${items.map((it) => `
        <div class="win">
          <div class="win-bar">
            <div class="dots"><span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span></div>
            <div class="win-badge">${it.badge}</div>
          </div>
          <div class="win-body">
            <div class="win-title">${it.title}</div>
            <div class="win-desc">${it.desc}</div>
            <div class="shot-box"><img src="${it.img}" /></div>
          </div>
        </div>
      `).join('')}
    </div>
  </div>
  </body></html>`
}

function htmlStarterDetail3() {
  const tools = [
    ['01', '五大平台起步对照表', '16 维度对比门槛、费用、物流与客群，一表定平台'],
    ['02', '新兴渠道 90 天作战地图', '测试→放大→沉淀→效率四阶段达标线与止损线'],
    ['03', '独立站启动评估清单', '品牌叙事、内容产能、私域承接、合规四项自检'],
    ['04', '选品验证工具包', '七维罗盘打分卡 + 10 问证据清单 + 14 天验证计划'],
    ['05', '供应链交付工具包', '供应商加权评分、合同关键条款、头程 8 问、ROP 补货'],
    ['06', '广告投放工具包', '开广告前 5 步自检、五种广告接力、每周复盘表'],
    ['07', '运营 SOP 工具包', '日/周/月 SOP、三层诊断模型、销量下滑排查路径'],
    ['08', '财税合规工具包', '流转税判定、上架前四查、五指标仪表盘、易漏成本项'],
    ['09', '服务商选型对比表', '按瓶颈选工具、优先级排序、报价与 SLA 筛选清单'],
  ]
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  body { width: 750px; background: #F6F4EE; color: #162B24; }
  .wrap { width: 750px; padding: 40px 34px 48px; }
  .tag {
    display: inline-block; padding: 6px 14px; border-radius: 999px;
    background: #0F4D3C; color: #F2D798; font-size: 17px; font-weight: 700; margin-bottom: 12px;
  }
  h2 { font-size: 38px; font-weight: 800; color: #0E372D; margin-bottom: 8px; }
  .sub { font-size: 20px; color: #546A62; margin-bottom: 24px; }
  .rows { display: flex; flex-direction: column; gap: 12px; }
  .row {
    display: flex; align-items: flex-start; gap: 16px;
    background: #fff; border-radius: 16px; padding: 18px 20px;
    border: 1px solid #E6E1D5;
  }
  .num {
    flex: none; width: 42px; height: 42px; border-radius: 12px;
    background: linear-gradient(135deg, #0E3D30, #1A624E); color: #F2D798;
    font-size: 19px; font-weight: 800; display: grid; place-items: center;
  }
  .r-title { font-size: 21px; font-weight: 800; color: #162B24; margin-bottom: 4px; }
  .r-desc { font-size: 17px; color: #546A62; line-height: 1.48; }
  .guarantee {
    margin-top: 28px; border-radius: 20px; padding: 26px 26px;
    background: linear-gradient(145deg, #0C3229 0%, #164C3E 100%); color: #fff;
  }
  .g-h { font-size: 24px; font-weight: 800; color: #F2D798; margin-bottom: 14px; }
  .g-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .g-item {
    background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14);
    border-radius: 12px; padding: 14px 16px; font-size: 17px; line-height: 1.5; color: #E2F2EC;
  }
  .g-item strong { color: #fff; display: block; margin-bottom: 3px; font-size: 19px; }
  </style></head><body>
  <div class="wrap">
    <div class="tag">03 · 完整交付清单与保障</div>
    <h2>9 套核心 Excel 工具表一览</h2>
    <p class="sub">另含配套 41 份 Word 方法文档，全套共 50 份可编辑源文件</p>
    <div class="rows">
      ${tools.map(([n, t, d]) => `
        <div class="row">
          <div class="num">${n}</div>
          <div>
            <div class="r-title">${t}</div>
            <div class="r-desc">${d}</div>
          </div>
        </div>
      `).join('')}
    </div>
    <div class="guarantee">
      <div class="g-h">购买与售后保障</div>
      <div class="g-grid">
        <div class="g-item"><strong>全平台可编辑</strong>Excel / WPS 直接打开，黄色格填数自动计算</div>
        <div class="g-item"><strong>买过持续更新</strong>平台规则与税率更新时免费同步，不再另付费</div>
        <div class="g-item"><strong>7 天无理由退款</strong>七天内不满意支持订单内申请退款，放心体验</div>
        <div class="g-item"><strong>支持开具发票</strong>可开电子普票，购买后在小程序内联系客服领取</div>
      </div>
    </div>
  </div>
  </body></html>`
}

/* ============================================================================
 * PRODUCT 2 (id=50): 跨境电商财税全链路工具包（深藏青玄蓝 + 香槟金 + 极简白）
 * ============================================================================ */

function htmlFiscalMain() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  body { width: 1000px; height: 1000px; overflow: hidden; background: #0C1830; }
  /* 1000×1000 主图，核心内容严格居中在 700px 安全区（左右各留 150px），
     同时完美适配 1:1 正方形与 3:4 竖图裁切，零截断 */
  .canvas {
    position: relative; width: 1000px; height: 1000px; padding: 48px 150px 44px;
    background:
      radial-gradient(circle at 75% 16%, rgba(232, 185, 102, 0.24) 0%, transparent 45%),
      radial-gradient(circle at 24% 85%, rgba(44, 102, 204, 0.28) 0%, transparent 48%),
      linear-gradient(155deg, #0A152B 0%, #15294D 54%, #0B172E 100%);
    color: #fff; display: flex; flex-direction: column; justify-content: space-between;
    align-items: center; text-align: center;
  }
  .frame {
    position: absolute; top: 20px; bottom: 20px; left: 132px; right: 132px;
    border: 1.5px solid rgba(232, 185, 102, 0.30);
    border-radius: 24px; pointer-events: none;
  }
  .brand {
    display: inline-flex; align-items: center; gap: 10px;
    padding: 8px 22px; border-radius: 999px;
    background: rgba(232, 185, 102, 0.14); border: 1px solid rgba(232, 185, 102, 0.48);
    color: #F4CE84; font-size: 21px; font-weight: 600; letter-spacing: 2px;
  }
  .hero { width: 100%; margin-top: 14px; }
  .title {
    font-size: 76px; font-weight: 800; line-height: 1.15; letter-spacing: 2px;
    background: linear-gradient(180deg, #FFFFFF 0%, #DCE8FF 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  }
  .sub-pill {
    display: inline-flex; align-items: center; justify-content: center;
    margin-top: 20px; padding: 12px 28px; border-radius: 999px;
    background: linear-gradient(135deg, #F0CB80 0%, #D49E42 100%);
    color: #13223D; font-size: 25px; font-weight: 800; letter-spacing: 0.5px;
    box-shadow: 0 10px 26px rgba(212,158,66,0.28);
  }
  .grid {
    width: 100%; display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px;
    margin-top: 26px; text-align: left;
  }
  .card {
    background: #F8FAFE; border-radius: 20px; padding: 20px 18px 16px;
    color: #13223B; box-shadow: 0 16px 36px rgba(0,0,0,0.32);
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .card-tag {
    display: inline-block; align-self: flex-start; padding: 4px 12px; border-radius: 8px;
    font-size: 16px; font-weight: 700; margin-bottom: 10px;
  }
  .t-blue  { background: #DCE9FF; color: #19489B; }
  .t-gold  { background: #FBF0D9; color: #9A6314; }
  .card-h { font-size: 26px; font-weight: 800; line-height: 1.25; margin-bottom: 6px; }
  .card-p { font-size: 18px; color: #4C5D7A; line-height: 1.45; margin-bottom: 14px; }
  .mini-shot {
    width: 100%; height: 185px; border-radius: 10px; overflow: hidden;
    border: 1px solid #DCE3F0; background: #fff;
  }
  .mini-shot img { width: 100%; height: 100%; object-fit: cover; object-position: top left; }
  .footer {
    width: 100%; margin-top: 22px; padding: 15px 20px; border-radius: 14px;
    background: rgba(255,255,255,0.09); border: 1px solid rgba(232, 185, 102, 0.28);
    font-size: 21px; color: #E2ECFF; font-weight: 500; text-align: center;
  }
  .footer strong { color: #F4CE84; font-weight: 700; }
  </style></head><body>
  <div class="canvas">
    <div class="frame"></div>
    <div class="brand">跨境墨太白 · 财税合规专题</div>
    <div class="hero">
      <div class="title">跨境电商<br>财税全链路工具包</div>
      <div class="sub-pill">124 张 Excel 表 + 15 份真实案例</div>
    </div>
    <div class="grid">
      <div class="card">
        <div>
          <span class="card-tag t-blue">回款与算税</span>
          <div class="card-h">多平台对账核算</div>
          <div class="card-p">结算→到账→提现三段自动核对</div>
        </div>
        <div class="mini-shot"><img src="${SHOTS.f_reconcile}" /></div>
      </div>
      <div class="card">
        <div>
          <span class="card-tag t-gold">退税与合规</span>
          <div class="card-h">各国税率与 9710</div>
          <div class="card-p">13 大业务主题，开店到回款全覆盖</div>
        </div>
        <div class="mini-shot"><img src="${SHOTS.f_taxrate}" /></div>
      </div>
    </div>
    <div class="footer"><strong>139 份源文件</strong> · 带公式带示例 · 1 年免费更新</div>
  </div>
  </body></html>`
}

function htmlFiscalDetail1() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  body { width: 750px; background: #F4F7FC; color: #13223B; }
  .wrap { width: 750px; padding-bottom: 44px; }
  .banner {
    padding: 52px 44px 48px;
    background: linear-gradient(155deg, #0B172F 0%, #18315C 100%);
    color: #fff;
  }
  .tag {
    display: inline-block; padding: 6px 16px; border-radius: 999px;
    background: rgba(240, 203, 128, 0.18); border: 1px solid rgba(240, 203, 128, 0.45);
    color: #F4CE84; font-size: 18px; font-weight: 600; letter-spacing: 1.5px; margin-bottom: 18px;
  }
  .banner h1 { font-size: 46px; font-weight: 800; line-height: 1.22; margin-bottom: 14px; }
  .banner p { font-size: 22px; color: #CBD9F2; line-height: 1.6; }
  .sec { padding: 36px 36px 0; }
  .sec-title {
    display: flex; align-items: center; gap: 12px; font-size: 28px; font-weight: 800;
    color: #102447; margin-bottom: 20px;
  }
  .sec-title::before {
    content: ""; width: 8px; height: 28px; border-radius: 4px;
    background: linear-gradient(180deg, #1E4A96, #D9A243);
  }
  .dual { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .d-card {
    background: #fff; border-radius: 20px; padding: 26px 24px;
    border: 1px solid #DDE5F2; box-shadow: 0 8px 24px rgba(15, 34, 68, 0.06);
  }
  .d-num { font-size: 52px; font-weight: 800; color: #163C7A; line-height: 1; }
  .d-num span { font-size: 22px; font-weight: 600; color: #C28A2A; margin-left: 4px; }
  .d-name { font-size: 24px; font-weight: 700; margin: 12px 0 8px; }
  .d-desc { font-size: 18px; color: #4E5F7B; line-height: 1.55; }
  .cmp {
    display: grid; grid-template-columns: 1fr 1fr; gap: 16px;
  }
  .cmp-box {
    border-radius: 18px; padding: 22px 20px;
  }
  .cmp-bad { background: #FFF4F4; border: 1px solid #F5D2D2; }
  .cmp-good { background: #F0F6FF; border: 1.5px solid #B6CEF8; }
  .cmp-h { font-size: 21px; font-weight: 800; margin-bottom: 12px; }
  .cmp-bad .cmp-h { color: #B43232; }
  .cmp-good .cmp-h { color: #164492; }
  .cmp ul { list-style: none; display: flex; flex-direction: column; gap: 10px; font-size: 17px; line-height: 1.48; color: #364761; }
  </style></head><body>
  <div class="wrap">
    <div class="banner">
      <div class="tag">01 · 为什么需要这套财税工具包</div>
      <h1>139 份开店到回款全链路<br>把账算清、把税报对</h1>
      <p>124 张带公式 Excel 算账表 + 15 份真实案例与合同模板。每表首页自带使用说明、示例数据与勾稽公式，改数即用。</p>
    </div>
    <div class="sec">
      <div class="sec-title">139 份源文件 · 一次配齐</div>
      <div class="dual">
        <div class="d-card">
          <div class="d-num">124<span>张</span></div>
          <div class="d-name">Excel 自动算账表</div>
          <div class="d-desc">横跨 13 大业务主题，黄色格填自己数据、绿色格自动出结果，Excel / WPS / 飞书直接打开。</div>
        </div>
        <div class="d-card">
          <div class="d-num">15<span>份</span></div>
          <div class="d-name">真实案例与模板文档</div>
          <div class="d-desc">含 E 集团案例四件套、F 公司证据包、采购合同与 CI/PI 发票模板、TRO 应急响应清单。</div>
        </div>
      </div>
    </div>
    <div class="sec">
      <div class="sec-title">对比网上零散模板，差在哪里？</div>
      <div class="cmp">
        <div class="cmp-box cmp-bad">
          <div class="cmp-h">✕ 网上东拼西凑的空壳表</div>
          <ul>
            <li>• 只有表头没有公式，算错也不知道</li>
            <li>• 缺使用说明，新手打开根本不会填</li>
            <li>• 只有单张利润表，缺退税与合规链路</li>
            <li>• 税率过时无人维护，踩坑风险极高</li>
          </ul>
        </div>
        <div class="cmp-box cmp-good">
          <div class="cmp-h">✓ 墨太白全链路财税工具包</div>
          <ul>
            <li>• 124 表全部带勾稽公式，自动校验差额</li>
            <li>• 每表首页带填写指南 + 真实示例数据</li>
            <li>• 证据链/退税/9710/回款/美国专区全覆盖</li>
            <li>• 1 年内政策变动免费同步更新校准</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
  </body></html>`
}

function htmlFiscalDetail2() {
  const items = [
    { badge: 'Excel 实拍 · 01', title: '多平台回款对账表', desc: 'Amazon / Shopify / TikTok / Temu 平台结算→支付到账→银行提现三段核对', img: SHOTS.f_reconcile },
    { badge: 'Excel 实拍 · 02', title: '订单税务与回款计算（含美国站案例）', desc: '销售税、佣金、广告费、退款逐笔算清，实际到账差额一眼定位', img: SHOTS.f_calc },
    { badge: 'Excel 实拍 · 03', title: '各市场税率对照表', desc: '美英德法意西荷加各国税率、平台代扣范围、申报义务一表查清', img: SHOTS.f_taxrate },
    { badge: 'Excel 实拍 · 04', title: '9710 出口申报操作表', desc: '监管方式、HS 编码、成交方式、申报单价逐栏规范，写明违规后果', img: SHOTS.f_9710 },
    { badge: '案例文档实拍 · 05', title: '15 份真实案例证据包与合同模板', desc: '从采购合同、发票单证到回款核对的完整证据闭环，可直接套用', img: SHOTS.f_case },
  ]
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  body { width: 750px; background: #F4F7FC; color: #13223B; }
  .wrap { width: 750px; padding: 40px 34px 48px; }
  .head { margin-bottom: 26px; }
  .tag {
    display: inline-block; padding: 6px 14px; border-radius: 999px;
    background: #143263; color: #F4CE84; font-size: 17px; font-weight: 700; margin-bottom: 12px;
  }
  .head h2 { font-size: 38px; font-weight: 800; color: #102447; margin-bottom: 8px; }
  .head p { font-size: 20px; color: #4E5F7B; }
  .list { display: flex; flex-direction: column; gap: 24px; }
  .win {
    background: #fff; border-radius: 20px; overflow: hidden;
    border: 1px solid #DCE4F2; box-shadow: 0 10px 28px rgba(15,34,68,0.08);
  }
  .win-bar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 13px 20px; background: #12284E; color: #fff;
  }
  .dots { display: flex; gap: 7px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; }
  .d1 { background: #F27970; } .d2 { background: #F4C462; } .d3 { background: #5CD08C; }
  .win-badge { font-size: 16px; font-weight: 600; color: #F4CE84; }
  .win-body { padding: 18px 20px 20px; }
  .win-title { font-size: 23px; font-weight: 800; color: #13223B; margin-bottom: 5px; }
  .win-desc { font-size: 17px; color: #4E5F7B; margin-bottom: 14px; }
  .shot-box {
    border: 1px solid #E2E8F4; border-radius: 12px; overflow: hidden; background: #F8FAFE;
  }
  .shot-box img { width: 100%; display: block; }
  </style></head><body>
  <div class="wrap">
    <div class="head">
      <div class="tag">02 · 真实表格与案例节选</div>
      <h2>每一张都带示例与勾稽公式</h2>
      <p>以下均为 139 份交付包内真实内容节选，买完直接套用</p>
    </div>
    <div class="list">
      ${items.map((it) => `
        <div class="win">
          <div class="win-bar">
            <div class="dots"><span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span></div>
            <div class="win-badge">${it.badge}</div>
          </div>
          <div class="win-body">
            <div class="win-title">${it.title}</div>
            <div class="win-desc">${it.desc}</div>
            <div class="shot-box"><img src="${it.img}" /></div>
          </div>
        </div>
      `).join('')}
    </div>
  </div>
  </body></html>`
}

function htmlFiscalDetail3() {
  const themes = [
    ['01', '证据链留存', '合同/单证/回款闭环归档'],
    ['02', '采购与进口', '采购核算/头程分摊/关税'],
    ['03', '各国税务要点', '美英德法加日等税率对照'],
    ['04', '主体与架构', '香港/内地/海外主体选型'],
    ['05', '关联交易定价', '集团间服务与货款合规定价'],
    ['06', '出口退税全流程', '9710/9810 单证齐套与退税'],
    ['07', 'SKU 成本核算', '采购/物流/佣金/退货精细算'],
    ['08', '多平台回款对账', '结算/收款/提现三段核对'],
    ['09', '利润与现金流', '超级模型预测资金安全垫'],
    ['10', '全球申报日历', 'VAT/销售税/所得税节点提醒'],
    ['11', '美国财税专区', '州销售税/经济关联/1099'],
    ['12', '合规与风控', '资金回流/账户审查/TRO 应对'],
    ['13', '真实案例实操', 'E 集团四件套与 F 公司证据包'],
  ]
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${BASE_CSS}
  body { width: 750px; background: #F4F7FC; color: #13223B; }
  .wrap { width: 750px; padding: 40px 34px 48px; }
  .tag {
    display: inline-block; padding: 6px 14px; border-radius: 999px;
    background: #143263; color: #F4CE84; font-size: 17px; font-weight: 700; margin-bottom: 12px;
  }
  h2 { font-size: 38px; font-weight: 800; color: #102447; margin-bottom: 8px; }
  .sub { font-size: 20px; color: #4E5F7B; margin-bottom: 22px; }
  .t-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .t-card {
    background: #fff; border-radius: 14px; padding: 15px 16px;
    border: 1px solid #DDE5F2; display: flex; gap: 12px; align-items: flex-start;
  }
  .t-card:last-child { grid-column: 1 / -1; background: #EEF4FF; border-color: #B8CEF5; }
  .t-n {
    flex: none; width: 34px; height: 34px; border-radius: 9px;
    background: #143263; color: #F4CE84; font-size: 15px; font-weight: 800;
    display: grid; place-items: center;
  }
  .t-name { font-size: 19px; font-weight: 800; color: #13223B; margin-bottom: 2px; }
  .t-desc { font-size: 15px; color: #526480; line-height: 1.4; }
  .guarantee {
    margin-top: 26px; border-radius: 20px; padding: 26px 26px;
    background: linear-gradient(145deg, #0B172F 0%, #18315C 100%); color: #fff;
  }
  .g-h { font-size: 24px; font-weight: 800; color: #F4CE84; margin-bottom: 14px; }
  .g-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .g-item {
    background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16);
    border-radius: 12px; padding: 14px 16px; font-size: 17px; line-height: 1.5; color: #DCE7FA;
  }
  .g-item strong { color: #fff; display: block; margin-bottom: 3px; font-size: 19px; }
  </style></head><body>
  <div class="wrap">
    <div class="tag">03 · 13 大主题全景与交付保障</div>
    <h2>覆盖开店到回款全链路财税</h2>
    <p class="sub">124 张 Excel 工具表 + 15 份案例/合同模板，全套 139 份一次配齐</p>
    <div class="t-grid">
      ${themes.map(([n, t, d]) => `
        <div class="t-card">
          <div class="t-n">${n}</div>
          <div>
            <div class="t-name">${t}</div>
            <div class="t-desc">${d}</div>
          </div>
        </div>
      `).join('')}
    </div>
    <div class="guarantee">
      <div class="g-h">交付与使用说明</div>
      <div class="g-grid">
        <div class="g-item"><strong>付款自动发网盘</strong>下单即得完整下载链接与提取码，随时下载</div>
        <div class="g-item"><strong>1 年内免费更新</strong>各国税率与合规政策变动时免费同步校准</div>
        <div class="g-item"><strong>软件全兼容</strong>Excel / WPS / 飞书表格均可打开，改数即用</div>
        <div class="g-item"><strong>支持开具发票</strong>可开电子普票；个人授权限自家店铺使用</div>
      </div>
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
    { name: 'starter-main.png', width: 1000, height: 1000, html: htmlStarterMain() },
    { name: 'starter-detail-1.png', width: 750, height: null, html: htmlStarterDetail1() },
    { name: 'starter-detail-2.png', width: 750, height: null, html: htmlStarterDetail2() },
    { name: 'starter-detail-3.png', width: 750, height: null, html: htmlStarterDetail3() },
    { name: 'fiscal-main.png', width: 1000, height: 1000, html: htmlFiscalMain() },
    { name: 'fiscal-detail-1.png', width: 750, height: null, html: htmlFiscalDetail1() },
    { name: 'fiscal-detail-2.png', width: 750, height: null, html: htmlFiscalDetail2() },
    { name: 'fiscal-detail-3.png', width: 750, height: null, html: htmlFiscalDetail3() },
  ]

  for (const job of jobs) {
    const page = await browser.newPage({
      viewport: { width: job.width, height: job.height || 1000 },
      deviceScaleFactor: 2,
    })
    await page.setContent(job.html, { waitUntil: 'load' })
    const outPath = path.join(OUT, job.name)
    await page.screenshot({ path: outPath, fullPage: !job.height })
    const size = fs.statSync(outPath).size
    console.log(`rendered ${job.name} (${(size / 1024).toFixed(1)} KB)`)
    await page.close()
  }
  await browser.close()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
