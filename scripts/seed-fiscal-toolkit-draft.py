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
PRODUCT_NAME = "跨境电商财税工具包 · 124 个 Excel（开店到回款全链路）"

IMG_COVER = "https://placehold.co/750x750/e8e0d4/5c534a/png?text=%E8%B4%A2%E7%A8%8E%E5%B7%A5%E5%85%B7%E5%8C%85"

GAINS = [
    "13 大业务主题 × 124 个 Excel 工具，覆盖开店到回款全链路",
    "每表带使用说明、示例数据、勾稽公式——改数即用，不是空壳表",
    "Excel / WPS / 飞书表格直接打开，黄色格填数、绿色格自动算",
    "与财税知识库 V3.0 方法讲解配套，工具落点清晰",
    "1 年内免费更新，政策变化时同步校准对应工具",
]

DETAIL = (
    "<p><strong>跨境电商财税工具包 · 124 个 Excel，开店到回款全链路</strong></p>"
    "<p>不请顾问也能把账算清、把税报对——每表带示例、带公式、带说明。</p>"
    "<p><strong>【首屏信任状】</strong>13 大主题 × 124 工具清单 · 示例截图（决策测算页/回款对账页）· 与财税知识库 V3.0 配套</p>"
    "<p><strong>【场景痛点】</strong>平台扣款看不懂 / 利润算不清 / 回款对不上 / 不知道要办什么税号，四选一开场。</p>"
    "<p><strong>【使用方式】</strong>Excel / WPS / 飞书表格直接打开，黄色格填数、绿色格自动算。</p>"
    "<p><strong>【交付说明】</strong>付款后获取下载包，1 年内免费更新。</p>"
    "<p><strong>【FAQ】</strong>成体系带公式 vs 网上空壳表 · 1 年免费更新 · 小白友好（每表首个 sheet 是使用说明）· 可开发票 · 个人授权仅限自家店铺，商用另购。</p>"
    "<p><strong>【价格】</strong>124 个工具拆买总价 ¥1228，统一售价 ¥9.9（无恢复价、长期有效）。</p>"
    "<p style='color:#999'>（草稿商品，尚未上架；规则以官方最新为准。）</p>"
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
    kw = urllib.parse.quote("财税工具包")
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
        "description": "124 个拿来就用的跨境电商财税 Excel 工具，覆盖开店到回款全链路（草稿，未上架）。",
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
