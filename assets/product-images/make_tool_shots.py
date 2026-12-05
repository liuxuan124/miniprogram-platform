#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从真实 9.9 交付包渲染工具表截图（纯 PIL，不依赖 LibreOffice）。

数据源 = 买家实际拿到的 9.9 产品交付包（41 docx + 9 xlsx），
不是财税工具包完整版（那份含 124 工具，与本商品无关）。
标题/副标题自定义，去掉表内"对应 X.X 章节"字样，符合"不提章节"定性。
"""
import os
import openpyxl
from PIL import Image, ImageDraw, ImageFont

D = "/Users/lx/项目文件/liuxuan/跨境墨太白项目/90_历史工作产出/outputs/上线检查/交付包_9.9产品版"
OUT = "/tmp/toolshots"
os.makedirs(OUT, exist_ok=True)

PAPER = (246, 239, 220)
INK = (62, 42, 30)
CINNABAR = (168, 50, 50)
GRID = (214, 199, 170)

def font(size):
    for p in ["/System/Library/Fonts/STSong.ttc", "/System/Library/Fonts/Supplemental/Songti.ttc"]:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc", size)

def fit_text(draw, text, f, maxw):
    if draw.textlength(text, font=f) <= maxw:
        return text
    s = text
    while s and draw.textlength(s + "…", font=f) > maxw:
        s = s[:-1]
    return s + "…"

def find_xlsx(name):
    """表在章节子目录里，按文件名递归定位。"""
    for root, _dirs, files in os.walk(D):
        for f in files:
            if f == name:
                return os.path.join(root, f)
    raise SystemExit(f"xlsx not found: {name}")

def render_sheet(xlsx, sheet, out_path, max_rows=7, max_cols=5,
                 title=None, sub=None, width=1000, pad=28):
    wb = openpyxl.load_workbook(find_xlsx(xlsx), data_only=True, read_only=True)
    ws = wb[sheet]
    rows = []
    for r in ws.iter_rows(values_only=True):
        cells = ["" if c is None else str(c).strip().replace("\n", " ") for c in r]
        if any(cells):
            rows.append(cells)
        if len(rows) >= max_rows + 1:
            break
    wb.close()
    # 跳过表内的标题行/说明行（常含"对应 X.X 章节"），定位真正表头：
    # 第一个非空单元格数 >= 3 的行。
    head_idx = 0
    for i, r in enumerate(rows):
        if sum(1 for c in r if c) >= 3:
            head_idx = i
            break
    rows = [r[:max_cols] for r in rows[head_idx:]]
    ncol = max_cols
    nrow = len(rows)

    head_h = 96 if sub else 66
    row_h = 52
    col_w = (width - pad*2) // ncol
    height = head_h + pad + nrow*row_h + pad
    im = Image.new("RGB", (width, height), PAPER)
    d = ImageDraw.Draw(im)

    f_title = font(34)
    f_sub = font(20)
    f_cell = font(19)
    f_head = font(19)

    y = 18
    d.text((pad, y), title or xlsx.replace(".xlsx", ""), font=f_title, fill=INK)
    y += 44
    if sub:
        d.text((pad, y), sub, font=f_sub, fill=CINNABAR)
        y += 30

    top = head_h + 6
    for c in range(ncol):
        x0 = pad + c*col_w
        d.rectangle([x0, top, x0+col_w, top+row_h], fill=CINNABAR)
        txt = fit_text(d, rows[0][c] if c < len(rows[0]) else "", f_head, col_w-12)
        d.text((x0+6, top+14), txt, font=f_head, fill=PAPER)
    for ri in range(1, nrow):
        y0 = top + ri*row_h
        bg = PAPER if ri % 2 else (240, 232, 213)
        d.rectangle([pad, y0, pad+ncol*col_w, y0+row_h], fill=bg)
        for c in range(ncol):
            x0 = pad + c*col_w
            d.line([x0, y0, x0, y0+row_h], fill=GRID, width=1)
            txt = fit_text(d, rows[ri][c] if c < len(rows[ri]) else "", f_cell, col_w-12)
            d.text((x0+6, y0+14), txt, font=f_cell, fill=INK)
        d.line([pad, y0+row_h, pad+ncol*col_w, y0+row_h], fill=GRID, width=1)
    d.rectangle([pad, top, pad+ncol*col_w, top+nrow*row_h], outline=CINNABAR, width=2)
    im.save(out_path, quality=95)
    print(f"saved {os.path.basename(out_path)} {im.size} rows={nrow} cols={ncol}")

# 4 张工具截图：覆盖 选平台 → 选品 → 推广 → 财税
render_sheet("工具 五大平台起步对照表.xlsx", "五大平台对照", f"{OUT}/1_platform.png",
             title="五大平台起步对照表", sub="门槛·费用·物流·客群，5 大平台横向比",
             max_rows=7, max_cols=6)
render_sheet("工具 选品验证工具包.xlsx", "七维罗盘打分卡", f"{OUT}/2_selection.png",
             title="选品验证工具包", sub="四条进攻方向 + 三条保命底线，逐维打分",
             max_rows=7, max_cols=5)
render_sheet("工具 广告投放工具包.xlsx", "开广告前5步自检", f"{OUT}/3_ads.png",
             title="广告投放工具包", sub="开广告前 5 步自检，过关标准写清楚",
             max_rows=7, max_cols=4)
render_sheet("工具 财税合规工具包.xlsx", "财务仪表盘五指标", f"{OUT}/4_finance.png",
             title="财税合规工具包", sub="现金·库存天数·净利率·TACoS·预算一表盯",
             max_rows=7, max_cols=5)
