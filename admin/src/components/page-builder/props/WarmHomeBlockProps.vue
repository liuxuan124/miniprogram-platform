<template>
  <el-form label-width="72px" size="small">
    <template v-if="type === 'warm_greet'">
      <el-form-item label="问候语">
        <el-input :model-value="data.greet_template" placeholder="你好" @input="emit('update', { greet_template: $event })" />
      </el-form-item>
      <el-form-item label="顶部视觉">
        <el-radio-group
          :model-value="data.greet_skin || 'classic'"
          @change="(v: string) => emit('update', { greet_skin: v })"
        >
          <!--
            🔴 2026-10-06 文案清理：原来直接写「经典暖阁」「墨太白 plain」。
            两个问题：① `plain` 是**枚举值**直出，用户看到的是代码里的词；
            ② 「暖阁」「墨太白」是**租户/品牌名**写死在通用面板上，换个客户就穿帮。
            现在只描述**视觉差异**，用户按效果选，不按名字猜。
          -->
          <el-radio value="classic">经典样式</el-radio>
          <el-radio value="plain">简洁样式</el-radio>
        </el-radio-group>
        <div class="ds-hint">
          「简洁样式」= 白底搜索条 + 36px 首字头像。此处只切换顶部视觉，下面「显示搜索 / 显示导航 / 通知铃 / 会员标签」各自独立。
        </div>
      </el-form-item>
      <el-form-item label="搜索提示">
        <el-input :model-value="data.search_placeholder" @input="emit('update', { search_placeholder: $event })" />
      </el-form-item>
      <el-form-item label="显示搜索">
        <el-switch :model-value="data.show_search !== false" @change="(v: boolean) => emit('update', { show_search: v })" />
      </el-form-item>
      <el-form-item label="显示导航">
        <el-switch :model-value="data.show_nav !== false" @change="(v: boolean) => emit('update', { show_nav: v })" />
      </el-form-item>
      <el-form-item label="通知铃">
        <!--
          🔴 2026-10-06 互斥可视化。
          画布渲染是 `v-if="会员标签" / v-else-if="通知铃"`（DslWarmBlock.vue:25-36），
          即**会员标签开启时会压制通知铃**。但面板上两个开关一直各自独立可点，
          互斥只写在 hint 文案里 → 用户两个都开、画布只显示一个，却不知道为什么。
          现在：① 通知铃被压制时开关置为「实际不生效」的说明态；
               ② 明确写出当前实际生效的是哪一个。
        -->
        <el-switch
          :model-value="data.show_notice !== false"
          :disabled="data.show_member_badge === true"
          @change="(v: boolean) => emit('update', { show_notice: v })"
        />
        <span v-if="data.show_member_badge === true" class="ds-inline-note">已被会员标签替代，当前不显示</span>
      </el-form-item>
      <el-form-item label="会员标签">
        <el-switch
          :model-value="data.show_member_badge === true"
          @change="(v: boolean) => emit('update', { show_member_badge: v })"
        />
        <div class="ds-hint">开启后右上角显示会员身份标签，替代通知铃的位置（两者不同时显示）。</div>
      </el-form-item>
      <!-- 当前实际生效项：两个开关都开着时，明确告诉用户看到的是哪个 -->
      <div v-if="data.show_member_badge === true && data.show_notice !== false" class="ds-effect-note">
        当前实际显示：<b>会员标签</b>（通知铃已被替代，如需同时显示请先关闭会员标签）
      </div>
      <div v-else-if="data.show_member_badge !== true && data.show_notice === false" class="ds-effect-note is-off">
        当前实际显示：<b>都没有</b>（右上角留空）
      </div>
      <template v-if="data.show_member_badge === true">
        <el-form-item label="未开通文案">
          <el-input
            :model-value="data.member_cta_label || '开通会员 ›'"
            @input="(v: string) => emit('update', { member_cta_label: v })"
          />
        </el-form-item>
        <el-form-item label="已开通文案">
          <el-input
            :model-value="data.member_active_label || '年度会员'"
            @input="(v: string) => emit('update', { member_active_label: v })"
          />
        </el-form-item>
        <el-form-item label="跳转路径">
          <el-input
            :model-value="data.member_link || '/pages/member-center/member-center'"
            @input="(v: string) => emit('update', { member_link: v })"
          />
        </el-form-item>
      </template>
      <el-form-item label="品牌首字">
        <el-input
          :model-value="data.brand_initial || ''"
          maxlength="1"
          placeholder="无头像时圆形内显示，如「墨」"
          @input="(v: string) => emit('update', { brand_initial: v })"
        />
      </el-form-item>
      <el-form-item label="问候字号">
        <el-input-number
          :model-value="Number(data.greet_title_font_size ?? 20)"
          :min="12"
          :max="28"
          controls-position="right"
          @change="(v: number | undefined) => emit('update', { greet_title_font_size: v ?? 20 })"
        />
        <div class="ds-hint">建议 14～16px；0 表示使用组件默认字号。</div>
      </el-form-item>
      <el-form-item label="副标题字号">
        <el-input-number
          :model-value="Number(data.greet_sub_font_size ?? 11)"
          :min="10"
          :max="16"
          controls-position="right"
          @change="(v: number | undefined) => emit('update', { greet_sub_font_size: v ?? 11 })"
        />
        <div class="ds-hint">建议 11～12px；数值偏小在真机上更易读。</div>
      </el-form-item>

      <el-divider content-position="left">金刚区入口</el-divider>
      <!--
        🔴 2026-10-06 来源标识：让运营一眼知道现在编辑的是哪一份数据。
        原来面板空白但画布有 8 个，就是因为面板没告诉他「画布那些读的是全局配置」。
        现在直接写明：当前生效 = 全局首页配置 / 组件自定义 / 未配置。
      -->
      <div class="nav-source">
        <span class="nav-source__label">当前生效</span>
        <span class="nav-source__value" :class="`is-${navSourceKind}`">{{ navSourceLabel }}</span>
        <span v-if="navSyncPending" class="nav-source__sync">同步中…</span>
      </div>
      <p class="ds-hint">
        <!--
          🔴 2026-10-06 22:45 文案按**实测行为**重写（需求 10）。
          核实结论：
            · 改入口 → 立刻 emit 到组件 props → **画布即时变**（走编辑器自动存草稿）
            · 同时 600ms 节流写 `warm_home_config`（PUT /api/v1/admin/system/configs）
              → 这才是「小程序端下次打开生效」的那份
            · **不影响线上**：线上要等右上角「发布配置」
          原文案「自动同步到小程序端，无需再点保存」会让人以为改完就已上线；
          而旧版编辑器提示又写「保存草稿后才会同步」—— 两处自相矛盾。
          现在只说能确定的事实：画布即时变 + 自动存草稿 + 上线需手动发布。
        -->
        改动会即时反映到画布并自动保存草稿；同时同步到小程序端的全局入口配置。需要让线上用户看到时，再点右上角「发布配置」。
      </p>
      <div class="nav-list">
        <SubItemList
          :items="navs"
          :title-of="(nv) => [nv?.icon, nv?.label].filter(Boolean).join(' ') || ''"
          :key-of="(nv, i) => nv?.key || i"
          add-text="添加入口"
          placeholder="未填写入口名称"
          empty-text="还没有配置入口"
          :default-open="0"
          :add-disabled="navAtLimit"
          :add-disabled-reason="`已达上限 ${NAV_MAX_ITEMS} 个，请先删除一个`"
          @add="addNav"
          @remove="(i) => removeNav(i)"
          @active-change="(p) => (activeNav = p)"
        >
          <!--
            🔴 插槽作用域**不要解构**（2026-10-05 修复）。
            `#actions="{ index: ni, item: nav }"` 编译成 `_withCtx(({index: ni, item: nav}) => ...)`，
            上游传 undefined 本身时解构直接抛
            `Cannot read properties of undefined (reading 'item')`，
            整块属性面板渲染中断 —— 表现只有「面板空白」，报错却落在本文件，
            极易误判成「面板组件没注册」。`= {}` 默认值也救不了。
            这里改成 `#actions="scope"` + `scope?.` 取值。
          -->
          <template #actions="scope">
            <el-tooltip content="上移一位" placement="top">
              <button
                type="button"
                class="nav-move"
                :disabled="(scope?.index ?? 0) === 0"
                aria-label="上移"
                @click="moveNav(scope?.index ?? 0, -1)"
              >↑</button>
            </el-tooltip>
            <el-tooltip content="下移一位" placement="top">
              <button
                type="button"
                class="nav-move"
                :disabled="(scope?.index ?? 0) >= navs.length - 1"
                aria-label="下移"
                @click="moveNav(scope?.index ?? 0, 1)"
              >↓</button>
            </el-tooltip>
          </template>
          <!--
            🔴 展开区**不取插槽作用域**（2026-10-05 修复）。
            原写法 `#default="{ item: nav, index: ni }"` 编译成
            `_withCtx(({ item: nav, index: ni }) => ...)`：上游一旦传 undefined 本身，
            **解构直接抛 `Cannot read properties of undefined (reading 'item')`**，
            整个属性面板渲染中断 —— 表现只有「面板空白」，报错却落在本文件，
            极易误判成「面板组件没注册」（为此绕了好几轮）。
            `= {}` 默认值也救不了：默认值只在「对象存在但属性为 undefined」时生效。
            改法：当前项由 SubItemList 的 `active-change` 事件驱动（见 activeNav），
            与插槽是否存在解耦，折叠/异步/空列表都不会崩。
          -->
          <template #default>
            <div class="nav-item__grid">
              <div class="nav-field nav-field--icon">
                <span class="nav-field__label">图标</span>
                <!-- 图标支持两种：素材库图片（/uploads/ 开头）或直接输入 emoji。 -->
                <div v-if="isImageIcon(curNav.icon)" class="nav-icon-picker">
                  <img class="nav-icon-picker__preview" :src="String(curNav.icon)" alt="" />
                  <div class="nav-icon-picker__actions">
                    <el-button size="small" @click="pickIcon(curNi)">换图</el-button>
                    <el-tooltip content="改回输入 emoji" placement="top">
                      <el-button size="small" text @click="patchNav(curNi, { icon: '' })">改 emoji</el-button>
                    </el-tooltip>
                  </div>
                </div>
                <div v-else class="nav-icon-picker">
                  <el-input
                    :model-value="curNav.icon"
                    placeholder="emoji 或点右侧选图"
                    maxlength="8"
                    @input="(v: string) => patchNav(curNi, { icon: v })"
                  />
                  <el-button size="small" class="nav-icon-picker__btn" @click="pickIcon(curNi)">素材库</el-button>
                </div>
                <!--
                  🔴 按 key 回写而不是行号（需求 5）：弹窗期间列表可能被排序/删除，
                     行号会漂移导致写错项。找不到对应 key 就放弃写入。
                -->
                <AssetPickerDialog
                  v-model="iconPickerVisible"
                  @select="(url: string) => {
                    const i = indexOfNavKey(pickingKey)
                    if (i >= 0) patchNav(i, { icon: url })
                    else ElMessage.warning('该入口已被删除，图片未写入')
                  }"
                />
              </div>
              <label class="nav-field">
                <span class="nav-field__label">文案</span>
                <el-input
                  :model-value="curNav.label"
                  placeholder="如：资料库"
                  maxlength="8"
                  @input="(v: string) => patchNav(curNi, { label: v })"
                />
              </label>
              <label class="nav-field nav-field--wide">
                <span class="nav-field__label">跳转路径</span>
                <!--
                  🔴 2026-10-06 裸 el-input → PathPickerField。
                  原来这里只能手打路径，打错没有任何提示，是「配了不跳转」的来源。
                  同文件下方「会员标签跳转路径」早就在用这个组件，这里复用不新增依赖。
                -->
                <PathPickerField
                  :model-value="curNav.url"
                  placeholder="/pages/... 或 /pkg-xxx/xxx/xxx"
                  @update:model-value="(v: string) => patchNav(curNi, { url: v })"
                />
              </label>
              <div class="nav-field nav-field--switch">
                <span class="nav-field__label">打开方式</span>
                <!--
                  🔴 2026-10-06 「页 / Tab」→ 明确文字。
                  原来用 el-switch 的 inline-prompt 显示单字「页」「Tab」，
                  是面向实现的缩写（对应字段 tab），用户要猜「页」指什么。
                  现在用下拉写全称，且默认值说清是什么。
                -->
                <el-select
                  :model-value="curNav.tab ? 'tab' : 'page'"
                  size="small"
                  @change="(v: string) => patchNav(curNi, { tab: v === 'tab' })"
                >
                  <el-option label="普通页面（当前页跳转）" value="page" />
                  <el-option label="底部导航页（Tab）" value="tab" />
                </el-select>
              </div>
            </div>
          </template>
        </SubItemList>
      </div>
      <div class="nav-actions">
        <!--
          🔴 2026-10-06 数量状态 + 去掉重复的「+ 入口」按钮。
          原来 SubItemList 内部已有一个「+ 添加入口」，面板底部又有一个「+ 入口」，
          两个功能重复；且**两处都各写一份 `>= 8`**，常量一改就漏。
          现在：新增入口只保留 SubItemList 内那一处（带上限禁用 + 原因提示），
          底部改成**纯状态区**，常显「3/8」，并说明还剩几个 / 为何不能加。
        -->
        <span class="nav-actions__count" :class="{ 'is-limit': navAtLimit }">
          已配置 <b>{{ navCountLabel }}</b>
        </span>
        <span v-if="navAtLimit" class="nav-actions__tip">
          已达上限 {{ NAV_MAX_ITEMS }} 个，删除一个后才能新增
        </span>
        <span v-else class="nav-actions__tip">还可新增 {{ NAV_MAX_ITEMS - navs.length }} 个</span>
        <!--
          🔴 「保存到首页配置」按钮已移除（2026-10-06）：
          它要求运营改完必须记得点，否则画布与真机都停在旧值 ——
          这是「配了没生效」的主要来源。现在 commitNavs 即时 emit + 节流写全局。
        -->
      </div>

      <el-alert title="连续阅读天数、头像、昵称来自当前登录用户，不能在这里填写。" type="info" :closable="false" show-icon style="margin-top: 12px" />
    </template>

    <template v-else-if="type === 'warm_authors'">
      <el-form-item label="区块标题">
        <el-input :model-value="data.title" placeholder="如：平台推荐" @input="emit('update', { title: $event })" />
      </el-form-item>
      <el-form-item label="更多文案">
        <el-input :model-value="data.more_text" placeholder="全部作者 ›" @input="emit('update', { more_text: $event })" />
      </el-form-item>
      <el-form-item label="跳转路径">
        <PathPickerField
          :model-value="data.more_url || '/pkg-content/author-list/author-list'"
          placeholder="/pkg-content/author-list/author-list"
          @update:model-value="(v: string) => emit('update', { more_url: v })"
        />
      </el-form-item>
      <el-form-item label="Tab 跳转">
        <el-switch :model-value="!!data.more_tab" @change="(v: boolean) => emit('update', { more_tab: v })" />
      </el-form-item>
      <el-form-item label="空态文案">
        <el-input
          :model-value="data.empty_text || ''"
          placeholder="暂无作者"
          @input="(v: string) => emit('update', { empty_text: v })"
        />
      </el-form-item>

      <!-- ============ 数据源模式分段器（V122） ============ -->
      <div class="wa-section">
        <div class="wa-section__head">
          <span class="wa-section__title">数据来源</span>
          <FieldHint
            text="手动挑选：从作者库勾选 1~8 位，头像/昵称/身份自动带出，路径自动绑定主页。动态聚合：按标签自动拉取作者库，新作者打上标签后首页自动出现，运营零维护。"
          />
        </div>
        <BuilderSegmented
          :model-value="sourceMode"
          :options="SOURCE_MODE_OPTIONS"
          block
          aria-label="作者数据源模式"
          @update:model-value="(v: string | number) => setSourceMode(String(v))"
        />
        <div class="wa-mode-note">{{ sourceModeHint }}</div>
      </div>

      <!-- ============ 模式 A：手动挑选 ============ -->
      <div v-if="sourceMode === 'manual'" class="wa-section">
        <div class="wa-section__head">
          <span class="wa-section__title">已选作者</span>
          <span class="wa-section__spacer" />
          <span class="wa-count">{{ manualAuthors.length }} / {{ AUTHOR_LIMIT }}</span>
        </div>

        <div v-if="!manualAuthors.length" class="wa-empty">
          还没选作者。点下方【从作者库选择】勾选，头像、昵称、身份、主页路径全部自动带出。
        </div>

        <ul v-else class="wa-plist">
          <li
            v-for="(a, i) in manualAuthors"
            :key="a.authorId || i"
            class="wa-pitem"
            :class="{ 'is-dragging': dragIndex === i }"
            draggable="true"
            @dragstart="onDragStart(i)"
            @dragover.prevent
            @drop="onDrop(i)"
            @dragend="onDragEnd"
          >
            <span class="wa-pitem__grip" title="拖拽调整顺序">⠿</span>
            <span class="wa-pitem__idx">{{ i + 1 }}</span>
            <img v-if="a.avatar" class="wa-pitem__ava" :src="a.avatar" alt="" />
            <span v-else class="wa-pitem__ava wa-pitem__ava--empty">{{ (a.nickname || '作').slice(0, 1) }}</span>
            <div class="wa-pitem__meta">
              <div class="wa-pitem__name">
                {{ a.nickname || '未命名作者' }}
                <el-tooltip v-if="a.authorId" :content="`已绑定作者库 #${a.authorId}，改档案不会自动同步（快照模式）`" placement="top">
                  <el-icon class="wa-pitem__link"><Link /></el-icon>
                </el-tooltip>
              </div>
              <div class="wa-pitem__role">
                <template v-if="customTitleOf(a)">
                  <s class="wa-pitem__orig">{{ a.title || '—' }}</s>
                  <span class="wa-pitem__arrow">→</span>
                  <b>{{ customTitleOf(a) }}</b>
                </template>
                <template v-else>{{ a.title || '未设身份' }}</template>
              </div>
            </div>
            <el-tooltip content="上移" placement="top">
              <el-button link :disabled="i === 0" @click="moveAuthor(i, -1)">↑</el-button>
            </el-tooltip>
            <el-tooltip content="下移" placement="top">
              <el-button link :disabled="i === manualAuthors.length - 1" @click="moveAuthor(i, 1)">↓</el-button>
            </el-tooltip>
            <el-tooltip content="移除" placement="top">
              <el-button link type="danger" aria-label="移除作者" @click="removeAuthor(i)">
                <el-icon><Delete /></el-icon>
              </el-button>
            </el-tooltip>
          </li>
        </ul>

        <button
          type="button"
          class="wa-add"
          :disabled="manualAuthors.length >= AUTHOR_LIMIT"
          @click="openAuthorPicker"
        >
          <span class="wa-add__plus">＋</span>
          <span>从作者库选择</span>
          <span class="wa-add__count">{{ manualAuthors.length }} / {{ AUTHOR_LIMIT }}</span>
        </button>

        <!-- 局部字段覆盖：只改首页展示，不动作者库档案 -->
        <template v-if="overrideTarget">
          <div class="wa-section__head wa-section__head--sub">
            <span class="wa-section__title">对外头衔微调</span>
            <FieldHint text="只改首页展示，不动作者库档案。留空 = 用作者库原头衔。" />
          </div>
          <div class="nav-field">
            <span class="nav-field__label">
              {{ overrideTarget.nickname }} 的展示头衔
            </span>
            <div class="wa-override">
              <el-input
                :model-value="customTitleOf(overrideTarget) || ''"
                :placeholder="overrideTarget.originTitle || overrideTarget.title || '如：合规主理人'"
                maxlength="24"
                @input="(v: string) => setCustomTitle(v)"
              />
              <el-button v-if="customTitleOf(overrideTarget)" link size="small" @click="setCustomTitle('')">还原</el-button>
            </div>
            <div class="nav-field__note">
              作者库原头衔：{{ overrideTarget.originTitle || overrideTarget.title || '未设置' }}
            </div>
          </div>
        </template>
      </div>

      <!-- ============ 模式 B：动态聚合 ============ -->
      <div v-else class="wa-section">
        <div class="wa-section__head">
          <span class="wa-section__title">聚合规则</span>
          <FieldHint text="按标签筛选作者库中的启用档案。标签在「内容管理 › 作者管理」里维护，打上标签即自动上榜。" />
        </div>

        <el-form-item label="作者标签">
          <el-select
            :model-value="dynamicConfig.tagIds"
            multiple
            collapse-tags
            collapse-tags-tooltip
            clearable
            placeholder="不选 = 全部作者（按下方规则取前N 位）"
            style="width: 100%"
            @update:model-value="(v: string[]) => patchDynamic({ tagIds: v || [] })"
          >
            <el-option v-for="t in authorTagOptions" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>

        <div v-if="!authorTagOptions.length" class="wa-empty wa-empty--tight">
          作者库里还没有任何标签。先到「作者管理」给作者打标签，这里才有筛选项。
        </div>

        <el-form-item label="排序规则">
          <el-radio-group
            :model-value="dynamicConfig.sortBy"
            @change="(v: string) => patchDynamic({ sortBy: v })"
          >
            <el-radio value="weight">权重优先</el-radio>
            <el-radio value="latest">最新入驻</el-radio>
            <el-radio value="article_count">内容最多</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="展示数量">
          <div class="wa-slider">
            <el-slider
              :model-value="dynamicConfig.limit"
              :min="3"
              :max="8"
              :step="1"
              :marks="{ 3: '3', 5: '5', 8: '8' }"
              @update:model-value="(v: number | number[]) => patchDynamic({ limit: Array.isArray(v) ? v[0] : v })"
            />
            <b class="wa-slider__val">{{ dynamicConfig.limit }} 位</b>
          </div>
        </el-form-item>

        <div class="wa-preview">
          <div class="wa-preview__head">
            <span>当前规则将拉出</span>
            <el-button link type="primary" size="small" @click="refreshAggregatePreview">刷新预览</el-button>
          </div>
          <div v-if="aggLoading" class="wa-empty wa-empty--tight">加载中…</div>
          <div v-else-if="!aggPreview.length" class="wa-empty wa-empty--tight">
            当前规则匹配不到作者。检查标签是否打对、或作者是否为「启用」状态。
          </div>
          <div v-else class="wa-preview__list">
            <div v-for="(p, i) in aggPreview" :key="p.id" class="wa-preview__item">
              <span class="wa-preview__idx">{{ i + 1 }}</span>
              <img v-if="p.avatarUrl" class="wa-preview__ava" :src="p.avatarUrl" alt="" />
              <span v-else class="wa-preview__ava wa-preview__ava--empty">{{ (p.name || '作').slice(0, 1) }}</span>
              <span class="wa-preview__name">{{ p.name }}</span>
              <span class="wa-preview__role">{{ p.title || '—' }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- ============ 招募位（组件全局配置，V122 解耦） ============ -->
      <div class="wa-section wa-section--recruit">
        <div class="wa-section__head">
          <span class="wa-section__title">招募位设置</span>
          <FieldHint
            text="招募位是列表末尾的常驻「＋」入口，与作者条目无关。开启后自动追加在所有真实作者之后，点击进招募页。"
          />
        </div>

        <div class="nav-field nav-field--inline">
          <span class="nav-field__label">末尾招募位</span>
          <el-switch
            :model-value="recruitmentSlot.enabled"
            @change="(v: boolean) => patchRecruit({ enabled: v })"
          />
          <span class="nav-field__note">{{ recruitmentSlot.enabled ? '已开启' : '已关闭' }}</span>
        </div>

        <template v-if="recruitmentSlot.enabled">
          <label class="nav-field">
            <span class="nav-field__label">主标文案</span>
            <el-input
              :model-value="recruitmentSlot.iconText || ''"
              placeholder="＋"
              maxlength="2"
              @input="(v: string) => patchRecruit({ iconText: v })"
            />
          </label>
          <label class="nav-field">
            <span class="nav-field__label">身份副标</span>
            <el-input
              :model-value="recruitmentSlot.label || ''"
              placeholder="招募中"
              maxlength="8"
              @input="(v: string) => patchRecruit({ label: v })"
            />
          </label>
          <el-form-item label="点击跳转">
            <div class="wa-recruit-actions">
              <el-button size="small" @click="applyRecruitPreset('apply')">创作者入驻申请</el-button>
              <el-button size="small" @click="applyRecruitPreset('intro')">招募说明长文</el-button>
            </div>
            <PathPickerField
              :model-value="recruitmentSlot.targetPath || ''"
              placeholder="/pkg-content/contribute/contribute"
              @update:model-value="(v: string) => patchRecruit({ targetPath: v })"
            />
            <div class="nav-field__note">当前：{{ recruitmentSlot.targetPath || '未配置（点击无跳转）' }}</div>
          </el-form-item>
        </template>
      </div>

      <BrandAuthorPickerModal
        v-model="authorPickerModalVisible"
        :value="pickedForModal"
        :max="AUTHOR_LIMIT"
        @confirm="onAuthorsPicked"
      />
    </template>

    <template v-else-if="type === 'warm_columns'">
      <BuilderFieldItem label="区块标题">
        <el-input :model-value="data.title" placeholder="精品专栏" @input="emit('update', { title: $event })" />
      </BuilderFieldItem>

      <BuilderFieldItem
        label="展示数量"
        hint="最多展示几个专栏卡。手动指定的专栏不足时会按实际数量渲染。"
      >
        <NumSliderRow
          :model-value="columnLimit"
          :min="1"
          :max="10"
          :step="1"
          :fallback="4"
          @update:model-value="(v: number) => emit('update', { limit: v })"
        />
      </BuilderFieldItem>

      <BuilderFieldItem
        label="获取方式"
        hint="自动拉取按下方排序规则取专栏；手动指定则只展示你勾选的那几个，顺序即展示顺序。"
      >
        <BuilderSegmented
          :model-value="columnFetchMode"
          :options="FETCH_MODE_OPTIONS"
          @update:model-value="onColumnFetchModeChange"
        />
      </BuilderFieldItem>

      <BuilderFieldItem v-if="columnFetchMode === 'auto'" label="排序规则">
        <el-select
          :model-value="columnSortBy"
          style="width: 100%"
          @change="(v: string) => emit('update', { sort_by: v })"
        >
          <el-option v-for="o in COLUMN_SORT_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
        <div class="ds-hint">{{ sortHint }}</div>
      </BuilderFieldItem>

      <BuilderFieldItem v-else label="指定专栏">
        <div class="picker-row">
          <el-input
            :model-value="columnSummary"
            readonly
            :placeholder="columnIds.length ? '' : '尚未指定，点击右侧挑选'"
          />
          <el-button size="small" @click="columnPickerOpen = true">挑选</el-button>
        </div>
        <div class="ds-hint">
          从商品库挑选「付费专栏」类型的商品。当前已选 <b>{{ columnIds.length }}</b> 个。
        </div>
      </BuilderFieldItem>

      <BuilderFieldItem label="更多文案">
        <el-input :model-value="data.more_text" placeholder="全部 ›" @input="emit('update', { more_text: $event })" />
      </BuilderFieldItem>
      <BuilderFieldItem label="跳转路径">
        <PathPickerField
          :model-value="data.more_url"
          @update:model-value="(v: string) => emit('update', { more_url: v })"
        />
      </BuilderFieldItem>
      <BuilderFieldItem label="Tab 跳转" hint="开启后跳到小程序底部 Tab 页，而不是普通页面。">
        <el-switch :model-value="!!data.more_tab" @change="(v: boolean) => emit('update', { more_tab: v })" />
      </BuilderFieldItem>

      <el-divider content-position="left">数据兜底</el-divider>

      <BuilderFieldItem
        label="无数据时隐藏"
        hint="小程序端拉到 0 个专栏时，整个区块直接不渲染（推荐开）。关闭则显示空状态文案。"
      >
        <el-switch
          :model-value="columnAutoHide"
          @change="(v: boolean) => emit('update', { auto_hide_when_empty: v })"
        />
      </BuilderFieldItem>
      <BuilderFieldItem
        v-if="!columnAutoHide"
        label="空态文案"
        hint="无数据且未开启隐藏时显示的提示语。"
      >
        <el-input
          :model-value="data.empty_text"
          placeholder="暂无专栏"
          maxlength="12"
          @input="emit('update', { empty_text: $event })"
        />
      </BuilderFieldItem>

      <BuilderFieldItem
        label="编辑期演示卡片"
        hint="装修器画布上没有真实专栏时，用预设封面与标题填充卡片，方便看排版效果。仅装修器生效，小程序端不会出现演示数据。"
      >
        <el-switch
          :model-value="columnPreviewMock"
          @change="(v: boolean) => emit('update', { preview_mock: v })"
        />
      </BuilderFieldItem>

      <ColumnPickerModal
        v-model="columnPickerOpen"
        :model-ids="columnIds"
        :max="10"
        @confirm="onColumnIdsConfirm"
      />
    </template>

    <template v-else-if="type === 'warm_feature'">
      <el-form-item label="空状态">
        <el-input :model-value="data.empty_text" placeholder="暂无精选内容" @input="emit('update', { empty_text: $event })" />
      </el-form-item>
      <el-alert title="精选封面与标题来自后台绑定的已发布内容。" type="info" :closable="false" show-icon />
    </template>

    <template v-else-if="type === 'warm_feed'">
      <el-form-item label="底部文案">
        <el-input :model-value="data.footer" @input="emit('update', { footer: $event })" />
      </el-form-item>
      <el-form-item label="阅读/点赞">
        <GridSegmented
          :model-value="feedStatsMode"
          :cols="1"
          aria-label="阅读点赞统计模式"
          :options="FEED_STATS_MODE_OPTIONS"
          @update:model-value="(v) => onFeedStatsMode(String(v))"
        />
      </el-form-item>
      <el-alert
        title="自动：长文用阅读数、笔记用点赞数，并写入系统 warm_home_config。手动：沿用 feed[].meta。内容编辑页可改阅读/点赞基数。"
        type="info"
        :closable="false"
        show-icon
      />
    </template>
  </el-form>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowRight, Delete, Link } from '@element-plus/icons-vue'
import { getConfigsSilent, updateConfigs } from '@/api/system'
import { get } from '@/api/request'
import AssetPickerDialog from '@/components/AssetPickerDialog.vue'
import FieldHint from '../FieldHint.vue'
import PathPickerField from '../PathPickerField.vue'
import BuilderSegmented from '../BuilderSegmented.vue'
import GridSegmented from '../GridSegmented.vue'
import BuilderFieldItem from '../BuilderFieldItem.vue'
import SubItemList from '../SubItemList.vue'
import NumSliderRow from './NumSliderRow.vue'
import ColumnPickerModal from '../ColumnPickerModal.vue'
import { COLUMN_SORT_OPTIONS, COLUMN_CONFIG_DEFAULTS } from '../columnConfig'
import BrandAuthorPickerModal, { type PickedAuthor } from '../BrandAuthorPickerModal.vue'
import { listAuthors, authorHomePath, type AuthorRecord, type AuthorAggregateItem } from '@/api/author'
import { fetchWarmHomeAggregate } from '@/api/warmHome'

/** 小程序端作者聚合列表接口（与后端 MpAuthorController 的 GET /api/v1/mp/authors 对齐） */
const MpAuthorListApi = '/api/v1/mp/authors'

export type WarmNavItem = {
  key?: string
  icon?: string
  label?: string
  url?: string
  tab?: boolean
}

/**
 * 手动模式下的作者条目（V122）。
 *
 * 与旧结构（key/name/role/avatar/url/apply）的差异：
 *   - 不再有 apply —— 招募位已解耦为组件级 recruitmentSlot，
 *     每条作者都带一个「是否招募位」开关本身就是语义冲突（不知道哪个才是）。
 *   - 新增 authorId / nickname / customTitle / originTitle / homePath：
 *     authorId 绑定作者库实体，homePath 由代码统一拼（不再让运营手写长路径），
 *     customTitle 只覆盖首页展示头衔，不动作者库档案。
 *   - 保留 name/role 作为读取时的兼容别名（老DSL 里是这两个 key）。
 */
export type WarmAuthorItem = {
  /** 作者库 ID（手填的历史数据可能没有） */
  authorId?: number | null
  /** 作者昵称（老数据 key = name） */
  nickname?: string
  name?: string
  /** 作者头像（老数据 key = avatar） */
  avatar?: string
  /** 作者库原头衔/身份（老数据 key = role） */
  title?: string
  role?: string
  /** 运营对本次首页展示的头衔覆盖 */
  customTitle?: string
  /** 记录作者库原头衔，供覆盖时显示「原值 → 新值」 */
  originTitle?: string
  /** 自动生成的主页路径 */
  homePath?: string
  url?: string
  /** 兼容旧版：旧招募位用 apply 标记，读取时迁移到 recruitmentSlot */
  apply?: boolean
  /** 内部稳定 key，用于列表渲染与拖拽定位（不参与业务语义） */
  key?: string
}



/**
 * 🔴 2026-10-06 修真实 Bug（本文件 6 处 `data.value?.xxx`）。
 *
 * `const { props: data } = defineProps(...)` 解构出的 `data` 是**普通对象**
 * （Vue 3.5 响应式解构），**不是 ref** → `data.value` 恒 undefined。
 *
 * 这一段（专栏/资料类区块的读取参数）因为用了 `?.`，**不抛错、只静默失效**：
 * limit / fetch_mode / sort_by / column_ids / auto_hide / preview_mock
 * 六项永远读到 undefined → 全部回退默认值 → 用户改了没反应，
 * 且控制台一条错都没有（比 PromoBannerProps 那个直接抛错更难查）。
 */
const { props: data, type } = defineProps<{ props: Record<string, any>; type?: string }>()
const emit = defineEmits<{ update: [value: Record<string, any>] }>()

const remoteFeedStatsMode = ref<'auto' | 'manual'>('auto')

/* ------------------------------------------------------------------ *
 * 品牌专栏（warm_columns）配置
 *
 * 真实数据源是 warm_home_config.columnProductIds（运营勾选的付费专栏商品 id 列表），
 * 原先面板只有标题与跳转 4 个字段，运营既不能调数量也不能选专栏，
 * 而生产该值恰好是 `[]` → 画布恒显「暂无专栏」。
 * ------------------------------------------------------------------ */

const FETCH_MODE_OPTIONS = [
  { value: 'auto', label: '自动拉取' },
  { value: 'manual', label: '手动指定' },
]

const columnLimit = computed(() => {
  const n = Number(data.limit ?? data.count)
  if (!Number.isFinite(n)) return COLUMN_CONFIG_DEFAULTS.limit
  return Math.min(10, Math.max(1, Math.round(n)))
})

const columnFetchMode = computed(() =>
  data.fetch_mode === 'manual' ? 'manual' : 'auto',
)

const columnSortBy = computed(() => {
  const v = String(data.sort_by || '')
  return v === 'hot' || v === 'manual' ? v : 'newest'
})

const sortHint = computed(
  () => COLUMN_SORT_OPTIONS.find((o) => o.value === columnSortBy.value)?.hint || '',
)

const columnIds = computed<number[]>(() =>
  (Array.isArray(data.column_ids) ? data.column_ids : []).map((x: any) => Number(x)).filter((x: number) => Number.isFinite(x)),
)

const columnSummary = computed(() =>
  columnIds.value.length ? `已指定 ${columnIds.value.length} 个专栏` : '',
)

const columnPickerOpen = ref(false)

const columnAutoHide = computed(() =>
  data.auto_hide_when_empty !== false,
)

/** 老 DSL 没有 preview_mock 键 → 默认开启（与 columnConfig.previewMockEnabled 同口径） */
const columnPreviewMock = computed(() => data.preview_mock !== false)

function onColumnFetchModeChange(v: string | number) {
  // 切到 manual 时给个明确落点：从 auto 语义下没有 column_ids，保留已有即可
  emit('update', { fetch_mode: String(v) })
}

function onColumnIdsConfirm(ids: number[]) {
  emit('update', {
    column_ids: ids,
    // 指定了专栏就说明运营想手动控，隐式切到 manual，避免选了却不生效
    fetch_mode: 'manual',
    // 指定的比展示数量多时自动抬高上限，否则运营会以为「勾了没生效」
    limit: Math.max(columnLimit.value, Math.min(10, ids.length || 1)),
  })
}

/*
 * 🔴 2026-10-06 22:30 **删掉** `inject(WARM_PREVIEW_VIEW_KEY, null)`。
 *
 * 上一轮我在这里「修」过一个 TypeError（`warmView.value?.navs` 报错），
 * 但那个修复方向是错的，本轮实测确认了两件事：
 *   ① `warmView` 本来就是 **Ref**（useWarmHomePreview 返回 `Ref<WarmPreviewView>`），
 *      `.value` 是正确写法 —— 我改成 `warmView?.navs` 反而读不到值。
 *   ② 更关键：provide 在 **CanvasArea.vue:305**，属性面板挂在 editor 层，
 *      **不在 CanvasArea 子树内** → Vue 的 provide/inject 沿组件树向下，
 *      跨兄弟子树拿不到 → 这里 `inject(...)` **恒为 null**。
 *      所以「面板拿画布那份 warmView」这条路**从一开始就不成立**。
 *
 * 真正的修法是面板自己拉同一份数据（见下方 `loadGlobalNavs`），
 * 与画布共用 `/api/v1/mp/home/warm` 这个接口。
 * 保留 import 只为类型清晰会误导后人，故一并移除。
 */

const navDraft = ref<WarmNavItem[]>([])
const navSaving = ref(false)
const navHydrated = ref(false)

/**
 * 当前正在编辑的导航项（模板里的 curNav / curNi 由此而来）。
 *
 * 来自 SubItemList 的 `active-change` 事件，**不用插槽作用域**：
 * 作用域只在展开区渲染时存在，且上游传 undefined 时解构会直接把面板打挂
 * （见模板里那段注释）。事件方式与插槽是否存在解耦，最稳。
 */
const activeNav = ref<{ item: any; index: number }>({ item: {}, index: 0 })
const curNav = computed<Partial<WarmNavItem>>(() => activeNav.value.item ?? {})
const curNi = computed(() => activeNav.value.index ?? 0)

const feedStatsMode = computed(() => {
  if (data.feed_stats_mode === 'manual' || data.feed_stats_mode === 'auto') {
    return data.feed_stats_mode
  }
  return remoteFeedStatsMode.value
})

/**
 * 🔴🔴 2026-10-06 22:30 修「画布有 8 个入口、面板却空白且新增被禁用」
 *
 * ### 根因（不是渲染坏了，是**面板与画布读的不是同一份数据**）
 *   · 画布 DslWarmBlock 读 `warmView.navs`：先取全局 `/api/v1/mp/home/warm`
 *     的 navs，再由 `mergeGreetFromBlocks` 用组件 `props.navs` 覆盖 → 有 8 条
 *   · 面板只读 `组件 props.navs`：组件没配 navs 就是空数组 → 走空态分支
 *   · 两者之间原本靠一个「保存到首页配置」按钮手动同步 → **平时永远不同步**
 *
 * ### 为什么原来「inject warmView」那条路走不通（本轮实测确认）
 *   `provide(WARM_PREVIEW_VIEW_KEY, ...)` 在 **CanvasArea.vue:305**，
 *   而属性面板挂在 editor 层，**不在 CanvasArea 的子树内** ——
 *   Vue 的 provide/inject 只沿组件树向下，跨兄弟子树拿不到。
 *   所以面板里 `inject(KEY, null)` **恒为 null**，
 *   `navs` 的全局回落分支实际上从未生效过（这就是面板一直空的原因）。
 *   ⚠️ 这也纠正了上一轮的误判：我曾把 `warmView.value?.navs` 改成
 *      `warmView?.navs`，那是**错的** —— warmView 本来就是 Ref，
 *      且真正的问题是 inject 根本拿不到。已改回 `.value` 语义并改为自主取数。
 *
 * ### 现在的做法：面板自己拉一次全局配置
 *   与画布**同一接口、同一字段**（`/api/v1/mp/home/warm` 的 `navs`），
 *   合并口径与 `mergeGreetFromBlocks` 完全一致：**组件 props.navs 优先，为空回落全局**。
 *   这样「面板看到的 = 画布看到的 = 真机看到的」。
 *
 * ⚠️ 两者都为空时**保持空列表**，不回落假数据 ——
 *   凭空写 5 条 DEFAULT_NAVS 进组件会被真机渲染出来，属于污染数据。
 */

/** 从全局配置读到的原始入口（画布同源）。null = 尚未加载 */
const globalNavs = ref<WarmNavItem[] | null>(null)
/** 全局读取失败提示（只提示一次，不刷屏） */
const globalNavsError = ref(false)

async function loadGlobalNavs() {
  try {
    const res = await fetchWarmHomeAggregate()
    const raw = (res as { data?: unknown })?.data ?? res
    const list = (raw as { navs?: unknown })?.navs
    globalNavs.value = Array.isArray(list)
      ? (list as any[]).slice(0, NAV_MAX_ITEMS).map(normalizeNav)
      : []
  } catch {
    // 拉不到就退化为「只看组件 props」，不阻断编辑
    globalNavs.value = null
    if (!globalNavsError.value) {
      globalNavsError.value = true
      ElMessage.warning('未能读取全局入口配置，下面显示的是本组件自己配置的入口')
    }
  }
}

const navs = computed<WarmNavItem[]>(() => {
  if (navDraft.value.length) return navDraft.value
  // ① 组件自有配置优先（与 mergeGreetFromBlocks 同口径）
  if (Array.isArray(data.navs) && data.navs.length) {
    return data.navs.slice(0, NAV_MAX_ITEMS).map((n: any, i: number) => normalizeNav(n, i))
  }
  // ② 回落全局配置（= 画布 DslWarmBlock 读的那一份）
  const fromGlobal = globalNavs.value
  if (Array.isArray(fromGlobal) && fromGlobal.length) {
    return fromGlobal.map((n, i) => normalizeNav(n, i))
  }
  return []
})

/** 当前生效来源：让运营一眼知道改的是哪一份（组件自定义 / 全局配置 / 未配置） */
const navSourceKind = computed(() => {
  if (navDraft.value.length) return 'block'
  if (Array.isArray(data.navs) && data.navs.length) return 'block'
  if (Array.isArray(globalNavs.value) && globalNavs.value.length) return 'global'
  return 'none'
})

const navSourceLabel = computed(() => {
  if (navDraft.value.length) return '组件自定义'
  if (Array.isArray(data.navs) && data.navs.length) return '组件自定义'
  if (Array.isArray(globalNavs.value) && globalNavs.value.length) return '全局首页配置'
  return '未配置'
})

/** 金刚区图标：支持素材库图片或 emoji 二选一 */
const iconPickerVisible = ref(false)
/** 正在挑图的那一条入口的稳定标识（key）—— 不用行号，见 pickIcon 注释 */
const pickingKey = ref('')

/* =====================================================================
 * warm_authors 作者区块（V122 重构）
 *
 * 改造前：authors 数组 + 每条内部藏一个 apply（招募位）开关，昵称/头像/身份全手打。
 *   → 与作者库脱节、跳转路径手写必 404、不知道哪个才是招募位。
 * 改造后：sourceMode 二选一 + recruitmentSlot 组件级配置。
 *   manual  = 弹窗勾选作者库，头像/昵称/身份/主页路径自动带出
 *   dynamic = 按标签+排序规则实时聚合，新作者打标签即自动上榜
 *
 * ⚠️ 本段落的规则必须与canvas 端 DslWarmBlock.vue 和小程序端
 *    dsl-warm-block.js 保持完全一致（三处都要改），否则画布与真机必分歧。
 * ===================================================================== */

const AUTHOR_LIMIT = 8

const SOURCE_MODE_OPTIONS = [
  { value: 'manual', label: '手动挑选' },
  { value: 'dynamic', label: '动态聚合' },
]

/** 手动模式下已选作者（内部统一成 WarmAuthorItem 形状，模板不用管别名） */
const manualAuthors = computed<WarmAuthorItem[]>(() => {
  const list = data.authors
  return Array.isArray(list) ? (list as WarmAuthorItem[]) : []
})

/**
 * 数据源模式。默认 manual —— 但历史草稿没写 sourceMode 且 authors 非空时，
 * 也按 manual 处理（向后兼容，见 migrateLegacyAuthors）。
 */
const sourceMode = computed<'manual' | 'dynamic'>(() => {
  const m = String((data as Record<string, unknown>).source_mode || '')
  return m === 'dynamic' ? 'dynamic' : 'manual'
})

const sourceModeHint = computed(() =>
  sourceMode.value === 'manual'
    ? '手动挑选：勾选作者库成员，头像/昵称/身份/主页路径自动带出，顺序可拖拽调整。'
    : '动态聚合：按标签与排序规则实时拉取作者库，新作者打上标签后首页自动出现，无需再手动维护。',
)

/** 招募位（组件全局配置） */
const recruitmentSlot = computed(() => {
  const raw = (data.recruitment_slot || {}) as Record<string, unknown>
  return {
    enabled: raw.enabled === true,
    iconText: String(raw.icon_text || ''),
    label: String(raw.label || ''),
    actionType: String(raw.action_type || 'link'),
    targetPath: String(raw.target_path || ''),
  }
})

/** 动态聚合配置，带默认值 */
const dynamicConfig = computed(() => {
  const raw = (data.dynamic_config || {}) as Record<string, unknown>
  const sortBy = String(raw.sort_by || 'weight')
  const limit = Number(raw.limit)
  return {
    tagIds: Array.isArray(raw.tag_ids) ? (raw.tag_ids as string[]) : [],
    sortBy: (sortBy === 'latest' || sortBy === 'article_count' ? sortBy : 'weight') as
      | 'weight'
      | 'latest'
      | 'article_count',
    limit: Number.isFinite(limit) ? Math.min(8, Math.max(3, Math.round(limit))) : 5,
  }
})

/* ---------- 兼容旧数据：is_recruit/apply → recruitmentSlot ---------- */

/**
 * 历史草稿兼容：旧结构 authors:[{name, avatar, apply, path}] 里 apply=true 的那条
 * 就是当年运营标的招募位。这里在读取时把它从作者列表里摘出来，喂给 recruitmentSlot，
 * 保证老页面打开后招募位仍在末尾、作者列表也不再混着「哪个是招募位」的困惑。
 *
 * 只读不写 —— 不在渲染期改DSL，避免「看一眼面板就把草稿改脏」。
 * 真正落库的迁移发生在下方 migrateLegacyAuthors（用户在面板操作时才触发）。
 */
const legacyRecruitMigrated = computed(() => {
  const list = Array.isArray(data.authors) ? (data.authors as WarmAuthorItem[]) : []
  const recruit = list.find((a) => a?.apply === true)
  if (!recruit) return null
  return { targetPath: String(recruit.url || '') }
})

/** 有效招募位配置：优先新字段，其次回落旧 apply 条目 */
const effectiveRecruit = computed(() => {
  if (recruitmentSlot.value.enabled || recruitmentSlot.value.targetPath) return recruitmentSlot.value
  const legacy = legacyRecruitMigrated.value
  if (legacy) {
    return { ...recruitmentSlot.value, enabled: true, targetPath: legacy.targetPath }
  }
  return recruitmentSlot.value
})

/* ---------- 作者库标签选项 ---------- */

const allAuthors = ref<AuthorRecord[]>([])

/** 作者库里出现过的全部标签（去重排序），供动态模式下拉多选 */
const authorTagOptions = computed(() => {
  const set = new Set<string>()
  allAuthors.value.forEach((a) => {
    String(a.tags || '')
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .forEach((t) => set.add(t))
  })
  return Array.from(set).sort()
})

async function loadAuthorTags() {
  try {
    const res: any = await listAuthors({ status: 1 })
    allAuthors.value = Array.isArray(res?.data) ? res.data : []
  } catch {
    allAuthors.value = []
  }
}

/* ---------- 动态聚合预览（画布上给运营看效果） ---------- */

const aggPreview = ref<AuthorAggregateItem[]>([])
const aggLoading = ref(false)

async function refreshAggregatePreview() {
  const cfg = dynamicConfig.value
  aggLoading.value = true
  try {
    const res: any = await get<any>(MpAuthorListApi, {
      tags: cfg.tagIds.join(','),
      sortBy: cfg.sortBy,
      limit: cfg.limit,
    })
    const rows = res?.data
    aggPreview.value = Array.isArray(rows) ? rows : rows?.records || []
  } catch (e: any) {
    aggPreview.value = []
    ElMessage.error(e?.message || '聚合预览加载失败')
  } finally {
    aggLoading.value = false
  }
}

/* ---------- 写操作 ---------- */

function setSourceMode(mode: string) {
  const patch: Record<string, unknown> = { source_mode: mode }
  // 首次切到 dynamic 时顺手迁移旧招募位，避免老页面切模式后招募位消失
  if (mode === 'dynamic') {
    migrateLegacyRecruit()
  }
  emit('update', patch)
}

/** 把旧 authors 里的 apply 条目迁到 recruitmentSlot（切模式/保存时触发一次） */
function migrateLegacyRecruit() {
  const legacy = legacyRecruitMigrated.value
  if (!legacy) return
  emit('update', {
    recruitment_slot: {
      enabled: true,
      icon_text: '＋',
      label: '招募中',
      action_type: 'link',
      target_path: legacy.targetPath,
    },
    // authors 里那条 apply 条目由 normalizeAuthors 过滤掉，这里一并提交干净列表
    authors: normalizeAuthors(data.authors),
  })
  ElMessage.info('已把旧招募位迁移到组件设置，作者列表已清理')
}

/** 过滤掉 apply 条目并补齐新字段别名 */
function normalizeAuthors(raw: unknown): WarmAuthorItem[] {
  const list = Array.isArray(raw) ? (raw as WarmAuthorItem[]) : []
  return list
    .filter((a) => a && a.apply !== true)
    .map((a, i) => {
      const nickname = String(a.nickname || a.name || '')
      const title = String(a.title || a.role || '')
      const authorId = a.authorId ? Number(a.authorId) : null
      return {
        ...a,
        authorId,
        nickname,
        name: nickname,
        avatar: String(a.avatar || ''),
        title,
        role: title,
        customTitle: String(a.customTitle || ''),
        originTitle: String(a.originTitle || title || ''),
        homePath: String(a.homePath || a.url || (authorId ? authorHomePath(authorId, nickname) : '')),
        apply: undefined,
        key: String(a.key || `author_${i}`),
      } as WarmAuthorItem
    })
}

function commitAuthors(next: WarmAuthorItem[]) {
  emit('update', { authors: next })
}

function patchAuthor(index: number, patch: Partial<WarmAuthorItem>) {
  const next = normalizeAuthors(data.authors)
  if (!next[index]) return
  next[index] = { ...next[index], ...patch }
  commitAuthors(next)
}

function moveAuthor(index: number, delta: number) {
  const next = normalizeAuthors(data.authors)
  const j = index + delta
  if (j < 0 || j >= next.length) return
  const tmp = next[index]
  next[index] = next[j]
  next[j] = tmp
  commitAuthors(next)
}

function removeAuthor(index: number) {
  const next = normalizeAuthors(data.authors)
  if (index < 0 || index >= next.length) return
  next.splice(index, 1)
  commitAuthors(next)
}

/* ---------- 拖拽排序 ---------- */

const dragIndex = ref(-1)

function onDragStart(i: number) {
  dragIndex.value = i
}

function onDrop(i: number) {
  const from = dragIndex.value
  if (from < 0 || from === i) return
  const next = normalizeAuthors(data.authors)
  const [item] = next.splice(from, 1)
  next.splice(i, 0, item)
  dragIndex.value = -1
  commitAuthors(next)
}

function onDragEnd() {
  dragIndex.value = -1
}

/* ---------- 头衔覆盖 ---------- */

/** 当前正在编辑覆盖值的作者：取第一个人（有覆盖值的优先），无覆盖值时给 null */
const overrideTarget = computed<WarmAuthorItem | null>(() => {
  const list = manualAuthors.value
  const withOverride = list.find((a) => String(a.customTitle || '').trim())
  return withOverride || null
})

function customTitleOf(a: WarmAuthorItem): string {
  return String(a?.customTitle || '').trim()
}

function setCustomTitle(v: string) {
  const target = overrideTarget.value
  if (!target) return
  const idx = manualAuthors.value.indexOf(target)
  if (idx < 0) return
  patchAuthor(idx, { customTitle: String(v || '').trim() })
}

/* ---------- 弹窗选择 ---------- */

/**
 * 喂给弹窗的已选列表（做一次形状适配）。
 * 弹窗只关心「勾了谁、叫什么、长什么样、主页在哪」，
 * 不需要知道 customTitle / originTitle 这些面板侧字段。
 */
const pickedForModal = computed<PickedAuthor[]>(() =>
  manualAuthors.value.map((a) => ({
    authorId: Number(a.authorId || 0),
    nickname: String(a.nickname || a.name || ''),
    avatar: String(a.avatar || ''),
    title: String(a.title || a.role || ''),
    originTitle: String(a.originTitle || a.title || a.role || ''),
    homePath: String(a.homePath || ''),
  })),
)

const authorPickerModalVisible = ref(false)

function openAuthorPicker() {
  authorPickerModalVisible.value = true
}

function onAuthorsPicked(list: PickedAuthor[]) {
  commitAuthors(
    list.map((p) => ({
      authorId: p.authorId,
      nickname: p.nickname,
      name: p.nickname,
      avatar: p.avatar,
      title: p.title,
      role: p.title,
      originTitle: p.originTitle || p.title,
      customTitle: '',
      homePath: p.homePath,
    })),
  )
  ElMessage.success(`已选 ${list.length} 位作者，头像/昵称/身份/主页路径自动带出`)
}

/* ---------- 招募位 ---------- */

/**
 * 招募位字段名映射：面板内部（computed / 事件参数）用 camelCase，
 * 落库到 recruitment_slot 用 snake_case。
 *
 * 🔴 这里的映射不能省。之前 patch 直接 `...patch`，而调用方传的是 camelCase
 * （`{ targetPath }`），spread 会把 `targetPath` 当成一个**额外的新键**塞进去，
 * 而 `target_path` 仍保留旧值 —— computed 只读 `raw.target_path`，
 * 于是预设按钮点了没有任何反应，底部一直显示「未配置（点击无跳转）」。
 */
const RECRUIT_FIELD_MAP: Record<string, string> = {
  enabled: 'enabled',
  iconText: 'icon_text',
  label: 'label',
  actionType: 'action_type',
  targetPath: 'target_path',
}

function patchRecruit(patch: Record<string, unknown>) {
  const cur = effectiveRecruit.value
  const slot: Record<string, unknown> = {
    enabled: cur.enabled,
    icon_text: cur.iconText,
    label: cur.label,
    action_type: cur.actionType,
    target_path: cur.targetPath,
  }
  // 先把 camelCase 键翻译成 snake_case，再落到 slot 上（而不是直接 spread patch）
  Object.entries(patch).forEach(([key, value]) => {
    const snakeKey = RECRUIT_FIELD_MAP[key] || key
    slot[snakeKey] = value
  })
  emit('update', { recruitment_slot: slot })
}

/**
 * 招募位预设路由。
 * 🔴 这里的路径必须与小程序 app.json subPackages 中真实登记的页面一致。
 * 原先写的 `/pkg-content/author-apply/author-apply` 与 `/pkg-content/author-list/author-list`
 * 里前者根本不存在（目录和 app.json 均无此页），配上去点了也只会跳失败。
 * 现改为：入驻申请 → contribute（页内文案即「创作者申请」，含申请状态与审核流），
 * 招募说明 → author-list（作者列表页）。
 */
const RECRUIT_PRESETS: Record<string, { path: string; label: string }> = {
  apply: { path: '/pkg-content/contribute/contribute', label: '入驻申请' },
  intro: { path: '/pkg-content/author-list/author-list', label: '招募说明' },
}

function applyRecruitPreset(kind: string) {
  const preset = RECRUIT_PRESETS[kind]
  if (!preset) return
  patchRecruit({ targetPath: preset.path, actionType: 'link', enabled: true })
}

function patchDynamic(patch: Record<string, unknown>) {
  const cur = dynamicConfig.value
  emit('update', {
    dynamic_config: {
      tag_ids: cur.tagIds,
      sort_by: cur.sortBy,
      limit: cur.limit,
      ...patch,
    },
  })
}

/* ---------- 进入面板时按需拉数据 ---------- */

watch(
  () => [sourceMode.value, dynamicConfig.value.tagIds.join(','), dynamicConfig.value.sortBy, dynamicConfig.value.limit],
  () => {
    if (sourceMode.value !== 'dynamic') return
    if (!authorTagOptions.value.length && !allAuthors.value.length) loadAuthorTags()
    refreshAggregatePreview()
  },
  { immediate: true },
)

/** 是否是图片图标：素材库图片一律以 /uploads/ 开头（相对路径），emoji 则不是 */
function isImageIcon(icon: unknown): boolean {
  const s = String(icon || '').trim()
  return s.startsWith('/uploads/') || /^https?:\/\//i.test(s)
}

/**
 * 打开素材库时**记住入口的稳定标识（key）**，而不是行号。
 *
 * 🔴 2026-10-06 22:40 需求 5：原来存的是 `pickingIndex`（位置下标）。
 *    素材库弹窗开着的时候，用户仍能点面板上的上移/下移/删除 ——
 *    列表一变，**下标就指向别的入口了**，选完图会写进错误的那一行
 *    （表现为「我给第 3 个换了图，结果变的是第 5 个」）。
 *    用 key 绑定则无论怎么排序/删除都对得上同一条。
 */
function pickIcon(index: number) {
  pickingKey.value = String(navs.value[index]?.key || `idx_${index}`)
  iconPickerVisible.value = true
}

/** 按 key 找当前下标；找不到（该项已被删除）时返回 -1，调用方据此放弃写入 */
function indexOfNavKey(key: string): number {
  return navs.value.findIndex((n) => String(n.key) === key)
}

function parseWarmHomeConfig(raw: string) {
  try {
    const obj = JSON.parse(raw || '{}')
    return obj && typeof obj === 'object' ? obj as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

/**
 * 金刚区入口数量上限。
 * 🔴 原来这个 8 散落在**四处**（按钮 disabled / 满额提示文案 / addNav 早退 / 建议文案），
 *    改一处漏三处 → 上限与实际行为对不上。抽成常量，模板与逻辑共用。
 * 📌 与 categoryNavSchema 的 CATEGORY_NAV_MAX_ITEMS 同一套模式（那里还有 slice normalize）。
 */
const NAV_MAX_ITEMS = 8

/** 是否已达上限（新增按钮据此禁用） */
const navAtLimit = computed(() => navs.value.length >= NAV_MAX_ITEMS)

/** 数量状态徽标：「3/8」，达上限时给出原因 */
const navCountLabel = computed(() => `${navs.value.length}/${NAV_MAX_ITEMS}`)

function normalizeNav(n: any, i: number): WarmNavItem {
  return {
    key: String(n?.key || `nav_${i}`),
    icon: String(n?.icon || ''),
    label: String(n?.label || ''),
    url: String(n?.url || ''),
    tab: !!n?.tab,
  }
}

/**
 * 规范化整份入口列表。
 * 🔴 补 `slice(0, NAV_MAX_ITEMS)`：原来只在 UI 层拦（addNav 早退 + 按钮 disabled），
 *    脏数据 / 历史数据 / 接口回填都可能超过 8 条 → 面板列出 9 条却写着「最多 8 个」，
 *    用户无从判断该删哪一条。normalize 层兜底才能保证「显示即合法」。
 */
function normalizeNavList(raw: any): WarmNavItem[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, NAV_MAX_ITEMS).map(normalizeNav)
}

/**
 * 🔴 2026-10-06 改即时双向绑定。
 *
 * 原来必须点「保存到首页配置」才写全局 —— 改完画布不动、真机不动，
 * 运营会以为「配了没生效」。现在：
 *   1. 立刻 emit update → 画布即时变，且进撤销历史（emit 走 store 的 commitHistory）
 *   2. 节流 600ms 异步写回 warm_home_config → 真机下次打开生效
 *
 * ⚠️ **节流是必需的**：拖拽排序 / 连续输入会高频触发，
 * 不节流会打爆接口（且真机端与画布的最终态可能取到中间值）。
 * ⚠️ **写全局失败不阻塞编辑**：真机同步是「稍后生效」，面板/画布已即时更新，
 * 失败只提示一次即可，不能回滚用户的编辑。
 */
/** 节流定时器；null = 当前没有待同步任务 */
let navSyncTimer: ReturnType<typeof setTimeout> | null = null
/** 是否正在同步到小程序端（模板用来显示「同步中…」） */
const navSyncPending = ref(false)

function scheduleNavSync(list: WarmNavItem[]) {
  if (navSyncTimer) clearTimeout(navSyncTimer)
  navSyncTimer = setTimeout(async () => {
    navSyncTimer = null
    try {
      const payload = list.map((n) => ({ ...n }))
      const { hit, cfg } = await loadWarmHomeHit()
      cfg.navs = payload
      await updateConfigs([{
        configKey: 'warm_home_config',
        configValue: JSON.stringify(cfg),
        configGroup: hit?.configGroup || hit?.config_group || 'miniapp',
        description: hit?.description || '暖阁首页配置',
      }])
      navSyncPending.value = false
    } catch (e: any) {
      navSyncPending.value = false
      // 🔴 只提示一次，不回滚：面板与画布已是新态，真机下次打开会重新拉
      ElMessage.warning(e?.message || '已改到画布，但同步到小程序端失败，请稍后重试')
    }
  }, 600)
}

function commitNavs(next: WarmNavItem[]) {
  navDraft.value = next.map((n, i) => normalizeNav(n, i))
  // 1) 即时更新画布（并派发撤销历史）
  emit('update', { navs: navDraft.value.map((n) => ({ ...n })) })
  // 2) 节流写回全局配置（真机生效）
  navSyncPending.value = true
  scheduleNavSync(navDraft.value)
}

function patchNav(index: number, patch: Partial<WarmNavItem>) {
  const next = navs.value.map((n, i) => (i === index ? { ...n, ...patch } : { ...n }))
  commitNavs(next)
}

function moveNav(index: number, delta: number) {
  const next = navs.value.map((n) => ({ ...n }))
  const j = index + delta
  if (j < 0 || j >= next.length) return
  const tmp = next[index]
  next[index] = next[j]
  next[j] = tmp
  commitNavs(next)
}

function removeNav(index: number) {
  if (navs.value.length <= 1) {
    // 🔴 原来静默 return：按钮可点、点了没反应、也没提示，
    //    用户会以为按钮坏了。至少给一次明确告知。
    ElMessage.warning('至少保留 1 个入口；如需清空，请在「显示导航」里关闭金刚区。')
    return
  }
  commitNavs(navs.value.filter((_, i) => i !== index))
}

function addNav() {
  // 用常量而不是字面量，避免「文案说 8、代码写 10」这类漂移
  if (navAtLimit.value) {
    ElMessage.warning(`最多 ${NAV_MAX_ITEMS} 个入口，请先删除一个再新增。`)
    return
  }
  commitNavs([
    ...navs.value.map((n) => ({ ...n })),
    { key: `nav_${Date.now().toString(36)}`, icon: '⭐', label: '新入口', url: '/pages/index/index', tab: false },
  ])
}

async function loadWarmHomeHit() {
  const res = await getConfigsSilent()
  const rows = Array.isArray(res) ? res : ((res as any)?.data || [])
  const hit = (rows as any[]).find((r) => (r.configKey || r.config_key) === 'warm_home_config')
  const cfg = parseWarmHomeConfig(String(hit?.configValue || hit?.config_value || ''))
  return { hit, cfg }
}

async function loadFeedStatsMode() {
  try {
    const { cfg } = await loadWarmHomeHit()
    remoteFeedStatsMode.value = cfg.feedStatsMode === 'manual' ? 'manual' : 'auto'
  } catch {
    remoteFeedStatsMode.value = 'auto'
  }
}

async function hydrateNavs() {
  if (navHydrated.value) return
  try {
    if (Array.isArray(data.navs) && data.navs.length) {
      navDraft.value = data.navs.map((n: any, i: number) => normalizeNav(n, i))
      navHydrated.value = true
      return
    }
    // 🔴 2026-10-06 22:30 改用**画布同源接口** `/api/v1/mp/home/warm` 的 navs，
    // 而不是自己解 warm_home_config。
    //
    // 为什么：画布 DslWarmBlock 读的是 `fetchWarmHomeAggregate()` 的 navs
    // （经 buildWarmPreviewView + mergeGreetFromBlocks）；
    // 面板原来读的是 `system/configs` 里裸的 warm_home_config.navs ——
    // **两者可能不一致**（聚合层会做 label 归一、内容合并等加工），
    // 于是出现「面板 0 条 / 画布 8 条」这类对不上的现象。
    // 现在两边读同一个接口的同一个字段，口径必然一致。
    await loadGlobalNavs()
    if (Array.isArray(globalNavs.value) && globalNavs.value.length) {
      navDraft.value = globalNavs.value.map((n, i) => normalizeNav(n, i))
      // ⚠️ 这里**不** emit 到组件：面板展示全局入口不等于组件要接管它。
      // 用户一旦增删改，commitNavs 才写入 props.navs（= 显式接管）。
      // 若这里就 emit，运营只是「看了一眼」就把全局配置固化进组件，
      // 之后全局改值本页不跟随 —— 反而制造新的不一致。
    }
    // 🔴 2026-10-06：这里**不再**回落 DEFAULT_NAVS。
    // 原来往 navDraft 塞 5 条假数据，会随下次 commit 一起写进组件 props，
    // 真机上就出现「我没配过的入口」—— 凭空造数据属于污染。
    // 现在：两者都空就保持空列表，面板给明确空态与「从全局导入」入口。
  } catch {
    // 拉取失败保持空，不猜
  } finally {
    navHydrated.value = true
  }
}


const FEED_STATS_MODE_OPTIONS = [
  { value: 'auto', label: '自动（内容真实数）' },
  { value: 'manual', label: '手动（配置 meta）' },
]

async function onFeedStatsMode(v: string) {
  const mode = v === 'manual' ? 'manual' : 'auto'
  emit('update', { feed_stats_mode: mode })
  try {
    const { hit, cfg } = await loadWarmHomeHit()
    cfg.feedStatsMode = mode
    await updateConfigs([{
      configKey: 'warm_home_config',
      configValue: JSON.stringify(cfg),
      configGroup: hit?.configGroup || hit?.config_group || 'miniapp',
      description: hit?.description || '暖阁首页配置',
    }])
    remoteFeedStatsMode.value = mode
    ElMessage.success(mode === 'auto' ? '已改为自动真实数据' : '已改为手动 meta')
  } catch (e: any) {
    ElMessage.error(e?.message || '保存失败')
  }
}

watch(() => data.navs, (v) => {
  if (!navHydrated.value) return
  if (Array.isArray(v) && v.length) {
    navDraft.value = v.map((n: any, i: number) => normalizeNav(n, i))
  }
})

onBeforeUnmount(() => {
  if (navSyncTimer) {
    clearTimeout(navSyncTimer)
    navSyncTimer = null
  }
})

onMounted(() => {
  if (type === 'warm_feed') loadFeedStatsMode()
  if (type === 'warm_greet') hydrateNavs()
})
</script>

<style scoped>
.ds-hint {
  color: #8a93a3;
  font-size: 12px;
  line-height: 1.4;
  margin: 0 0 10px;

  b {
    color: #c2410c;
  }
}

/* 只读摘要 + 右侧「挑选」按钮（手动指定专栏等弹窗选择型字段复用） */
.picker-row {
  display: flex;
  gap: 6px;
  align-items: center;
  width: 100%;
}
/* 金刚区入口：每个入口一张卡片，字段用栅格对齐，避免原来 flex-wrap 换行后
   「图标/文案」和「路径/开关」错位、看不出哪几个字段属于同一条入口 */
.nav-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.nav-item {
  padding: 8px 10px 10px;
  background: var(--wb-soft, #f8fafc);
  border: 1px solid var(--wb-line, #e5eaf3);
  border-radius: 8px;
}
.nav-item__head {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 8px;
}
.nav-item__idx {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  background: var(--color-primary, #002fa7);
  border-radius: 50%;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}
.nav-item__title {
  color: var(--color-ink, #172033);
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nav-item__spacer {
  flex: 1;
}
.nav-item__grid {
  display: grid;
  /*
   * 🔴 2026-10-06 22:40 改两列 + 路径独占整行。
   *
   * 原来是 4 列 `148px 84px minmax(96px,1fr) 58px`：
   * 在 380px 的属性面板里减去 3 个固定列 + 3 个 gap，路径只剩约 96px ——
   * `/pkg-content/content-list/content-list` 这种真实路径
   * **只能看到 `/pkg-cont…`**，用户无法确认自己填的是哪条路径，
   * 也不利于横向对比多条入口。
   *
   * 现在：第一行「图标 + 文案」，第二行「跳转路径」整行，
   * 第三行「打开方式」。窄面板（≤460px）退化为单列，不产生横向溢出。
   */
  grid-template-columns: 132px minmax(0, 1fr);
  gap: 8px;
  align-items: end;
}
/* 跳转路径：独占一整行（4 列布局时它只剩 ~96px，长路径看不全） */
.nav-item__grid > .nav-field--wide {
  grid-column: 1 / -1;
}

.nav-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.nav-field__label {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--text-muted, #94a3b8);
  font-size: 11px;
  line-height: 1.2;
}
/* 图标控件：emoji 输入与素材库图片预览共用一个紧凑容器 */
.nav-icon-picker {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.nav-icon-picker :deep(.el-input) {
  min-width: 0;
  flex: 1;
}
/* emoji 直接以文字渲染；图片图标固定 22×22 方形预览，超出部分裁切 */
.nav-icon-picker__preview {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  border: 1px solid var(--wb-line, #e5eaf3);
  border-radius: 4px;
  object-fit: cover;
  background: #fff;
}
.nav-icon-picker__actions {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.nav-icon-picker__actions :deep(.el-button) {
  padding: 5px 7px;
  font-size: 12px;
}
.nav-icon-picker__btn {
  flex-shrink: 0;
  padding: 5px 7px !important;
  font-size: 12px !important;
}
.nav-field--switch :deep(.el-switch) {
  margin-top: 1px;
}
.nav-icon-picker__preview--round {
  border-radius: 50%;
}
/* 作者头像放大到 30px，折叠列表里的小圆标也用同一尺寸，视觉一致 */
.nav-icon-picker__preview--lg {
  width: 30px;
  height: 30px;
}
.nav-icon-picker__preview--empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #a1897a;
  font-size: 12px;
  font-weight: 700;
}

/* ============ 作者区专属 ============ */
.wa-section {
  margin-top: 4px;
  padding-top: 10px;
  border-top: 1px solid var(--wb-line, #e5eaf3);
}
.wa-section__head {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 8px;
}
.wa-section__title {
  color: var(--color-ink, #172033);
  font-size: 13px;
  font-weight: 600;
}
.wa-section__spacer {
  flex: 1;
}
.wa-collapse-all {
  font-size: 12px;
  padding: 0;
}
/* 招募位是组件级设置，视觉上与作者列表分区 */
.wa-section--recruit {
  background: #fbf8f4;
  border-color: var(--wb-line, #e8dfd3);
}
.wa-section__head--sub {
  margin-top: 12px;
}
.wa-mode-note {
  margin-top: 8px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--text-muted, #94a3b8);
}
.wa-count {
  flex: none;
  font-size: 12px;
  color: var(--text-muted, #94a3b8);
}
/* 空态：告诉运营下一步该干什么，而不是只显示空白 */
.wa-empty {
  padding: 14px 10px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-muted, #94a3b8);
  text-align: center;
  background: #fbf8f4;
  border: 1px dashed var(--wb-line, #e8dfd3);
  border-radius: 8px;
}
.wa-empty--tight {
  padding: 10px 8px;
  margin-top: 4px;
}
/* 已选作者卡片流 */
.wa-plist {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 0;
  padding: 0;
  list-style: none;
}
.wa-pitem {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 7px 8px;
  background: #fff;
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 8px;
  cursor: grab;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.wa-pitem:hover {
  border-color: var(--el-color-primary, #c08e6e);
}
.wa-pitem.is-dragging {
  opacity: 0.5;
  border-style: dashed;
}
.wa-pitem__grip {
  flex: none;
  font-size: 13px;
  color: #c3b6a6;
  cursor: grab;
}
.wa-pitem__idx {
  flex: none;
  width: 14px;
  font-size: 11px;
  color: #b3a595;
  text-align: center;
}
.wa-pitem__ava {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--wb-line, #e8dfd3);
}
.wa-pitem__ava--empty {
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  color: #a1897a;
}
.wa-pitem__meta {
  flex: 1;
  min-width: 0;
}
.wa-pitem__name {
  display: flex;
  gap: 4px;
  align-items: center;
  font-size: 13px;
  font-weight: 600;
  color: var(--wb-ink, #2a1f17);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wa-pitem__link {
  flex: none;
  font-size: 12px;
  color: var(--el-color-primary, #c08e6e);
}
.wa-pitem__role {
  display: flex;
  gap: 4px;
  align-items: center;
  font-size: 11px;
  color: var(--text-muted, #94a3b8);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 覆盖前的原值划掉，让「覆盖了什么」一眼可见 */
.wa-pitem__orig {
  color: #b3a595;
}
.wa-pitem__arrow {
  color: #c3b6a6;
}
.wa-override {
  display: flex;
  gap: 6px;
  align-items: center;
}
/* 动态聚合预览 */
.wa-preview {
  margin-top: 10px;
  padding: 8px 10px;
  background: #fbf8f4;
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 8px;
}
.wa-preview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--wb-ink, #2a1f17);
}
.wa-preview__list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.wa-preview__item {
  display: flex;
  gap: 6px;
  align-items: center;
  font-size: 12px;
}
.wa-preview__idx {
  flex: none;
  width: 14px;
  color: #b3a595;
  text-align: center;
}
.wa-preview__ava {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border-radius: 50%;
  object-fit: cover;
}
.wa-preview__ava--empty {
  display: grid;
  place-items: center;
  font-size: 10px;
  font-weight: 700;
  color: #a1897a;
  background: #fff;
  border: 1px solid var(--wb-line, #e8dfd3);
}
.wa-preview__name {
  flex: 1;
  min-width: 0;
  color: var(--wb-ink, #2a1f17);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wa-preview__role {
  flex: none;
  color: var(--text-muted, #94a3b8);
}
/* 滑块 + 数值 */
.wa-slider {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
}
.wa-slider :deep(.el-slider) {
  flex: 1;
}
.wa-slider__val {
  flex: none;
  width: 40px;
  font-size: 12px;
  color: var(--wb-ink, #2a1f17);
}
.wa-recruit-actions {
  display: flex;
  gap: 6px;
  margin-bottom: 6px;
}
/* 开关与文字同一行，省一行高度又不显拥挤 */
.nav-field--inline {
  flex-direction: row;
  align-items: center;
  gap: 8px;
}
.nav-field__note {
  color: var(--text-muted, #94a3b8);
  font-size: 11px;
}
/* 主操作：占满整行的浅虚线框 */
.wa-add {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 30px;
  padding: 0 10px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-color-primary, #c08e6e);
  background: color-mix(in srgb, var(--el-color-primary, #c08e6e) 5%, #fff);
  border: 1px dashed color-mix(in srgb, var(--el-color-primary, #c08e6e) 45%, #fff);
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.wa-add:hover:not(:disabled) {
  background: color-mix(in srgb, var(--el-color-primary, #c08e6e) 11%, #fff);
  border-color: var(--el-color-primary, #c08e6e);
}
.wa-add:disabled {
  color: var(--text-muted, #94a3b8);
  background: transparent;
  border-color: var(--wb-line, #e5eaf3);
  cursor: not-allowed;
}
.wa-add__plus {
  font-size: 14px;
  line-height: 1;
}
.wa-add__count {
  margin-left: auto;
  font-size: 11px;
  font-weight: 400;
  color: var(--text-muted, #94a3b8);
}
.nav-actions--author {
  align-items: center;
}
.nav-actions__spacer {
  flex: 1;
}
/* 窄侧栏：退化为单列，仍保持「一条入口一块卡片」的分组感 */
@media (max-width: 460px) {
  .nav-item__grid {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 6px;
  }
  .nav-field--wide,
  .nav-field--switch {
    grid-column: 1 / -1;
  }
  /* 窄屏下开关与标签并排，省一行高度 */
  .nav-field--switch {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
  .nav-field--switch .nav-field__label {
    order: -1;
  }
}

.nav-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

/* ---------------- 金刚区：来源标识 + 按钮区（2026-10-06） ---------------- */
.nav-source {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 5px;
}

.nav-source__label {
  color: #a89c8d;
  font-size: 11px;
}

.nav-source__value {
  padding: 1px 7px;
  font-size: 11px;
  line-height: 1.6;
  border-radius: 999px;
  border: 1px solid transparent;
}

/* 组件自定义 = 主色（可编辑的本组件级配置） */
.nav-source__value.is-block {
  color: var(--el-color-primary, #c08e6e);
  background: color-mix(in srgb, var(--el-color-primary, #c08e6e) 10%, #fff);
  border-color: color-mix(in srgb, var(--el-color-primary, #c08e6e) 40%, #e8e2d9);
}

/* 全局配置 = 中性灰（提示这份改动会写到全局，影响所有首页） */
.nav-source__value.is-global {
  color: #64748b;
  background: #f1f5f9;
  border-color: #dfe5ec;
}

.nav-source__value.is-none {
  color: #a89c8d;
  background: #faf8f5;
  border-color: #ece5db;
}

.nav-source__sync {
  color: #a89c8d;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.nav-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 8px;
}

/* 数量状态徽标：常显「已配置 3/8」，达上限转强调色 */
.nav-actions__count {
  color: var(--text-secondary, #6b5b4e);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}
.nav-actions__count b {
  color: var(--text, #2a1f17);
  font-weight: 600;
}
.nav-actions__count.is-limit b {
  color: var(--el-color-primary, #b4430f);
}

.nav-actions__tip {
  color: var(--text-muted, #a1897a);
  font-size: 11px;
}

/* 行内互斥说明（跟在开关右边，不另起一行占版面） */
.ds-inline-note {
  margin-left: 8px;
  color: var(--text-muted, #a1897a);
  font-size: 11px;
  line-height: 1.4;
}

/* 「当前实际显示什么」：把隐式的 v-if/v-else-if 优先级摊开给用户看 */
.ds-effect-note {
  margin: -4px 0 10px;
  padding: 6px 9px;
  color: var(--text-secondary, #6b5b4e);
  font-size: 11.5px;
  line-height: 1.5;
  background: var(--wb-soft, #fbf8f4);
  border-left: 2px solid var(--el-color-primary, #b4430f);
  border-radius: 0 5px 5px 0;
}
.ds-effect-note b {
  color: var(--text, #2a1f17);
}
.ds-effect-note.is-off {
  border-left-color: var(--border-strong, #d6c8b6);
}

</style>
