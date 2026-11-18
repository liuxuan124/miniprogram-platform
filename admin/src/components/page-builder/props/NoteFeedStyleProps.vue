<template>
  <div class="nfp-style">

      <div class="nfp-sec">
        <div class="nfp-sec__head">
          <span class="nfp-sec__title">① 内容类型页签</span>
          <span class="nfp-sec__hint">第一行 · 切换笔记形式</span>
        </div>
        <el-form label-width="76px" size="small">
          <el-form-item label="页签字号">
            <NumSliderRow
              :model-value="cfg.tab_font_size"
              :min="TAB_FONT_SIZE.min"
              :max="TAB_FONT_SIZE.max"
              :step="TAB_FONT_SIZE.step"
              @update:model-value="(v: number) => patch({ tab_font_size: v })"
            />
          </el-form-item>
          <el-form-item label="选中高亮">
            <GridSegmented
              :model-value="cfg.tab_active_style"
              :options="TAB_ACTIVE_OPTS"
              :cols="3"
              aria-label="选中高亮形态"
              @update:model-value="(v) => patch({ tab_active_style: v })"
            />
          </el-form-item>
          <!--
            🔴 2026-10-07 继承来源可视化。
            留空 = 跟随主题主色，但原来只写「留空 = 跟随激活主色」，
            面板回显一片空白 → 运营以为「没设置」，而画布明明是主题红。
            现在把**继承来源**与**当前有效色**直接显示出来。
          -->
          <el-form-item label="激活主色">
            <ColorPickerField
              :model-value="cfg.tab_active_color"
              label=""
              :predefine="BRAND_PALETTE"
              :hint="activeColorHint"
              @update:model-value="(v: string) => patch({ tab_active_color: v })"
            />
            <el-button size="small" text @click="patch({ tab_active_color: '' })">跟随主题色</el-button>
          </el-form-item>
        </el-form>
      </div>

      <!-- ============ 导航区背景（2026-10-06 新增） ============
           此前整片导航区与两层底色全部硬编码在渲染器里，
           截图里「包住两层导航的白底」换主题时只能改代码。 -->
      <div class="nfp-sec">
        <div class="nfp-sec__head">
          <span class="nfp-sec__title">两层导航容器</span>
          <span class="nfp-sec__hint">包住第一行与第二行的底色</span>
        </div>
        <el-form label-width="76px" size="small">
          <el-form-item label="容器底色">
            <ColorPickerField
              :model-value="cfg.nav_bg"
              label=""
              :predefine="BRAND_PALETTE"
              :hint="navBgHint"
              @update:model-value="(v: string) => patch({ nav_bg: v })"
            />
            <el-button size="small" text @click="patch({ nav_bg: '' })">透明</el-button>
          </el-form-item>
          <el-form-item label="容器圆角">
            <NumSliderRow
              :model-value="cfg.nav_radius"
              :min="NAV_RADIUS.min"
              :max="NAV_RADIUS.max"
              :step="NAV_RADIUS.step"
              unit="px"
              @update:model-value="(v: number) => patch({ nav_radius: v })"
            />
            <FieldHint text="0 = 直角；配了底色时圆角才看得出效果" />
          </el-form-item>
        </el-form>
      </div>

      <!-- ============ 首层导航（全部/笔记/长文/好物） ============ -->
      <div class="nfp-sec">
        <div class="nfp-sec__head">
          <span class="nfp-sec__title">① 内容类型页签外观</span>
          <span class="nfp-sec__hint">第一行 · 仅当前这一行</span>
        </div>
        <el-form label-width="76px" size="small">
          <el-form-item label="页签底色">
            <ColorPickerField
              :model-value="cfg.tab_bar_bg"
              label=""
              :predefine="BRAND_PALETTE"
              :hint="tabBarBgHint"
              @update:model-value="(v: string) => patch({ tab_bar_bg: v })"
            />
            <el-button size="small" text @click="patch({ tab_bar_bg: '' })">透明</el-button>
          </el-form-item>
          <el-form-item label="分割线">
            <ColorPickerField
              :model-value="cfg.tab_divider_color"
              label=""
              :predefine="BRAND_PALETTE"
              hint="留空 = 不画分割线"
              @update:model-value="(v: string) => patch({ tab_divider_color: v })"
            />
            <el-button size="small" text @click="patch({ tab_divider_color: '' })">去掉</el-button>
          </el-form-item>
          <el-form-item label="未选文字">
            <ColorPickerField
              :model-value="cfg.tab_text_color"
              label=""
              :predefine="BRAND_PALETTE"
              :hint="`留空 = 跟随主题次要文字色；选中色用上方「激活主色」`"
              @update:model-value="(v: string) => patch({ tab_text_color: v })"
            />
          </el-form-item>
          <!-- 🔴 2026-10-06 新增：指示器颜色（此前写死 #ec2f55 红条） -->
          <el-form-item label="指示器色">
            <ColorPickerField
              :model-value="cfg.tab_indicator_color"
              label=""
              :predefine="BRAND_PALETTE"
              :hint="indicatorColorHint"
              @update:model-value="(v: string) => patch({ tab_indicator_color: v })"
            />
            <el-button size="small" text @click="patch({ tab_indicator_color: '' })">跟随激活色</el-button>
          </el-form-item>
          <!-- 🔴 2026-10-06 新增：搜索图标显隐 + 颜色（此前 #c6cbd6 写死） -->
          <!--
            🔴 2026-10-07 去掉重复开关。
            此前这里同时有开关 + 颜色，开关与**内容页「搜索入口」绑同一个 show_search**，
            两处措辞不同（一个叫"搜索入口"、一个叫"搜索图标"）→ 用户反馈
            「内容页开启、样式页显示关闭」。实际是同一个字段，只是文案误导。
            现在**显隐只在内容页「搜索入口」**，本组只管图标颜色，
            且未开启时不渲染任何控件（不给"看起来能调但无效"的项）。
          -->
          <el-form-item v-if="cfg.show_search === true" label="搜索图标色">
            <ColorPickerField
              :model-value="cfg.search_icon_color"
              label=""
              :predefine="BRAND_PALETTE"
              hint="留空 = 跟随页签未选文字色"
              @update:model-value="(v: string) => patch({ search_icon_color: v })"
            />
            <FieldHint text="搜索圆钮的显隐在「内容页 → 顶部辅助 → 搜索入口」开启" />
          </el-form-item>
          <el-form-item label="页签间距">
            <NumSliderRow
              :model-value="cfg.tab_gap"
              :min="TAB_GAP.min"
              :max="TAB_GAP.max"
              :step="TAB_GAP.step"
              unit="px"
              @update:model-value="(v: number) => patch({ tab_gap: v })"
            />
          </el-form-item>
        </el-form>
      </div>

      <!-- ============ 卡片阴影（2026-10-06 新增） ============
           4 档预设；仅选「自定义」才展开 5 列参数，避免平时占大块版面。
           ⚠️ 缺省是「柔和」而非「无」—— 改前渲染器本来就写了
           0 2px 8px rgba(15,18,25,.06)，那正是柔和档；回落「无」会让老页面集体丢阴影。 -->
      <div class="nfp-sec">
        <div class="nfp-sec__head">
          <span class="nfp-sec__title">卡片阴影与圆角</span>
          <span class="nfp-sec__hint">仅影响笔记卡片外框，不影响导航</span>
        </div>
        <el-form label-width="76px" size="small">
          <el-form-item label="阴影">
            <el-radio-group
              :model-value="cfg.card_shadow"
              size="small"
              @update:model-value="(v: any) => patch({ card_shadow: v })"
            >
              <el-radio-button value="none">无</el-radio-button>
              <el-radio-button value="light">柔和</el-radio-button>
              <el-radio-button value="normal">弥散</el-radio-button>
              <el-radio-button value="custom">自定义</el-radio-button>
            </el-radio-group>
          </el-form-item>

          <!-- 🔴 只有「自定义」才展开 5 列；其余档位不需要参数 -->
          <template v-if="cfg.card_shadow === 'custom'">
            <el-form-item label="水平 X">
              <NumSliderRow
                :model-value="cfg.card_shadow_custom.x"
                :min="SHADOW_XY.min"
                :max="SHADOW_XY.max"
                :step="SHADOW_XY.step"
                unit="px"
                @update:model-value="(v: number) => patchShadow('x', v)"
              />
            </el-form-item>
            <el-form-item label="垂直 Y">
              <NumSliderRow
                :model-value="cfg.card_shadow_custom.y"
                :min="SHADOW_XY.min"
                :max="SHADOW_XY.max"
                :step="SHADOW_XY.step"
                unit="px"
                @update:model-value="(v: number) => patchShadow('y', v)"
              />
            </el-form-item>
            <el-form-item label="模糊">
              <NumSliderRow
                :model-value="cfg.card_shadow_custom.blur"
                :min="SHADOW_BLUR.min"
                :max="SHADOW_BLUR.max"
                :step="SHADOW_BLUR.step"
                unit="px"
                @update:model-value="(v: number) => patchShadow('blur', v)"
              />
            </el-form-item>
            <el-form-item label="扩散">
              <NumSliderRow
                :model-value="cfg.card_shadow_custom.spread"
                :min="SHADOW_SPREAD.min"
                :max="SHADOW_SPREAD.max"
                :step="SHADOW_SPREAD.step"
                unit="px"
                @update:model-value="(v: number) => patchShadow('spread', v)"
              />
            </el-form-item>
            <el-form-item label="阴影色">
              <ColorPickerField
                :model-value="cfg.card_shadow_custom.color"
                label=""
                :predefine="BRAND_PALETTE"
                @update:model-value="(v: string) => patchShadow('color', v)"
              />
            </el-form-item>
          </template>
        </el-form>
      </div>

      <!-- ============ 次层分类胶囊（亚马逊/TikTok…） ============ -->
      <div class="nfp-sec">
        <div class="nfp-sec__head">
          <span class="nfp-sec__title">② 平台分类栏外观</span>
          <span class="nfp-sec__hint">第二行 · 亚马逊/TikTok…</span>
        </div>
        <el-form label-width="76px" size="small">
          <el-form-item label="字号">
            <NumSliderRow
              :model-value="cfg.sub_tab_font_size"
              :min="SUB_TAB_FONT.min"
              :max="SUB_TAB_FONT.max"
              :step="SUB_TAB_FONT.step"
              unit="px"
              @update:model-value="(v: number) => patch({ sub_tab_font_size: v })"
            />
          </el-form-item>
          <el-form-item label="常态底色">
            <ColorPickerField
              :model-value="cfg.sub_tab_bg"
              label=""
              default-value="#f5f6f9"
              :predefine="BRAND_PALETTE"
              @update:model-value="(v: string) => patch({ sub_tab_bg: v })"
            />
          </el-form-item>
          <el-form-item label="常态文字">
            <ColorPickerField
              :model-value="cfg.sub_tab_text_color"
              label=""
              :predefine="BRAND_PALETTE"
              @update:model-value="(v: string) => patch({ sub_tab_text_color: v })"
            />
          </el-form-item>
          <el-form-item label="选中底色">
            <ColorPickerField
              :model-value="cfg.sub_tab_active_bg"
              label=""
              default-value="#ffedf1"
              :predefine="BRAND_PALETTE"
              @update:model-value="(v: string) => patch({ sub_tab_active_bg: v })"
            />
          </el-form-item>
          <el-form-item label="选中文字">
            <ColorPickerField
              :model-value="cfg.sub_tab_active_color"
              label=""
              :predefine="BRAND_PALETTE"
              @update:model-value="(v: string) => patch({ sub_tab_active_color: v })"
            />
          </el-form-item>
          <el-form-item label="胶囊圆角">
            <NumSliderRow
              :model-value="cfg.sub_tab_radius"
              :min="SUB_TAB_RADIUS.min"
              :max="SUB_TAB_RADIUS.max"
              :step="SUB_TAB_RADIUS.step"
              unit="px"
              @update:model-value="(v: number) => patch({ sub_tab_radius: v })"
            />
            <FieldHint text="999 = 全圆胶囊；0 = 直角矩形" />
          </el-form-item>
          <el-form-item label="分类项内边距">
            <NumSliderRow
              :model-value="cfg.sub_tab_padding_x"
              :min="SUB_TAB_PADDING.min"
              :max="SUB_TAB_PADDING.max"
              :step="SUB_TAB_PADDING.step"
              unit="px"
              @update:model-value="(v: number) => patch({ sub_tab_padding_x: v })"
            />
            <FieldHint text="文字左右留白，决定胶囊宽度" />
          </el-form-item>
          <el-form-item label="分类项间距">
            <NumSliderRow
              :model-value="cfg.sub_tab_gap"
              :min="SUB_TAB_GAP_RANGE.min"
              :max="SUB_TAB_GAP_RANGE.max"
              :step="SUB_TAB_GAP_RANGE.step"
              unit="px"
              @update:model-value="(v: number) => patch({ sub_tab_gap: v })"
            />
          </el-form-item>
        </el-form>
      </div>

      <div class="nfp-sec">
        <!--
          🔴 2026-10-07 新增「卡片布局与封面」组。
          需求「带文字的封面存在明显裁切，要让用户可以选择保留完整信息」——
          此前封面比例写死 125%（4:5）、object-fit 写死 cover，
          竖长图文封面必然被切掉文字，且面板上无任何入口。
          ⚠️ 默认 cover + 4:5 与升级前渲染器硬编码逐字等价 → 旧页面外观不变。
        -->
        <div class="nfp-sec__head">
          <span class="nfp-sec__title">卡片布局与封面</span>
          <span class="nfp-sec__sub">{{ layoutSummary }}</span>
        </div>
        <el-form label-width="76px" size="small">
          <el-form-item label="封面显示">
            <GridSegmented
              :model-value="cfg.cover_fit"
              :options="COVER_FIT_OPTIONS"
              aria-label="封面显示方式"
              @update:model-value="(v) => patch({ cover_fit: v })"
            />
            <FieldHint :text="coverFitHint" />
          </el-form-item>

          <!--比例仅在「按原图比例」下无意义（此时由图片自身决定） -->
          <template v-if="cfg.cover_fit !== 'auto'">
            <el-form-item label="封面比例">
              <GridSegmented
                :model-value="cfg.cover_aspect"
                :options="COVER_ASPECT_OPTIONS"
                aria-label="封面比例"
                @update:model-value="(v) => patch({ cover_aspect: v })"
              />
            </el-form-item>

            <!--裁切焦点只在真正会裁切时才有意义 -->
            <el-form-item v-if="cfg.cover_fit === 'cover'" label="裁切焦点">
              <div class="nfp-row2">
                <CompactSliderRow
                  :model-value="cfg.cover_focus_x"
                  label="左右"
                  :min="0"
                  :max="1"
                  :step="0.05"
                  :fallback="0.5"
                  @update:model-value="(v: number) => patch({ cover_focus_x: v })"
                />
              </div>
              <div class="nfp-row2">
                <CompactSliderRow
                  :model-value="cfg.cover_focus_y"
                  label="上下"
                  :min="0"
                  :max="1"
                  :step="0.05"
                  :fallback="0.5"
                  @update:model-value="(v: number) => patch({ cover_focus_y: v })"
                />
              </div>
              <FieldHint text="默认居中。人物/商品被裁掉时把焦点往主体方向拖" />
            </el-form-item>
          </template>
        </el-form>
        </div>

        <!--
          🔴 2026-10-11 新增「按内容类型覆盖封面」。
          需求：笔记 / 长文 / 动态 / 好物 混在同一列表时，竖版笔记与横版文章
          封面比例互相牵制 —— 只能全局一套。现每种类型可独立覆盖，
          未覆盖的字段继承上面的全局设置；混合页签里每张卡片按**自身类型**取值。
          ⚠️ 留空的语义：枚举字段用「继承全局」空项，焦点滑块不拖动即不覆盖。
        -->
        <div class="nfp-sec">
          <div class="nfp-sec__head">
            <span class="nfp-sec__title">按内容类型覆盖封面</span>
            <span class="nfp-sec__sub">笔记 / 长文 / 动态 / 好物 各自独立</span>
          </div>
          <p class="nfp-sec__hint">{{ COVER_PRIORITY_TEXT }}</p>

          <StyleFoldGroup
            v-for="t in CONTENT_TYPE_OPTS"
            :key="t.value"
            v-model:open="coverTypeOpen[t.value]"
            :title="t.label"
            :summary="coverTypeSummary(cfg.cover_by_type[t.value], cfg)"
          >
            <el-form label-width="76px" size="small">
              <el-form-item label="封面显示">
                <GridSegmented
                  :model-value="coverTypeOf(t.value).cover_fit"
                  :options="COVER_FIT_OVERRIDE_OPTIONS"
                  :aria-label="`${t.label}封面显示方式`"
                  @update:model-value="(v) => patchCoverType(t.value, { cover_fit: v as any })"
                />
              </el-form-item>

              <el-form-item v-if="coverEffectiveFit(t.value) !== 'auto'" label="封面比例">
                <GridSegmented
                  :model-value="coverTypeOf(t.value).cover_aspect"
                  :options="COVER_ASPECT_OVERRIDE_OPTIONS"
                  :cols="3"
                  :aria-label="`${t.label}封面比例`"
                  @update:model-value="(v) => patchCoverType(t.value, { cover_aspect: v as any })"
                />
              </el-form-item>

              <el-form-item v-if="coverEffectiveFit(t.value) === 'cover'" label="裁切焦点">
                <div class="nfp-row2">
                  <CompactSliderRow
                    :model-value="coverEffectiveFocus(t.value).x"
                    label="左右"
                    :min="0"
                    :max="1"
                    :step="0.05"
                    :fallback="0.5"
                    @update:model-value="(v: number) => patchCoverType(t.value, { cover_focus_x: v })"
                  />
                </div>
                <div class="nfp-row2">
                  <CompactSliderRow
                    :model-value="coverEffectiveFocus(t.value).y"
                    label="上下"
                    :min="0"
                    :max="1"
                    :step="0.05"
                    :fallback="0.5"
                    @update:model-value="(v: number) => patchCoverType(t.value, { cover_focus_y: v })"
                  />
                </div>
              </el-form-item>

              <div v-if="!isCoverOverrideEmpty(coverTypeOf(t.value))" class="nfp-clear">
                <el-button link type="primary" size="small" @click="clearCoverType(t.value)">
                  清除「{{ t.label }}」的覆盖（恢复继承全局）
                </el-button>
              </div>
              <FieldHint
                v-else
                text="未设置任何覆盖项，本类型完全跟随上面的全局封面设置。"
              />
            </el-form>
          </StyleFoldGroup>
        </div>

        <div class="nfp-sec">
        <div class="nfp-sec__head">
          <span class="nfp-sec__title">③ 卡片布局与外观</span>
          <span class="nfp-sec__hint">间距 / 圆角 / 底色 / 边距</span>
        </div>
        <el-form label-width="76px" size="small">
          <el-form-item label="卡片间距">
            <NumSliderRow
              :model-value="cfg.item_gap"
              :min="ITEM_GAP.min"
              :max="ITEM_GAP.max"
              :step="ITEM_GAP.step"
              @update:model-value="(v: number) => patch({ item_gap: v })"
            />
            <FieldHint :text="itemGapHint" />
          </el-form-item>
          <el-form-item label="卡片圆角">
            <NumSliderRow
              :model-value="cfg.item_border_radius"
              :min="ITEM_RADIUS.min"
              :max="ITEM_RADIUS.max"
              :step="ITEM_RADIUS.step"
              @update:model-value="(v: number) => patch({ item_border_radius: v })"
            />
          </el-form-item>
          <el-form-item label="列表左右边距">
            <NumSliderRow
              :model-value="cfg.page_gutter"
              :min="PAGE_GUTTER.min"
              :max="PAGE_GUTTER.max"
              :step="PAGE_GUTTER.step"
              @update:model-value="(v: number) => patch({ page_gutter: v })"
            />
            <FieldHint text="0 = 贴边，16 = 最大留白" />
          </el-form-item>
          <el-form-item label="卡片底色">
            <ColorPickerField
              :model-value="cfg.card_bg"
              label=""
              default-value="#ffffff"
              :predefine="BRAND_PALETTE"
              @update:model-value="(v: string) => patch({ card_bg: v })"
            />
          </el-form-item>
          <el-form-item label="列表区底色">
            <ColorPickerField
              :model-value="cfg.background_color"
              label=""
              default-value="#f7f7f7"
              :predefine="['#f7f7f7', '#ffffff', '#fff5eb', '#f0f5ff', '#fdf6ec', '#1f1f1f']"
              @update:model-value="(v: string) => patch({ background_color: v })"
            />
          </el-form-item>
        </el-form>
      </div>

      <div class="nfp-sec">
        <div class="nfp-sec__head">
          <span class="nfp-sec__title">④ 卡片文字与辅助信息</span>
          <span class="nfp-sec__hint">标题 / 正文 / 作者与互动</span>
        </div>
        <el-form label-width="76px" size="small">
          <el-form-item label="标题字号">
            <NumSliderRow
              :model-value="cfg.title_size"
              :min="TITLE_SIZE.min"
              :max="TITLE_SIZE.max"
              :step="TITLE_SIZE.step"
              @update:model-value="(v: number) => patch({ title_size: v })"
            />
            <FieldHint :text="`${TITLE_SIZE.min}~${TITLE_SIZE.max}px，与真机所见一致（此前填 32 实际只有约 16px）`" />
          </el-form-item>
          <el-form-item label="标题行数">
            <GridSegmented
              :model-value="cfg.title_lines"
              :options="TITLE_LINES_OPTS"
              :cols="3"
              aria-label="标题行数限制"
              @update:model-value="(v) => patch({ title_lines: Number(v) })"
            />
          </el-form-item>
          <el-form-item label="正文字色">
            <ColorPickerField
              :model-value="cfg.text_color"
              label=""
              default-value="#333333"
              :predefine="BRAND_PALETTE"
              @update:model-value="(v: string) => patch({ text_color: v })"
            />
          </el-form-item>
          <el-form-item label="辅助字色">
            <ColorPickerField
              :model-value="cfg.meta_color"
              label=""
              default-value="#7b8798"
              :predefine="BRAND_PALETTE"
              @update:model-value="(v: string) => patch({ meta_color: v })"
            />
          </el-form-item>
        </el-form>
      </div>

      <!--
        🔴 2026-10-07 分组与去歧义。
        SourceTagFields 写的是 **show_source_tag**（小程序端 dsl-note-feed.js:14/17 真消费的字段，
        同时控制「按来源筛选」与「来源标签文案」）；
        内容页那个「来源渠道标」写的是 **show_source_badge**，只控制编辑器画布上
        `item.source` 那个小标签（渲染器 NoteFeedRenderer.vue:163），
        **小程序端零消费**（grep show_source_badge = 0）。
        两者名字相近、作用区域不同，此前并列出现却没说明 → 运营不知道该开哪个。
        现在：把show_source_tag 收进带标题的分组并注明双端行为；
        内容页那个改名并标注「仅编辑器预览」，避免误以为上线也生效。
      -->
      <div class="nfp-sec">
        <div class="nfp-sec__head">
          <span class="nfp-sec__title">⑤ 来源标签与筛选</span>
          <span class="nfp-sec__hint">真机生效 · 控制标签文案与按来源筛选（画布预览不显示来源标签，属正常）</span>
        </div>
        <!--
          🔴 2026-10-11 修真实 Bug：这里原来写 `:props="props"`。
          本组件（见 561 行）是 `const props = defineProps<{ props: Record<string, any> }>()`
          —— 模板里的 `props` 是**包装对象** `{ props: {…真配置…} }`，
          传下去后 SourceTagFields 读 `data.show_source_tag` 恒为 undefined
          → 「显示标签」开关永远显示「关」、点了也不变，
          且它下面的 `v-if="data.show_source_tag === true"` 整块（标签位置/筛选来源/四个文案）
          从不渲染。必须传 `props.props`（真正的组件配置对象）。
          ⚠️ 兄弟实现 ArticleListProps.vue 写的是 `:props="data"`（data 就是真配置），所以那边正常。
        -->
        <SourceTagFields :props="props.props" @update="(v) => patch(v)" />
      </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 笔记瀑布流的**专属样式面板**（2026-10-06 从 NoteFeedProps.vue 抽出）。
 *
 * 🔴 为什么要抽：笔记流之前**没注册进 PropsPanel 的 `stylePanelMap`**，
 * 于是它走的是通用样式面板（容器与可见性 / 卡片与列表 / 配色）。
 * 我上一轮把两层导航底色 / 分类标题样式加在 NoteFeedProps 的「样式」tab 里，
 * 但那个 tab 只在组件被注册为专属面板时才会出现 ——
 * 结果**配置写了却永远看不到**（用户反馈「还是没有看到调整的地方」）。
 *
 * 契约（与 stylePanelMap 调用方式一致）：props = 组件 props，@update = 局部 patch。
 */
import { computed, reactive } from 'vue'
import NumSliderRow from './NumSliderRow.vue'
import CompactSliderRow from '../CompactSliderRow.vue'
import GridSegmented from '../GridSegmented.vue'
import ColorPickerField from '../ColorPickerField.vue'
import FieldHint from '../FieldHint.vue'
import StyleFoldGroup from '../StyleFoldGroup.vue'
import SourceTagFields from './SourceTagFields.vue'
import {
  BRAND_PALETTE,
  CONTENT_TYPE_OPTS,
  NOTE_COVER_ASPECT_OPTIONS,
  NOTE_COVER_ASPECT_OVERRIDE_OPTS,
  NOTE_COVER_FIT_OPTIONS,
  NOTE_COVER_FIT_OVERRIDE_OPTS,
  NOTE_COVER_PRIORITY_TEXT,
  ITEM_GAP,
  ITEM_RADIUS,
  NAV_RADIUS,
  PAGE_GUTTER,
  SUB_TAB_FONT,
  SUB_TAB_GAP_RANGE,
  SUB_TAB_PADDING,
  SUB_TAB_RADIUS,
  SHADOW_BLUR,
  SHADOW_COLOR,
  SHADOW_SPREAD,
  SHADOW_XY,
  TAB_ACTIVE_OPTS,
  TAB_FONT_SIZE,
  TAB_GAP,
  TITLE_LINES_OPTS,
  TITLE_SIZE,
  coverTypeSummary,
  isCoverOverrideEmpty,
  normalizeNoteFeedProps,
  type NoteContentType,
  type NoteCoverTypeOverride,
} from '../noteFeed/noteFeedSchema'

/*
 * 🔴 2026-10-07 修真实 Bug：原来是 `const { props } = defineProps<{ props: ... }>()`
 *    —— **解构**出来的 `props` 是普通对象，**丢掉了响应性**。
 *    症状（实测）：在面板里改「封面显示」后，画布已经按新配置渲染
 *    （object-fit / padding-top 都变了），但面板的分段器**仍显示旧项选中**
 *    → 面板回显与实际效果对不上，正是需求「面板回显与实际效果一致」要解决的。
 *    正确写法与其它 StyleProps 一致：`const props = defineProps(...)`，
 *    模板里用 `props.xxx`（模板访问 props 本身不受影响，只有 script 里的解构会丢响应性）。
 */
const props = defineProps<{ props: Record<string, any> }>()
const emit = defineEmits<{ update: [value: Record<string, any>] }>()

/** 归一化后的配置（两层导航字段的 fallback = 渲染器原硬编码，老页面零变化） */
const cfg = computed(() => normalizeNoteFeedProps(props.props))

/* =====================================================================
 * 继承来源提示（2026-10-07）
 * ---------------------------------------------------------------------
 * 🔴 需求「面板回显与实际效果一致」：此前所有可继承字段一律显示
 *    「留空 = …」，面板上是**一片空白**，运营无法判断
 *    「是我没配」还是「本来就该是这样」。
 *    现在统一给出「继承来源 + 当前有效色」，留空也能看懂画布为什么长这样。
 * ===================================================================== */

/** 主题主色（与渲染器 tab_active_color 的兜底同源，都是 var(--theme-primary)） */
const themePrimary = computed(() => '跟随主题主色')

/** 激活主色：显式值 or 继承说明 */
const activeColorHint = computed(() => {
  const v = cfg.value.tab_active_color
  return v ? `当前生效：${v}` : `${themePrimary.value}（留空即继承，画布显示主题色）`
})

/** 指示器色：显式值 or 跟随激活色（两级继承） */
const indicatorColorHint = computed(() => {
  const v = cfg.value.tab_indicator_color
  if (v) return `当前生效：${v}`
  const act = cfg.value.tab_active_color
  return act ? `留空 = 跟随激活主色 ${act}` : '留空 = 跟随激活主色（激活主色本身又继承主题色）'
})

/** 两层导航容器底色：说明留空后透出的是什么 */
const navBgHint = computed(() => {
  const v = cfg.value.nav_bg
  return v ? `当前生效：${v}` : '留空 = 透明，透出页面背景'
})

/** 页签底色：说明留空后透出的是哪一层（三层背景的层级提示） */
const tabBarBgHint = computed(() => {
  if (cfg.value.tab_bar_bg) return `当前生效：${cfg.value.tab_bar_bg}`
  return cfg.value.nav_bg
    ? `留空 = 透明，透出下面的「容器底色」${cfg.value.nav_bg}`
    : '留空 = 透明，容器底色也未设 → 直接透出页面背景'
})

/** 卡片间距的fallback 单一来源说明（避免与通用项混淆） */
const itemGapHint = computed(() =>
  `卡片之间的横向缝隙（${ITEM_GAP.min}~${ITEM_GAP.max}px）。`
  + '这是唯一入口，右侧通用「列表项间距」对笔记瀑布流已隐藏。',
)

/** 封面选项（直接用 schema 的单一真相源，避免面板与渲染器各写一份） */
const COVER_FIT_OPTIONS = NOTE_COVER_FIT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))
const COVER_ASPECT_OPTIONS = NOTE_COVER_ASPECT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))

/** 封面显示方式的作用对象说明（需求「明确作用对象和作用范围」） */
const coverFitHint = computed(() => {
  const f = cfg.value.cover_fit
  if (f === 'cover') return '裁切铺满：填满容器不留边，竖长图文封面会被裁掉一部分'
  if (f === 'contain') return '完整显示：整张图完整露出，高低不平时上下留白'
  return '按原图比例：容器跟随图片自身比例，竖长图文封面**不被裁**，推荐带文字的封面用这项'
})

/** 折叠/副标提示：让人一眼知道当前封面策略 */
const layoutSummary = computed(() => {
  const p = cfg.value
  const fit = p.cover_fit === 'cover' ? '裁切铺满' : p.cover_fit === 'contain' ? '完整显示' : '按原图比例'
  if (p.cover_fit === 'auto') return fit
  const ratio = NOTE_COVER_ASPECT_OPTIONS.find((o) => o.value === p.cover_aspect)?.label || p.cover_aspect
  return `${fit} · ${ratio}`
})

/* =====================================================================
 * 按内容类型覆盖封面（2026-10-11）
 * ---------------------------------------------------------------------
 * 单一真相源在 noteFeedSchema：
 *   · `coverTypeSummary()` 生成折叠摘要
 *   · `isCoverOverrideEmpty()` 判「是否全继承」
 *   · `resolveNoteCover()` 是渲染侧解析（类型级 > 全局），面板不另写一套
 * ===================================================================== */

const COVER_FIT_OVERRIDE_OPTIONS = NOTE_COVER_FIT_OVERRIDE_OPTS
const COVER_ASPECT_OVERRIDE_OPTIONS = NOTE_COVER_ASPECT_OVERRIDE_OPTS
const COVER_PRIORITY_TEXT = NOTE_COVER_PRIORITY_TEXT

/** 四个类型默认收起：不干扰只想调全局的用户；展开态由用户自己控制 */
const coverTypeOpen = reactive<Record<string, boolean>>({
  note: false,
  article: false,
  moment: false,
  product: false,
})

/** 取某类型当前覆盖项（缺省给一份「全继承」的空壳，便于直接读字段） */
function coverTypeOf(type: NoteContentType): NoteCoverTypeOverride {
  return cfg.value.cover_by_type[type] || {
    cover_aspect: '',
    cover_fit: '',
    cover_focus_x: null,
    cover_focus_y: null,
  }
}

/** 某类型**生效**的显示方式（覆盖优先，否则全局）—— 用于决定是否显示比例/焦点 */
function coverEffectiveFit(type: NoteContentType): string {
  const ov = coverTypeOf(type)
  return ov.cover_fit || cfg.value.cover_fit
}

/** 某类型**生效**的裁切焦点（覆盖优先，否则全局） */
function coverEffectiveFocus(type: NoteContentType): { x: number; y: number } {
  const ov = coverTypeOf(type)
  return {
    x: ov.cover_focus_x ?? cfg.value.cover_focus_x,
    y: ov.cover_focus_y ?? cfg.value.cover_focus_y,
  }
}

/**
 * 写某类型的覆盖项。
 * 🔴 `updateComponentProps` 是**浅合并** → `cover_by_type` 必须**整对象回写**，
 *    否则改「笔记」会把「长文」的覆盖一起冲掉。
 * 🔴 四项全为「未覆盖」时**删键**（不落空壳）：这样「有没有配过」判据干净。
 */
function patchCoverType(type: NoteContentType, partial: Partial<NoteCoverTypeOverride>) {
  const next = { ...coverTypeOf(type), ...partial }
  const map = { ...cfg.value.cover_by_type }
  if (isCoverOverrideEmpty(next)) delete map[type]
  else map[type] = next
  emit('update', { cover_by_type: map })
}

/** 清掉某类型的全部覆盖 → 恢复继承全局 */
function clearCoverType(type: NoteContentType) {
  const map = { ...cfg.value.cover_by_type }
  delete map[type]
  emit('update', { cover_by_type: map })
}

function patch(partial: Record<string, unknown>) {
  emit('update', { ...partial })
}

/**
 * 阴影子字段 patch。
 * 🔴 `updateComponentProps` 是**浅合并**，嵌套对象必须**整对象回写** ——
 * 直接 emit { card_shadow_custom: { x: 1 } } 会把 y/blur/spread/color 全丢掉。
 */
function patchShadow(key: string, value: unknown) {
  emit('update', {
    card_shadow_custom: { ...cfg.value.card_shadow_custom, [key]: value },
  })
}
</script>

<style scoped lang="scss">

.nfp-tabs :deep(.el-tabs__header) {
  margin-bottom: 10px;
}

.nfp-sec {
  margin-bottom: 16px;
}

/*
 * 数值行：单列（不并排）。
 * ⚠️ 属性面板只有 380px，并排两个 CompactSliderRow 会让每个滑杆只剩 ~126px，
 * 触发横向溢出（与 ArticleFeedStyleProps 的 .afsp-row2 同一个坑）。
 */
.nfp-row2 {
  width: 100%;
  min-width: 0;
}

.nfp-sec__head {
  margin-bottom: 6px;
}

.nfp-sec__title {
  font-size: 13px;
  font-weight: 600;
  color: #3f3a35;
}

.nfp-sec__hint {
  margin: 0 0 8px;
  font-size: 11px;
  color: #a89c8d;
  line-height: 1.5;
}

/* 标题右侧的轻量副标（如「笔记 / 长文 / 动态 / 好物 各自独立」）。
   ⚠️ 不写样式时它会紧贴标题、看起来像标题的一部分（实测）。 */
.nfp-sec__sub {
  margin-left: 8px;
  font-size: 11px;
  font-weight: 400;
  color: #a89c8d;
}

.nfp-card {
  padding: 10px;
  margin-bottom: 12px;
  background: #f8fafc;
  border: 1px solid #e3e8f0;
  border-radius: 10px;
}

.nfp-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #334155;
}

.nfp-card__count {
  font-weight: 500;
  color: var(--color-primary);
}

/* 「清除本类型覆盖」的行：不占满宽，靠左 */
.nfp-clear {
  margin-top: 2px;
}

.nfp-chips {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.nfp-chip {
  min-width: 0;
  padding: 4px 8px;
  overflow: hidden;
  font-size: 11px;
  color: #475569;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
}

.nfp-empty {
  font-size: 11px;
  color: #7b8798;
}

/* ---------- 页签卡片 ---------- */
.type-tabs {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}

.type-tabs__item {
  background: #fff;
  border: 1px solid var(--wb-line, #e8dfd3);
  border-radius: 9px;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.type-tabs__item.is-open {
  border-color: color-mix(in srgb, var(--el-color-primary, #c08e6e) 42%, #fff);
  box-shadow: 0 1px 6px rgb(42 31 23 / 6%);
}

.type-tabs__head {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 6px 5px 4px;
}

.type-tabs__grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 24px;
  color: #c3b8a8;
  border-radius: 5px;
  cursor: grab;
  user-select: none;
}

.type-tabs__grip:active { cursor: grabbing; }

.type-tabs__toggle {
  display: flex;
  flex: 1;
  gap: 6px;
  align-items: baseline;
  min-width: 0;
  padding: 3px 0;
  text-align: left;
  font-family: inherit;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.type-tabs__name {
  flex: none;
  max-width: 45%;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: var(--wb-ink, #2a1f17);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.type-tabs__summary {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 11px;
  color: var(--wb-faint, #7a6a5c);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.type-tabs__caret {
  flex-shrink: 0;
  font-size: 12px;
  color: #b3a596;
  transition: transform 0.2s ease;
}

.type-tabs__caret.is-open {
  color: var(--el-color-primary, #c08e6e);
  transform: rotate(180deg);
}

.type-tabs__del {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  padding: 0;
  color: #c2c9d6;
  background: none;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
}

.type-tabs__del:hover {
  color: #ec2f55;
  background: #fdeef2;
}

.type-tabs__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 2px 12px;
  margin: 0 8px;
  border-top: 1px dashed var(--wb-line, #e8dfd3);
}

.type-tabs__row {
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.type-tabs__key {
  display: flex;
  align-items: flex-start;
  padding-top: 6px;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--wb-mute, #6b5b4e);
  white-space: nowrap;
}

.type-tabs__ctrl {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.chip-group {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.chip {
  height: 24px;
  padding: 0 9px;
  font-size: 12px;
  font-family: inherit;
  line-height: 1;
  color: #5a6478;
  cursor: pointer;
  background: #f6f8fb;
  border: 1px solid transparent;
  border-radius: 6px;
  transition: color 0.15s, background 0.15s;
}

.chip:hover {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9, #f3f0ea);
}

.chip--on,
.chip--on:hover {
  color: var(--el-color-primary);
  background: color-mix(in srgb, var(--el-color-primary) 12%, #fff);
  border-color: color-mix(in srgb, var(--el-color-primary) 40%, #fff);
}

.type-tabs__add {
  align-self: flex-start;
}

/* 分组副标：说明这一组是管哪一层导航 */
.nfp-sec__hint {
  margin-left: 6px;
  color: #a8b3c4;
  font-size: 11px;
  font-weight: 400;
}
</style>
