#!/usr/bin/env python3
"""五向比对 ComponentType 枚举 / admin 注册白名单 / miniapp render.js / dsl-renderer.wxml / backend 发布预检白名单。"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load_enum_map() -> dict[str, str]:
    enum_src = (ROOT / "admin/src/types/page.ts").read_text(encoding="utf-8")
    block = re.search(r"export\s+enum\s+ComponentType\s*\{([\s\S]*?)\n\}", enum_src)
    if not block:
        raise SystemExit("FAIL: 未找到 ComponentType 枚举")
    return dict(re.findall(r"^\s*([A-Za-z0-9_]+)\s*=\s*'([^']+)'", block.group(1), flags=re.M))


def admin_supported_types(enum_map: dict[str, str]) -> set[str]:
    registry = (ROOT / "admin/src/components/page-builder/componentRegistry.ts").read_text(encoding="utf-8")
    block = re.search(
        r"MINIAPP_RENDER_SUPPORTED_TYPES\s*=\s*new\s+Set<ComponentType>\(\[([\s\S]*?)\]\)",
        registry,
    )
    if not block:
        raise SystemExit("FAIL: 未找到 MINIAPP_RENDER_SUPPORTED_TYPES")
    keys = re.findall(r"ComponentType\.([A-Za-z0-9_]+)", block.group(1))
    out: set[str] = set()
    for k in keys:
        if k not in enum_map:
            raise SystemExit(f"FAIL: admin Set 引用未知 ComponentType.{k}")
        out.add(enum_map[k])
    return out


def miniapp_render_types() -> set[str]:
    src = (ROOT / "miniapp/utils/render.js").read_text(encoding="utf-8")
    block = re.search(r"const COMPONENT_TYPES\s*=\s*\{([\s\S]*?)\}", src)
    if not block:
        raise SystemExit("FAIL: 未找到 miniapp COMPONENT_TYPES")
    return set(re.findall(r":\s*'([^']+)'", block.group(1)))


def miniapp_wxml_types() -> set[str]:
    src = (ROOT / "miniapp/components/dsl-renderer/dsl-renderer.wxml").read_text(encoding="utf-8")
    found = set(re.findall(r"comp\.type\s*===\s*'([a-z0-9_]+)'", src))
    if not found:
        raise SystemExit("FAIL: 未在 dsl-renderer.wxml 提取到任何 comp.type 分支")
    return found


def backend_types() -> set[str]:
    src = (
        ROOT / "backend/src/main/java/com/miniprogram/service/impl/MiniappReleaseServiceImpl.java"
    ).read_text(encoding="utf-8")
    block = re.search(
        r"SUPPORTED_COMPONENT_TYPES\s*=\s*Set\.of\(([\s\S]*?)\);",
        src,
    )
    if not block:
        raise SystemExit("FAIL: 未找到 backend SUPPORTED_COMPONENT_TYPES")
    return set(re.findall(r'"([^"]+)"', block.group(1)))


def diff(a: str, b: str, sa: set[str], sb: set[str]) -> bool:
    only_a = sorted(sa - sb)
    only_b = sorted(sb - sa)
    if not only_a and not only_b:
        return False
    print(f"MISMATCH {a} vs {b}", file=sys.stderr)
    if only_a:
        print(f"  only in {a} ({len(only_a)}): {', '.join(only_a)}", file=sys.stderr)
    if only_b:
        print(f"  only in {b} ({len(only_b)}): {', '.join(only_b)}", file=sys.stderr)
    return True


def main() -> int:
    enum_map = load_enum_map()
    enum_values = set(enum_map.values())
    admin = admin_supported_types(enum_map)
    mini_render = miniapp_render_types()
    mini_wxml = miniapp_wxml_types()
    backend = backend_types()

    sources = [
        ("page.ts(ComponentType)", enum_values),
        ("admin(MINIAPP_RENDER_SUPPORTED_TYPES)", admin),
        ("miniapp(render.js)", mini_render),
        ("miniapp(dsl-renderer.wxml)", mini_wxml),
        ("backend(SUPPORTED_COMPONENT_TYPES)", backend),
    ]
    for label, s in sources:
        print(f"{label}: {len(s)} types")

    fail = False
    base_label, base_set = sources[0]
    for other_label, other_set in sources[1:]:
        fail |= diff(base_label, other_label, base_set, other_set)

    if fail:
        print("Component whitelist 五向比对失败", file=sys.stderr)
        return 1
    print(f"OK: component whitelist 五向完全一致 ({len(base_set)} types)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
