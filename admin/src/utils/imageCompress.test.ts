import { describe, it, expect } from 'vitest'
import {
  shouldCompressImage,
  replaceFileExtension,
  calcTargetSize,
  compressImageIfNeeded,
} from './imageCompress'

function makeFile(size: number, type: string, name = 'poster.png'): File {
  return new File([new Uint8Array(size)], name, { type })
}

describe('imageCompress 后台上传自动压缩', () => {
  it('小于 300KB、GIF、SVG 或非图片不触发压缩', () => {
    expect(shouldCompressImage(makeFile(200 * 1024, 'image/png'))).toBe(false)
    expect(shouldCompressImage(makeFile(1024 * 1024, 'image/gif', 'a.gif'))).toBe(false)
    expect(shouldCompressImage(makeFile(1024 * 1024, 'image/svg+xml', 'a.svg'))).toBe(false)
    expect(shouldCompressImage(makeFile(1024 * 1024, 'application/pdf', 'a.pdf'))).toBe(false)
  })

  it('超过 300KB 的 PNG / JPEG / WebP 触发压缩', () => {
    expect(shouldCompressImage(makeFile(500 * 1024, 'image/png'))).toBe(true)
    expect(shouldCompressImage(makeFile(500 * 1024, 'image/jpeg', 'a.jpg'))).toBe(true)
    expect(shouldCompressImage(makeFile(500 * 1024, 'image/webp', 'a.webp'))).toBe(true)
  })

  it('calcTargetSize 等比缩放且绝不放大原图', () => {
    expect(calcTargetSize(1000, 1000, 1600, 4000)).toEqual({ width: 1000, height: 1000 })
    expect(calcTargetSize(3200, 1600, 1600, 4000)).toEqual({ width: 1600, height: 800 })
    expect(calcTargetSize(750, 8000, 1600, 4000)).toEqual({ width: 375, height: 4000 })
  })

  it('replaceFileExtension 正确替换扩展名', () => {
    expect(replaceFileExtension('poster.png', 'jpg')).toBe('poster.jpg')
    expect(replaceFileExtension('my.poster.v2.png', '.webp')).toBe('my.poster.v2.webp')
  })

  it('无浏览器 Canvas 环境时安全回落原文件不抛错', async () => {
    const f = makeFile(400 * 1024, 'image/png', 'big.png')
    const out = await compressImageIfNeeded(f)
    expect(out).toBe(f)
  })
})
