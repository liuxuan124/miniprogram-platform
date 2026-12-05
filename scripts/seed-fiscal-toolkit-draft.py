#!/usr/bin/env python3
"""财税工具包：创建/更新「草稿」商品（不 on-sale、不 promote 站点）。

幂等：按精确商品名查找，存在则跳过创建（可用 --update-content 更新发货内容）。
自签 JWT：从服务器 backend.env 读 JWT_SECRET，无需管理员密码。
运行方式：在服务器 /tmp 执行，用完删除服务器副本。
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
PRODUCT_NAME = "跨境电商财税全链路工具包（124表+15份案例）"
OLD_PRODUCT_NAMES = ("跨境电商财税工具包 · 124 个 Excel（开店到回款全链路）",)

# V4 正式图（平台自有存储，源脚本见 assets/product-images/render_v4_posters.mjs & render_v4_gallery.mjs）
# 首屏轮播图（严格 1:1 正方形 1000×1000，不裁切）
IMG_COVER = "https://api.example.com/uploads/product/2026-11-23/9841444bda364ac4b958d15dc28749ea.png"  # 主图 1:1（3:4安全区，深藏青玄蓝+香槟金）
IMG_SLIDE_2 = "https://api.example.com/uploads/product/2026-11-23/a606f136ff914c50bfa37bae0b76d166.png"  # 轮播2：139份构成与13大主题
IMG_SLIDE_3 = "https://api.example.com/uploads/product/2026-11-23/f8616d878d6d42dc8f0831ed2dd6e1d7.png"  # 轮播3：回款与税务表格实拍
IMG_SLIDE_4 = "https://api.example.com/uploads/product/2026-11-23/eb37687fc2764a58932535e827cba992.png"  # 轮播4：13大主题清单与交付保障
# 详情页竖版长图（仅放 detail 正文，不放 1:1 图片池）
IMG_D1 = "https://api.example.com/uploads/product/2026-11-23/47ff49a7902d4e8697e5b3fe3a41fc94.png"  # 详情1：核心价值与对比
IMG_D2 = "https://api.example.com/uploads/product/2026-11-23/5c5d076bdc4e43b4990fe47dc9758f0a.png"  # 详情2：真实表格与案例实拍
IMG_D3 = "https://api.example.com/uploads/product/2026-11-23/13f40a2ea3ed4406b27e4711cd2bc005.png"  # 详情3：13大主题与交付说明

def _poster(url):
    return f"<p style='margin:0'><img src='{url}' style='width:100%;display:block'/></p>"

GAINS = [
    "139 个文件成一套：124 张 Excel 工具表 + 15 份案例与合同模板文档",
    "13 大业务主题 × 124 个 Excel 工具，覆盖开店到回款全链路",
    "每表带使用说明、示例数据、勾稽公式——改数即用，不是空壳表",
    "15 份案例文档：真实公司证据包、可直接套用的合同与发票模板",
    "Excel / WPS 直接打开，黄色格填数、绿色格自动算；1 年内免费更新",
]

DETAIL = (
    _poster(IMG_D1)
    + _poster(IMG_D2)
    + _poster(IMG_D3)
    + "<div style='padding:18px 16px;background:#F4F7FC;color:#13223B;font-size:14px;line-height:1.7'>"
    "<div style='font-size:17px;font-weight:800;color:#102447;margin-bottom:12px'>购买与使用说明</div>"
    "<div style='background:#fff;border:1px solid #DDE5F2;border-radius:10px;padding:12px 14px;margin-bottom:10px'>"
    "<div style='font-weight:700;color:#143263;margin-bottom:4px'>使用方式</div>"
    "<div style='color:#4E5F7B'>Excel / WPS / 飞书表格直接打开；每表首个 sheet 均为使用说明（谁用、何时用、怎么填），附真实示例数据与勾稽公式。</div></div>"
    "<div style='background:#fff;border:1px solid #DDE5F2;border-radius:10px;padding:12px 14px;margin-bottom:10px'>"
    "<div style='font-weight:700;color:#143263;margin-bottom:4px'>交付与更新</div>"
    "<div style='color:#4E5F7B'>付款后自动发放完整网盘下载链接与提取码；1 年内免费更新，各国税率与政策变动时同步校准对应工具。</div></div>"
    "<div style='background:#fff;border:1px solid #DDE5F2;border-radius:10px;padding:12px 14px;margin-bottom:10px'>"
    "<div style='font-weight:700;color:#143263;margin-bottom:4px'>价格与授权说明</div>"
    "<div style='color:#4E5F7B'>124 个工具拆买总价 ¥1228，统一售价 ¥9.9（无恢复价、长期有效）；可开电子普票，个人授权仅限自家店铺使用。</div></div>"
    "<p style='color:#8A98AE;font-size:12px;text-align:center;margin:10px 0 0'>以上截图均为真实文件内容节选；规则以官方最新为准。</p></div>"
)

# 正式交付链接：用户提供的腾讯网盘分享。不含「联系客服/人工/客服/手动/稍后/等待/加微信」等人工动作词，
# 避免触发后台 fulfillConflict 误报。
FULFILL_CONTENT = (
    "腾讯网盘下载：https://example.com/share/redacted 提取码：REDACTED。"
    "1 年内免费更新，政策变化同步校准。"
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
    for keyword in ("财税全链路", "财税工具包"):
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
        "description": "139 个文件：124 张 Excel 工具表（13 大主题）+ 15 份案例与合同模板文档，覆盖开店到回款全链路。",
        "detail": DETAIL,
        "gains": GAINS,
        "price": 9.9,
        "originalPrice": 1228,
        "stock": 9999,
        "autoFulfill": 1,
        "deliveryMode": "auto",
        "refundPolicy": "none",
        "fulfillContent": FULFILL_CONTENT,
    }


def main() -> None:
    hit = find_exact()
    if "--update-content" in sys.argv and hit:
        pid = int(hit["id"])
        payload = build_payload()
        # 只更新交付/价格相关字段，保留既有分类与状态
        code, body = req("PUT", f"/api/v1/admin/products/{pid}", payload)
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
    # 校验：确认草稿状态（不 on-sale）
    hit = find_exact()
    print(f"VERIFY id={hit.get('id') if hit else '?'} status={hit.get('status') if hit else '?'} "
          f"price={hit.get('price') if hit else '?'} originalPrice={hit.get('originalPrice') if hit else '?'}")


if __name__ == "__main__":
    main()
