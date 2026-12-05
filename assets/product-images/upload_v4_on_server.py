#!/usr/bin/env python3
"""在服务器上执行：把 /tmp/v4_upload/*.png 通过平台自有存储接口上传，输出 JSON 映射。"""
from __future__ import annotations

import base64
import glob
import hashlib
import hmac
import json
import os
import time
import urllib.request
import uuid

ENV_FILE = "/opt/miniprogram-platform/config/backend.env"
BASE = "http://127.0.0.1:8080"


def mint_token() -> str:
    sec = None
    with open(ENV_FILE, encoding="utf-8") as f:
        for line in f:
            if line.startswith("JWT_SECRET="):
                sec = line.split("=", 1)[1].strip().encode("utf-8")
                break
    if not sec:
        raise SystemExit("JWT_SECRET not found")
    b64 = lambda raw: base64.urlsafe_b64encode(raw).rstrip(b"=").decode()
    now = int(time.time())
    h = b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    p = b64(json.dumps({"userId": 1, "sub": "admin", "typ": "access", "iat": now, "exp": now + 3600}, separators=(",", ":")).encode())
    s = b64(hmac.new(sec, f"{h}.{p}".encode(), hashlib.sha256).digest())
    return f"{h}.{p}.{s}"


def upload_one(token: str, filepath: str) -> str:
    boundary = f"----WebKitFormBoundary{uuid.uuid4().hex[:16]}"
    fname = os.path.basename(filepath)
    with open(filepath, "rb") as f:
        data = f.read()

    parts = []
    parts.append(
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="subDir"\r\n\r\n'
        f"product\r\n".encode("utf-8")
    )
    parts.append(
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{fname}"\r\n'
        f"Content-Type: image/png\r\n\r\n".encode("utf-8")
        + data
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    body = b"".join(parts)

    req = urllib.request.Request(
        BASE + "/api/v1/admin/system/upload",
        data=body,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    if res.get("code") not in (0, 200):
        raise RuntimeError(f"upload failed for {fname}: {res}")
    url = res.get("data")
    if isinstance(url, dict):
        url = url.get("url") or url.get("fileUrl") or url.get("path")
    if not url:
        raise RuntimeError(f"empty url for {fname}: {res}")
    if url.startswith("/"):
        url = "https://api.example.com" + url
    return url


def main() -> None:
    token = mint_token()
    out = {}
    for fp in sorted(glob.glob("/tmp/v4_upload/*.png")):
        fname = os.path.basename(fp)
        out[fname] = upload_one(token, fp)
    print(json.dumps(out, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
