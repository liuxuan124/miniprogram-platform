#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从真实 9.9 交付包读一份 Word 正文，渲染成"文档预览"PNG（和表格截图同风格）。
证明工具包主体是 41 份 Word 方法文档，不只是 Excel。"""
import os
import re
import docx
from PIL import Image, ImageDraw, ImageFont

BASE = "/Users/lx/项目文件/liuxuan/跨境墨太白项目/90_历史工作产出/outputs/上线检查/交付包_9.9产品版"
REL = "03 选对产品/03-1 选品心法 先建立判断标准.docx"
OUT = "/tmp/toolshots/doc_preview.png"
os.makedirs(os.path.dirname(OUT), exist_ok=True)

PAPER = (246, 239, 220)
INK = (62, 42, 30)
CINNABAR = (168, 50, 50)
GRID = (214, 199, 170)
MUTED = (120, 106, 88)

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

d = docx.Document(os.path.join(BASE, REL))
paras = [p.text.strip() for p in d.paragraphs if p.text.strip()]
# 取标题 + 方法性正文（跳过第一句超长导语）
title = re.sub(r"^\d+(\.\d+)*\s*", "", paras[0])  # 去掉"3.1"这类节号，展示层不提章节
body = [p for p in paras[1:] if 20 <= len(p) <= 200][:5]

width = 1000
pad = 40
row_h = 66
head_h = 96
height = head_h + pad + len(body) * row_h + pad
im = Image.new("RGB", (width, height), PAPER)
dr = ImageDraw.Draw(im)
dr.text((pad, 16), "Word 方法文档 · 正文预览", font=font(34), fill=INK)
dr.line([(pad, 60), (pad + 360, 60)], fill=CINNABAR, width=3)
y = head_h + 6
dr.text((pad, y), fit(dr, title, font(26), width - pad*2), font=font(26), fill=CINNABAR)
y += 44
for i, t in enumerate(body):
    dr.text((pad, y), fit(dr, t, font(20), width - pad*2), font=font(20), fill=INK)
    y += row_h
    dr.line([(pad, y - 12), (width - pad, y - 12)], fill=GRID, width=1)
im.save(OUT, quality=95)
print("saved", OUT, im.size, "paras=", len(body))
