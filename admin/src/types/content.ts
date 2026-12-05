/**
 * 内容管理相关类型定义
 */

/** 内容分类 */
export interface ContentCategory {
  id: number
  name: string
  parentId?: number | null
  parent_id?: number | null
  sortOrder?: number
  sort?: number
  icon?: string
  status: CategoryStatus
  children?: ContentCategory[]
  createdAt?: string
  created_at?: string
  updatedAt?: string
  updated_at?: string
}

/** 分类状态 */
export enum CategoryStatus {
  Enabled = 1,
  Disabled = 0,
}

/** 分类状态标签 */
export const CategoryStatusLabels: Record<CategoryStatus, string> = {
  [CategoryStatus.Enabled]: '启用',
  [CategoryStatus.Disabled]: '禁用',
}

/** 分类状态标签类型 */
export const CategoryStatusTagType: Record<CategoryStatus, string> = {
  [CategoryStatus.Enabled]: 'success',
  [CategoryStatus.Disabled]: 'danger',
}

/** 创建分类参数 */
export interface CreateCategoryParams {
  name: string
  parentId?: number | null
  parent_id?: number | null
  sortOrder?: number
  sort?: number
  icon?: string
  status?: CategoryStatus
}

/** 更新分类参数 */
export interface UpdateCategoryParams {
  name?: string
  parentId?: number | null
  parent_id?: number | null
  sortOrder?: number
  sort?: number
  icon?: string
  status?: CategoryStatus
}

/** 内容文章状态 */
export enum ContentStatus {
  Draft = 'draft',
  Scheduled = 'scheduled',
  Published = 'published',
  Unpublished = 'unpublished',
  Deleted = 'deleted',
}

/** 内容状态标签 */
export const ContentStatusLabels: Record<ContentStatus, string> = {
  [ContentStatus.Draft]: '草稿',
  [ContentStatus.Scheduled]: '待发布',
  [ContentStatus.Published]: '已上架',
  [ContentStatus.Unpublished]: '已下架',
  [ContentStatus.Deleted]: '回收站',
}

/** 内容状态标签类型 */
export const ContentStatusTagType: Record<ContentStatus, string> = {
  [ContentStatus.Draft]: 'info',
  [ContentStatus.Scheduled]: 'warning',
  [ContentStatus.Published]: 'success',
  [ContentStatus.Unpublished]: 'warning',
  [ContentStatus.Deleted]: 'danger',
}

/** 内容文章 */
export interface ContentArticle {
  id: number
  title: string
  category_id: number
  category_name?: string
  summary?: string
  content: string
  cover_image?: string
  tags: ContentTag[]
  status: ContentStatus
  author?: string
  authorRole?: string
  visibility?: string
  auditStatus?: string
  sort: number
  is_top: boolean
  commentVisible?: number
  commentEnabled?: number
  published_at?: string
  first_published_at?: string
  unpublished_at?: string
  deleted_at?: string
  scheduled_at?: string
  created_at: string
  updated_at: string
}

/** 创建内容参数 */
export interface CreateContentParams {
  title: string
  category_id?: number
  categoryId?: number
  summary?: string
  content: string
  cover_image?: string
  coverImage?: string
  tag_ids?: number[]
  status?: ContentStatus
  author?: string
  authorRole?: string
  visibility?: string
  auditStatus?: string
  sort?: number
  is_top?: boolean
  commentVisible?: number
  commentEnabled?: number
}

/** 更新内容参数 */
export interface UpdateContentParams {
  title?: string
  category_id?: number
  categoryId?: number
  summary?: string
  content?: string
  cover_image?: string
  coverImage?: string
  tag_ids?: number[]
  status?: ContentStatus
  author?: string
  authorRole?: string
  visibility?: string
  auditStatus?: string
  sort?: number
  is_top?: boolean
  commentVisible?: number
  commentEnabled?: number
}

/** 全局评论控制配置 */
export interface CommentControlConfig {
  showComments: boolean
  allowComment: boolean
  auditRequired: boolean
}

/** 单篇文章评论控制参数 */
export interface ContentCommentControlParams {
  commentVisible?: number
  commentEnabled?: number
}

/** 内容形态（列表筛选 / 表格展示 / 编辑页统一） */
export type ContentFormatType = 'article' | 'note' | 'moment' | 'rich' | 'video'

export const CONTENT_FORMAT_META: Record<
  ContentFormatType,
  { label: string; tagType: 'success' | 'warning' | 'info' | 'danger' | '' }
> = {
  article: { label: '长文', tagType: 'success' },
  note: { label: '笔记', tagType: 'warning' },
  moment: { label: '动态', tagType: 'info' },
  rich: { label: '图文', tagType: '' },
  video: { label: '视频', tagType: 'danger' },
}

/** 筛选下拉顺序（与表格 typeLabel 一致） */
export const CONTENT_FORMAT_FILTER_OPTIONS: Array<{ value: ContentFormatType; label: string }> = [
  { value: 'article', label: CONTENT_FORMAT_META.article.label },
  { value: 'note', label: CONTENT_FORMAT_META.note.label },
  { value: 'moment', label: CONTENT_FORMAT_META.moment.label },
  { value: 'rich', label: CONTENT_FORMAT_META.rich.label },
  { value: 'video', label: CONTENT_FORMAT_META.video.label },
]

/** 内容列表查询参数 */
export interface ContentListParams {
  page?: number
  page_size?: number
  current?: number
  size?: number
  keyword?: string
  category_id?: number
  status?: string
  tag_id?: number
  auditStatus?: string
  authorRole?: string
  contentType?: string
}

/** 内容标签 */
export interface ContentTag {
  id: number
  name: string
  color?: string
  tag_kind?: 'platform' | 'topic' | 'custom'
  platform_code?: string
  content_count?: number
  created_at: string
}

/** 创建标签参数 */
export interface CreateTagParams {
  name: string
  color?: string
  tag_kind?: 'platform' | 'topic' | 'custom'
  platform_code?: string
}

/** 更新标签参数 */
export interface UpdateTagParams {
  name?: string
  color?: string
  tag_kind?: 'platform' | 'topic' | 'custom'
  platform_code?: string
}
