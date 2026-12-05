#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从财税工具包完整版（124 xlsx + 15 docx）渲染真实工具截图。
改进：列宽按内容比例分配，表头完整不截断；智能选数据 sheet（跳过说明页）。"""
import os
import re
import openpyxl
import docx
from PIL import Image, ImageDraw, ImageFont

D = "/Users/lx/项目文件/liuxuan/跨境墨太白项目/04_数据与表格/财税工具包完整版-20261119"
OUT = "/tmp/fiscalshots"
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

PUNCT = set("。，、；：！？）》”…")
TOKEN_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9%.$/-]*|.")
def wrap_text(dr, text, f, maxw):
    """自动换行：句读标点悬挂行尾、英文单词整体不拆。"""
    lines, cur = [], ""
    for tok in TOKEN_RE.findall(text):
        if dr.textlength(cur + tok, font=f) <= maxw:
            cur += tok
        elif len(tok) > 1:
            lines.append(cur); cur = tok
        elif tok in PUNCT:
            cur += tok
        else:
            lines.append(cur); cur = tok
    if cur:
        lines.append(cur)
    return lines

def cell_lines(draw, text, f, maxw, max_lines=2):
    """单元格内容换行成至多 max_lines 行；超出丢弃并以 … 收尾。"""
    text = text.strip()
    if not text:
        return [""]
    lines = wrap_text(draw, text, f, maxw)
    if len(lines) <= max_lines:
        return lines
    kept = lines[:max_lines]
    last = kept[-1]
    while last and draw.textlength(last + "…", font=f) > maxw:
        last = last[:-1]
    kept[-1] = last + "…"
    return kept

def load_table(xlsx, max_rows=7, max_cols=6, sheet=None):
    """选数据 sheet：指定名优先；否则智能选（非说明页、行数最多）。返回 (sheet名, rows)。"""
    wb = openpyxl.load_workbook(os.path.join(D, xlsx), data_only=True, read_only=True)
    if sheet and sheet in wb.sheetnames:
        names = [sheet]
    else:
        names = wb.sheetnames
    best, best_score, cand = None, -1, []
    for name in names:
        ws = wb[name]
        rows = []
        for r in ws.iter_rows(values_only=True):
            cells = ["" if c is None else str(c).strip().replace("\n", " ") for c in r]
            if any(cells):
                rows.append(cells)
            if len(rows) >= max_rows + 2:
                break
        if not rows:
            continue
        data_rows = sum(1 for r in rows if sum(1 for c in r if c) >= 3)
        score = data_rows * 10 + min(len(rows), 10)
        if score > best_score:
            best, best_score, cand = name, score, rows
    wb.close()
    rows = cand
    # 定位表头：第一个非空单元格 >= 3 的行
    head_idx = 0
    for i, r in enumerate(rows):
        if sum(1 for c in r if c) >= 3:
            head_idx = i
            break
    return best, [r[:max_cols] for r in rows[head_idx:]]

def cell_lines(draw, text, f, maxw, max_lines=2):
    """单元格内容换行成至多 max_lines 行；超出丢弃并以 … 收尾。"""
    text = text.strip()
    if not text:
        return [""]
    lines = wrap_text(draw, text, f, maxw)
    if len(lines) <= max_lines:
        return lines
    kept = lines[:max_lines]
    last = kept[-1]
    while last and draw.textlength(last + "…", font=f) > maxw:
        last = last[:-1]
    kept[-1] = last + "…"
    return kept

def render_sheet(xlsx, out_path, title=None, sub=None, max_rows=7, max_cols=6,
                 width=1000, pad=28, sheet=None):
    sheet, rows = load_table(xlsx, max_rows, max_cols, sheet=sheet)
    ncol = max(len(r) for r in rows)
    rows = [(r + [""] * ncol)[:ncol] for r in rows]
    nrow = len(rows)

    f_title, f_sub = font(34), font(20)
    f_cell = f_head = font(19)
    d0 = ImageDraw.Draw(Image.new("RGB", (10, 10)))

    # 列宽按内容比例分配：权重 = max(表头宽, 数据最长宽)，封顶防止单列独大，最小宽度保表头
    weights = []
    for c in range(ncol):
        longest = ""
        for r in rows:
            cell = r[c]
            if len(cell) > len(longest):
                longest = cell
        w = max(d0.textlength(longest, font=f_cell),
                d0.textlength(rows[0][c], font=f_head))
        weights.append(max(min(w, 200), 80))
    total = width - pad * 2
    scale = total / sum(weights)
    col_ws = [int(w * scale) for w in weights]
    col_ws[-1] += total - sum(col_ws)  # 余数补末列

    head_h = 96 if sub else 66
    row_h = 52
    # 行高动态：每行按其单元格最大换行数决定
    line_h = 24
    row_lines = []
    for r in rows:
        mx = 1
        for c in range(ncol):
            mx = max(mx, len(cell_lines(d0, r[c], f_cell, col_ws[c] - 12)))
        row_lines.append(mx)
    height = head_h + pad + sum(max(row_h, ln * line_h + 12) for ln in row_lines) + pad
    im = Image.new("RGB", (width, height), PAPER)
    d = ImageDraw.Draw(im)
    y = 18
    d.text((pad, y), title or xlsx.replace(".xlsx", ""), font=f_title, fill=INK)
    y += 44
    if sub:
        d.text((pad, y), sub, font=f_sub, fill=CINNABAR)

    top = head_h + 6
    # 表头（可换行）
    hdr_lines = [cell_lines(d, rows[0][c], f_head, col_ws[c] - 12, 2) for c in range(ncol)]
    hdr_h = max(row_h, max(len(ls) for ls in hdr_lines) * line_h + 12)
    x = pad
    for c in range(ncol):
        x0, x1 = x, x + col_ws[c]
        d.rectangle([x0, top, x1, top + hdr_h], fill=CINNABAR)
        ty = top + (hdr_h - len(hdr_lines[c]) * line_h) // 2
        for ln in hdr_lines[c]:
            d.text((x0 + 6, ty), ln, font=f_head, fill=PAPER)
            ty += line_h
        x = x1
    # 数据行（可换行，行高动态）
    y0 = top + hdr_h
    for ri in range(1, nrow):
        rh = max(row_h, row_lines[ri] * line_h + 12)
        bg = PAPER if ri % 2 else (240, 232, 213)
        d.rectangle([pad, y0, pad + total, y0 + rh], fill=bg)
        x = pad
        for c in range(ncol):
            x0, x1 = x, x + col_ws[c]
            d.line([x0, y0, x0, y0 + rh], fill=GRID, width=1)
            ls = cell_lines(d, rows[ri][c], f_cell, col_ws[c] - 12, 2)
            ty = y0 + (rh - len(ls) * line_h) // 2
            for ln in ls:
                d.text((x0 + 6, ty), ln, font=f_cell, fill=INK)
                ty += line_h
            x = x1
        d.line([pad, y0 + rh, pad + total, y0 + rh], fill=GRID, width=1)
        y0 += rh
    d.rectangle([pad, top, pad + total, y0, ], outline=CINNABAR, width=2)
    im.save(out_path, quality=95)
    print(f"saved {os.path.basename(out_path)} {im.size} sheet={sheet} rows={nrow} cols={ncol}")

# ---- 6 张 Excel 工具截图（主图 4 + 详情补充 2） ----
render_sheet("回款对账表.xlsx", f"{OUT}/f1_reconcile.png",
             title="多平台回款对账表", sub="平台结算 → 支付到账 → 银行提现，三段一键核对")
render_sheet("美国站税务与回款计算案例_2026年7月.xlsx", f"{OUT}/f2_profit.png",
             title="订单税务与回款计算", sub="销售税·佣金·广告费逐笔算清，到账多少一眼看到",
             sheet="① 多笔订单税务计算", max_cols=8)
render_sheet("利润与现金流超级模型.xlsx", f"{OUT}/f3_cashflow.png",
             title="利润与现金流模型", sub="店铺利润仪表盘 + 现金流预测，提前看到资金缺口",
             sheet="3-店铺利润仪表盘")
render_sheet("各市场税率对照表.xlsx", f"{OUT}/f4_taxrate.png",
             title="各市场税率对照表", sub="各国税率·平台代扣·申报义务，一表查清")
render_sheet("9710操作表.xlsx", f"{OUT}/f5_9710.png",
             title="9710 出口申报操作表", sub="美区卖家出口申报，逐栏照着填")
render_sheet("退税流程表.xlsx", f"{OUT}/f6_refund.png",
             title="出口退税流程表", sub="从单证齐套到退税款到账，全流程节点")

# ---- 1 张案例 Word 截图（证明 15 份文档也在包里） ----
PUNCT = set("。，、；：！？）》”…")
TOKEN_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9%.$/-]*|.")
def wrap_text(dr, text, f, maxw):
    lines, cur = [], ""
    for tok in TOKEN_RE.findall(text):
        if dr.textlength(cur + tok, font=f) <= maxw:
            cur += tok
        elif len(tok) > 1:
            lines.append(cur); cur = tok
        elif tok in PUNCT:
            cur += tok
        else:
            lines.append(cur); cur = tok
    if cur:
        lines.append(cur)
    return lines

doc = docx.Document(os.path.join(D, "配套案例_一笔运营服务的完整证据链.docx"))
paras = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
title = re.sub(r"^\d+(\.\d+)*\s*[-—]?\s*", "", paras[0])
body = [p for p in paras[1:] if 20 <= len(p) <= 200][:3]
width, pad_, head_h = 1000, 40, 96
f_body = font(20)
im_t = Image.new("RGB", (10, 10)); dr_t = ImageDraw.Draw(im_t)
est, total = [], 0
for p in body:
    ls = wrap_text(dr_t, p, f_body, width - pad_ * 2)
    est.append(ls); total += len(ls)
row_h = 40
height = head_h + pad_ + total * row_h + 44 + pad_
im = Image.new("RGB", (width, height), PAPER)
dr = ImageDraw.Draw(im)
dr.text((pad_, 16), "配套案例文档 · 正文预览", font=font(34), fill=INK)
dr.line([(pad_, 60), (pad_ + 360, 60)], fill=CINNABAR, width=3)
y = head_h + 6
dr.text((pad_, y), fit_text(dr, title, font(26), width - pad_ * 2), font=font(26), fill=CINNABAR)
y += 44
for ls in est:
    for ln in ls:
        dr.text((pad_, y), ln, font=f_body, fill=INK)
        y += row_h
    dr.line([(pad_, y - 10), (width - pad_, y - 10)], fill=GRID, width=1)
    y += 14
im.save(f"{OUT}/f7_case_doc.png", quality=95)
print("saved f7_case_doc.png", im.size)
