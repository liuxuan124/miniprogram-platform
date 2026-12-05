#!/usr/bin/env python3
"""跨境电商入门工具包：创建/更新「草稿」商品（不 on-sale、不 promote 站点）。

产品定性（2026-11-22 用户明确）：与章节、知识库无关——把卖家常用的现成工具抽取出来
做成的独立产品。详情/主图一律不出现"第几章/8章9表"，主图不出现价格角标。

幂等：按精确商品名查找（兼容旧名"作战包"定位到同一商品），存在则跳过（--update-content 更新整条）。
自签 JWT：从服务器 backend.env 读 JWT_SECRET，无需管理员密码。
交付方式：manual（人工履约，小程序内联系在线客服领完整版）。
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
PRODUCT_NAME = "跨境电商实战入门工具包（41份指南+9套Excel）"
OLD_PRODUCT_NAMES = ("跨境电商入门工具包", "跨境电商入门作战包")  # 旧名，仅用于定位 id=51 覆盖更新，避免误建第二个
# V4 正式图（平台自有存储，源脚本见 assets/product-images/render_v4_posters.mjs & render_v4_gallery.mjs）
# 首屏轮播图（严格 1:1 正方形 1000×1000，不裁切）
IMG_COVER = "https://api.example.com/uploads/product/2026-11-23/a9a65de0c33d4cae952a1f2ee766da56.png"  # 主图 1:1（3:4安全区，深松墨绿+鎏金）
IMG_SLIDE_2 = "https://api.example.com/uploads/product/2026-11-24/404fa89326064fbbaca052c1beec767e.png"  # 轮播2：50份构成与双轨价值
IMG_SLIDE_3 = "https://api.example.com/uploads/product/2026-11-23/d9735f36f2724518ae8cc8faf98e5235.png"  # 轮播3：Word+Excel实拍预览
IMG_SLIDE_4 = "https://api.example.com/uploads/product/2026-11-23/a02e1904a97e42419d6f730640a1721f.png"  # 轮播4：9套表清单与售后保障
# 详情页竖版长图（仅放 detail 正文，不放 1:1 图片池）
IMG_DETAIL_1 = "https://api.example.com/uploads/product/2026-11-24/cabe31227e4548bc91568cddc721709f.png"  # 详情1：产品构成与核心价值
IMG_DETAIL_2 = "https://api.example.com/uploads/product/2026-11-23/95a70b5f72d44068acdcabf0ee4dec2f.png"  # 详情2：Word+Excel真实实拍
IMG_DETAIL_3 = "https://api.example.com/uploads/product/2026-11-23/8adab50b797748b4aa36d868e8eb6ca1.png"  # 详情3：9大工具清单与售后保障

def _poster(url):
    return f"<p style='margin:0'><img src='{url}' style='width:100%;display:block'/></p>"

DESCRIPTION = "50 份文件：41 份 Word 方法文档讲透怎么做 + 9 张 Excel 工具表填数就能用。"

GAINS = [
    "50 份文件成一套：41 份 Word 方法文档讲方法 + 9 张 Excel 工具表拿来填数",
    "Word 部分逐节讲透选品、平台、供应链、广告、财税，带真实案例和判断标准",
    "选品验证：七维罗盘打分 + 14 天验证计划，先写止损线再下单",
    "广告投放：开广告前 5 步自检，ACoS 盈亏线算清再投",
    "财税合规：流转税判定、上架前四查、SKU 成本五个易漏项；持续更新，买过不用再付",
]

# 工具清单：真实 9.9 交付包里的 9 个 xlsx（详情与宣传图同源）
TOOLS = [
    ("五大平台起步对照表", "16 个维度横向对比门槛、费用、物流、客群，该在哪个平台开店一表看清。"),
    ("新兴渠道90天作战地图", "测试、放大、沉淀、效率四阶段的任务与达标线，什么时候加码、什么时候撤提前写死。"),
    ("独立站启动评估清单", "品牌叙事、内容产能、私域承接、合规基础四件事自检，不够格先补课再开站。"),
    ("选品验证工具包", "七维罗盘打分卡 + 打分前 10 问证据清单 + 14 天验证计划，先写止损线再下单。"),
    ("供应链交付工具包", "供应商加权评分卡、合同关键条款、头程询价 8 问、ROP 补货计算，断货预警跑在断货前面。"),
    ("广告投放工具包", "开广告前 5 步自检、五种广告接力、每周复盘表，先算清 ACoS 盈亏线再投。"),
    ("运营SOP工具包", "每日每周每月 SOP、三层诊断模型、按阶段选指标，销量掉了能查到具体原因。"),
    ("财税合规工具包", "流转税判定四步、上架前四查、财务仪表盘五指标、SKU 成本五个易漏项。"),
    ("服务商选型对比表", "按瓶颈选工具、工具优先级、服务商筛选清单，报价之外问清赔付和 SLA。"),
]

FAQ = [
    ("这套工具包里具体包含什么？", "共 50 份可编辑源文件：41 份 Word 方法指南讲清怎么判断，9 套 Excel 工具表填数自动计算，边看边做。"),
    ("一共多少份文件？", "50 份：41 份 Word 逐节讲方法（带真实案例和判断标准），9 张 Excel 工具表拿来填数。文档和表格配套。"),
    ("完全没接触过，用得了吗？", "用得了。Word 从基础讲起，每张表第一页也有使用说明：谁用、什么时候用、每格填什么，附示例数据。"),
    ("表格能改吗？", "能。9 张表全是可编辑的 xlsx，用 Excel 或 WPS 打开，黄色格填自己的数，自动计算。"),
    ("买了怎么拿到？", "在小程序内联系在线客服，发送订单截图，领取完整版工具包。"),
    ("能退款吗？", "七天内无理由退款，在订单里申请；七天之后虚拟内容不再支持退款，文件打不开或链接失效随时补发。"),
    ("后面会更新吗？", "会。平台规则和税率变化时同步更新对应文档和表格，买过不用再付。"),
    ("有发票吗？", "可以开电子普票，联系在线客服说明开票信息。"),
]


def build_detail() -> str:
    parts = [
        _poster(IMG_DETAIL_1),
        _poster(IMG_DETAIL_2),
        _poster(IMG_DETAIL_3),
        "<div style='padding:18px 16px;background:#F6F4EE;color:#162B24;font-size:14px;line-height:1.7'>",
        "<div style='font-size:17px;font-weight:800;color:#0E372D;margin-bottom:12px'>常见问题 FAQ</div>",
    ]
    for q, a in FAQ:
        parts.append(
            "<div style='background:#fff;border:1px solid #E6E1D5;border-radius:10px;padding:12px 14px;margin-bottom:10px'>"
            f"<div style='font-weight:700;color:#0F4D3C;margin-bottom:4px'>Q：{q}</div>"
            f"<div style='color:#4E645C'>A：{a}</div></div>"
        )
    parts.append("<p style='color:#8E9B95;font-size:12px;text-align:center;margin:10px 0 0'>以上截图均为真实文件内容节选；规则以官方最新为准。</p></div>")
    return "".join(parts)


FULFILL_CONTENT = (
    "感谢购买！完整版 Excel 工具包领取方式：在小程序内联系在线客服，"
    "发送你的订单截图，人工发送网盘链接与提取码。工具持续更新，买过不用再付。"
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
    """先按新名找；找不到再按旧名找（改名场景定位同一商品，避免误建第二个）。"""
    for keyword in ("入门工具包", "入门作战包"):
        kw = urllib.parse.quote(keyword)
        _, body = req("GET", f"/api/v1/admin/products?current=1&size=50&keyword={kw}")
        rows = (body.get("data") or {}).get("records") or []
        for row in rows:
            if row.get("name") in (PRODUCT_NAME, *OLD_PRODUCT_NAMES):
                return row
    return None


def build_payload() -> dict:
    return {
        "name": PRODUCT_NAME,
        "categoryId": 3,
        "productType": "digital",
        "productTypes": ["digital", "resource_pack"],
        "mainImage": IMG_COVER,
        "images": [IMG_COVER, IMG_SLIDE_2, IMG_SLIDE_3, IMG_SLIDE_4],
        "description": DESCRIPTION,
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
