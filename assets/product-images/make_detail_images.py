#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""详情页素材：Word/Excel 真实截图 + 3 张「介绍+截图」详情长图 + 完整交付清单图。
数据全部来自真实 9.9 交付包（交付包_9.9产品版），展示层不提章节号。"""
import os
import re
import docx
from PIL import Image, ImageDraw, ImageFont

BASE = "/Users/lx/项目文件/liuxuan/跨境墨太白项目/90_历史工作产出/outputs/上线检查/交付包_9.9产品版"
OUT_DIR = "/tmp/detailimgs"
os.makedirs(OUT_DIR, exist_ok=True)

PAPER = (246, 239, 220)
INK = (62, 42, 30)
CINNABAR = (168, 50, 50)
GRID = (214, 199, 170)
MUTED = (120, 106, 88)
WHITE = (252, 248, 238)

def font(size):
    p = "/System/Library/Fonts/STSong.ttc"
    if not os.path.exists(p):
        p = "/System/Library/Fonts/Supplemental/Songti.ttc"
    return ImageFont.truetype(p, size)

def fit(d, text, f, maxw):
    if d.textlength(text, font=f) <= maxw:
        return text
    s = text
    while s and d.textlength(s + "…", font=f) > maxw:
        s = s[:-1]
    return s + "…"

def strip_no(s):
    """去掉 '01-2' '3.1' 这类编号前缀，展示层不提章节。"""
    return re.sub(r"^\d+(\.\d+)*\s*[-—]?\s*", "", s).strip()

# ---------- 1. Word 正文截图（渲染多份） ----------
PUNCT = set("。，、；：！？）》”…")
TOKEN_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9%.$/-]*|.")
def wrap_text(dr, text, f, maxw):
    """自动换行：句读标点悬挂行尾、英文单词整体不拆。"""
    lines, cur = [], ""
    for tok in TOKEN_RE.findall(text):
        if dr.textlength(cur + tok, font=f) <= maxw:
            cur += tok
        elif len(tok) > 1:      # 英文词整词换行
            lines.append(cur)
            cur = tok
        elif tok in PUNCT:      # 标点悬挂行尾
            cur += tok
        else:                   # 单个汉字/字符换行
            lines.append(cur)
            cur = tok
    if cur:
        lines.append(cur)
    return lines

def render_doc(rel, out):
    d = docx.Document(os.path.join(BASE, rel))
    paras = [p.text.strip() for p in d.paragraphs if p.text.strip()]
    title = strip_no(paras[0])
    body = [p for p in paras[1:] if 20 <= len(p) <= 200][:3]
    width, pad, head_h = 1000, 40, 96
    f_body = font(20)
    # 先用临时画布测宽换行，再按行数定高
    im_tmp = Image.new("RGB", (10, 10))
    dr_tmp = ImageDraw.Draw(im_tmp)
    est_lines = []
    total = 0
    for p in body:
        ls = wrap_text(dr_tmp, p, f_body, width - pad * 2)
        est_lines.append(ls)
        total += len(ls)
    row_h = 40
    height = head_h + pad + total * row_h + 44 + pad
    im = Image.new("RGB", (width, height), PAPER)
    dr = ImageDraw.Draw(im)
    dr.text((pad, 16), "Word 方法文档 · 正文预览", font=font(34), fill=INK)
    dr.line([(pad, 60), (pad + 360, 60)], fill=CINNABAR, width=3)
    y = head_h + 6
    dr.text((pad, y), fit(dr, title, font(26), width - pad * 2), font=font(26), fill=CINNABAR)
    y += 44
    for ls in est_lines:
        for ln in ls:
            dr.text((pad, y), ln, font=f_body, fill=INK)
            y += row_h
        dr.line([(pad, y - 10), (width - pad, y - 10)], fill=GRID, width=1)
        y += 14
    im.save(out, quality=95)
    print("doc shot:", os.path.basename(out), im.size)
    return out

render_doc("03 选对产品/03-1 选品心法 先建立判断标准.docx", f"{OUT_DIR}/doc_selection.png")
render_doc("01 看懂行业/01-2 三种核心模式 B2C B2B D2C.docx", f"{OUT_DIR}/doc_modes.png")
render_doc("07 财税与合规/07-1 税务合规 不能碰的红线.docx", f"{OUT_DIR}/doc_tax.png")

# ---------- 2. 详情长图公共绘制 ----------
W = 750
PAD = 36
CW = W - PAD * 2

def new_canvas(title, subtitle, height):
    im = Image.new("RGB", (W, height), PAPER)
    d = ImageDraw.Draw(im)
    d.rectangle([14, 14, W - 14, height - 14], outline=CINNABAR, width=2)
    d.text((W // 2, 64), title, font=font(40), fill=INK, anchor="mm")
    d.line([(W // 2 - 130, 96), (W // 2 + 130, 96)], fill=(196, 162, 74), width=2)
    d.text((W // 2, 128), subtitle, font=font(23), fill=CINNABAR, anchor="mm")
    return im, d

def draw_intro(d, lines, y, f=None):
    f = f or font(22)
    for ln in lines:
        d.text((PAD, y), fit(d, ln, f, CW), font=f, fill=INK)
        y += 36
    return y + 14

def paste_shot(im, d, img_path, caption, y, shot_w=CW):
    shot = Image.open(img_path).convert("RGB")
    h = int(shot.height * shot_w / shot.width)
    shot = shot.resize((shot_w, h), Image.LANCZOS)
    x = (W - shot_w) // 2
    d.rectangle([x - 4, y - 4, x + shot_w + 4, y + h + 4], fill=WHITE, outline=GRID, width=1)
    im.paste(shot, (x, y))
    return y + h + 10, caption

# ---------- 3. 详情图① Word ----------
docs = [
    (f"{OUT_DIR}/doc_modes.png", "三种核心模式 B2C / B2B / D2C —— 钱压在哪、谁兜风险，选对再走"),
    (f"{OUT_DIR}/doc_selection.png", "选品心法 —— 先建立判断标准，再动手花钱"),
    (f"{OUT_DIR}/doc_tax.png", "税务合规红线 —— 哪些事不能碰，出事前先知道"),
]
BIG = 2400  # 先在大画布排版，最后按内容裁剪
im1, d1 = new_canvas("Word 方法文档 · 41 份", "逐节讲方法，带真实案例和判断标准", BIG)
y = 160
y = draw_intro(d1, [
    "不是空壳模板。41 份 Word 按主题排好，",
    "每份讲透一件事：怎么判断、怎么算、坑在哪。",
    "手机电脑都能直接打开看。",
], y)
for path, cap in docs:
    y, cap = paste_shot(im1, d1, path, cap, y)
    d1.text((PAD, y), fit(d1, "· " + cap, font(21), CW), font=font(21), fill=CINNABAR)
    y += 34
    d1.line([(PAD, y), (W - PAD, y)], fill=GRID, width=1)
    y += 22
H1 = y + 56
d1.text((W // 2, H1 - 40), "以上为真实文档内容节选 · 完整内容在工具包里", font=font(19), fill=MUTED, anchor="mm")
out1 = f"{OUT_DIR}/detail_1_word.png"
im1.crop((0, 0, W, H1)).save(out1, quality=95)
print("saved", out1, (W, H1))

# ---------- 4. 详情图② Excel ----------
sheets = [
    ("/tmp/toolshots/2_selection.png", "选品验证工具包 —— 七维打分 + 14 天验证，该不该上算出来"),
    ("/tmp/toolshots/3_ads.png", "广告投放工具包 —— 开广告前 5 步自检，先算盈亏线"),
    ("/tmp/toolshots/4_finance.png", "财税合规工具包 —— 税种判定 + 财务仪表盘，现金撑几个月一眼看到"),
]
im2, d2 = new_canvas("Excel 工具表 · 9 张", "黄色格填数，自动计算，改数即用", BIG)
y = 160
y = draw_intro(d2, [
    "9 张表和 Word 配套：Word 讲怎么判断，",
    "Excel 落到你自己的数上。每张表第一页",
    "是使用说明，谁用、何时用、每格填什么都写清。",
], y)
for path, cap in sheets:
    y, cap = paste_shot(im2, d2, path, cap, y)
    d2.text((PAD, y), fit(d2, "· " + cap, font(21), CW), font=font(21), fill=CINNABAR)
    y += 34
    d2.line([(PAD, y), (W - PAD, y)], fill=GRID, width=1)
    y += 22
H2 = y + 56
d2.text((W // 2, H2 - 40), "以上为真实表格内容节选 · Excel / WPS 直接打开", font=font(19), fill=MUTED, anchor="mm")
out2 = f"{OUT_DIR}/detail_2_excel.png"
im2.crop((0, 0, W, H2)).save(out2, quality=95)
print("saved", out2, (W, H2))

# ---------- 5. 详情图③ 完整交付清单（从真实目录扫描，按目录编号排序） ----------
groups = {}
for root, dirs, files in os.walk(BASE):
    rel = os.path.relpath(root, BASE)
    if rel == ".":
        continue
    order = rel.split(" ")[0]
    theme = re.sub(r"^\d+\s*", "", rel).strip()
    docs_f = sorted(strip_no(f[:-5]) for f in files if f.lower().endswith(".docx"))
    xls_f = sorted(strip_no(f[:-5]) for f in files if f.lower().endswith(".xlsx"))
    # 展示层不提"章"：真实文件名里的"本章导读"显示为"导读"
    docs_f = [("导读" if n == "本章导读" else n) for n in docs_f]
    groups[order] = (theme, docs_f, xls_f)

ordered = [groups[k] for k in sorted(groups.keys())]
row_h, theme_h = 30, 46
BIG3 = 3000
im3, d3 = new_canvas("交付清单 · 50 份文件", "41 份 Word + 9 张 Excel，每一份都在这", BIG3)
y = 160
f_row = font(20)
for theme, docs_f, xls_f in ordered:
    d3.rectangle([PAD, y, PAD + 8, y + 30], fill=CINNABAR)
    d3.text((PAD + 20, y + 2), theme, font=font(26), fill=INK)
    y += theme_h
    for name in docs_f:
        d3.text((PAD + 36, y), fit(d3, name + "（Word）", f_row, CW - 36), font=f_row, fill=INK)
        y += row_h
    for name in xls_f:
        d3.text((PAD + 36, y), fit(d3, name + "（Excel）", f_row, CW - 36), font=f_row, fill=CINNABAR)
        y += row_h
    y += 12
H3 = y + 56
d3.text((W // 2, H3 - 42), "买下即得全部 50 份 · 持续更新不用再付", font=font(22), fill=MUTED, anchor="mm")
out3 = f"{OUT_DIR}/detail_3_list.png"
im3.crop((0, 0, W, H3)).save(out3, quality=95)
print("saved", out3, (W, H3), "y_end=", y)
