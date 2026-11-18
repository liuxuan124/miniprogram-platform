import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { uploadFile } from '@/api/system'
// 仓库既有约定：拦截器已提示过的错误不再本地重复提示（见 utils/apiError.ts）
import { apiErrorMessage, shouldShowLocalError } from '@/utils/apiError'

export function useImageUpload() {
  const uploading = ref(false)

  async function uploadImage(
    file: File,
    options?: {
      maxSizeMB?: number
      accept?: string[]
      onSuccess?: (url: string) => void
    }
  ): Promise<string | null> {
    const maxSize = (options?.maxSizeMB || 5) * 1024 * 1024
    const accept = options?.accept || ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

    if (!accept.includes(file.type)) {
      ElMessage.warning('仅支持 JPG/PNG/GIF/WEBP 格式')
      return null
    }
    if (file.size > maxSize) {
      ElMessage.warning(`图片大小不能超过 ${options?.maxSizeMB || 5}MB`)
      return null
    }

    uploading.value = true
    try {
      const res = await uploadFile(file)
      const url = (res.data as any)?.url || (res.data as any)?.fileUrl || (res as any)?.url || ''
      if (url && options?.onSuccess) {
        options.onSuccess(url)
      }
      return url
    } catch (e: unknown) {
      /*
       * 🔴 2026-10-09 修「一条失败弹两次提示」。
       *
       * 上传走的是统一请求层，业务码失败 / 超时 / 断网**都已由拦截器 toast**
       * 并在 error 上打了 `toastHandled`。原来这里无条件再 `ElMessage.error`，
       * 实测界面会叠出两条一模一样的「上传失败」。
       * 沿用仓库既有约定 `utils/apiError.ts#shouldShowLocalError` ——
       * system/admin-user.vue 等页面就是这么写的，这里之前漏了。
       */
      if (shouldShowLocalError(e)) ElMessage.error(apiErrorMessage(e, '上传失败'))
      return null
    } finally {
      uploading.value = false
    }
  }

  async function uploadBlob(
    blob: Blob,
    filename = 'cropped.jpg',
    options?: { onSuccess?: (url: string) => void },
  ): Promise<string | null> {
    const file = new File([blob], filename, { type: blob.type || 'image/jpeg' })
    return uploadImage(file, { maxSizeMB: 8, onSuccess: options?.onSuccess })
  }

  return { uploading, uploadImage, uploadBlob }
}
