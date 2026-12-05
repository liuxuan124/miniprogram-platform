#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""财税工具包主图：4 个真实工具截图 + 作用说明（与入门包同风格）。无章节、无价格角标。"""
import os
from PIL import Image, ImageDraw, ImageFont

W = H = 1000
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

im = Image.new("RGB", (W, H), PAPER)
d = ImageDraw.Draw(im)

for (x, y, r) in [(70,110,3),(930,130,2),(90,930,2),(915,900,3),(500,44,2)]:
    d.ellipse([x-r,y-r,x+r,y+r], fill=(201,187,160))

d.rectangle([22,22,W-22,H-22], outline=CINNABAR, width=3)
d.rectangle([32,32,W-32,H-32], outline=CINNABAR, width=1)
for (x,y) in [(16,16),(W-36,16),(16,H-36),(W-36,H-36)]:
    d.rectangle([x,y,x+20,y+20], fill=CINNABAR)

d.text((W//2, 66), "跨境墨太白 · 拿来即用的工具包", font=font(22), fill=MUTED, anchor="mm")
d.line([(W//2-150, 88),(W//2+150,88)], fill=(196,162,74), width=2)
d.text((W//2, 128), "跨境电商财税工具包", font=font(58), fill=INK, anchor="mm")
d.text((W//2, 180), "124 张 Excel 工具表 + 15 份案例文档", font=font(25), fill=CINNABAR, anchor="mm")

shots = [
    ("/tmp/fiscalshots/f1_reconcile.png", "Excel · 多平台回款对账表", "平台结算 → 支付到账 → 银行提现|回款差多少，三段一核对"),
    ("/tmp/fiscalshots/f2_profit.png", "Excel · 订单税务计算", "销售税·佣金·广告费逐笔算清|到账多少，一眼看到"),
    ("/tmp/fiscalshots/f4_taxrate.png", "Excel · 各市场税率对照表", "美英德法等各国税率·平台代扣·申报义务|一表查清，不漏报不错报"),
    ("/tmp/fiscalshots/f5_9710.png", "Excel · 9710 出口申报操作表", "监管方式·商品编码·申报单价|逐栏照着填，违规后果写清楚"),
]

card_w = 452
card_h = 322
gap_x = 24
gap_y = 20
start_x = (W - (card_w*2 + gap_x)) // 2
start_y = 224
f_name = font(30)
f_desc = font(20)

for idx, (img_path, name, desc) in enumerate(shots):
    cx = start_x + (idx % 2) * (card_w + gap_x)
    cy = start_y + (idx // 2) * (card_h + gap_y)
    d.rectangle([cx, cy, cx+card_w, cy+card_h], fill=WHITE, outline=GRID, width=1)
    d.rectangle([cx, cy, cx+card_w, cy+46], fill=CINNABAR)
    d.text((cx+18, cy+11), name, font=f_name, fill=WHITE)
    shot = Image.open(img_path).convert("RGB")
    crop = shot.crop((28, 100, shot.width-28, shot.height-16))
    # contain 等比适配：可用区 432×206，超限按高缩放并水平居中，保证整幅不裁
    max_w, max_h = card_w - 20, 206
    tw = int(crop.width * max_h / crop.height)
    th = max_h
    if tw > max_w:
        tw = max_w
        th = int(crop.height * max_w / crop.width)
    crop = crop.resize((tw, th), Image.LANCZOS)
    im.paste(crop, (cx + 10 + (max_w - tw)//2, cy + 52))
    d.rectangle([cx, cy+card_h-62, cx+card_w, cy+card_h], fill=(240,232,213))
    lines = desc.split("|")
    d.text((cx+16, cy+card_h-58), fit(d, lines[0], f_desc, card_w-32), font=f_desc, fill=INK)
    if len(lines) > 1:
        d.text((cx+16, cy+card_h-32), fit(d, lines[1], f_desc, card_w-32), font=f_desc, fill=CINNABAR)

d.text((W//2, H-72), "139 个文件：开店到回款全链路 · Excel/WPS 打开 · 改数即用", font=font(22), fill=MUTED, anchor="mm")

out = "/tmp/fiscal-main.png"
im.save(out, quality=95)
print("saved", out, im.size)
