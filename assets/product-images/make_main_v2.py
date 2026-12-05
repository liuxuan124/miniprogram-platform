#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""商品主图 V2：展示 4 个真实工具 + 作用说明。无章节、无价格角标。"""
import os
from PIL import Image, ImageDraw, ImageFont

W = H = 1000
PAPER = (246, 239, 220)
INK = (62, 42, 30)
CINNABAR = (168, 50, 50)
GRID = (214, 199, 170)
MUTED = (120, 106, 88)
WHITE = (252, 248, 238)

def font(size, bold=False):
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

im = Image.new("RGB", (W, H), PAPER)
d = ImageDraw.Draw(im)

# 装饰点
for (x, y, r) in [(70,110,3),(930,130,2),(90,930,2),(915,900,3),(500,44,2)]:
    d.ellipse([x-r,y-r,x+r,y+r], fill=(201,187,160))

# 双线朱砂框
d.rectangle([22,22,W-22,H-22], outline=CINNABAR, width=3)
d.rectangle([32,32,W-32,H-32], outline=CINNABAR, width=1)
for (x,y) in [(16,16),(W-36,16),(16,H-36),(W-36,H-36)]:
    d.rectangle([x,y,x+20,y+20], fill=CINNABAR)

# 顶部标题
f_top = font(22)
f_title = font(58, True)
f_sub = font(25)
d.text((W//2, 66), "跨境墨太白 · 拿来即用的工具包", font=f_top, fill=MUTED, anchor="mm")
d.line([(W//2-150, 88),(W//2+150,88)], fill=(196,162,74), width=2)
d.text((W//2, 128), "跨境电商工具包", font=f_title, fill=INK, anchor="mm")
d.text((W//2, 180), "41 份 Word 方法文档 + 9 张 Excel 工具表", font=f_sub, fill=CINNABAR, anchor="mm")

# 4 张内容预览卡（2×2）：1 张真实 Word 文档 + 3 个真实 Excel 工具
shots = [
    ("/tmp/toolshots/doc_preview.png", "Word 方法文档（41 份）", "逐节讲方法，带真实案例和判断标准|先看懂怎么做，再动手做"),
    ("/tmp/toolshots/2_selection.png", "Excel · 选品验证工具包", "七维罗盘打分 + 14 天验证|样品该不该上，算出来不是猜出来"),
    ("/tmp/toolshots/3_ads.png", "Excel · 广告投放工具包", "开广告前 5 步自检 + 每周复盘|预算该不该加，先看盈亏线"),
    ("/tmp/toolshots/4_finance.png", "Excel · 财税合规工具包", "流转税判定 + 财务仪表盘|现金还能撑几个月，一眼看到"),
]

card_w = 452
card_h = 322
gap_x = 24
gap_y = 20
start_x = (W - (card_w*2 + gap_x)) // 2
start_y = 224
f_name = font(30, True)
f_desc = font(20)

for idx, (img_path, name, desc) in enumerate(shots):
    cx = start_x + (idx % 2) * (card_w + gap_x)
    cy = start_y + (idx // 2) * (card_h + gap_y)
    # 卡片底
    d.rectangle([cx, cy, cx+card_w, cy+card_h], fill=WHITE, outline=GRID, width=1)
    # 工具名条
    d.rectangle([cx, cy, cx+card_w, cy+46], fill=CINNABAR)
    d.text((cx+18, cy+11), name, font=f_name, fill=WHITE)
    # 表格缩略图（裁掉标题区，只留表格部分并缩放）
    shot = Image.open(img_path).convert("RGB")
    # 表格区域：从 y=110 开始（跳过标题+副标题）
    crop = shot.crop((28, 108, shot.width-28, shot.height-16))
    # 按卡片宽度缩放，保证表格整幅不裁切（按高度缩放会超宽，左右列被切掉）
    thumb_w = card_w - 20
    thumb_h = int(crop.height * thumb_w / crop.width)
    crop = crop.resize((thumb_w, thumb_h), Image.LANCZOS)
    im.paste(crop, (cx + 10, cy + 52))
    # 作用说明（底部条，两行完整显示）
    d.rectangle([cx, cy+card_h-62, cx+card_w, cy+card_h], fill=(240,232,213))
    lines = desc.split("|")
    d.text((cx+16, cy+card_h-58), fit(d, lines[0], f_desc, card_w-32), font=f_desc, fill=INK)
    if len(lines) > 1:
        d.text((cx+16, cy+card_h-32), fit(d, lines[1], f_desc, card_w-32), font=f_desc, fill=CINNABAR)

# 底部一句话
d.text((W//2, H-72), "50 份文件：方法看 Word · 算账用 Excel · 改数即用", font=font(22), fill=MUTED, anchor="mm")

out = "/tmp/toolkit-main-v2.png"
im.save(out, quality=95)
print("saved", out, im.size)
