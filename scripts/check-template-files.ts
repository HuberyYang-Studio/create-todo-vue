import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { assertSourceRepository } from './lib/git-sandbox.mjs'
import { MIRRORED_TEMPLATES } from './lib/mirrored-templates.mjs'
import { verificationEnv } from './lib/verification-env.mjs'

const templates = new Set([...MIRRORED_TEMPLATES, 'vue-dev'].map(name => `template-${name}`))
const core = ['bin/index.js', 'dist/index.js', 'package.json', 'LICENSE', 'README.md', 'README.zh-CN.md']
const forbidden = new Set([
  '.git',
  '.gitignore',
  '.npmrc',
  '.npmignore',
  'node_modules',
  'dist',
  'coverage',
  '.ds_store',
  'package-lock.json',
  'npm-shrinkwrap.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
  'deno.lock',
  '.envrc',
])
const credentials = new Set([
  '.ssh',
  '.aws',
  '.gnupg',
  '.kube',
  '.git-credentials',
  '.pypirc',
  'id_rsa',
  'id_dsa',
  'id_ed25519_sk',
  'id_ecdsa_sk',
  'id_ed25519',
  'id_ecdsa',
  '.netrc',
])

function forbiddenName(name: string) {
  const key = name.toLowerCase()
  return forbidden.has(key) || credentials.has(key)
    || (/^\.env(?:\.|$)/.test(key) && key !== '.env.example')
    || /\.(?:pem|key|p12|pfx|cer|crt|jks|log)$/.test(key)
}

function templateIndex(root: string) {
  const env = verificationEnv(root)
  assertSourceRepository(root, env)
  const entries = execFileSync('git', ['ls-files', '--stage', '-z', '--', 'template-*'], { cwd: root, env, encoding: 'utf8' })
  const files = new Set<string>()
  for (const record of entries.split('\0')) {
    if (!record)
      continue
    const i = record.indexOf('\t')
    const file = record.slice(i + 1)
    if (!/^100(?:644|755) [a-f0-9]+ 0$/.test(record.slice(0, i)))
      throw new Error(`Git 索引类型异常或存在冲突：${file}`)
    files.add(file)
  }
  validateTemplates(files)
  return files
}

function validateTemplates(files: Set<string>) {
  for (const file of files) {
    const [dir, ...parts] = file.split('/')
    if (!templates.has(dir) || !parts.length || parts.some(forbiddenName))
      throw new Error(`禁止发布：${file}`)
  }
  for (const dir of templates) {
    if (!files.has(`${dir}/package.json`))
      throw new Error(`Git 索引缺少 ${dir}/package.json，请核对副本和已跟踪文件`)
  }
}

export function releaseFiles(paths: Iterable<string>) {
  const files = new Set([...paths].filter(file => file.startsWith('template-')))
  validateTemplates(files)
  return new Set([...files, ...core])
}

function checkTree(root: string, expected: Set<string>, scope: 'templates' | 'source' | 'package') {
  const missing = new Set(expected)
  const directories = new Set<string>()
  for (const file of expected) {
    for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir))
      directories.add(dir)
  }
  function walk(prefix: string) {
    for (const entry of fs.readdirSync(path.join(root, prefix), { withFileTypes: true })) {
      const name = entry.name
      if (!prefix && scope !== 'package' && !name.startsWith('template-')) {
        if (scope === 'templates' || !/^(?:bin|dist|package\.json|(?:readme|licen[cs]e)(?:\..*)?)$/i.test(name))
          continue
      }
      const file = prefix + name
      if (entry.isDirectory()) {
        // 不遍历 node_modules 等非预期目录，也不读取其中的任何文件。
        if (!directories.has(file))
          throw new Error(`额外目录：${file}/`)
        walk(`${file}/`)
      }
      else if (!entry.isFile()) {
        throw new Error(`禁止链接或异常类型：${file}`)
      }
      else if (!missing.delete(file)) {
        throw new Error(`额外文件：${file}`)
      }
    }
  }
  walk('')
  if (missing.size)
    throw new Error(`缺少文件：${[...missing].join('、')}`)
}

export function checkSource(root: string, templatesOnly = false) {
  const files = templateIndex(root)
  if (!templatesOnly) {
    for (const file of core)
      files.add(file)
  }
  checkTree(root, files, templatesOnly ? 'templates' : 'source')
  return files
}

export function verifyPackedFiles(root: string, packed: string, manifest: string[]) {
  const expected = checkSource(root)
  checkPackedTree(expected, packed, manifest)
  for (const file of expected) {
    if (!fs.readFileSync(path.join(root, file)).equals(fs.readFileSync(path.join(packed, file))))
      throw new Error(`实包文件内容不同：${file}`)
  }
}

export function checkPackedTree(expected: Set<string>, packed: string, manifest: string[]) {
  const missing = new Set(expected)
  for (const file of manifest) {
    if (!missing.delete(file))
      throw new Error(`npm 清单重复或多出文件：${file}`)
  }
  if (missing.size)
    throw new Error(`npm 清单缺少文件：${[...missing].join('、')}`)
  if (!fs.lstatSync(packed).isDirectory())
    throw new Error('实包根目录类型异常')
  checkTree(packed, expected, 'package')
  for (const file of expected) {
    if (fs.lstatSync(path.join(packed, file)).nlink !== 1)
      throw new Error(`实包文件存在硬链接：${file}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const root = process.cwd()
    if (process.argv[2] === '--repository')
      assertSourceRepository(root, verificationEnv(root))
    else
      checkSource(root, process.argv[2] === '--templates')
  }
  catch (error) {
    console.error(`发布文件检查失败，请核对路径和 Git 索引：${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
