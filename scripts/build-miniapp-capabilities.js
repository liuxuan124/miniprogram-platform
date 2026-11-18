#!/usr/bin/env node
/**
 * 从小程序端真实渲染入口（miniapp/utils/render.js + dsl-renderer.wxml）生成 miniapp/capabilities.json，
 * 并与 admin/src/types/page.ts 交叉校验，杜绝「只读后台注册表自证小程序支持」的假闭环。
 */
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const renderJsPath = path.join(root, 'miniapp/utils/render.js')
const wxmlPath = path.join(root, 'miniapp/components/dsl-renderer/dsl-renderer.wxml')
const enumPath = path.join(root, 'admin/src/types/page.ts')
const outPath = path.join(root, 'miniapp/capabilities.json')

function extractRenderTypes(src) {
  const block = src.match(/const COMPONENT_TYPES\s*=\s*\{([\s\S]*?)\}/)
  if (!block) throw new Error('未找到 miniapp/utils/render.js COMPONENT_TYPES')
  const set = new Set()
  const re = /:\s*'([^']+)'/g
  let m
  while ((m = re.exec(block[1])) !== null) {
    set.add(m[1])
  }
  return set
}

function extractWxmlTypes(src) {
  const set = new Set()
  const re = /comp\.type\s*===\s*'([a-z0-9_]+)'/g
  let m
  while ((m = re.exec(src)) !== null) {
    set.add(m[1])
  }
  return set
}

function extractEnumTypes(src) {
  const block = src.match(/export enum ComponentType \{([\s\S]*?)\n\}/)
  if (!block) throw new Error('未找到 admin/src/types/page.ts ComponentType')
  const set = new Set()
  const re = /^\s*\w+\s*=\s*'([^']+)'/gm
  let m
  while ((m = re.exec(block[1])) !== null) {
    set.add(m[1])
  }
  return set
}

function main() {
  for (const p of [renderJsPath, wxmlPath, enumPath]) {
    if (!fs.existsSync(p)) {
      console.error(`${path.relative(root, p)} not found`)
      process.exit(1)
    }
  }
  const renderSet = extractRenderTypes(fs.readFileSync(renderJsPath, 'utf8'))
  const wxmlSet = extractWxmlTypes(fs.readFileSync(wxmlPath, 'utf8'))
  const enumSet = extractEnumTypes(fs.readFileSync(enumPath, 'utf8'))

  const missingInRender = Array.from(wxmlSet).filter((t) => !renderSet.has(t)).sort()
  const missingInWxml = Array.from(renderSet).filter((t) => !wxmlSet.has(t)).sort()
  const unknownToEnum = Array.from(renderSet).filter((t) => !enumSet.has(t)).sort()

  if (missingInRender.length || missingInWxml.length || unknownToEnum.length) {
    console.error('小程序真实组件能力校验失败：', {
      missingInRender,
      missingInWxml,
      unknownToEnum,
    })
    process.exit(1)
  }

  const supported = Array.from(renderSet).sort()
  const manifest = {
    generated_at: new Date().toISOString(),
    supported_component_types: supported,
    schema_version: 1,
  }
  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  console.log(JSON.stringify({ ok: true, path: outPath, count: supported.length }))
}

main()
