/**
 * 上传前图片压缩（2026-10-28 从 product/edit.vue 抽出共享）。
 *
 * 背景：生产服务器带宽约 3Mbps，运营直接上传 2~5MB 的 PNG 原图，
 * 列表一次拉 5~9 张就要十几秒。上传前压到最长边 1200px JPEG q0.85，
 * 详情长图/商品图清晰度足够，体积降 80%+。
 *
 * 行为约定（与 product 页原实现一致）：
 * - 非图片 / 解码失败 / 压缩后反而更大 → 原样返回，绝不吞文件
 * - GIF 会被转成静态 JPEG（历史行为，保持不变更）
 */
export function compressImage(file: File, maxWidth = 1200, quality = 0.85): Promise<File> {
  return new Promise((resolve) => {
    if (!file.type.startsWith('image/')) {
      resolve(file)
      return
    }
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        let width = img.width
        let height = img.height
        // 仅在图片宽度超过 maxWidth 时压缩
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width)
          width = maxWidth
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file)
              return
            }
            const compressed = new File([blob], file.name.replace(/\.\w+$/, '.jpg'), {
              type: 'image/jpeg',
              lastModified: Date.now(),
            })
            // 如果压缩后反而更大，返回原文件
            resolve(compressed.size < file.size ? compressed : file)
          },
          'image/jpeg',
          quality,
        )
      }
      img.onerror = () => resolve(file)
      img.src = e.target?.result as string
    }
    reader.onerror = () => resolve(file)
    reader.readAsDataURL(file)
  })
}
