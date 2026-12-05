import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as ElementPlus from 'element-plus'

const SRC_ROOT = path.resolve(__dirname, '../..')
const PB_ROOT = path.resolve(__dirname)

function walkFiles(dir: string, exts: RegExp, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, exts, out)
    else if (exts.test(full)) out.push(full)
  }
  return out
}

function estimateLabelWidth(label: string): number {
  let w = 0
  for (const ch of label) {
    w += /[\u4e00-\u9fff「」『』（）【】，。：；]/.test(ch) ? 12 : 7
  }
  return w
}

describe('装修器属性面板与 Element Plus UI 细节守卫', () => {
  it('全站 Vue 模板中不得使用 Element Plus 不存在的 <el-*> 标签（防 el-checkbox-tag 等静默退化）', () => {
    const validTags = new Set(
      Object.keys(ElementPlus)
        .filter((k) => k.startsWith('El'))
        .map((k) => k.replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^-/, '')),
    )

    const unknown: string[] = []
    for (const file of walkFiles(SRC_ROOT, /\.vue$/)) {
      const src = fs.readFileSync(file, 'utf8')
      // 只检查 <template> 区域，避免注释误报
      const tpl = src.match(/<template[^>]*>([\s\S]*)<\/template>/)?.[1] || ''
      const stripped = tpl.replace(/<!--[\s\S]*?-->/g, '')
      for (const m of stripped.matchAll(/<(el-[a-z0-9-]+)[\s/>]/g)) {
        if (!validTags.has(m[1])) {
          unknown.push(`${path.relative(SRC_ROOT, file)} -> <${m[1]}>`)
        }
      }
    }

    expect(unknown, `发现未注册的 Element Plus 标签：\n${unknown.join('\n')}`).toEqual([])
  })

  it('BuilderSegmented 必须具备等宽滑块（flex: 1 1 0）与防叠字省略（overflow: hidden + text-overflow: ellipsis）', () => {
    const src = fs.readFileSync(path.join(PB_ROOT, 'BuilderSegmented.vue'), 'utf8')
    expect(src).toContain('overflow: hidden;')
    expect(src).toContain('text-overflow: ellipsis;')
    expect(src).toContain('flex: 1 1 0;')
  })

  it('窄栏属性面板里的 BuilderSegmented 不得超过宽度预算（超宽必须改用 GridSegmented）', () => {
    const allFiles = walkFiles(PB_ROOT, /\.(vue|ts)$/)
    const constMap = new Map<string, string[]>()
    for (const file of allFiles) {
      const src = fs.readFileSync(file, 'utf8')
      const re = /(?:export\s+)?const\s+([A-Z0-9_]+)\s*(?::[^=]+)?=\s*\[([\s\S]*?)\]/g
      let m: RegExpExecArray | null
      while ((m = re.exec(src))) {
        const labels = [...m[2].matchAll(/label\s*:\s*['"]([^'"]+)['"]/g)].map((x) => x[1])
        if (labels.length >= 2) {
          constMap.set(`${file}::${m[1]}`, labels)
          if (!constMap.has(m[1])) constMap.set(m[1], labels)
        }
      }
    }

    const overflows: string[] = []
    for (const file of allFiles.filter((f) => f.endsWith('.vue') && !f.endsWith('Dialog.vue'))) {
      const src = fs.readFileSync(file, 'utf8')
      const hasLabelWidth = /label-width="\d+px"/.test(src)
      const budget = hasLabelWidth ? 210 : 280
      const re = /<BuilderSegmented[\s\S]*?\/>/g
      let m: RegExpExecArray | null
      while ((m = re.exec(src))) {
        const optsName = m[0].match(/:options="([^"]+)"/)?.[1]
        if (!optsName) continue
        let labels = constMap.get(`${file}::${optsName}`) || constMap.get(optsName)
        if (!labels) {
          const alias = src.match(new RegExp(`const\\s+${optsName}\\s*=\\s*([A-Z0-9_]+)`))?.[1]
          if (alias) labels = constMap.get(alias)
        }
        if (!labels) continue
        const maxLabelW = Math.max(...labels.map(estimateLabelWidth))
        const eqW = labels.length * (maxLabelW + 14) + 8
        if (eqW > budget) {
          overflows.push(
            `${path.relative(PB_ROOT, file)} (${optsName}: ${labels.join(' / ')}) 估算 ${eqW}px > ${budget}px`,
          )
        }
      }
    }

    expect(overflows, `发现窄栏超宽 BuilderSegmented，请改用 GridSegmented：\n${overflows.join('\n')}`).toEqual([])
  })
})
