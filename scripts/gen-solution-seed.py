#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成 V127 种子 SQL 的「业务方案」部分。

为什么用脚本生成而不是直接写 SQL 文件：
  方案 page_plan 里嵌了完整 DSL（含中文文案），手写极易出错且无法 diff 校对。
  按项目铁律「含中文/引号的脚本禁 heredoc」，本文件 Write 成 .py 再执行。

产出：backend/src/main/resources/db/migration/V127__solution_seed.sql
      （只写方案部分；全局主题部分已在该文件里手写保留）
"""
import io
import json
import os

OUT = os.path.join(
    os.path.dirname(__file__),
    '..', 'backend', 'src', 'main', 'resources', 'db', 'migration',
    'V127__solution_seed.sql',
)


def comp(cid, ctype, **props):
    """构造一个 DSL 组件节点。props 直接落到 props 里。"""
    return {'id': cid, 'type': ctype, 'props': props}


def page(key, name, page_type, path, comps, nav=None):
    """构造 page_plan 里的一项。"""
    return {
        'key': key,
        'name': name,
        'pageType': page_type,
        'dsl': {
            'schema_version': '1.0',
            'page': {'id': '', 'name': name, 'type': page_type, 'path': path},
            'global_config': {'pull_refresh': True, 'reach_bottom_load': True},
            'components': comps,
        },
        'nav': nav or {},
    }


def nav_tab(text, route, icon):
    return {'text': text, 'tabRoute': route, 'icon': icon}


# ═══════════════════════════════════════════════════════════════════════
# 5 种业务起点。page_plan 的组件差异是**真实的**（不同模块组合），
# 不是同一布局换颜色。
# ═══════════════════════════════════════════════════════════════════════

SOLUTIONS = []


# ── 1. 内容品牌 ──────────────────────────────────────────────────────────
SOLUTIONS.append({
    'code': 'content_brand',
    'name': '内容品牌',
    'description': '以内容为核心的品牌号：发现流 + 分类 + 搜索，适合专栏、媒体、IP 运营',
    'scene': 'content',
    'industry_code': 'content_ip',
    'theme_code': 'warm',
    'tags': '内容,发现流,专栏,品牌',
    'identity_plan': {'guest': ['login_prompt'], 'user': ['favorites', 'history'], 'member': ['member_center', 'exclusive_feed']},
    'plugin_plan': {'content': True, 'member': True, 'comment': True, 'favorite': True, 'order': False, 'shop': False},
    'nav_plan': [
        nav_tab('首页', '/pages/index/index', 'home'),
        nav_tab('发现', '/pages/discover/discover', 'discover'),
        nav_tab('星球', '/pages/planet/planet', 'planet'),
        nav_tab('我的', '/pages/mine/mine', 'mine'),
    ],
    'page_plan': [
        page('home', '首页', 'home', '/pages/index/index', [
            comp('brand_header', 'brand_header', title='暖阁内容', subtitle='慢一点，也很好'),
            comp('search_bar', 'search', placeholder='搜索文章、专题'),
            comp('type_tabs', 'type_tabs'),
            comp('note_feed', 'note_feed', layout='masonry', page_size=10, show_category_tabs=True),
            comp('article_list', 'article_list', page_size=5, show_cover=True, cover_ratio='4:3'),
        ]),
        page('discover', '发现', 'custom', '/pages/discover/discover', [
            comp('search_bar', 'search', placeholder='搜索感兴趣的内容'),
            comp('feed_tabs', 'feed_tabs'),
            comp('article_list', 'article_list', page_size=8, layout='card', show_cover=True, cover_ratio='16:9'),
        ]),
        page('planet', '星球', 'custom', '/pages/planet/planet', [
            comp('planet_card', 'planet_card'),
            comp('article_list', 'article_list', page_size=8, layout='compact', show_cover=False),
        ]),
    ],
})

# ── 2. 会员社区 ──────────────────────────────────────────────────────────
SOLUTIONS.append({
    'code': 'member_community',
    'name': '会员社区',
    'description': '会员权益 + 社区互动的组合：星球社区 + 会员中心 + 专题，适合私域运营',
    'scene': 'content',
    'industry_code': 'content_ip',
    'theme_code': 'warm',
    'tags': '会员,社区,私域,权益',
    'identity_plan': {'guest': ['login_prompt', 'member_intro'], 'user': ['my_appointments'], 'member': ['member_card', 'exclusive_feed', 'member_service']},
    'plugin_plan': {'content': True, 'member': True, 'comment': True, 'favorite': True, 'order': True, 'shop': False},
    'nav_plan': [
        nav_tab('首页', '/pages/index/index', 'home'),
        nav_tab('星球', '/pages/planet/planet', 'planet'),
        nav_tab('我的', '/pages/mine/mine', 'mine'),
    ],
    'page_plan': [
        page('home', '首页', 'home', '/pages/index/index', [
            comp('brand_header', 'brand_header', title='会员社区'),
            comp('member_card', 'member_card', title='开通会员'),
            comp('feed_tabs', 'feed_tabs'),
            comp('article_list', 'article_list', page_size=8, layout='card', show_cover=True, cover_ratio='16:9'),
            comp('activity_list', 'activity_list', page_size=3),
        ]),
        page('planet', '星球', 'custom', '/pages/planet/planet', [
            comp('planet_card', 'planet_card'),
            comp('note_feed', 'note_feed', layout='list', page_size=10),
        ]),
    ],
})

# ── 3. 知识付费 ──────────────────────────────────────────────────────────
SOLUTIONS.append({
    'code': 'knowledge_pay',
    'name': '知识付费',
    'description': '课程与专栏售卖：产品列表 + 专栏详情 + 会员卡，含付费内容提示',
    'scene': 'knowledge',
    'industry_code': 'knowledge_pay',
    'theme_code': 'simple',
    'tags': '课程,专栏,付费,知识',
    'identity_plan': {'guest': ['login_prompt', 'paid_intro'], 'user': ['my_courses', 'my_orders'], 'member': ['member_discount', 'exclusive_course']},
    'plugin_plan': {'content': True, 'member': True, 'order': True, 'shop': False, 'favorite': True, 'comment': True},
    'nav_plan': [
        nav_tab('首页', '/pages/index/index', 'home'),
        nav_tab('课程', '/pages/product-list/product-list', 'course'),
        nav_tab('我的', '/pages/mine/mine', 'mine'),
    ],
    'page_plan': [
        page('home', '首页', 'home', '/pages/index/index', [
            comp('search_bar', 'search', placeholder='搜索课程'),
            comp('banner_swiper', 'banner'),
            comp('category_nav', 'category_nav'),
            comp('flash_sale', 'flash_sale', title='限时优惠'),
            comp('product_list', 'product_list', layout='grid', columns=2, page_size=6, show_cover=True, cover_ratio='3:4'),
        ]),
        page('product_list', '课程列表', 'custom', '/pages/product-list/product-list', [
            comp('category_nav', 'category_nav'),
            comp('product_list', 'product_list', layout='list', page_size=10, show_cover=True, cover_ratio='4:3', show_price=True),
        ]),
    ],
})

# ── 4. 商品商城 ──────────────────────────────────────────────────────────
SOLUTIONS.append({
    'code': 'shop_mall',
    'name': '商品商城',
    'description': '商品交易为主：搜索 + 分类 + 购物车 + 订单，含促销模块',
    'scene': 'retail',
    'industry_code': 'retail',
    'theme_code': 'business',
    'tags': '商城,交易,购物车,订单',
    'identity_plan': {'guest': ['login_prompt'], 'user': ['cart', 'my_orders', 'my_address'], 'member': ['member_price', 'member_discount']},
    'plugin_plan': {'shop': True, 'order': True, 'member': True, 'coupon': True, 'favorite': True, 'content': False},
    'nav_plan': [
        nav_tab('首页', '/pages/index/index', 'home'),
        nav_tab('分类', '/pages/category/category', 'category'),
        nav_tab('购物车', '/pages/cart/cart', 'cart'),
        nav_tab('我的', '/pages/mine/mine', 'mine'),
    ],
    'page_plan': [
        page('home', '首页', 'home', '/pages/index/index', [
            comp('search_bar', 'search', placeholder='搜索商品'),
            comp('banner_swiper', 'banner'),
            comp('category_nav', 'category_nav', columns=5),
            comp('flash_sale', 'flash_sale', title='限时秒杀'),
            comp('coupon', 'coupon', title='领券中心'),
            comp('product_list', 'product_list', layout='grid', columns=2, page_size=6, show_price=True, show_cover=True, cover_ratio='1:1'),
        ]),
        page('category', '分类', 'custom', '/pages/category/category', [
            comp('category_nav', 'category_nav', layout='left'),
            comp('product_list', 'product_list', layout='waterfall', columns=2, page_size=10, show_price=True),
        ]),
    ],
})

# ── 5. 活动预约 ──────────────────────────────────────────────────────────
SOLUTIONS.append({
    'code': 'event_booking',
    'name': '活动预约',
    'description': '到店服务与活动报名：门店信息 + 预约表单 + 优惠券，适合本地生活',
    'scene': 'local',
    'industry_code': 'local_life',
    'theme_code': 'warm',
    'tags': '到店,预约,活动,本地生活',
    'identity_plan': {'guest': ['login_prompt'], 'user': ['my_appointments'], 'member': ['member_service']},
    'plugin_plan': {'appointment': True, 'coupon': True, 'content': True, 'order': False, 'shop': False, 'member': False},
    'nav_plan': [
        nav_tab('首页', '/pages/index/index', 'home'),
        nav_tab('活动', '/pages/discover/discover', 'activity'),
        nav_tab('我的', '/pages/mine/mine', 'mine'),
    ],
    'page_plan': [
        page('home', '首页', 'home', '/pages/index/index', [
            comp('banner_swiper', 'banner'),
            comp('category_nav', 'category_nav'),
            comp('appointment_service', 'appointment_service', title='在线预约'),
            comp('activity_list', 'activity_list', page_size=4, show_status=True),
            comp('coupon', 'coupon', title='到店优惠'),
        ]),
        page('discover', '活动列表', 'custom', '/pages/discover/discover', [
            comp('feed_tabs', 'feed_tabs'),
            comp('activity_list', 'activity_list', page_size=10, show_status=True),
        ]),
    ],
})


def sql_str(v):
    """转成 SQL 字符串字面量。单引号要成对 ''。"""
    if v is None:
        return 'NULL'
    return "'" + str(v).replace("'", "''") + "'"


def json_col(v):
    """JSON 列的字面量。JSON 里的单引号同样要成对转义。"""
    if v is None:
        return 'NULL'
    return sql_str(json.dumps(v, ensure_ascii=False, separators=(',', ':')))


def main():
    lines = []
    lines.append('')
    lines.append('-- ── 业务方案（5 种业务起点）──────────────────────────────')
    lines.append('--    page_plan 里的 DSL 均带 schema_version/page.id/global_config，可通过')
    lines.append('--    PageServiceImpl.validateDsl() 校验。')
    lines.append('')

    for order, s in enumerate(SOLUTIONS, start=1):
        code = s['code']
        lines.append("-- %s：%s" % (code, s['name']))
        lines.append(
            'INSERT INTO mp_solution'
        )
        lines.append(
            '(code, name, description, scene, industry_code, status, is_system, cover_kind, colors, tags,'
        )
        lines.append(
            ' page_plan, nav_plan, theme_plan, brand_plan, plugin_plan, identity_plan,'
        )
        lines.append(
            ' current_version, sort_order, applied_count, tenant_id, deleted)'
        )
        vals = [
            sql_str(code),
            sql_str(s['name']),
            sql_str(s['description']),
            sql_str(s['scene']),
            sql_str(s['industry_code']),
            '1',
            '1',
            "'skeleton'",
            'NULL',
            sql_str(s['tags']),
            json_col(s['page_plan']),
            json_col(s['nav_plan']),
            # theme_plan：只给 code，不强制 —— 需求七「模板推荐主题不能偷偷覆盖品牌」
            json_col({'themeCode': s['theme_code'], 'authoritative': False}),
            json_col({'appName': s['name']}),
            json_col(s['plugin_plan']),
            json_col(s['identity_plan']),
            '1',
            str(order),
            '0',
            '1',
            '0',
        ]
        lines.append('SELECT ' + ', '.join(vals))
        lines.append(
            'FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM mp_solution WHERE code = %s AND deleted = 0);'
            % sql_str(code)
        )
        lines.append('')

    header = io.open(OUT, encoding='utf-8').read()
    # 去掉原文件末尾我留的占位注释（如果有）
    marker = '-- ═══════════════════════════════════════════════════════════════════════\n-- 二、业务方案'
    if marker in header:
        header = header[:header.index(marker)]
    io.open(OUT, 'w', encoding='utf-8').write(header + '\n'.join(lines) + '\n')
    print('written:', os.path.normpath(OUT))
    print('solutions:', len(SOLUTIONS))


if __name__ == '__main__':
    main()