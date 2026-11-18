import { ElMessage } from 'element-plus'

/**
 * 轻量 Toast：小图标 + 简短文字，2 秒消失。
 *
 * 🔴 2026-10-12 为什么要单独一个 helper：
 *   工作台预览区的「复制预览链接」原来用默认 `ElMessage.success(...)` ——
 *   3 秒、体积偏大、且默认落在页面顶部中央，正好压在右侧手机预览上。
 *   运营复制一次链接就被挡一次，属于「反馈比被反馈的动作还抢眼」。
 *
 * 与 `utils/toastDedup.ts` 的分工：
 *   · `showDedupMessage` —— 同类提示只保留最新一条，用于「已同步 N 条」这类会连发的场景；
 *   · `lightToast` —— 单次短反馈，只负责「小、短、不挡内容」。
 * 两者都用 `.wb-toast-mini` 之类的紧凑样式（见 `styles/saas-tokens.scss` 末尾）。
 */
export function lightToast(
  message: string,
  type: 'success' | 'warning' | 'info' | 'error' = 'success',
) {
  return ElMessage({
    message,
    type,
    duration: 2000,
    offset: 72,
    grouping: true,
    customClass: 'wb-toast-mini',
  })
}
