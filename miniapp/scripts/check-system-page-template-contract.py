"""
系统页模板契约校验
===========================================================================

2026-10-07 需求六：「我的页至少 3 套、登录页至少 3 套」
「不同模板必须有真实的布局或模块差异，不能把同一布局换几个颜色当成多套模板」

## 这个脚本防什么

1. 模板键被删或改名 -> 面板配了、真机回落默认值，用户看不出差别
2. 模板只有「键」没有 wxml 分支 -> 切了三套模板长得一模一样
   （这正是需求一禁止的「同一布局换几个颜色」）
2b. 🔴 **配置透传漏一处** -> 归一化函数写了、但某个调用点没 attach，
   页面永远拿不到配置，面板配了等于没配（且不报错）。
   本脚本因此断言「attachSearchConfig 的调用点数 == attachListConfigs 的调用点数」。
3. 缺省值不是 classic/brand -> 旧页面视觉变化，违反需求十三
4. 强制模块（不可隐藏）缺失 -> 用户能把账号信息或协议关掉，页面塌陷

用法：python3 miniapp/scripts/check-system-page-template-contract.py

@author 2026-10-07
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MINE_JS = os.path.join(ROOT, 'pages', 'mine', 'mine.js')
MINE_WXML = os.path.join(ROOT, 'pages', 'mine', 'mine.wxml')
MINE_WXSS = os.path.join(ROOT, 'pages', 'mine', 'mine.wxss')
LOGIN_JS = os.path.join(ROOT, 'pages', 'login', 'login.js')
LOGIN_WXML = os.path.join(ROOT, 'pages', 'login', 'login.wxml')
LOGIN_WXSS = os.path.join(ROOT, 'pages', 'login', 'login.wxss')
SEARCH_JS = os.path.join(ROOT, 'pages', 'search', 'search.js')
SEARCH_WXML = os.path.join(ROOT, 'pages', 'search', 'search.wxml')
SEARCH_WXSS = os.path.join(ROOT, 'pages', 'search', 'search.wxss')
DETAIL_WXML = os.path.join(ROOT, 'pkg-content', 'content-detail', 'content-detail.wxml')
DETAIL_JS = os.path.join(ROOT, 'pkg-content', 'content-detail', 'content-detail.js')
SYSTEM_JS = os.path.join(ROOT, 'services', 'system.js')

errors = []
oks = []


def read(path):
    if not os.path.exists(path):
        errors.append('缺少文件：%s' % os.path.relpath(path, ROOT))
        return ''
    return io.open(path, encoding='utf-8').read()


def check(cond, msg):
    if cond:
        oks.append(msg)
    else:
        errors.append(msg)


def brace_balance(text, label):
    """wxml 标签嵌套平衡（去掉注释后按栈匹配）"""
    s = re.sub(r'<!--.*?-->', '', text, flags=re.S)
    stack = []
    bad = 0
    for m in re.finditer(r'<(view|block)\b([^>]*?)(/?)>|</(view|block)>', s):
        if m.group(4):
            if stack and stack[-1] == m.group(4):
                stack.pop()
            else:
                bad += 1
        elif m.group(3) == '/':
            pass
        else:
            stack.append(m.group(1))
    check(bad == 0 and not stack,
          '%s 标签嵌套平衡（未匹配=%d 残留=%d）' % (label, bad, len(stack)))


def main():
    sys_js = read(SYSTEM_JS)
    mine_js, mine_wxml, mine_wxss = read(MINE_JS), read(MINE_WXML), read(MINE_WXSS)
    login_js, login_wxml, login_wxss = read(LOGIN_JS), read(LOGIN_WXML), read(LOGIN_WXSS)

    print('系统页模板契约校验')
    print('=' * 66)

    # ── ① 我的页模板 ──
    print('\n【我的页】')
    check('normalizeMineTemplate' in sys_js, 'system.js 定义 normalizeMineTemplate')
    check('mineTemplateFixedModules' in sys_js,
          'system.js 定义 mineTemplateFixedModules（不可隐藏模块）')

    # 缺省必须是 classic（= 改造前线上结构）
    m = re.search(r'function normalizeMineTemplate\(raw\)\s*\{(.*?)\n\}', sys_js, re.S)
    if m:
        body = m.group(1)
        check("'classic'" in body and body.rindex("'classic'") > body.index('return'),
              '我的页模板缺省值 = classic（改造前线上结构）')
    else:
        errors.append('找不到 normalizeMineTemplate 函数体')

    for t in ['simple', 'classic', 'creator']:
        check("'%s'" % t in sys_js, '我的页模板包含 %s' % t)

    check('mineTemplate' in mine_js, 'mine.js 下发 mineTemplate')
    check('mineFixedModules' in mine_js, 'mine.js 下发 mineFixedModules')
    check("mineTemplate: 'classic'" in mine_js, 'mine.js data 声明 mineTemplate 缺省 classic')

    # 关键：wxml 必须真的按模板分支渲染（否则就是「同一布局换颜色」）
    check("mineTemplate === 'simple'" in mine_wxml, 'mine.wxml 有 simple 模板分支')
    check("mineTemplate === 'creator'" in mine_wxml, 'mine.wxml 有 creator 模板分支')
    check('wx:else' in mine_wxml, 'mine.wxml classic 走 wx:else（保持原结构）')
    check(re.search(r"modules\.stats\b[^>]*mineTemplate === 'classic'", mine_wxml) is not None,
          '统计条仅 classic 独立渲染（simple/creator 内嵌头部 → 真实结构差异）')

    check('.mn-hero--simple' in mine_wxss, 'mine.wxss 有 .mn-hero--simple 样式')
    check('.mn-hero--creator' in mine_wxss, 'mine.wxss 有 .mn-hero--creator 样式')
    check('.mn-st--inline' in mine_wxss, 'mine.wxss 有 .mn-st--inline（内嵌数据条）')

    brace_balance(mine_wxml, 'mine.wxml')

    # ── ② 登录页模板 ──
    print('\n【登录页】')
    check('normalizeLoginTemplate' in sys_js, 'system.js 定义 normalizeLoginTemplate')
    check('loginTemplateFixedModules' in sys_js,
          'system.js 定义 loginTemplateFixedModules')

    m2 = re.search(r'function normalizeLoginTemplate\(raw\)\s*\{(.*?)\n\}', sys_js, re.S)
    if m2:
        body2 = m2.group(1)
        check("'brand'" in body2 and body2.rindex("'brand'") > body2.index('return'),
              '登录页模板缺省值 = brand（改造前线上结构）')
    else:
        errors.append('找不到 normalizeLoginTemplate 函数体')

    for t in ['brand', 'simple', 'content']:
        check("'%s'" % t in sys_js, '登录页模板包含 %s' % t)

    check('loginTemplate' in login_js, 'login.js 下发 loginTemplate')
    check('loginFixedModules' in login_js, 'login.js 下发 loginFixedModules')
    check("loginTemplate: 'brand'" in login_js, 'login.js data 声明 loginTemplate 缺省 brand')

    check("loginTemplate === 'simple'" in login_wxml, 'login.wxml 有 simple 模板分支')
    check("loginTemplate === 'content'" in login_wxml, 'login.wxml 有 content 模板分支')
    check("loginTemplate !== 'simple'" in login_wxml,
          'login.wxml simple 模板隐藏装饰球（结构差异）')
    # ⚠️ wxml 里 class 是裸名（class="content-hint"），
    #    不能用 '.content-hint'（带点）去 in 匹配 —— 那样永远 False（假失败）
    check('class="content-hint"' in login_wxml, 'login.wxml content 模板含内容卖点条')

    check('.brand-identity--compact' in login_wxss, 'login.wxss 有 .brand-identity--compact')
    check('.content-hint' in login_wxss, 'login.wxss 有 .content-hint')

    brace_balance(login_wxml, 'login.wxml')

    # ── ③ 合规必需（需求六：模板切换不能破坏必需流程）──
    print('\n【必需流程保护】')
    fm = re.search(r'function loginTemplateFixedModules\([^)]*\)\s*\{(.*?)\n\}', sys_js, re.S)
    if fm:
        body3 = fm.group(1)
        check('form' in body3 and 'agreement' in body3,
              '登录页所有模板都把「表单 + 协议」标为不可隐藏')
    else:
        errors.append('找不到 loginTemplateFixedModules 函数体')

    # ══ ④ 搜索页模板（2026-10-07 扩：simple/classic/rich）══
    print('\n【搜索页模板：%s】' % os.path.relpath(SEARCH_WXML, ROOT))
    search_js = read(SEARCH_JS)
    search_wxml = read(SEARCH_WXML)
    search_wxss = read(SEARCH_WXSS)

    for fn in ('normalizeSearchTemplate', 'searchTemplateFixedModules',
               'normalizeSearchPageConfig'):
        check(('function %s(' % fn) in sys_js, 'system.js 有 %s 函数' % fn)
        check(('%s:' % fn) in sys_js, 'system.js 导出了 %s' % fn)

    check("template: 'classic'" in search_js,
          "search.js data.searchCfg 缺省 classic（=改造前线上结构）")
    check('searchCfg: sp' in search_js,
          'search.js 从 config.searchPageConfig 透传到 data（页面不自己归一化）')

    # 🔴 三套模板的键都必须在 wxml 里有真实分支
    check("searchCfg.template === 'simple'" in search_wxml,
          'search.wxml 有 simple 模板分支')
    check("searchCfg.template === 'rich'" in search_wxml,
          'search.wxml 有 rich 模板分支')
    # 结构差异：simple 下三区块不渲染（不是只改样式）
    check("searchCfg.template !== 'simple'" in search_wxml,
          'search.wxml simple 模板隐藏热门/历史/推荐三区块（结构差异）')
    check('is-simple' in search_wxss and 'is-rich' in search_wxss,
          'search.wxss 有 simple/rich 变体样式')

    # 面板开关真的接进 wxml（配了不生效 = 最常见的假接线）
    for flag in ('showHot', 'showHistory', 'showSuggest', 'showClearHistory'):
        check('searchCfg.%s' % flag in search_wxml,
              'search.wxml 消费开关 %s' % flag)

    # 空状态文案可配 + 有兜底（存量没配过，直接渲染会变成空图标）
    check('searchCfg.emptyTitle' in search_wxml, 'search.wxml 空状态主文案可配')
    check('searchCfg.emptyHint' in search_wxml, 'search.wxml 空状态副文案可配')
    check("searchCfg.emptyTitle ||" in search_wxml,
          'search.wxml 空状态主文案有 || 兜底（存量不配也能显示）')
    check('.empty .t' in search_wxss, 'search.wxss 空状态主文案样式（需 display:block）')
    check('.empty .h' in search_wxss, 'search.wxss 空状态副文案样式')

    # 🔴 归一化有、但调用点漏一处 -> 页面永远拿不到配置
    n_attach_search = len(re.findall(r'[^n]attachSearchConfig\(', sys_js)) - 1
    n_attach_list = len(re.findall(r'[^n]attachListConfigs\(', sys_js)) - 1
    check(n_attach_search == n_attach_list and n_attach_search > 0,
          'attachSearchConfig 调用点数(%d) == attachListConfigs(%d)'
          % (n_attach_search, n_attach_list))

    # 🔴 不可隐藏模块要带原因
    fm2 = re.search(r'function searchTemplateFixedModules\([^)]*\)\s*\{(.*?)\n\}', sys_js, re.S)
    if fm2:
        body4 = fm2.group(1)
        check('searchBar' in body4, '搜索页把「搜索输入框」标为不可隐藏')
        check('不可隐藏' in body4, '搜索页不可隐藏模块带原因说明')
    else:
        errors.append('找不到 searchTemplateFixedModules 函数体')

    # 🔴 页面默认值必须与服务层归一化结果一致（不一致 = 首屏闪一下旧文案）
    dfl = re.search(r'searchCfg:\s*\{(.*?)\n    \}', search_js, re.S)
    if dfl:
        body5 = dfl.group(1)
        for f in ('template', 'showHot', 'showHistory', 'showSuggest',
                  'showClearHistory', 'placeholder'):
            check(('%s:' % f) in body5,
                  'search.js searchCfg 缺省含 %s（与服务层一致）' % f)
    else:
        errors.append('找不到 search.js 的 searchCfg 缺省块')

    brace_balance(search_wxml, 'search.wxml')

    # ══ ⑤ 内容详情页模板（2026-10-07：simple/classic/reading）══
    print('\n【内容详情页模板：%s】' % os.path.relpath(DETAIL_WXML, ROOT))
    detail_wxml = read(DETAIL_WXML)
    detail_js = read(DETAIL_JS)

    for fn in ('normalizeContentDetailTemplate', 'contentDetailTemplateFixedModules',
               'normalizeContentDetailConfig'):
        check(('function %s(' % fn) in sys_js, 'system.js 有 %s 函数' % fn)
        check(('%s:' % fn) in sys_js, 'system.js 导出了 %s' % fn)

    check("template: 'classic'" in detail_js,
          "content-detail.js data.detailCfg 缺省 classic（=改造前线上结构）")
    check('_loadDetailTemplateConfig' in detail_js,
          'content-detail.js 拉取详情页模板配置')
    # 🔴 拉配置失败必须静默兜底：详情页是核心页，不能因版式读不到就打不开
    check(re.search(r'_loadDetailTemplateConfig\(\)[\s\S]*?\.catch\(', detail_js) is not None,
          '详情页模板配置读取有 .catch 兜底')

    for tpl in ('simple', 'reading'):
        check("detailCfg.template === '%s'" % tpl in detail_wxml,
              'content-detail.wxml 有 %s 模板分支' % tpl)

    # 🔴 六个开关都要真的被消费（配了不生效 = 假接线）
    for flag in ('showAuthorCard', 'showTags', 'showReadProgress',
                 'showRelatedReads', 'showRelatedProducts', 'showRecommend'):
        check('detailCfg.%s' % flag in detail_wxml,
              'content-detail.wxml 消费开关 %s' % flag)

    # 🔴 相关阅读有 3 个区块（分隔线/标题/列表），只关一处会留孤儿线
    for cls in ('warm-sep', 'rel-hd', 'rel'):
        check(re.search(r'class="%s"[^>]*detailCfg\.showRelatedReads' % cls, detail_wxml)
              is not None,
              '相关阅读的 .%s 也受 showRelatedReads 控制' % cls)

    # 🔴 评论由全局功能开关控制，模板**不得**接管（否则两个真相源）
    check('commentEnabled' in detail_wxml, '评论区仍由全局 commentEnabled 控制')
    check('detailCfg.showComment' not in detail_wxml,
          'wxml 不得用 detailCfg.showComment（评论归系统功能开关）')

    # 端侧 attach 三处
    n_attach_detail = len(re.findall(r'[^n]attachContentDetailConfig\(', sys_js)) - 1
    check(n_attach_detail == n_attach_list and n_attach_detail > 0,
          'attachContentDetailConfig 调用点数(%d) == attachListConfigs(%d)'
          % (n_attach_detail, n_attach_list))

    fm3 = re.search(r'function contentDetailTemplateFixedModules\([^)]*\)\s*\{(.*?)\n\}', sys_js, re.S)
    if fm3:
        body6 = fm3.group(1)
        check('body' in body6 and 'bottomBar' in body6,
              '详情页把「正文 + 底部操作栏」标为不可隐藏')
        check('不可隐藏' in body6, '详情页不可隐藏模块带原因说明')
    else:
        errors.append('找不到 contentDetailTemplateFixedModules 函数体')

    brace_balance(detail_wxml, 'content-detail.wxml')

    # ── 输出 ──
    for o in oks:
        print('  [OK] %s' % o)
    for e in errors:
        print('  [FAIL] %s' % e)
    print('\n' + '=' * 66)
    if errors:
        print('未通过：%d 项失败 / %d 项通过' % (len(errors), len(oks)))
        sys.exit(1)
    print('通过：%d 项' % len(oks))


if __name__ == '__main__':
    main()