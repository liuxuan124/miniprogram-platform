#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""宣传图 V3（竖版海报）：真实 9.9 交付包的 9 个工具清单 + 作用，无章节、无价格角标。"""
import os
from PIL import Image, ImageDraw, ImageFont

W, H = 750, 1740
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
d.rectangle([24,24,W-24,H-24], outline=CINNABAR, width=3)
d.rectangle([34,34,W-34,H-34], outline=CINNABAR, width=1)
for (x,y) in [(18,18),(W-38,18),(18,H-38),(W-38,H-38)]:
    d.rectangle([x,y,x+20,y+20], fill=CINNABAR)

d.text((W//2, 96), "跨境墨太白 · 拿来即用的工具包", font=font(21), fill=MUTED, anchor="mm")
d.line([(W//2-140,118),(W//2+140,118)], fill=(196,162,74), width=2)
d.text((W//2, 165), "跨境电商工具包", font=font(46), fill=INK, anchor="mm")
d.text((W//2, 208), "41 份 Word 方法文档 + 9 张 Excel 工具表", font=font(21), fill=CINNABAR, anchor="mm")

# Word 部分说明条
d.rectangle([58, 236, W-58, 310], fill=WHITE, outline=CINNABAR, width=1)
d.rectangle([58, 236, 64, 310], fill=CINNABAR)
d.text((84, 248), "Word 方法文档 · 41 份", font=font(22), fill=INK)
d.text((84, 279), "逐节讲透方法，带真实案例和判断标准", font=font(17), fill=MUTED)

# 真实 9.9 交付包的 9 张 Excel 工具表（名称 + 一句话作用）
tools = [
    ("五大平台起步对照表", "16 个维度横比门槛、费用、客群，开店平台一表选对"),
    ("新兴渠道90天作战地图", "测试/放大/沉淀四阶段，什么时候加码什么时候撤写死"),
    ("独立站启动评估清单", "品牌、内容、私域、合规四件事自检，不够格先补课"),
    ("选品验证工具包", "七维罗盘打分 + 14 天验证，先写止损线再下单"),
    ("供应链交付工具包", "供应商评分、合同条款、头程询价、补货点计算"),
    ("广告投放工具包", "开广告前 5 步自检，ACoS 盈亏线算清再投"),
    ("运营SOP工具包", "每日巡检清单 + 三层诊断，销量掉了我知道查哪里"),
    ("财税合规工具包", "流转税判定、上架前四查、SKU 成本五个易漏项"),
    ("服务商选型对比表", "按瓶颈选工具，报价之外问清赔付和 SLA"),
]

f_name = font(24)
f_desc = font(17)
y = 330
d.text((60, y), "Excel 工具表 · 9 张，填数即用", font=font(24), fill=CINNABAR)
y += 32
d.line([(60,y),(W-60,y)], fill=GRID, width=1)
y += 16

for i, (name, desc) in enumerate(tools):
    box_h = 132
    d.rectangle([58, y, W-58, y+box_h-12], fill=WHITE, outline=GRID, width=1)
    d.rectangle([58, y, 64, y+box_h-12], fill=CINNABAR)
    d.text((82, y+14), f"{i+1:02d}  {name}", font=f_name, fill=INK)
    d.text((82, y+52), fit(d, desc, f_desc, W-58-82-22), font=f_desc, fill=MUTED)
    y += box_h

d.line([(60,y+8),(W-60,y+8)], fill=(196,162,74), width=2)
d.text((W//2, y+52), "50 份文件 · 方法看 Word，算账用 Excel", font=font(21), fill=INK, anchor="mm")
out = "/tmp/toolkit-promo-v2.png"
im.save(out, quality=95)
print("saved", out, im.size, "bottom_y", y)
