/**
 * 浏览器端下载工具：把接口返回的 Blob 落成文件。
 *
 * 背景：财务模块的导出接口走 api/request.ts 的 blob 分支，返回 { data: Blob }，
 * 但 api 层只负责拿到 Blob、不触发下载。原来 overview/invoice 两个页面
 * 只弹「导出已开始」却从不 createObjectURL → 运营点完拿不到文件。
 *
 * 抽成单一工具，避免每个页面各写一份（transactions.vue 原先就有一份本地副本）。
 */

/** 从各种可能的响应形状里取出真正的 Blob */
export function extractBlob(res: unknown): Blob | null {
  if (res instanceof Blob) return res
  if (res && typeof res === 'object' && 'data' in res) {
    const data = (res as { data: unknown }).data
    if (data instanceof Blob) return data
  }
  return null
}

/** 清洗文件名：去掉路径分隔符与控制字符，避免下载名异常 */
export function safeDownloadFilename(name: string, fallback = 'download'): string {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim()
  return cleaned || fallback
}

/** 触发浏览器下载。返回 false 表示没拿到有效 Blob（调用方应提示失败） */
export function downloadBlob(res: unknown, filename: string): boolean {
  const blob = extractBlob(res)
  if (!blob) return false
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = safeDownloadFilename(filename)
    document.body.appendChild(a)
    a.click()
    a.remove()
    return true
  } finally {
    URL.revokeObjectURL(url)
  }
}
