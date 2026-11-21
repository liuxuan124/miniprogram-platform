#!/usr/bin/env python3
"""跨境电商入门作战包：创建「草稿」商品（不 on-sale、不 promote 站点）。

幂等：按精确商品名查找，存在则跳过（--update-content 更新正文/交付）。
自签 JWT：从服务器 backend.env 读 JWT_SECRET，无需管理员密码。
交付方式：manual（人工履约，小程序内联系在线客服领完整版），与财税工具包自动发货不同。
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ENV_FILE = "/opt/miniprogram-platform/config/backend.env"
BASE = "http://127.0.0.1:8080"
PRODUCT_NAME = "跨境电商入门作战包"
IMG_COVER = "https://placehold.co/750x750/e8e0d4/5c534a/png?text=%E5%85%A5%E9%97%A8%E4%BD%9C%E6%88%98%E5%8C%85"

GAINS = [
    "8 章走完一遍，9 张表直接填——文档加表格，不是课",
    "按一个人真正入行的顺序编排：看懂行业→选平台→选品→供应链→推广→运营→财税→借力",
    "每章讲清「解决什么问题、给你哪些判断」，附能落地的可编辑 Excel",
    "41 份 Word 正文 + 9 张 Excel，手机电脑都能打开，表格用 Excel/WPS 直接填",
    "内容持续更新，买过的不用再付一次",
]

# 不设微信号：领取走平台在线客服（订单页/客服入口），不用外部微信号。

CHAPTERS = [
    ("第 0 篇 · 先看这一页", """<p>先说清楚这是什么，省得你买完觉得不对。</p>
<p>这不是课，没有视频，没有直播，也不用打卡。是 8 章文档加 9 张表，你可以边做边翻。</p>
<p>8 章是按一个人真正入行的顺序排的，不是按知识体系排的：看懂行业 → 选对平台 → 选对产品 → 搞定供应链 → 把货卖出去 → 把店管起来 → 财税与合规 → 借力与趋势。</p>
<p>前四章解决「要不要做、在哪做、卖什么、货怎么来」，后四章解决「怎么卖、怎么管、怎么不出事、怎么往上走」。</p>
<p>这个页面里的 8 篇，是每章的导读，讲这一章解决什么问题、给你哪些判断。真正的操作细节、模板、表格，在完整的 50 份文件里。</p>
<p>怎么拿到完整文件：读完第 9 篇《怎么领完整版》，按上面写的步骤来。</p>
<p>先记住一句：这套东西不承诺你赚钱。它只做一件事——把你从「听说这行能做」推到「知道下一步该干什么」。</p>"""),
    ("第 1 篇 · 看懂行业：先有一把尺子", """<p><b>这一章解决什么</b><br>在花第一笔钱之前，把这门生意长什么样搞清楚。</p>
<p><b>你大概率正卡在这里</b><br>手上有个产品，或者有个做工厂的朋友说能供货。打开亚马逊后台准备注册，第一步就卡住了——选北美站还是欧洲站、个人卖家还是专业卖家、要不要品牌备案，每一项都得先懂点什么才敢点。退回去搜教程，有人说新手先铺货跑量，有人说必须做精品，有人说平台早是红海赶紧建独立站。每种说法都有道理，可没人告诉你这些话是对什么条件的人说的。你这会儿缺的不是执行力，是一把能拿来衡量这些说法的尺子。</p>
<p><b>这一章给你三样东西</b></p>
<p>一、把一笔生意的货流和资金流彻底拆开，看清钱压在哪个环节、风险由谁兜底。很多人算毛利只算进货价和售价，漏掉头程、仓储、平台佣金、退货、汇损，最后账面上赚钱、银行卡里没钱。</p>
<p>二、横向比 B2C、B2B、D2C 三种主流模式，看清你手上的产品和团队适合哪条跑道。不是哪个模式先进，是哪个模式的钱和风险结构跟你匹配。</p>
<p>三、算清铺货、精品、独立站三种起步打法各要多少本金、多久见效。这三种打法的时间成本和资金门槛差着一个量级，选错不是慢一点，是撑不到见效。</p>
<p>这一章没有配表。认知阶段还没有要填的东西，硬配一张表只是形式。真正的表从第二章开始。</p>"""),
    ("第 2 篇 · 选对平台：在哪里卖，是一道算得清的题", """<p><b>这一章解决什么</b><br>选一个接下来两三年要打交道的规则体系。</p>
<p><b>你大概率正卡在这里</b><br>产品还没上架，身边建议已经吵成两派：做亚马逊的说流量大最正规，做 TikTok 的说单快佣金低，做独立站的说利润全是自己的。于是有人五个平台一起开，三个月过去每个店都半死不活。不是产品不行，是每个平台的规则、物流和广告逻辑都不同，五套同时养，哪套都养不熟。选平台不是选一个挂商品的地方，是选跟哪套规则打交道、赚哪群买家的钱。</p>
<p><b>这一章给你三样东西</b></p>
<p>一、五大平台的门槛、费用、买家画像摆在一起比。保证金多少、佣金几个点、有没有月租、入驻要什么资质，一行一行看清楚，不凭感觉选。</p>
<p>二、独立站现在做还是缓做，用一张自评清单打分。六个维度各打分，加总出来直接告你该不该做，不用听人说「独立站是终局」。</p>
<p>三、新兴渠道怎么用小预算试错。90 天拆到周的分阶段动作，什么时候加码、什么时候撤，提前写死。</p>
<p><b>对应的表</b>：《五大平台起步对照表》《独立站启动评估清单》《新兴渠道 90 天作战地图》——完整版里都是可编辑 Excel。</p>"""),
    ("第 3 篇 · 选对产品：把「我觉得能卖」变成「算出来能卖」", """<p><b>这一章解决什么</b><br>选品。这是整条链路上最贵的一个决定。</p>
<p><b>你大概率正卡在这里</b><br>刷到一条爆款视频就心动下了 500 件；供应商说这个款最近卖得好就跟风备货；看竞品销量眼红直接跟卖。三个月后货压在海外仓，退运费比货值还贵，广告越烧越亏。不是执行力不行，是判断标准还没建立就开始花钱了。选品错了，后面供应链、推广、运营都在给这个错误买单。</p>
<p><b>这一章给你四步</b></p>
<p>一、四条底线加七维罗盘。需求、利润、竞争、差异先过四关，再用七个维度打分。候选再多也分得出高下、看得到短板。</p>
<p>二、攒候选池的多个入口：趋势、差评、竞品、供应链反向。不指望一眼定生死，先用一周攒出 20 个候选。</p>
<p>三、用几十到几百美元跑完验证四道关。Go 还是 No Go 都有数据依据，止损线提前写好——这条最重要，先想好亏多少就停。</p>
<p>四、验证通过后做差异化和打样，算清 MOQ 再下单。打样不是走过场，是把量产的坑提前踩掉。</p>
<p><b>对应的表</b>：《选品验证工具包》——验证流程、数据判断标准、打样跟进，三张子表。</p>"""),
    ("第 4 篇 · 搞定供应链：交付稳，增长才有底座", """<p><b>这一章解决什么</b><br>让货稳定地到买家手里，而且这件事可算、可复盘。</p>
<p><b>你大概率正卡在这里</b><br>广告跑得不错订单涨了，工厂突然说要延期两周；第一批货走海运，到仓才发现旺季排仓多等一个月；爆款断货两周，排名掉出去再也没回来。很多卖家不是死在没流量，是死在断货、质量翻车、库存占满现金。</p>
<p><b>这一章给你四步</b></p>
<p>一、看清从询价到入仓的九个节点，知道每一棒谁在跑、哪里最容易断链。断链的地方通常不在工厂，在工厂和你之间。</p>
<p>二、按阶段选头程：样品看速度、测款看反馈、大货看成本。报价单里的六个概念和附加费要读得懂，忘了算体积重，利润表全是幻觉。</p>
<p>三、按主渠道和周转速度选履约模式，知道什么信号出现就该切换。不是海外仓一定比直发好，是周转速度决定该用哪个。</p>
<p>四、给主力 SKU 算出补货点 ROP，让断货预警跑在断货前面。这个数算一次，后面每个月省一次救火。</p>
<p><b>对应的表</b>：《供应链交付工具包》——供应商评分、交付时效追踪、验收标准。</p>"""),
    ("第 5 篇 · 把货卖出去：推广是放大器，不是发动机", """<p><b>这一章解决什么</b><br>怎么让人看见并购买，而且钱花在回报最高的入口。</p>
<p><b>你大概率正卡在这里</b><br>Listing 刚上架就急着开广告猛烧，钱花出去订单没几个；听人说 TikTok 火就全面铺社媒，每条都扑；广告预算越加越大，销量确实涨了，月底一算利润全是负的。没有验证过的 Listing、定价和履约，广告只是在放大问题。</p>
<p><b>这一章给你四步</b></p>
<p>一、按阶段选渠道：冷启动验证、放量拉新、沉淀复购，三个阶段用完全不同的工具和指标。冷启动就猛投放量渠道，是最常见的烧钱方式。</p>
<p>二、平台内广告把探索和收割分开建结构，先把 ACoS 的盈亏线算清。不知道盈亏线在哪，优化就是瞎调。</p>
<p>三、搜索、社媒、红人、内容联盟各有分工，按产品特性挑主战场，不全发。全发的意思是全都不深。</p>
<p>四、把买来的流量沉淀成能再次触达的资产。复购的成本永远低于拉新，但前提是你留得住人。</p>
<p><b>对应的表</b>：《广告投放工具包》——账户结构、预算分配、投放监控与复盘。</p>"""),
    ("第 6 篇 · 把店管起来：卖起来之后，比拼的是不乱", """<p><b>这一章解决什么</b><br>订单上来之后，怎么不让它变成一团乱麻。</p>
<p><b>你大概率正卡在这里</b><br>订单上来了，同时加 SKU、加广告、加人手，结果差评开始堆、账户收到警告、团队信息对不上。每天早上看销量、中午回邮件、下午改广告，晚上才发现库存预警忘了处理，第二天同样的循环再来一遍。这不是时间管理问题，是运营没有系统。</p>
<p><b>这一章给你四步</b></p>
<p>一、把每天该做的事固定成 1 小时巡检清单，重要入口一张图看全。先看什么后看什么定死，就不用每天现想。</p>
<p>二、销量涨跌按三层模型下钻，查到具体原因再动手。是流量掉了、转化掉了，还是某个 SKU 出问题，三层拆完基本能定位。</p>
<p>三、知道平台红线在哪、健康分怎么读，出问题当天能判断轻重、会写 POA。申诉写不好，小问题会拖成大问题。</p>
<p>四、招第一个人之前先把 SOP 写下来。分工和考核跟着流程走，不靠人盯人。</p>
<p><b>对应的表</b>：《运营 SOP 工具包》——日常清单、客服话术、售后流程。</p>"""),
    ("第 7 篇 · 财税与合规：这是护栏，不是成本", """<p><b>这一章解决什么</b><br>钱和规则的账，别拖到爆发那天才算。</p>
<p><b>你大概率正卡在这里</b><br>个人卡收了两年款，公司做大了账目说不清；VAT 觉得平台代扣了就没管，突然收到补缴通知；广告报表很热，账户里的钱却越来越紧，说不出还能撑几个月。很多问题不是突然坏掉的，是平时看不见、审核或扩量时一次性爆发。</p>
<p><b>这一章给你四步</b></p>
<p>一、分清 VAT、Sales Tax、所得税各自的触发点。平台代收之后你自己还剩什么责任，这一条很多卖家是出事后才知道。</p>
<p>二、上架前过四查清单：主体、收款、商标、认证、隐私。不在出事之后才补。</p>
<p>三、用 13 周现金流表提前标出缺口，SKU 的 P&L 拆到五个容易漏的成本项。利润和现金要分开看，净利为正也可能现金断。</p>
<p>四、把合规动作变成季度检查项，而不是等审核来了才翻账。</p>
<p><b>对应的表</b>：《财税合规工具包》——收结汇、税务申报、合规检查，逐项打勾。</p>"""),
    ("第 8 篇 · 借力与趋势：升级要放在全链路之后", """<p><b>这一章解决什么</b><br>链路跑通之后，怎么持续升级而不被新东西带乱节奏。</p>
<p><b>你大概率正卡在这里</b><br>AI 又出新工具，怕落后就都订了一遍，月费加起来 300 美元，每个都没用深；隔壁进了新市场眼红跟进，人手和预算摊得稀薄；ERP、选品工具、广告自动化买了个遍，表格还是天天出错。链路没跑通就追热点，往往是把混乱自动化。</p>
<p><b>这一章给你四步</b></p>
<p>一、把趋势翻译成你业务里的指标：利润、转化、现金流、合规、人效，哪个该动才是升级起点。翻译不出来的趋势，跟你没关系。</p>
<p>二、工具按瓶颈选：写不出 30 天验收指标的，不买。</p>
<p>三、服务商筛选把赔付、SLA、责任边界问清，不只比报价。便宜的服务商在出问题时最贵。</p>
<p>四、用 30 天实验把变化落地，到期出结论再决定加码还是停手。</p>
<p><b>对应的表</b>：《服务商选型对比表》——建站、ERP、物流、支付、营销，横向比价格和能力。</p>"""),
    ("第 9 篇 · 怎么领完整版", """<p>读完上面 8 篇，你已经知道这套东西的结构了。完整版是 50 份文件：41 份 Word 文档——8 章正文，含案例、模型图、判断标准；9 张 Excel 表——可编辑，填你自己的数据。</p>
<p><b>领取方式</b></p>
<p>1. 在小程序内联系在线客服</p>
<p>2. 发送订单截图</p>
<p>3. 收到网盘链接和提取码，自行下载</p>
<p>为什么不做自动发货：文件总量 329 MB，小程序不方便直接发。人工发一次，顺便还能回答你两个问题。</p>
<p><b>关于文件本身</b><br>格式是 docx 和 xlsx，手机电脑都能打开，表格用 Excel 或 WPS 直接填。内容会持续更新，买过的不用再付一次。更新通知会发在这个小册里，不另外收费。</p>
<p><b>如果你只想问一个问题</b><br>那就问：「我这个情况，该从第几章开始看？」把你的产品、预算、有没有团队说清楚，我给你指一章。</p>"""),
]

FAQ = [
    ("这是视频课吗？", "不是。文档加表格，没有视频。视频要坐着看完，文档可以边做边翻。"),
    ("完全没接触过，看得懂吗？", "看得懂。第一章从「什么是跨境电商」讲起。有电商经验的，前面会偏基础，可以直接从第三章开始。"),
    ("内容是从网上整理的吗？", "不是。是自建知识库，八章逐章写，每章配一张能落地的表，判断标准来自实际操作。"),
    ("文件是什么格式？", "41 份 Word（docx）+ 9 张 Excel（xlsx），可编辑。"),
    ("买了怎么拿到？", "先看 8 篇导读，完整文件按第 9 篇的步骤在小程序内联系在线客服领取。"),
    ("能退款吗？", "七天内无理由退款，在订单里申请；七天之后虚拟内容不再支持退款，文件打不开或链接失效随时补发。"),
    ("后面会涨价吗？", "会。内容持续加，价格后面可能调到 19.9。现在买的，后续更新不用再付。"),
    ("有发票吗？", "可以开电子普票，联系在线客服说明开票信息。"),
]


def build_detail() -> str:
    parts = [
        "<p><strong>跨境电商入门作战包</strong></p>",
        "<p>8 章走完一遍，9 张表直接填。文档加表格，不是课。</p>",
        "<p>定价 ¥9.9（买断制，一次付费长期可读）｜ 标签：跨境电商 / 出海 / 选品 / 亚马逊 / 独立站 / 新手入门</p>",
        "<hr/>",
    ]
    for title, body in CHAPTERS:
        parts.append(f"<h3>{title}</h3>{body}")
    parts.append("<hr/><p><strong>常见问题</strong></p>")
    for q, a in FAQ:
        parts.append(f"<p><b>Q：{q}</b><br>A：{a}</p>")
    parts.append("<p style='color:#999'>（草稿商品，尚未上架；规则以官方最新为准。）</p>")
    return "".join(parts)


FULFILL_CONTENT = (
    "感谢购买！完整版 50 份文件（41 份 Word + 9 张 Excel）领取方式："
    "在小程序内联系在线客服，发送你的订单截图，人工发送网盘链接与提取码。"
    "内容持续更新，买过不用再付。"
)


def read_secret() -> str:
    with open(ENV_FILE, encoding="utf-8") as f:
        for line in f:
            if line.startswith("JWT_SECRET="):
                return line.split("=", 1)[1].strip()
    raise SystemExit("JWT_SECRET not found")


def b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def mint_token() -> str:
    sec = read_secret().encode("utf-8")
    now = int(time.time())
    h = b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    p = b64(json.dumps(
        {"userId": 1, "sub": "admin", "typ": "access", "iat": now, "exp": now + 7200},
        separators=(",", ":"),
    ).encode())
    s = b64(hmac.new(sec, f"{h}.{p}".encode(), hashlib.sha256).digest())
    return f"{h}.{p}.{s}"


TOKEN = mint_token()


def req(method: str, path: str, body=None):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    headers = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}
    r = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, {"raw": raw[:500]}


def ok(body: dict) -> bool:
    return body.get("code") in (0, 200)


def find_exact() -> dict | None:
    kw = urllib.parse.quote("入门作战包")
    _, body = req("GET", f"/api/v1/admin/products?current=1&size=50&keyword={kw}")
    rows = (body.get("data") or {}).get("records") or []
    for row in rows:
        if row.get("name") == PRODUCT_NAME:
            return row
    return None


def build_payload() -> dict:
    return {
        "name": PRODUCT_NAME,
        "categoryId": 3,
        "productType": "digital",
        "productTypes": ["digital", "resource_pack"],
        "mainImage": IMG_COVER,
        "images": [IMG_COVER],
        "description": "8 章走完一遍，9 张表直接填。文档加表格，不是课。",
        "detail": build_detail(),
        "gains": GAINS,
        "price": 9.9,
        "stock": 9999,
        "autoFulfill": 0,
        "deliveryMode": "manual",
        "refundPolicy": "seven_days",
        "fulfillContent": FULFILL_CONTENT,
    }


def main() -> None:
    hit = find_exact()
    if "--update-content" in sys.argv and hit:
        pid = int(hit["id"])
        code, body = req("PUT", f"/api/v1/admin/products/{pid}", build_payload())
        print(f"UPDATE id={pid} code={code} resp={body.get('code')} msg={body.get('message')}")
        if not ok(body):
            sys.exit(1)
        return
    if hit:
        print(f"SKIP 已存在 id={hit['id']} status={hit.get('status')} name={hit.get('name')}")
        return
    code, body = req("POST", "/api/v1/admin/products", build_payload())
    data = body.get("data") or {}
    print(f"CREATE code={code} resp={body.get('code')} id={data.get('id')} msg={body.get('message')}")
    if not ok(body):
        sys.exit(1)
    hit = find_exact()
    print(f"VERIFY id={hit.get('id') if hit else '?'} status={hit.get('status') if hit else '?'} "
          f"price={hit.get('price') if hit else '?'} delivery={hit.get('deliveryMode') if hit else '?'}")


if __name__ == "__main__":
    main()
