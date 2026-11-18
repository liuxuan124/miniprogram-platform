<template>
  <div class="mini-wb mw-page tpl-view" v-loading="loading && loaded">
    <MiniSkeleton v-if="!loaded" kind="grid" />
    <template v-else>
      <div class="head">
        <div>
          <h1 class="h1">模板管理</h1>
          <div class="sub">
提供整店风格套件与单页模板，支持一键套用预设，或将当前小程序沉淀为专属模板。
          </div>
        </div>
        <div class="actions">
          <button type="button" class="btn" :disabled="creating" @click="createFromCurrent">
            <MiniIcon name="upload" :size="15" />
            把当前小程序存为模板
          </button>
        </div>
      </div>

      <!--
        🔴 2026-10-09（需求 10）加载失败态。
        放在 Tab **之上**：三个 Tab 的数据来自同一次请求，失败就是整页没数据，
        让每个 Tab 各自显示一遍"加载失败"没有意义。
        必须与「还没有模板」区分开 —— 两件事的下一步操作完全不同。
      -->
      <div v-if="loadError" class="saas-note saas-note--danger tpl-loadfail" role="alert">
        <MiniIcon name="warn" :size="15" />
        <span class="tpl-loadfail__txt">
          <b>模板没能加载出来</b>
          <span>{{ loadError }}</span>
        </span>
        <button type="button" class="btn sm" @click="retryLoad">重新加载</button>
      </div>

      <div class="tabs-line" role="tablist">
        <button type="button" role="tab" :class="{ on: tab === 'store' }" @click="tab = 'store'">
          整店模板 {{ storeTabTotal }}
        </button>
        <button type="button" role="tab" :class="{ on: tab === 'page' }" @click="tab = 'page'">
          页面模板 {{ pageTabTotal }}
        </button>
        <button type="button" role="tab" :class="{ on: tab === 'mine' }" @click="tab = 'mine'">
          我的模板 {{ mineTabTotal }}
        </button>
      </div>

      <!-- 🔴 2026-10-06 二级筛选独立成行 + 补搜索框。
           原来「一级分类Tab」与「二级场景胶囊」挤在同一行（.tabs-line 里），
           视觉上分不清主次；且**完全没有搜索**——
           「页面模板」有 22 个时只能靠滚动找。
           现在：一级 Tab 一行 / 搜索 + 场景胶囊一行，层次清楚。 -->
      <div class="tpl-filterbar">
        <label class="tpl-search">
          <MiniIcon name="search" :size="14" />
          <input
            v-model.trim="keyword"
            type="search"
            :placeholder="searchPlaceholder"
            aria-label="搜索模板"
          />
          <button
            v-if="keyword"
            type="button"
            class="tpl-search__clear"
            title="清空"
            @click="keyword = ''"
          >
            <MiniIcon name="x" :size="13" />
          </button>
        </label>

        <div class="scene-chips">
          <button
            v-for="s in sceneChipViews"
            :key="s.key"
            type="button"
            class="chip"
            :class="{ on: sceneFilter === s.key, 'chip--empty': s.count === 0 && s.key !== 'all' }"
            :disabled="s.count === 0 && s.key !== 'all'"
            :title="s.count === 0 && s.key !== 'all' ? '该场景下暂无模板' : ''"
            @click="sceneFilter = s.key"
          >
            {{ s.label }} {{ s.count }}
          </button>
        </div>

        <!--
          🔴 2026-10-09 加「重置筛选」（需求 3）。
          只在真有筛选时出现 —— 没筛选时它点了也不会有变化，反而让人以为坏了。
        -->
        <button
          v-if="hasActiveFilter"
          type="button"
          class="btn sm tpl-reset"
          @click="resetFilters"
        >
          <MiniIcon name="x" :size="13" />
          重置筛选
        </button>
      </div>

      <div v-show="tab === 'store'" class="list-meta muted">共 {{ filteredStoreTemplates.length }} 个</div>

      <div v-show="tab === 'store'" class="tpl-layout" :class="{ 'has-panel': sidePanel !== 'none' }">
        <div v-if="filteredStoreTemplates.length" class="tpl-grid">
          <article
            v-for="item in filteredStoreTemplates"
            :key="item.id"
            class="tpl"
            :class="{ using: isInUse(item), picked: pendingActivate?.id === Number(item.id) }"
          >
            <!-- 🔴 2026-10-06：封面改用「结构化线框」而非素材图。
                 原先这里用 images/nav-icons 里的图标素材凑封面，导致：
                 暖阁整店= 深蓝矩形、内容社群与轻量三栏共用一张九宫格拼贴图。 -->
            <div class="tpl-art tpl-art--img" :style="tplArtStyle(item)">
              <TemplateSkeletonCover
                :item="item"
                :fallback-img="storeThumb(item)"
                :code="String(item.templateCode || '')"
              />
              <div
                v-if="false"
                v-for="n in 3"
                :key="n"
                class="tpl-phone"
                :style="{ height: `${130 - (n - 1) * 14}px`, opacity: 1 - (n - 1) * 0.15 }"
              >
                <i :style="{ height: '16px', background: accentOf(item) }" />
                <i /><i style="width: 70%" />
              </div>
            </div>
            <div class="tpl-body">
              <div class="tpl-title-row">
                <b class="tpl-title" :title="displayNameFull(item)">{{ displayNameFull(item) }}</b>
                <span v-if="isInUse(item)" class="tag t-acc">
                  {{ isLiveTemplate(item) ? '当前使用中' : '待发布' }}
                </span>
                <span v-if="isSystemStore(item)" class="tag t-live">官方预设</span>
                <span class="tpl-dots" :title="`主色：${accentListOf(item).join(' ')}`">
                  <i v-for="(c, ci) in accentListOf(item)" :key="ci" :style="{ background: c }" />
                </span>
              </div>
              <div class="faint">
                {{ sceneLabelForStore(item) }} · {{ item.pageCount || 0 }} 个导航页 · 含导航与配色
              </div>
              <div v-if="corePagesOf(item).length" class="tpl-pages">
                <span class="faint">包含</span>
                <span v-for="p in corePagesOf(item)" :key="p" class="tag t-page">{{ p }}</span>
              </div>
              <div class="tpl-actions">
                <button
                  v-if="!isInUse(item)"
                  type="button"
                  class="btn sm primary"
                  :disabled="activatingId === item.id"
                  @click="confirmActivate(item)"
                >
                  应用模板
                </button>
                <button v-else type="button" class="btn sm" disabled>当前使用中</button>
                <button type="button" class="btn sm soft" @click="previewStore(item)">
                  <MiniIcon name="eye" :size="14" />
                  预览
                </button>
                <el-dropdown trigger="click" placement="bottom-end" @command="(c: string) => onCardMenu(c, item)">
                  <button type="button" class="iconbtn" aria-label="更多操作" aria-haspopup="menu">
                    <MiniIcon name="more" :size="16" />
                  </button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="qr">扫码看 H5 预览</el-dropdown-item>
                      <el-dropdown-item command="duplicate">复制为我的模板</el-dropdown-item>
                      <el-dropdown-item command="versions" divided>
                        版本历史与差异
                      </el-dropdown-item>
                      <el-dropdown-item command="upgrade">
                        升级引用此模板的页面
                      </el-dropdown-item>
                      <el-dropdown-item v-if="!isSystemStore(item)" command="edit">
                        编辑模板信息
                      </el-dropdown-item>
                      <el-dropdown-item v-if="!isSystemStore(item)" command="edit-site" divided>
                        编辑站点
                      </el-dropdown-item>
                      <el-dropdown-item v-if="!isSystemStore(item)" command="capture">
                        用当前站点覆盖保存
                      </el-dropdown-item>
                      <el-dropdown-item
                        v-if="canDeleteStore(item)"
                        command="delete"
                        divided
                        class="is-danger"
                      >
                        删除
                      </el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
            </div>
          </article>
        </div>
        <div v-else-if="!loadError" class="gen-empty" style="min-height: 200px; gap: 14px">
          <span>
            {{
              keyword
                ? '没有匹配「' + keyword + '」的整店模板'
                : sceneFilter === 'all'
                  ? '还没有整店模板'
                  : '这个场景下还没有模板'
            }}
          </span>
          <button type="button" class="btn" :disabled="creating" @click="createFromCurrent">
            把当前小程序存为模板
          </button>
        </div>



        <aside v-if="sidePanel === 'impact' && pendingActivate" class="card impact-panel">
          <h2 class="h2" style="font-size: 17px">应用「{{ pendingActivate.name }}」</h2>
          <div class="muted" style="font-size: 13px; margin-bottom: 4px">应用前先看清会发生什么：</div>
          <div class="impact">
            <div>
              <span class="impact-ic"><MiniIcon name="tab" :size="16" /></span>
              <span>
                <b>底部导航变成 {{ impactTabs.length || impactPageCount }} 个</b>
                <span class="faint" v-if="impactTabs.length">
                  {{ impactTabs.map((t) => t.text || '导航').join(' / ') }}
                </span>
              </span>
            </div>
            <div>
              <span class="impact-ic"><MiniIcon name="page" :size="16" /></span>
              <span>
                <b>新增约 {{ impactPageCount }} 个页面</b>
                <span class="faint">被替换的旧页进归档；「我的」个人中心不受影响</span>
              </span>
            </div>
            <div>
              <span class="impact-ic"><MiniIcon name="palette" :size="16" /></span>
              <span>
                <b>{{ keepTheme ? '保留当前配色' : '品牌主色换成模板色' }}</b>
              </span>
            </div>
            <div>
              <span class="impact-ic" style="color: var(--g)"><MiniIcon name="lock" :size="16" /></span>
              <span><b>「我的」个人中心不受影响</b></span>
            </div>
          </div>
          <div class="note" style="margin: 12px 0">
            确认后会切换页面与导航草稿；请到「发布与版本」发布配置后才会更新线上配置。
          </div>
          <label style="display: flex; gap: 8px; align-items: center; font-size: 13px; cursor: pointer">
            <input v-model="keepTheme" type="checkbox" />
            保留我的配色
          </label>
          <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 14px">
            <button type="button" class="btn" @click="closeSidePanel">取消</button>
            <button type="button" class="btn primary" :disabled="activatingId != null" @click="doActivate">
              确认应用
            </button>
          </div>
        </aside>
      </div>

      <div v-show="tab === 'page'">
        <div class="list-meta muted">共 {{ filteredPageTemplates.length }} 个</div>
        <div v-if="filteredPageTemplates.length" class="tpl-grid">
          <article v-for="tpl in filteredPageTemplates" :key="String(tpl.id || tpl.key)" class="tpl">
            <div class="tpl-art tpl-art--img" :style="{ background: pageArtBg(tpl) }">
              <TemplateSkeletonCover
                :skeleton="pageSkeleton(tpl)"
                :fallback-img="pageThumb(tpl)"
                :code="String(tpl.category || tpl.name || '')"
              />
            </div>
            <div class="tpl-body">
              <b>{{ tpl.name }}</b>
              <div class="faint">{{ pageTemplateSubtitle(tpl) }} · {{ sceneLabelForPage(tpl) }}</div>
              <div class="tpl-actions">
                <button type="button" class="btn sm" @click="openPagePreview(tpl)">
                  <MiniIcon name="eye" :size="14" />
                  预览
                </button>
                <button type="button" class="btn sm soft" @click="applyPageTpl(tpl)">用这个新建</button>
                <button
                  v-if="canEditPageTpl(tpl)"
                  type="button"
                  class="btn sm"
                  @click="goEditPageTpl(tpl)"
                >
                  编辑
                </button>
                <button
                  v-if="canDeletePageTpl(tpl)"
                  type="button"
                  class="btn sm tpl-btn-danger"
                  @click="deletePageTpl(tpl)"
                >
                  删除
                </button>
              </div>
            </div>
          </article>
        </div>
        <div v-else-if="!loadError" class="gen-empty" style="min-height: 200px; gap: 14px">
          <span>
            {{
              keyword
                ? '没有匹配「' + keyword + '」的页面模板'
                : sceneFilter === 'all'
                  ? '还没有页面模板'
                  : '这个场景下还没有模板'
            }}
          </span>
          <button type="button" class="btn" @click="router.push('/mini/pages/new-ai')">用 AI 生成一页</button>
        </div>
      </div>

      <div v-show="tab === 'mine'">
        <div class="list-meta muted">共 {{ filteredMineTemplates.length }} 个</div>
        <div v-if="filteredMineTemplates.length" class="tpl-grid">
          <article
            v-for="item in filteredMineTemplates"
            :key="item.id"
            class="tpl"
            :class="{ using: isInUse(item) }"
          >
            <div class="tpl-art tpl-art--img" :style="tplArtStyle(item)">
              <TemplateSkeletonCover
                :item="item"
                :fallback-img="storeThumb(item)"
                :code="String(item.templateCode || '')"
              />
            </div>
            <div class="tpl-body">
              <div class="tpl-title-row">
                <b class="tpl-title" :title="displayNameFull(item)">{{ displayNameFull(item) }}</b>
                <span v-if="isInUse(item)" class="tag t-acc">
                  {{ isLiveTemplate(item) ? '当前使用中' : '待发布' }}
                </span>
                <span class="tpl-dots" :title="`主色：${accentListOf(item).join(' ')}`">
                  <i v-for="(c, ci) in accentListOf(item)" :key="ci" :style="{ background: c }" />
                </span>
              </div>
              <div class="faint">
                {{ sceneLabelForStore(item) }} · {{ formatTime(item.updateTime || item.createTime) }}
              </div>
              <div v-if="corePagesOf(item).length" class="tpl-pages">
                <span class="faint">包含</span>
                <span v-for="p in corePagesOf(item)" :key="p" class="tag t-page">{{ p }}</span>
              </div>
              <div class="tpl-actions">
                <button
                  v-if="!isInUse(item)"
                  type="button"
                  class="btn sm primary"
                  :disabled="activatingId === item.id"
                  @click="confirmActivate(item)"
                >
                  应用模板
                </button>
                <button v-else type="button" class="btn sm" disabled>当前使用中</button>
                <button type="button" class="btn sm soft" @click="previewStore(item)">
                  <MiniIcon name="eye" :size="14" />
                  预览
                </button>
                <el-dropdown trigger="click" placement="bottom-end" @command="(c: string) => onCardMenu(c, item)">
                  <button type="button" class="iconbtn" aria-label="更多操作" aria-haspopup="menu">
                    <MiniIcon name="more" :size="16" />
                  </button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="qr">扫码看 H5 预览</el-dropdown-item>
                      <el-dropdown-item command="duplicate">复制一份</el-dropdown-item>
                      <el-dropdown-item v-if="!isSystemStore(item)" command="edit" divided>
                        编辑模板信息
                      </el-dropdown-item>
                      <el-dropdown-item v-if="!isSystemStore(item)" command="edit-site">
                        编辑站点
                      </el-dropdown-item>
                      <el-dropdown-item v-if="!isSystemStore(item)" command="capture">
                        用当前站点覆盖保存
                      </el-dropdown-item>
                      <el-dropdown-item
                        v-if="canDeleteStore(item)"
                        command="delete"
                        divided
                        class="is-danger"
                      >
                        删除
                      </el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
            </div>
          </article>
        </div>
        <div v-else-if="!loadError" class="gen-empty" style="min-height: 200px; gap: 14px">
          <span>还没有我的模板</span>
          <button type="button" class="btn primary" :disabled="creating" @click="createFromCurrent">
            把当前小程序存为模板
          </button>
        </div>
      </div>
    </template>

    <MiniH5QrDialog
      v-model="qrVisible"
      mode="release"
      :release-id="qrReleaseId"
      title="扫码预览模板"
      hint="手机浏览器打开 H5 整站预览（模板快照）。配置微信后可在发布页上传体验版。"
    />

    <SaveStoreTemplateDialog
      ref="saveDialogRef"
      v-model="saveDialogVisible"
      :mode="saveDialogMode"
      :name-locked="saveNameLocked"
      :default-name="saveDefaultName"
      :default-scene="saveDefaultScene"
      :default-description="saveDefaultDescription"
      :default-cover-url="saveDefaultCover"
      @submit="onSaveTemplateSubmit"
    />

    <el-dialog
      v-model="previewDialogVisible"
      :title="previewTitle || '模板预览'"
      width="min(420px, 96vw)"
      destroy-on-close
      class="tpl-preview-dialog"
      @closed="onPreviewDialogClosed"
    >
      <div v-loading="previewLoading" class="tpl-preview-dialog-body">
        <!-- 加载中：不能留空白，要说清在做什么 -->
        <div v-if="previewLoading && !previewSrc" class="tpl-pv-state">
          <span class="tpl-pv-state__title">正在准备预览…</span>
          <span class="muted" style="font-size: 12px">正在生成临时预览内容，不会创建正式页面</span>
        </div>

        <!-- 🔴 失败：面板/弹窗**保持打开**，给出原因 + 重试（原来直接关掉，用户只看到"没反应"） -->
        <div v-else-if="previewError" class="tpl-pv-state is-error">
          <MiniIcon name="warn" :size="20" />
          <span class="tpl-pv-state__title">预览加载失败</span>
          <span class="muted" style="font-size: 12px">{{ previewError }}</span>
          <button type="button" class="btn sm primary" @click="retryPreview">重试</button>
        </div>

        <template v-else-if="previewSrc">
          <div v-if="previewKind === 'store'" class="tpl-preview-actions">
            <button type="button" class="btn sm primary" @click="applyFromPreview">应用这套</button>
            <button type="button" class="btn sm" @click="qrFromPreview">
              <MiniIcon name="qr" :size="14" />
              扫码看 H5 手机预览
            </button>
          </div>
          <DevicePreview frame-only :preview-url="previewSrc" iframe-key="tpl-dialog" />
        </template>

        <!-- 兜底：什么都没有时也不能是空白 -->
        <div v-else-if="!previewLoading" class="tpl-pv-state">
          <span class="tpl-pv-state__title">没有可显示的预览内容</span>
          <span class="muted" style="font-size: 12px">
            该模板缺少 dslContent 或封面图，请检查模板数据
          </span>
          <button type="button" class="btn sm" @click="retryPreview">重新加载</button>
        </div>
      </div>
    </el-dialog>

    <!--
      🔴 2026-10-06 预览浮层（放在根容器末尾，**不参与任何 v-if 链**）。
      之前它被插在整店列表的 v-if/v-else 之后 —— 那个位置在一条
      if/else 链中间，条件变化时整块被跳过，于是「点了预览没反应」。
      浮层必须独立：fixed 定位 + 自带遮罩，不依赖父容器布局。
    -->
  <!--
    🔴 2026-10-06 修复「点了预览看不到面板」。
    根因：这个面板原本挂在整店列表 `v-if / v-else` **之后**，
    属于普通文档流里的块级元素 —— 页面很长（几十张卡片），
    面板被排到列表下方，视觉上「点了没反应」。
    它自己的 `.tpl-preview-panel` 是 position: sticky，
    但父容器不是滚动容器，sticky 等于没用。

    现在：给面板一个**固定定位**的浮层（不依赖任何父容器布局），
    并加遮罩 + Esc 关闭。宽屏时右侧固定，窄屏仍走弹窗。
  -->
  <div
    v-if="sidePanel === 'preview' && previewTitle"
    class="tpl-pv-dock"
    role="dialog"
    aria-label="模板预览"
  >
    <div class="tpl-pv-dock__scrim" @click="closeSidePanel" />
    <TemplatePreviewPanel
      v-if="sidePanel === 'preview' && previewTitle"
    :title="previewTitle"
    :preview-src="previewSrc"
    :item="previewKind === 'store' ? previewStoreItem : null"
    :loading="previewLoading"
    :error="previewError"
    :show-apply="previewKind === 'store'"
    :show-qr="previewKind === 'store'"
      @close="closeSidePanel"
      @apply="applyFromPreview"
      @qr="qrFromPreview"
      @retry="retryPreview"
    />

    <!-- ══ 模板版本：历史 / 差异 / 逐页升级 ══════════════════ -->
    <TemplateVersionHistory
      v-model="versionsOpen"
      :template-id="versionTplId"
      :template-name="versionTplName"
      @compare="onCompareVersions"
    />
    <TemplateVersionDiffDrawer
      v-model="diffOpen"
      :template-id="versionTplId"
      :from="diffFrom"
      :to="diffTo"
    />
    <TemplateUpgradePanel
      v-model="upgradeOpen"
      :template-id="versionTplId"
    />
  </div>

  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  getStoreTemplates,
  activateStoreTemplate,
  createStoreTemplate,
  duplicateStoreTemplate,
  updateStoreTemplate,
  captureStoreTemplate,
  deleteRelease,
  getReleaseDetail,
  toReleaseId,
} from '@/api/version'
import { deleteTemplate, getPageTemplates } from '@/api/page'
import { getMiniSite } from '@/api/miniSite'
import { createPreviewDraft, deletePreviewDraft } from '@/api/preview-draft'
import { applyPageTemplate, isUserCancelError } from '@/components/page-templates/applyPageTemplate'
import MiniIcon from '@/components/mini/MiniIcon.vue'
import MiniSkeleton from '@/components/mini/MiniSkeleton.vue'
import MiniH5QrDialog from '@/components/mini/MiniH5QrDialog.vue'
import DevicePreview from '@/components/mini/DevicePreview.vue'
import SaveStoreTemplateDialog from '@/components/mini/SaveStoreTemplateDialog.vue'
import TemplatePreviewPanel from '@/components/mini/TemplatePreviewPanel.vue'
import TemplateVersionHistory from '@/components/mini/TemplateVersionHistory.vue'
import TemplateVersionDiffDrawer from '@/components/mini/TemplateVersionDiffDrawer.vue'
import TemplateUpgradePanel from '@/components/mini/TemplateUpgradePanel.vue'
import type { ReleaseRecord } from '@/types/page'
import { pageTemplateThumbUrl, storeTemplateThumbUrl, extractTemplateSkeleton } from '@/utils/template-thumb'
import TemplateSkeletonCover from '@/components/mini/TemplateSkeletonCover.vue'
import {
  TEMPLATE_SCENE_CHIPS,
  TEMPLATE_SCENE_LABEL,
  matchesTemplateSceneFilter,
  rawTemplateScene,
  resolvePageTemplateScene,
  resolveStoreTemplateScene,
  type TemplateSceneKey,
} from '@/constants/templateScenes'
import { pageTemplateSubtitle } from '@/utils/pageTemplateMeta'
import { apiErrorMessage, shouldShowLocalError } from '@/utils/apiError'
import { toRecords } from '@/utils/list-response'

defineOptions({ name: 'MiniTemplates' })

const WIDE_PREVIEW_PX = 1180
const sceneChips = TEMPLATE_SCENE_CHIPS

const router = useRouter()
const route = useRoute()
const loading = ref(false)
const loaded = ref(false)
/**
 * 加载失败信息（2026-10-09，需求 10）。
 * 空串＝没失败。非空时页面**留住失败态**，并且三个 Tab 的空态都不再渲染 ——
 * 否则「加载失败」和「还没有模板」会同时出现，互相矛盾。
 */
const loadError = ref('')
const tab = ref<'store' | 'page' | 'mine'>((route.query.tab as any) === 'page' || route.query.tab === 'mine'
  ? (route.query.tab as 'page' | 'mine')
  : 'store')
/** 🔴 2026-10-06 模板搜索：原来完全没有检索入口，22 个页面模板只能靠滚动找 */
const keyword = ref('')

/** 占位文案随 Tab 变，避免"搜整店"却拿去搜页面模板 */
const searchPlaceholder = computed(() =>
  tab.value === 'page' ? '搜索页面模板名称或分类' : '搜索整店模板名称',
)

/**
 * 名称/描述/场景任一命中即匹配；空关键词时恒 true（不改变原行为）。
 *
 * 🔴 2026-10-06 支持**中英混输**：按空格拆词，任一词命中即算匹配。
 *   原来用整串 `includes(kw)`，搜「知识 knowledge」这种组合词**永远搜不到**
 *   ——「知识付费整店」不包含「知识 knowledge」这个连续子串。
 *   运营切中英输入法时很容易这么输，搜不到会以为"没有这个模板"。
 *
 * 拆词规则：按空白切分、去空、全部转小写；不做分词（中文无需分词即可子串命中）。
 */
function matchKeyword(...fields: unknown[]): boolean {
  const raw = keyword.value.trim().toLowerCase()
  if (!raw) return true
  const words = raw.split(/\s+/).filter(Boolean)
  const haystack = fields.map((f) => String(f ?? '').toLowerCase()).join(' \u0001 ')
  return words.some((w) => haystack.includes(w))
}

const sceneFilter = ref<TemplateSceneKey>('all')
const storeTemplates = ref<ReleaseRecord[]>([])
const pageTemplates = ref<any[]>([])
const creating = ref(false)
const activatingId = ref<number | null>(null)
const sidePanel = ref<'none' | 'impact' | 'preview'>('none')
const pendingActivate = ref<{ id: number; name: string; raw: ReleaseRecord } | null>(null)
const impactTabs = ref<Array<{ text?: string; pagePath?: string; pageName?: string }>>([])
const currentTabBar = ref<typeof impactTabs.value>([])
const impactPageCount = ref(0)
const currentPageCount = ref(0)
const keepTheme = ref(true)
const siteTemplateId = ref<number | null>(null)
const liveTemplateId = ref<number | null>(null)
const siteName = ref('我的小程序')

const previewKind = ref<'store' | 'page'>('store')
const previewTitle = ref('')
const previewSrc = ref('')
const previewLoading = ref(false)
const previewDialogVisible = ref(false)
const previewStoreItem = ref<ReleaseRecord | null>(null)
const previewPageItem = ref<Record<string, unknown> | null>(null)
const viewportWide = ref(typeof window !== 'undefined' ? window.innerWidth >= WIDE_PREVIEW_PX : true)

const saveDialogVisible = ref(false)
const saveDialogMode = ref<'create' | 'edit'>('create')
const saveNameLocked = ref(false)
const editingStoreId = ref<number | null>(null)
const saveDefaultName = ref('')
const saveDefaultScene = ref('')
const saveDefaultDescription = ref('')
const saveDefaultCover = ref('')
const saveDialogRef = ref<InstanceType<typeof SaveStoreTemplateDialog> | null>(null)

const myTemplates = computed(() =>
  storeTemplates.value.filter((r) => {
    const sys = (r as any).isSystem === 1 || (r as any).is_system === 1 || (r as any).systemTemplate
    return String((r as any).mode || '') === 'template' && !sys
  }),
)

/**
 * 场景标签。
 *
 * 🔴 2026-10-06：识别不到时不再显示「内容社区」——
 *   那会把"我不知道这是哪类"伪装成一个具体分类，运营无从发现分类是错的。
 *   现在显示「未识别场景（原始值 xxx）」，让人能判断该归哪类。
 */
function sceneLabelForStore(item: ReleaseRecord) {
  const rec = item as unknown as Record<string, unknown>
  const key = resolveStoreTemplateScene(rec)
  if (key !== 'unknown') return TEMPLATE_SCENE_LABEL[key]
  const raw = rawTemplateScene(rec)
  return raw ? `未识别场景（${raw}）` : '未识别场景'
}

function sceneLabelForPage(tpl: Record<string, unknown>) {
  const key = resolvePageTemplateScene(tpl)
  if (key !== 'unknown') return TEMPLATE_SCENE_LABEL[key]
  const raw = String(tpl.scene ?? tpl.industryCode ?? tpl.industry_code ?? tpl.category ?? '').trim()
  return raw ? `未识别场景（${raw}）` : '未识别场景'
}

function matchStoreScene(item: ReleaseRecord) {
  const key = resolveStoreTemplateScene(item as unknown as Record<string, unknown>)
  return matchesTemplateSceneFilter(sceneFilter.value, key)
}

function matchPageScene(tpl: Record<string, unknown>) {
  const key = resolvePageTemplateScene(tpl)
  return matchesTemplateSceneFilter(sceneFilter.value, key)
}

function isSystemStore(item: ReleaseRecord) {
  const sys = (item as any).isSystem ?? (item as any).is_system
  return sys === 1 || sys === true || !!(item as any).systemTemplate
}

const storeListBase = computed(() => {
  const system = storeTemplates.value.filter((r) => isSystemStore(r))
  const custom = myTemplates.value
  const merged: ReleaseRecord[] = []
  const seen = new Set<number>()
  for (const r of [...system, ...custom]) {
    const id = Number(r.id)
    if (!id || seen.has(id)) continue
    seen.add(id)
    merged.push(r)
  }
  const pool = merged.length ? merged : storeTemplates.value
  return pool.filter((r) => {
    const name = displayNameFull(r)
    return name && !/^模板\s*#/.test(name)
  })
})

const filteredStoreTemplates = computed(() =>
  storeListBase.value.filter(
    (r) =>
      matchStoreScene(r) &&
      matchKeyword(
        displayNameFull(r),
        (r as any).releaseNotes,
        (r as any).templateScene,
        (r as any).templateCode,
      ),
  ),
)

const filteredPageTemplates = computed(() =>
  pageTemplates.value.filter(
    (t) =>
      matchPageScene(t as Record<string, unknown>) &&
      matchKeyword(t.name, (t as any).category, (t as any).description, (t as any).scene),
  ),
)

const filteredMineTemplates = computed(() =>
  myTemplates.value.filter(
    (r) => matchStoreScene(r) && matchKeyword(displayNameFull(r), (r as any).releaseNotes),
  ),
)

const storeTabTotal = computed(() => storeListBase.value.length)
const pageTabTotal = computed(() => pageTemplates.value.length)
const mineTabTotal = computed(() => myTemplates.value.length)

/**
 * 场景筛选 chip 带数量；当前 tab 下 0 个的场景置灰不可点。
 * 注意计数不能复用 matchStoreScene/matchPageScene —— 那两个读 sceneFilter.value，
 * 在这里调用会形成 computed 循环依赖。这里直接用 resolver 拿场景 key 再比对。
 */
/**
 * 场景筛选 chip 的数量 —— **按当前 Tab 的真实数据算**。
 *
 * 🔴 2026-10-06 修「我的模板 0 却显示『全部场景 5』」。
 *   原来只有 `usePage = tab === 'page'` 一个分支，
 *   切到「我的模板」时走的是 `storeListBase`（**整店模板**的集合）——
 *   于是 0 个我的模板，却显示整店的 5 个场景计数。
 *   现在三个 Tab 各用自己的集合：
 *     store → storeListBase（整店）
 *     page  → pageTemplates（页面）
 *     mine  → myTemplates（我的）
 */
const sceneChipViews = computed(() => {
  const kind = tab.value
  const base =
    kind === 'page' ? pageTemplates.value : kind === 'mine' ? myTemplates.value : storeListBase.value
  const resolve = (r: unknown) =>
    kind === 'page'
      ? resolvePageTemplateScene(r as Record<string, unknown>)
      : resolveStoreTemplateScene(r as unknown as Record<string, unknown>)

  return sceneChips.map((s) => {
    if (s.key === 'all') return { ...s, count: base.length }
    const count = base.filter((r) => resolve(r) === s.key).length
    return { ...s, count }
  })
})

/**
 * 是否有生效中的筛选 —— 决定「重置筛选」出不出现在工具区（需求 3）。
 * 🔴 没有筛选时不要显示这个按钮：一个点了没变化的按钮比没有按钮更让人困惑。
 */
const hasActiveFilter = computed(() => !!keyword.value || sceneFilter.value !== 'all')

/** 一键回到「全部场景 + 空关键词」。不改 Tab、不动滚动位置。 */
function resetFilters() {
  keyword.value = ''
  sceneFilter.value = 'all'
}

watch(tab, (v) => {
  router.replace({ query: { ...route.query, tab: v === 'store' ? undefined : v } })
})

function onViewportResize() {
  viewportWide.value = window.innerWidth >= WIDE_PREVIEW_PX
}

function closeSidePanel() {
  sidePanel.value = 'none'
  pendingActivate.value = null
  // 关掉预览后回到原来的浏览位置（需求 8）
  restoreScroll()
}

/* ── 预览浮层的滚动位置保持（2026-10-09，需求 8）──────────────────────
 * 🔴 为什么需要：宽屏预览是**固定浮层**（.tpl-pv-dock），开关时列表内容没变，
 *    但浮层移除会触发重排，滚动容器的 scrollTop 归零 —— 运营看完第 12 张卡的
 *    预览，一关就回到列表顶部，得重新滚一遍。筛选条件同理（keyword/sceneFilter
 *    都是 ref，本来就会保留，这里不动它们）。
 *
 * ⚠️ 不能写死 `.app-main`：工作台壳（layout .is-mini）里 `.app-main` 的 overflow
 *    被算成 `hidden/auto`，但它**自身并不滚动**，真正滚动的是 `.main-container`。
 *    这里从本页根节点往上找**第一个真能滚的祖先**（判据与 product/edit.vue 的
 *    resolveScrollRoot 一致）。
 */
let scrollMemo = 0

function resolveScroller(): HTMLElement | null {
  let node: HTMLElement | null = document.querySelector('.tpl-view')?.parentElement ?? null
  while (node && node !== document.body) {
    const cs = getComputedStyle(node)
    if (/(auto|scroll|overlay)/.test(cs.overflowY) && node.scrollHeight > node.clientHeight) {
      return node
    }
    node = node.parentElement
  }
  return null
}

/**
 * 记录当前位置。
 * ⚠️ 只在「本来没开预览」时记：连续切换预览（A→B）不该覆盖，
 *    否则关掉后停在第 B 张的位置，而不是用户开始浏览前的位置。
 */
function rememberScroll() {
  if (sidePanel.value !== 'none' || previewDialogVisible.value) return
  const el = resolveScroller()
  scrollMemo = el ? el.scrollTop : window.scrollY
}

/** 还原位置。必须等浮层移除后的 DOM 更新完成，否则会被重排覆盖 */
function restoreScroll() {
  if (!scrollMemo) return
  const top = scrollMemo
  void nextTick(() => {
    const el = resolveScroller()
    if (el) el.scrollTop = top
    else window.scrollTo({ top })
  })
}

/** Esc 关闭预览 —— el-dialog 自带这条，但右侧浮层是自定义节点，需要自己接 */
function onPreviewKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (sidePanel.value !== 'none') closeSidePanel()
}

function storePreviewUrl(item: ReleaseRecord): string {
  const id = toReleaseId(item.id)
  if (id == null) return ''
  const { href } = router.resolve({
    path: '/h5/miniapp-preview',
    query: { view: 'config', releaseId: String(id), embed: '1', ...(item.semver ? { semver: item.semver } : {}) },
  })
  return `${window.location.origin}${href}`
}

function isInUse(item: ReleaseRecord) {
  if (siteTemplateId.value != null && Number(item.id) === Number(siteTemplateId.value)) return true
  return item.isCurrent === 1 || item.isCurrent === true
}

function isLiveTemplate(item: ReleaseRecord) {
  if (liveTemplateId.value != null && Number(item.id) === Number(liveTemplateId.value)) return true
  return isInUse(item) && !(item as any).pending
}

function displayNameFull(item: ReleaseRecord | Record<string, any>) {
  return String((item as any).templateName || item.releaseNotes || `模板 #${item.id}`)
}

function formatTime(t?: string) {
  return t ? String(t).replace('T', ' ').slice(0, 16) : '—'
}

function storeThumb(item: ReleaseRecord) {
  const cover = String((item as any).coverUrl || (item as any).cover_url || '').trim()
  if (cover) return cover
  return storeTemplateThumbUrl(item)
}

/** 页面模板：从自己的 DSL 提取骨架（单页，所以只有一个 tab） */
function pageSkeleton(tpl: Record<string, unknown>) {
  return extractTemplateSkeleton({ snapshot: JSON.stringify({ pages: [{ name: tpl.name, dslContent: tpl.dslContent ?? tpl.dsl }] }) } as any)
}

function pageThumb(tpl: Record<string, unknown>) {
  return pageTemplateThumbUrl(tpl)
}

function tplArtStyle(item: ReleaseRecord) {
  if (storeThumb(item)) return {}
  const colors = ['#F4E3D3', '#E1E9F5', '#DDEFE4', '#F5E7CC', '#F3DDE6', '#E9E4DD']
  const id = Number(item.id) || 0
  return { background: colors[id % colors.length] }
}

function artBg(item: ReleaseRecord) {
  const colors = ['#F4E3D3', '#E1E9F5', '#DDEFE4', '#F5E7CC', '#F3DDE6', '#E9E4DD']
  const id = Number(item.id) || 0
  return colors[id % colors.length]
}

/** 兜底色板：只在快照里读不到主色时用，按 id 稳定取色避免每次渲染都变 */
const ACCENT_FALLBACK = ['#B4430F', '#2458A6', '#1F7A4D', '#8F5400', '#7A3E5C', '#5E5146']

/** 兜底取色：只在完全读不到任何真实主色时用 */
/**
 * 卡片副标题里的「包含核心页面」。
 * 只取前 5 个并且只显示短名——列表卡片不是详情页，堆满标签反而看不清。
 */
function corePagesOf(item: ReleaseRecord): string[] {
  const raw = (item as unknown as Record<string, unknown>)
  const list = (raw.corePages || raw.pageNames || raw.pages) as unknown
  if (Array.isArray(list) && list.length) {
    return list
      .map((p) => {
        const s = typeof p === 'string' ? p : String((p as Record<string, unknown>)?.name || '')
        return s.split('/').filter(Boolean).pop() || s
      })
      .filter(Boolean)
      .slice(0, 5)
  }
  // 没有显式列表时，用导航条目数给个下限提示，不编造页面名
  const n = Number(item.pageCount || 0)
  return n > 0 ? [`${n} 个页面`] : []
}

/** 卡片「···」菜单统一分发 */
function onCardMenu(cmd: string, item: ReleaseRecord) {
  if (cmd === 'qr') return previewStoreQr(item)
  if (cmd === 'duplicate') return duplicateStore(item)
  if (cmd === 'edit') return openEditStoreMeta(item)
  if (cmd === 'edit-site') return editStoreSite(item)
  if (cmd === 'capture') return captureStoreFromSite(item)
  if (cmd === 'delete') return deleteStore(item)
  if (cmd === 'versions') return openVersions(item)
  if (cmd === 'upgrade') return openUpgrade(item)
}

/* ══ 模板版本（升版 / 差异 / 逐页升级）══════════════════════
   🔴 三个抽屉共用一个 templateId —— 同一次操作里换模板会
   让用户以为在看另一个模板的版本。所以打开时固定下来，
   关掉才清。 */
const versionsOpen = ref(false)
const upgradeOpen = ref(false)
const diffOpen = ref(false)
const versionTplId = ref<number | null>(null)
const versionTplName = ref('')
const diffFrom = ref<number | null>(null)
const diffTo = ref<number | null>(null)

function tplIdOf(item: ReleaseRecord): number | null {
  const n = Number((item as unknown as Record<string, unknown>).templateId ?? item.id)
  return Number.isFinite(n) && n > 0 ? n : null
}

function openVersions(item: ReleaseRecord) {
  const id = tplIdOf(item)
  if (id == null) {
    ElMessage.warning('该记录没有模板 ID，无法读取版本历史')
    return
  }
  versionTplId.value = id
  versionTplName.value = item.templateName || ''
  versionsOpen.value = true
}

function openUpgrade(item: ReleaseRecord) {
  const id = tplIdOf(item)
  if (id == null) {
    ElMessage.warning('该记录没有模板 ID，无法读取受影响页面')
    return
  }
  versionTplId.value = id
  versionTplName.value = item.templateName || ''
  upgradeOpen.value = true
}

/** 从版本历史里选中两版 → 打开差异抽屉 */
function onCompareVersions(payload: { from: number; to: number }) {
  diffFrom.value = payload.from
  diffTo.value = payload.to
  diffOpen.value = true
}

function accentOf(item: ReleaseRecord) {
  return accentListOf(item)[0] || ACCENT_FALLBACK[(Number(item.id) || 0) % ACCENT_FALLBACK.length]
}

/**
 * 卡片上的主色小圆点。
 * 数据源优先级：① 列表接口带的 themeSnapshot → ② 已缓存的 release 详情快照 → ③ 兜底色板。
 * 之前是纯按 id 取模，导致不同模板显示同一批颜色、且和实际风格完全无关——
 * 那不是「预判风格」，是误导。
 */
const accentCache = new Map<string, string[]>()

function pickColors(cfg: Record<string, unknown> | null | undefined): string[] {
  if (!cfg) return []
  const theme = (cfg.theme || cfg.siteTheme || {}) as Record<string, unknown>
  const mine = (cfg.minePageConfig || {}) as Record<string, unknown>
  const out: string[] = []
  const push = (v: unknown) => {
    const s = String(v || '').trim()
    if (/^#[0-9a-fA-F]{3,8}$/.test(s) && !out.includes(s)) out.push(s)
  }
  push(theme.primaryColor)
  push(theme.tabBarActiveColor)
  push(theme.secondaryColor)
  push(mine.themeColor)
  return out.slice(0, 3)
}

function accentListOf(item: ReleaseRecord): string[] {
  const id = String(item.id ?? '')
  const fromList = pickColors(
    ((item as unknown as Record<string, unknown>).themeSnapshot
      || (item as unknown as Record<string, unknown>).theme) as Record<string, unknown> | undefined,
  )
  if (fromList.length) {
    accentCache.set(id, fromList)
    return fromList
  }
  const cached = accentCache.get(id)
  if (cached?.length) return cached
  return []
}

/** 异步补齐主色：卡片先渲染，拿到详情后再点亮圆点 */
async function warmAccent(item: ReleaseRecord) {
  const id = toReleaseId(item.id)
  if (id == null || accentCache.has(String(item.id))) return
  try {
    const res = await getReleaseDetail(id)
    const detail = (res as { data?: Record<string, unknown> })?.data || (res as Record<string, unknown>)
    const snap = detail?.snapshot ?? detail?.configSnapshot
    const cfg = typeof snap === 'string' ? JSON.parse(snap) : snap
    const colors = pickColors(cfg as Record<string, unknown>)
    if (colors.length) accentCache.set(String(item.id), colors)
  } catch {
    /* 拿不到就保持无圆点，比假色好 */
  }
}

function pageArtBg(tpl: any) {
  const colors = ['#F4E3D3', '#E1E9F5', '#DDEFE4', '#F5E7CC', '#F3DDE6']
  const id = Number(tpl.id) || String(tpl.name || '').length
  return colors[id % colors.length]
}

const qrVisible = ref(false)
const qrReleaseId = ref<number | null>(null)

async function previewStore(item: ReleaseRecord) {
  const id = toReleaseId(item.id)
  if (id == null) {
    ElMessage.warning('无法预览：模板 ID 无效')
    return
  }
  rememberScroll()
  previewKind.value = 'store'
  previewStoreItem.value = item
  previewPageItem.value = null
  previewTitle.value = displayNameFull(item)
  previewSrc.value = storePreviewUrl(item)
  previewLoading.value = false
  if (viewportWide.value) {
    previewDialogVisible.value = false
    sidePanel.value = 'preview'
  } else {
    sidePanel.value = 'none'
    previewDialogVisible.value = true
  }
}

/**
 * 页面模板预览（2026-10-06 修复「点了没反应」）。
 *
 * 🔴 真实 bug：失败分支里调了 `closeSidePanel()` —— **把面板直接关掉**。
 *   用户点「预览」→ 如果 createPreviewDraft 失败（DSL 缺失 / 凭证接口报错 /
 *   网络问题），面板一闪就没了，只剩一条转瞬即逝的 toast。
 *   表现就是任务书说的「点击后没有可见响应」——
 *   **看起来像按钮坏了，而不是像出错了**。
 *
 * 现在三态齐全（任务书要求）：
 *   加载中 → 转圈 +「正在准备预览」
 *   失败   → 面板**保持打开** + 明确原因 + 「重试」按钮
 *   成功   → 渲染 iframe
 *
 * ⚠️ 关于「不要创建实际页面才能预览」：
 *   createPreviewDraft 建的是**带 token 的临时预览对象**（后端 /preview-draft），
 *   不是 mp_page 里的真实页面，且有 deletePreviewDraft 可清理。
 *   所以它满足要求；但**失败时不能靠"关掉面板"掩盖**。
 */
const previewError = ref('')

/** 页面模板的预览 token，用于重试与关闭时清理 */
const pagePreviewToken = ref('')

async function openPagePreview(tpl: Record<string, unknown>) {
  rememberScroll()
  previewKind.value = 'page'
  previewPageItem.value = tpl
  previewStoreItem.value = null
  previewTitle.value = String(tpl.name || '页面模板')
  previewSrc.value = ''
  previewError.value = ''
  pagePreviewToken.value = ''
  previewLoading.value = true

  // 先把面板打开（窄屏走弹窗），**再**去加载数据
  if (viewportWide.value) {
    previewDialogVisible.value = false
    sidePanel.value = 'preview'
  } else {
    sidePanel.value = 'none'
    previewDialogVisible.value = true
  }

  try {
    const dsl =
      typeof tpl.dslContent === 'string' ? JSON.parse(tpl.dslContent) : (tpl.dsl || tpl.dslContent)
    if (!dsl) throw new Error('该模板没有可用内容（dslContent 为空）')
    const res = await createPreviewDraft({ dsl, pageTitle: previewTitle.value })
    const token = String((res as any)?.data?.token || (res as any)?.token || '')
    if (!token) throw new Error('预览凭证生成失败：接口未返回 token')
    pagePreviewToken.value = token
    previewSrc.value = `${window.location.origin}/h5/draft-preview?token=${encodeURIComponent(token)}`
  } catch (e: unknown) {
    // 🔴 关键：面板**保持打开**，把错误显示出来，而不是关掉它
    previewError.value = apiErrorMessage(e, '预览失败') || '预览失败，请重试'
  } finally {
    previewLoading.value = false
  }
}

/** 预览失败后的重试（复用同一模板，成功后覆盖错误态） */
async function retryPreview() {
  const tpl = previewKind.value === 'page' ? previewPageItem.value : previewStoreItem.value
  if (!tpl) return
  if (previewKind.value === 'page') {
    await openPagePreview(tpl)
  } else {
    await previewStore(tpl as any)
  }
}

/** 关闭预览时清理临时预览对象，避免在服务端留垃圾 */
async function cleanupPagePreviewToken() {
  const token = pagePreviewToken.value
  pagePreviewToken.value = ''
  if (!token) return
  try {
    await deletePreviewDraft(token)
  } catch {
    // 清理失败不影响用户（临时对象有服务端过期策略），静默处理
  }
}

function onPreviewDialogClosed() {
  previewSrc.value = ''
  previewError.value = ''
  // 清理临时预览对象，避免服务端留垃圾
  void cleanupPagePreviewToken()
  // 窄屏走弹窗，关闭后同样要回到原位置（需求 8）
  restoreScroll()
}

function applyFromPreview() {
  if (previewKind.value === 'store' && previewStoreItem.value) {
    previewDialogVisible.value = false
    confirmActivate(previewStoreItem.value)
    return
  }
  if (previewKind.value === 'page' && previewPageItem.value) {
    previewDialogVisible.value = false
    applyPageTpl(previewPageItem.value)
  }
}

function qrFromPreview() {
  if (previewStoreItem.value) previewStoreQr(previewStoreItem.value)
}

function previewStoreQr(item: ReleaseRecord) {
  const id = toReleaseId(item.id)
  if (id == null) return
  qrReleaseId.value = id
  qrVisible.value = true
}

async function confirmActivate(item: ReleaseRecord) {
  const id = toReleaseId(item.id)
  if (id == null) return
  pendingActivate.value = { id, name: displayNameFull(item), raw: item }
  keepTheme.value = true
  impactTabs.value = []
  impactPageCount.value = Number(item.pageCount || 0)
  try {
    const res = await getReleaseDetail(id)
    const detail = (res as any)?.data || res
    const snap = detail?.snapshot
    const cfg = typeof snap === 'string' ? JSON.parse(snap) : snap
    const tabs = cfg?.tabbarItems || cfg?.systemConfig?.tabbarItems || cfg?.tabBar || cfg?.tabs || []
    impactTabs.value = Array.isArray(tabs) ? tabs : []
    if (Array.isArray(cfg?.pages) && cfg.pages.length) {
      impactPageCount.value = cfg.pages.length
    } else if (impactTabs.value.length) {
      impactPageCount.value = impactTabs.value.length
    }
  } catch {
    /* 详情失败时用列表 pageCount 兜底 */
  }
  sidePanel.value = 'impact'
}

/**
 * 套用整店模板 —— 这是全站**破坏性最强的操作**。
 *
 * 🔴 2026-10-06 加防呆。原来这里是 `doActivate()` 直接调接口、**零确认**：
 *   卡片左下角一个「应用模板」按钮，点一下就把当前小程序
 *   4~5 个页面 + 底部导航 + 品牌色全部换成模板的。
 *   运营误触 → 已搭建的页面全丢，且**只能从历史快照手动找回**。
 *
 * 现在四重防呆：
 *   1. 必须先在右侧「影响面」面板看过（面板里已列出会被替换的页面与导航）；
 *   2. 二次确认弹窗，且**明确列出**会被替换什么（不是泛泛地说"会覆盖"）；
 *   3. 🔴 要求**手动输入「应用」二字** —— 不能靠点一下鼠标完成；
 *      批量操作时"手快连点"是主要事故来源，这一条专门挡它；
 *   4. 明确告知**未发布的改动会被丢弃**。
 *
 * 另：套用只改**编辑态草稿**，不影响线上 —— 真正生效仍需去「版本管理」发布。
 * 这条必须说清楚，否则运营会以为已经生效。
 */
async function doActivate() {
  if (!pendingActivate.value) return
  const item = pendingActivate.value
  const name = displayNameFull(item as unknown as ReleaseRecord)
  const tabCount = impactTabs.value.length
  const pageCount = impactPageCount.value

  // 防呆 2 + 3：列出影响面 + 要求手输确认词
  const lines = [
    `即将把「${name}」套用到当前小程序：`,
    '',
    pageCount ? `· 替换 ${pageCount} 个页面内容` : '',
    tabCount ? `· 替换底部导航（${tabCount} 个入口：${impactTabs.value.slice(0, 5).map((t: any) => t.text || t.name || '?').join('、')}${tabCount > 5 ? '…' : ''}）` : '',
    '· 套用该模板的品牌配色与主题',
    '',
    '⚠️ 当前「未发布的改动」会被丢弃，且无法自动找回。',
    '⚠️ 套用只改编辑态草稿，**不会立刻影响线上用户**；需要去「版本管理」发布后才生效。',
    '',
    '若不确定，请先点「取消」并到「版本管理」确认当前状态。',
    '',
    '请输入「应用」二字以确认：',
  ].filter(Boolean)

  try {
    await ElMessageBox.prompt(lines.join('\n'), `套用整店模板：${name}`, {
      confirmButtonText: '确认套用',
      cancelButtonText: '取消',
      type: 'warning',
      inputPlaceholder: '应用',
      inputValidator: (v: string) =>
        String(v || '').trim() === '应用' ? true : '请准确输入「应用」二字',
      customClass: 'tpl-confirm',
    })
  } catch {
    return
  }

  activatingId.value = item.id
  try {
    await activateStoreTemplate(item.id)
    ElMessage.success(
      '已套用整店模板到草稿：页面内容已切换。站点导航/配色请到「版本管理」发布后才会影响用户。',
    )
    closeSidePanel()
    await load()
    router.push('/mini/versions')
  } catch (e: unknown) {
    const msg = apiErrorMessage(e, '套用失败')
    if (msg && shouldShowLocalError(e)) ElMessage.error(msg)
  } finally {
    activatingId.value = null
  }
}

async function applyPageTpl(tpl: any) {
  try {
    const dsl = typeof tpl.dslContent === 'string' ? JSON.parse(tpl.dslContent) : (tpl.dsl || tpl.dslContent)
    if (!dsl) {
      ElMessage.warning('该模板无可用内容，请换一套或从空白页开始')
      return
    }
    const id = await applyPageTemplate({ name: tpl.name || '页面模板', category: tpl.category, dsl })
    ElMessage.success('已生成草稿页')
    router.push(`/mini/pages/${id}/editor`)
  } catch (e: unknown) {
    if (isUserCancelError(e)) return
    const msg = apiErrorMessage(e, '套用失败')
    if (msg && shouldShowLocalError(e)) ElMessage.error(msg)
  }
}

function formatDateYmd(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function createFromCurrent() {
  saveDialogMode.value = 'create'
  editingStoreId.value = null
  saveNameLocked.value = false
  saveDefaultName.value = `${siteName.value || '我的小程序'} · ${formatDateYmd()}`
  saveDefaultScene.value = 'content'
  saveDefaultDescription.value = ''
  saveDefaultCover.value = ''
  saveDialogVisible.value = true
}

function openEditStoreMeta(item: ReleaseRecord) {
  // 官方预置模板属全局资产：与 deleteStore / editStoreSite 同一口径，不给编辑入口。
  // 漏这条会让 content_ops 直接改掉所有租户共用的模板。
  if (isSystemStore(item)) {
    ElMessage.info('官方预置模板不可编辑，可先「复制为我的模板」再改')
    return
  }
  const id = toReleaseId(item.id)
  if (id == null) return
  saveDialogMode.value = 'edit'
  editingStoreId.value = id
  saveNameLocked.value = isSystemStore(item)
  saveDefaultName.value = displayNameFull(item)
  saveDefaultScene.value = String(
    (item as any).templateScene || (item as any).template_scene || resolveStoreTemplateScene(item as unknown as Record<string, unknown>) || 'content',
  )
  saveDefaultDescription.value = String(item.releaseNotes || '')
  saveDefaultCover.value = String((item as any).coverUrl || (item as any).cover_url || '')
  saveDialogVisible.value = true
}

async function editStoreSite(item: ReleaseRecord) {
  const id = toReleaseId(item.id)
  if (id == null) return
  if (isSystemStore(item)) {
    ElMessage.info('系统模板请先用「应用」选用，再到「外观」里改导航与配色')
    return
  }
  try {
    if (!isInUse(item)) {
      await ElMessageBox.confirm(
        '将先选用这套模板，再打开外观与导航编辑。继续？',
        '编辑站点',
        { type: 'info', confirmButtonText: '继续', cancelButtonText: '取消' },
      )
      activatingId.value = id
      await activateStoreTemplate(id)
      await load()
    }
    router.push('/mini/workbench?tab=brand')
  } catch (e: unknown) {
    if (e === 'cancel') return
    const msg = apiErrorMessage(e, '打开编辑失败')
    if (msg && shouldShowLocalError(e)) ElMessage.error(msg)
  } finally {
    activatingId.value = null
  }
}

async function captureStoreFromSite(item: ReleaseRecord) {
  const id = toReleaseId(item.id)
  if (id == null) return
  try {
    await ElMessageBox.confirm(
      `用当前正在搭建的小程序内容覆盖「${displayNameFull(item)}」的快照？`,
      '覆盖保存',
      { type: 'warning', confirmButtonText: '覆盖', cancelButtonText: '取消' },
    )
    await captureStoreTemplate(id)
    ElMessage.success('已用当前站点内容更新该模板')
    await load()
  } catch (e: unknown) {
    if (e === 'cancel') return
    const msg = apiErrorMessage(e, '保存失败')
    if (msg && shouldShowLocalError(e)) ElMessage.error(msg)
  }
}

function canEditPageTpl(tpl: Record<string, unknown>) {
  return canDeletePageTpl(tpl)
}

function goEditPageTpl(tpl: Record<string, unknown>) {
  router.push({ path: '/page-builder/template-center', query: { editId: String(tpl.id || '') } })
}

function canDeleteStore(item: ReleaseRecord) {
  return !isSystemStore(item)
}

function canDeletePageTpl(tpl: Record<string, unknown>) {
  const src = String(tpl.source || tpl.templateSource || tpl.origin || '').toLowerCase()
  if (src === 'system' || src === 'builtin') return false
  const flag = tpl.isSystem ?? tpl.system ?? tpl.builtin
  if (flag === true || flag === 1 || flag === '1') return false
  return tpl.id != null && Number(tpl.id) > 0
}

async function duplicateStore(item: ReleaseRecord) {
  const id = toReleaseId(item.id)
  if (id == null) return
  try {
    await duplicateStoreTemplate(id)
    ElMessage.success('已复制到我的模板，可在列表中应用或删除')
    tab.value = 'mine'
    await load()
  } catch (e: unknown) {
    const msg = apiErrorMessage(e, '复制失败')
    if (msg && shouldShowLocalError(e)) ElMessage.error(msg)
  }
}

async function deleteStore(item: ReleaseRecord) {
  if (isSystemStore(item)) {
    ElMessage.warning('系统预置模板不能删除，可先「复制」再改')
    return
  }
  const id = toReleaseId(item.id)
  if (id == null) return
  const inUseHint = isInUse(item)
    ? '这套正在用于当前搭建，删除后仅取消模板关联，已生成的页面与导航草稿会保留。'
    : ''
  try {
    await ElMessageBox.confirm(
      `确认删除「${displayNameFull(item)}」？删除后不可恢复。${inUseHint ? `\n\n${inUseHint}` : ''}`,
      '删除整店模板',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
    await deleteRelease(id)
    ElMessage.success('已删除')
    if (sidePanel.value === 'preview' && previewStoreItem.value?.id === item.id) {
      closeSidePanel()
      previewDialogVisible.value = false
    }
    await load()
  } catch (e: unknown) {
    if (e === 'cancel') return
    const msg = apiErrorMessage(e, '删除失败')
    if (msg && shouldShowLocalError(e)) ElMessage.error(msg)
  }
}

async function deletePageTpl(tpl: Record<string, unknown>) {
  if (!canDeletePageTpl(tpl)) {
    ElMessage.warning('系统预置页面模板不能删除')
    return
  }
  const id = Number(tpl.id)
  try {
    await ElMessageBox.confirm(
      `确认删除页面模板「${tpl.name || id}」？`,
      '删除页面模板',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
    await deleteTemplate(id)
    ElMessage.success('已删除')
    await load()
  } catch (e: unknown) {
    if (e === 'cancel') return
    const msg = apiErrorMessage(e, '删除失败')
    if (msg && shouldShowLocalError(e)) ElMessage.error(msg)
  }
}

async function onSaveTemplateSubmit(payload: {
  templateName: string
  scene: string
  description?: string
  coverUrl?: string
}) {
  creating.value = true
  saveDialogRef.value?.setSubmitting(true)
  try {
    if (saveDialogMode.value === 'edit' && editingStoreId.value != null) {
      await updateStoreTemplate(editingStoreId.value, {
        templateName: saveNameLocked.value ? undefined : payload.templateName,
        scene: payload.scene,
        description: payload.description ?? '',
        coverUrl: payload.coverUrl ?? '',
      })
      ElMessage.success('已保存模板信息')
    } else {
      await createStoreTemplate(payload)
      ElMessage.success('已从当前站点新建模板')
      tab.value = 'store'
    }
    saveDialogVisible.value = false
    await load()
  } catch (e: unknown) {
    const msg = apiErrorMessage(e, saveDialogMode.value === 'edit' ? '保存失败' : '创建失败')
    if (msg && shouldShowLocalError(e)) ElMessage.error(msg)
  } finally {
    creating.value = false
    saveDialogRef.value?.setSubmitting(false)
  }
}

async function load() {
  loading.value = true
  try {
    const [storeRes, pageRes, site, live] = await Promise.all([
      getStoreTemplates(),
      getPageTemplates({ current: 1, size: 50 }).catch(() => null),
      getMiniSite('draft').catch(() => null),
      getMiniSite('live').catch(() => null),
    ])
    // 🔴 不能用 `|| []`：若data 是**对象**（错误响应 / 结构变化 / 多包一层），
    //   `|| []` 不生效（对象是truthy），后续 .find / .filter / .map 会抛
    //   "X.value.filter is not a function" → 整页白屏。2026-10-06 实测。
    //   toRecords 保证返回值一定是数组；解包口径统一，见 utils/list-response.ts。
    storeTemplates.value = toRecords<ReleaseRecord>(storeRes)
    pageTemplates.value = toRecords<any>(pageRes)
    currentTabBar.value = site?.tabBar || []
    siteTemplateId.value = site?.templateId != null ? Number(site.templateId) : null
    liveTemplateId.value = live?.templateId != null ? Number(live.templateId) : null
    siteName.value = String(site?.name || site?.brand?.name || '我的小程序')
    const inUse = storeTemplates.value.find((r) => isInUse(r))
    currentPageCount.value = Number(inUse?.pageCount || currentTabBar.value.length || 0)
    // 卡片主色圆点：列表接口通常不带 theme，靠详情快照补齐（失败就不显示，不填假色）
    void Promise.all(
      [...storeTemplates.value, ...myTemplates.value].map((r) => warmAccent(r)),
    )
  } catch (e: unknown) {
    const msg = apiErrorMessage(e, '加载模板失败')
    /*
     * 🔴 2026-10-09（需求 10）：失败必须**留在页面上**，不能只弹一个 toast。
     *   原来失败只 toast，而 `loaded` 照样置 true → 骨架消失、列表为空，
     *   页面显示「还没有模板」—— 用户会把「加载失败」误读成「确实没有模板」，
     *   这是最坏的一种反馈。现在留失败态 + 重试，并让空态在失败时不渲染。
     */
    loadError.value = msg || '加载模板失败'
    if (msg && shouldShowLocalError(e)) ElMessage.error(msg)
  } finally {
    loading.value = false
    loaded.value = true
  }
}

/** 重新拉取（失败态里的「重试」） */
async function retryLoad() {
  loadError.value = ''
  await load()
}

onMounted(() => {
  window.addEventListener('resize', onViewportResize)
  // 右侧预览浮层是自定义节点，Esc 需要自己接（el-dialog 那条自带）
  document.addEventListener('keydown', onPreviewKeydown)
  load()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onViewportResize)
  document.removeEventListener('keydown', onPreviewKeydown)
})
</script>

<style scoped lang="scss">
/*
 * 🔴 2026-10-09 顶部紧凑化（需求 1）。
 * 根节点继承 `.mini-wb.mw-page`，那里是 `padding: 24px 28px 48px; gap: 18px` ——
 * 「标题 / Tab / 工具区 / 计数 / 列表」五个直接子块各留 18px，头部到列表一下就是 90px。
 * 这里局部收紧，**不动全局 mw-page**（其他 mini 页面依赖那个间距）。
 *
 * ⚠️ 选择器写 `.mini-wb.tpl-view`（scoped 编译后带 data-v 属性）= (0,3,0)，
 *    稳定压过 `.mini-wb.mw-page` 的 (0,2,0) —— 不依赖样式注入顺序。
 */
.mini-wb.tpl-view {
  gap: 12px;
  padding: 18px 24px 44px;
}

/* ── 二级筛选栏（2026-10-06）───────────────────────────────────────────
   原来「一级分类Tab」与「场景胶囊」在同一个 .tabs-line 里，
   主次不分；现在拆成两行：一行 Tab、一行 搜索+场景。 */
.tpl-filterbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 0 0 10px;
  border-bottom: 1px solid var(--saas-border);
  /*
   * 2026-10-09：去掉 margin-bottom。
   * 根节点 `.mini-wb.tpl-view` 的 gap 已经给了块间距，两者叠加会凭空多 10px，
   * 加上 border 的视觉分隔线，头部到列表显得很空。
   */
}

/* 「重置筛选」推到工具区最右（需求 3）——与搜索框分处两端，不和场景胶囊抢视线 */
.tpl-reset {
  margin-left: auto;
  flex: 0 0 auto;
}

/*
 * 加载失败态（需求 10）。
 * 🔴 配色**复用** `.saas-note--danger`（saas-tokens.scss 已有的项目语义色），
 *    这里只补排版：两行文案 + 把「重新加载」推到右端。
 *    刻意不自己写颜色 —— 否则又是一个"同一个语义两套色值"的分叉。
 */
.tpl-loadfail__txt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  b {
    font-weight: 600;
  }
}
.tpl-loadfail .btn {
  margin-left: auto;
  flex: 0 0 auto;
  align-self: center;
}

.tpl-search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  width: 240px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--saas-border);
  border-radius: var(--saas-r-md);
  background: var(--saas-surface);
  color: var(--saas-ink-3);
  transition: border-color var(--saas-t) var(--saas-ease);
  &:focus-within {
    border-color: var(--saas-accent);
    box-shadow: var(--saas-ring);
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    font-family: inherit;
    font-size: var(--saas-fs-cap);
    color: var(--saas-ink);
    outline: none;
    &::placeholder { color: var(--saas-ink-3); }
    /* 去掉 Safari/Chrome 原生搜索框的清除按钮，我们自己有 */
    &::-webkit-search-cancel-button { display: none; }
  }
}
.tpl-search__clear {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border: 0;
  border-radius: var(--saas-r-full);
  background: var(--saas-sunken);
  color: var(--saas-ink-3);
  cursor: pointer;
  &:hover { color: var(--saas-ink); }
}

.scene-chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  padding-bottom: 0;
  .chip--empty {
    opacity: .45;
    cursor: not-allowed;
  }
  .chip--empty:hover {
    border-color: var(--line, #e8dfd3) !important;
    background: transparent !important;
  }
}
.tpl-title-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: flex-start;
}

/* 卡片主色小圆点：不点进预览就能预判色彩风格 */
.tpl-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
  i {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 1px solid rgba(0, 0, 0, .1);
    display: block;
  }
}

/* 「包含核心页面」标签行 */
.tpl-pages {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  font-size: 11.5px;
  margin-top: 2px;
  .tag.t-page {
    font-size: 10.5px;
    padding: 1px 6px;
    background: var(--soft, #F5F1EA);
    border: 1px solid var(--line2, #E8DFD3);
    border-radius: 5px;
    color: var(--mute, #8A7F72);
    white-space: nowrap;
  }
}

.tpl-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
  /*
   * 🔴 2026-10-09：推到底部，让同行的「预览 / 使用模板」横向对齐（需求 5）。
   * 依赖父级 `.tpl-body` 的 `flex: 1 1 auto`（在 mini-workbench.scss）。
   */
  margin-top: auto;
  padding-top: 2px;
  &--sub {
    margin-top: 6px;
    padding-top: 6px;
    border-top: 1px dashed var(--line, #e8dfd3);
  }
}
/**
 * 🔴 2026-10-06 封面容器改为**固定宽高比**。
 *
 * 原来只有 `min-height: 148px`、宽度随卡片走 ——
 * 在网格列宽变化时（侧栏折叠 / 窄屏 / 不同 Tab 下卡片数不同），
 * 封面会变成又窄又高的"白条"，里面的骨架线框被压得看不清。
 *
 * 现在用 `aspect-ratio: 16 / 10` 锁定比例：
 *   · 所有模板封面形状一致 → 可以横向比较版式
 *   · 不会因列宽变化而变形
 *   · 手机外框按比例缩放，模块块仍然可辨认
 *
 * 窄屏降为 4:3（更高一些，竖版模板也能看清）。
 */
.tpl-art {
  align-items: flex-end;
  overflow: hidden;
  /*
   * 🔴 2026-10-09：补 max-height，把预览区锁在 180–220px。
   * 原来只有 aspect-ratio（16/10）+ min-height —— 卡片越宽封面越高，
   * 4 列变 3 列时封面能长到 300px+，整页被撑得很长，信息密度更低。
   * 现在：窄卡按比例（280px 宽 → 175px），宽卡封顶 205px，同行卡片高度一致。
   * ⚠️ 与 mini-workbench.scss 里同名的那份已收敛（那边只管子元素样式），
   *    尺寸只在这里定义，避免同选择器两份定义互相覆盖。
   */
  aspect-ratio: 16 / 10;
  min-height: 168px;
  max-height: 205px;
  background: var(--saas-sunken);

  &.tpl-art--img {
    align-items: stretch;
    justify-content: center;
    padding: 0;
  }
}

.tpl-art-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;
  display: block;
}

/* 窄屏：封面改 4:3，竖版模板也能看清 */
@media (max-width: 900px) {
  .tpl-art {
    aspect-ratio: 4 / 3;
  }
}
.tpl-phone {
  width: 60px;
  border-radius: 10px 10px 0 0;
  background: #fff;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.impact {
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 13px;
  > div {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  b { font-weight: 500; display: block; }
  .faint { display: block; }
}
.impact-ic {
  color: var(--acc);
  display: inline-flex;
  margin-top: 2px;
  flex-shrink: 0;
}
.impact-panel {
  position: sticky;
  top: 72px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.list-meta {
  font-size: 13px;
  margin: 4px 0 12px;
}
/* 预览三态（2026-10-06）—— 与 TemplatePreviewPanel 保持一致的观感 */
/* ── 预览浮层容器（2026-10-06）─────────────────────────────────
 * 不依赖任何父容器布局：fixed + flex，
 * 避免"面板被排到长列表下方看不见"。 */
.tpl-pv-dock {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  justify-content: flex-end;
  pointer-events: none;
}
.tpl-pv-dock__scrim {
  position: absolute;
  inset: 0;
  background: rgb(15 23 42 / 0.28);
  pointer-events: auto;
}
/* ⚠️ 面板本体的样式在**子组件**里（scoped 隔离），这里覆盖不到 ——
   实测 .tpl-preview-panel 仍是 position: relative。
   正确做法：把浮层内的布局写进子组件，或用 :deep()。
   这里用 :deep()，由父组件的作用域穿透下去。 */
.tpl-pv-dock :deep(.tpl-preview-panel) {
  position: relative;
  top: auto;
  right: 0;
  width: min(420px, 92vw);
  max-height: 100vh;
  overflow-y: auto;
  border-radius: 12px 0 0 12px;
  box-shadow: -8px 0 28px rgb(15 23 42 / 0.14);
  pointer-events: auto;
  z-index: 1;
}

.tpl-pv-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 30px 18px;
  text-align: center;
  color: var(--saas-ink-2);
}
.tpl-pv-state.is-error {
  color: var(--saas-danger);
}
.tpl-pv-state__title {
  font-size: 14px;
  font-weight: 600;
  color: inherit;
}
.tpl-pv-state .btn {
  margin-top: 4px;
}

.tpl-preview-dialog-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  min-height: 420px;
}
.tpl-preview-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
  justify-content: center;
}
.tpl-btn-danger {
  color: var(--r, #c0392b);
  border-color: rgba(192, 57, 43, 0.35);
  &:hover {
    border-color: var(--r, #c0392b);
    background: rgba(192, 57, 43, 0.06);
  }
}
.tpl-add {
  min-height: 280px;
  border-style: dashed;
  border-color: var(--line);
  background: var(--soft, #faf8f5);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  cursor: pointer;
  font: inherit;
  color: var(--mute);
  text-align: center;
  padding: 20px;
  &:hover:not(:disabled) {
    border-color: var(--acc);
    color: var(--acc);
  }
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}
.tpl-add__plus {
  font-size: 32px;
  line-height: 1;
  font-weight: 300;
}
/* 双栏规则在 mini-workbench.scss：.tpl-layout.has-panel */
</style>
