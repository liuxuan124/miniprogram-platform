/**
 * 社区动态卡片「标题 / 正文」展示判定（2026-10-30）。
 *
 * 抽成纯函数的原因：这是**容易反复踩的渲染判定**，必须能单测锁定。
 *
 * 🔴 背景（lx 报的 Bug）：动态的 `title` 往往是从 `textContent` 截取的前 N 个字，
 *    卡片改前无条件同时渲染 `title` 与 `textContent`
 *    → 同一句话一粗一细连排两遍（视觉上像复制粘贴）。
 */

/** 去掉首尾空白与省略号，便于做前缀比对（后端截断常补 `...` / `…`） */
export function stripEllipsis(s: string): string {
  return s.replace(/^[\s.…]+|[\s.…]+$/g, '')
}

/**
 * 是否该在卡片上**独立渲染标题**。
 *
 * 返回 `false`（不渲染标题，只显示正文）的三种情况：
 *   ① `title` 为空 / 全空白
 *   ② `content` 以 `title` 开头（`content.startsWith(title)`）
 *   ③ 去掉省略号后仍满足 ②
 *
 * 其余情况返回 `true`：这是独立标题，独立成行加粗展示，
 * 正文换行、次要色、最多 2 行截断。
 */
export function shouldRenderTitle(title?: string | null, content?: string | null): boolean {
  const t = (title || '').trim()
  if (!t) return false
  const c = (content || '').trim()
  // 没有正文时不构成「重复」，标题照常显示
  if (!c) return true
  if (c.startsWith(t)) return false
  const bare = stripEllipsis(t)
  if (!bare) return false
  if (stripEllipsis(c).startsWith(bare)) return false
  return true
}
