#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""财税工具包详情长图：①Excel 工具介绍+真实截图 ②13 大主题地图 ③案例文档清单+真实截图。
数据全部来自财税工具包完整版（124 xlsx + 15 docx）。"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = "/tmp/fiscalimgs"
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

def draw_intro(d, lines, y):
    f = font(22)
    for ln in lines:
        d.text((PAD, y), fit(d, ln, f, CW), font=f, fill=INK)
        y += 36
    return y + 14

def paste_shot(im, d, img_path, y):
    shot = Image.open(img_path).convert("RGB")
    h = int(shot.height * CW / shot.width)
    shot = shot.resize((CW, h), Image.LANCZOS)
    d.rectangle([PAD - 4, y - 4, W - PAD + 4, y + h + 4], fill=WHITE, outline=GRID, width=1)
    im.paste(shot, (PAD, y))
    return y + h + 10

# ============ 详情图① Excel 工具 ============
tools_shots = [
    ("/tmp/fiscalshots/f1_reconcile.png", "多平台回款对账表", "平台结算 → 支付到账 → 银行提现，回款差多少三段一核对"),
    ("/tmp/fiscalshots/f2_profit.png", "订单税务计算", "销售税、佣金、广告费逐笔算清，到账多少一眼看到"),
    ("/tmp/fiscalshots/f4_taxrate.png", "各市场税率对照表", "美英德法各国税率、平台代扣、申报义务一表查清"),
    ("/tmp/fiscalshots/f5_9710.png", "9710 出口申报操作表", "逐栏照着填，填错的违规后果直接写明"),
]
BIG = 3600
im1, d1 = new_canvas("Excel 工具表 · 124 张", "黄色格填数，自动计算，改数即用", BIG)
y = 160
y = draw_intro(d1, [
    "124 张表覆盖开店到回款全链路：",
    "证据留存、采购进口、各国税务、出口退税、",
    "成本核算、回款对账、现金流、合规风控。",
    "每张表带使用说明和示例数据，拿来就填。",
], y)
for path, name, cap in tools_shots:
    y = paste_shot(im1, d1, path, y)
    d1.text((PAD, y), fit(d1, "· " + name, font(23), CW), font=font(23), fill=CINNABAR)
    d1.text((PAD, y + 32), fit(d1, cap, font(19), CW), font=font(19), fill=INK)
    y += 66
    d1.line([(PAD, y), (W - PAD, y)], fill=GRID, width=1)
    y += 22
H1 = y + 70
d1.text((W // 2, H1 - 44), "以上为真实表格内容节选 · Excel / WPS 直接打开", font=font(19), fill=MUTED, anchor="mm")
out1 = f"{OUT_DIR}/fd_1_excel.png"
im1.crop((0, 0, W, H1)).save(out1, quality=95)
print("saved", out1, (W, H1))

# ============ 详情图② 13 大主题地图 ============
THEMES = [
    ("证据链与档案", "五单对账台账、文件存档规范表、证据归档索引"),
    ("采购与进口", "采购与进口工具表、装箱单示例、CI/PI 发票示例"),
    ("各国要点速查", "美国/英国/加拿大要点表、各市场税率对照表"),
    ("主体与架构", "主体对照表、主体与职责确认表、注册地对比表"),
    ("关联交易与定价", "关联交易台账、定价方法速查卡、四套规则对比表"),
    ("出口退税", "退税流程表、退税款分录表、出口退税申报明细表"),
    ("成本与利润核算", "成本与利润核算表、成本分摊测算表、定价与盈亏平衡模型"),
    ("回款与对账", "回款对账表、收款对账模板、三环对账表、差额八项拆分表"),
    ("现金流与经营模型", "利润与现金流超级模型、税负测算计算器、算账分派表"),
    ("申报日历与政策", "多国 VAT 申报日历、政策核验台账、平台政策速查表"),
    ("美国专区", "9710/9810 操作表、EIN 办理步骤表、销售税 Worksheet"),
    ("合规与风控", "上架合规 Checklist、禁售高危清单、风险识别表、TRO 应急"),
    ("案例与实操", "美国站计算案例、英国回款实操案例、虚拟案例拆解"),
]
im2, d2 = new_canvas("13 大主题 · 124 个工具", "每个主题解决跨境电商财税的一类问题", BIG)
y = 160
y = draw_intro(d2, [
    "不是零散模板堆砌。124 个工具按 13 个",
    "业务主题组织，从证据留存到回款对账，",
    "该办什么、怎么办、怎么核对，一类一清。",
], y)
f_t, f_d = font(25), font(18)
for i, (name, tools) in enumerate(THEMES, 1):
    d2.rectangle([PAD, y, PAD + 8, y + 30], fill=CINNABAR)
    d2.text((PAD + 20, y + 2), f"{i:02d} {name}", font=f_t, fill=INK)
    d2.text((PAD + 20, y + 38), fit(d2, tools, f_d, CW - 20), font=f_d, fill=MUTED)
    y += 84
    d2.line([(PAD, y), (W - PAD, y)], fill=GRID, width=1)
    y += 10
H2 = y + 56
d2.text((W // 2, H2 - 40), "以上均为包内真实工具名 · 买下即得全部 124 个", font=font(20), fill=MUTED, anchor="mm")
out2 = f"{OUT_DIR}/fd_2_themes.png"
im2.crop((0, 0, W, H2)).save(out2, quality=95)
print("saved", out2, (W, H2))

# ============ 详情图③ 案例文档（15 份）============
DOCS = [
    ("E 集团案例 · 定价调整与同期资料包", "关联交易定价的完整同期资料怎么做"),
    ("E 集团案例 · 合同与交付补齐包", "合同、交付证据怎么补齐到能过审"),
    ("E 集团案例 · 台账与董事会纪要", "集团治理与决策留痕的规范样例"),
    ("E 集团案例 · 归档卷宗五类底稿对照包", "五类底稿对照归档的完整卷宗"),
    ("F 公司案例证据包", "一家公司的完整证据链长什么样"),
    ("配套案例 · 一笔运营服务的完整证据链", "从合同到回款，一笔业务的证据闭环"),
    ("案例操作包", "跟着案例一步步操作"),
    ("测算底稿三件套", "定价、成本、税负三份测算底稿"),
    ("国内采购合同示例（已填写）", "照着改就能用的采购合同"),
    ("采购合同模板", "空白模板，套自己的业务"),
    ("阳光化报关服务协议", "报关服务协议模板"),
    ("商业发票 CI 示例（已填写）", "CI 发票的规范填法"),
    ("形式发票 PI 示例（已填写）", "PI 发票的规范填法"),
    ("完整业务档案清单", "档案该存什么、存多久"),
    ("TRO 应急响应清单（模板）", "收到 TRO 后的应急动作清单"),
]
im3, d3 = new_canvas("案例与模板文档 · 15 份", "真实案例 + 可直接套用的合同模板", BIG)
y = 160
y = draw_intro(d3, [
    "工具包不只有表格。15 份 Word 文档：",
    "真实公司案例的证据包、可直接套用的",
    "合同与发票模板——Excel 之外的另一半。",
], y)
# 案例文档真实截图
shot = Image.open("/tmp/fiscalshots/f7_case_doc.png").convert("RGB")
h = int(shot.height * CW / shot.width)
shot = shot.resize((CW, h), Image.LANCZOS)
d3.rectangle([PAD - 4, y - 4, W - PAD + 4, y + h + 4], fill=WHITE, outline=GRID, width=1)
im3.paste(shot, (PAD, y))
y += h + 10
d3.text((PAD, y), "· 配套案例：一笔运营服务的完整证据链（真实正文节选）", font=font(21), fill=CINNABAR)
y += 38
d3.line([(PAD, y), (W - PAD, y)], fill=GRID, width=1)
y += 14
f_n = font(20)
for name, desc in DOCS:
    d3.text((PAD + 12, y), fit(d3, name, f_n, CW - 12), font=f_n, fill=INK)
    y += 28
    d3.text((PAD + 30, y), fit(d3, "—" + desc, font(17), CW - 30), font=font(17), fill=MUTED)
    y += 26
H3 = y + 56
d3.text((W // 2, H3 - 40), "15 份文档 + 124 张表，一次买断，持续更新", font=font(20), fill=MUTED, anchor="mm")
out3 = f"{OUT_DIR}/fd_3_docs.png"
im3.crop((0, 0, W, H3)).save(out3, quality=95)
print("saved", out3, (W, H3))
