/**
 * 后台图片上传自动压缩（2026-11-26）
 *
 * 解决运营直接上传 1.8MB+ 无损 PNG 导致小程序首屏图片加载 4~5 秒的问题：
 * - ≤ 300KB 的图片、GIF/SVG/非图片原样放行；
 * - 超过 300KB 的大图自动等比缩放到 maxWidth（默认 1600px）以内；
 * - 不含透明像素的 PNG/JPEG 转为高画质 JPEG（82%），体积通常缩小 8~15 倍；
 * - 含透明像素的 PNG 转为 WebP（85%），保留透明通道同时大幅瘦身；
 * - 若压缩后未明显变小或运行环境不支持 Canvas，自动回落原文件，绝不阻断上传。
 */

export interface ImageCompressOptions {
  /** 触发压缩的文件体积阈值（字节），默认 300KB */
  thresholdBytes?: number
  /** 最大宽度（像素），默认 1600，不放大原图 */
  maxWidth?: number
  /** 最大高度（像素），默认 4000（兼顾竖版详情长图） */
  maxHeight?: number
  /** JPEG 压缩质量（0~1），默认 0.82 */
  jpegQuality?: number
  /** 带透明通道的 PNG 转 WebP 质量（0~1），默认 0.85 */
  webpQuality?: number
}

const SKIP_TYPES = new Set(['image/gif', 'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon'])

export function shouldCompressImage(file: File, thresholdBytes = 300 * 1024): boolean {
  if (!file || !file.type || !file.type.startsWith('image/')) return false
  if (SKIP_TYPES.has(file.type.toLowerCase())) return false
  return file.size > thresholdBytes
}

export function replaceFileExtension(name: string, ext: string): string {
  const cleanExt = ext.replace(/^\./, '')
  const base = (name || 'image').replace(/\.[^./\\]+$/, '')
  return `${base}.${cleanExt}`
}

export function calcTargetSize(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width, height }
  const ratio = Math.min(1, maxWidth / width, maxHeight / height)
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  }
}

function canvasHasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, width, height).data
    // 步进采样，兼顾大图的检查速度（约检查 ~4000 个像素）
    const totalPixels = width * height
    const step = Math.max(1, Math.floor(totalPixels / 4000)) * 4
    for (let i = 3; i < data.length; i += step) {
      if (data[i] < 250) return true
    }
    return false
  } catch {
    return true
  }
}

function loadHtmlImage(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(url),
      })
    }
    img.onerror = (e) => {
      URL.revokeObjectURL(url)
      reject(e)
    }
    img.src = url
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality)
    } catch {
      resolve(null)
    }
  })
}

export async function compressImageIfNeeded(
  file: File,
  options: ImageCompressOptions = {},
): Promise<File> {
  const thresholdBytes = options.thresholdBytes ?? 300 * 1024
  const maxWidth = options.maxWidth ?? 1600
  const maxHeight = options.maxHeight ?? 4000
  const jpegQuality = options.jpegQuality ?? 0.82
  const webpQuality = options.webpQuality ?? 0.85

  if (!shouldCompressImage(file, thresholdBytes)) return file
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return file
  }

  let loaded: Awaited<ReturnType<typeof loadHtmlImage>> | null = null
  try {
    loaded = await loadHtmlImage(file)
    const { width, height } = calcTargetSize(loaded.width, loaded.height, maxWidth, maxHeight)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file

    ctx.drawImage
    loaded.draw(ctx, width, height)

    const isPngOrWebp = file.type === 'image/png' || file.type === 'image/webp'
    const hasAlpha = isPngOrWebp ? canvasHasTransparency(ctx, width, height) : false

    const targetMime = hasAlpha ? 'image/webp' : 'image/jpeg'
    const targetExt = hasAlpha ? 'webp' : 'jpg'
    const quality = hasAlpha ? webpQuality : jpegQuality

    // 若不含透明通道，先铺一层白底再重绘，避免极少数半透明边缘变黑
    if (!hasAlpha && isPngOrWebp) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      loaded.draw(ctx, width, height)
    }

    const blob = await canvasToBlob(canvas, targetMime, quality)
    if (!blob || blob.size >= file.size * 0.95) {
      return file
    }

    return new File([blob], replaceFileExtension(file.name, targetExt), {
      type: blob.type || targetMime,
      lastModified: Date.now(),
    })
  } catch {
    return file
  } finally {
    loaded?.cleanup()
  }
}
