import type { BigIntStats } from 'node:fs'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { displayPath } from './display'

export { displayPath }

export class TargetError extends Error {}

export function stat(file: string) {
  return fs.lstatSync(file, { bigint: true, throwIfNoEntry: false })
}

export function identity(info: BigIntStats) {
  return [info.dev, info.ino].join(':')
}

export function stamp(info: BigIntStats) {
  return [identity(info), info.mode, info.size, info.mtimeNs, info.ctimeNs].join(':')
}

export interface Target {
  input: string
  root: string
  parent: string
  kind: 'missing' | 'file' | 'dir'
  entries: string[]
  signature: string
  originals: Map<string, string>
}

export function assertWindowsPath(input: string) {
  // 盘符相对路径依赖每盘工作目录，设备与 UNC 路径也不能按本地盘符逐段检查。
  const local = input.replace(/^[a-z]:[\\/]/i, '')
  const reserved = /^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i
  const invalid = local.split(/[\\/]/).some(part =>
    part !== '.' && part !== '..' && (/[ .]$/.test(part) || /[<>:"|?*\p{Cc}]/u.test(part) || reserved.test(part)))
  if (/^[\\/]{2}/.test(input) || invalid)
    throw new TargetError(`Windows 路径不明确或名称无效：${displayPath(input)}`)
}

function isSystemAlias(dir: string) {
  return process.platform === 'darwin' && ['/tmp', '/var'].includes(dir)
}

// resolve 会直接折掉 a/..，但 a 可能是软链、普通文件，甚至不存在。
function resolveTarget(input: string) {
  if (!input.trim())
    throw new TargetError('目标路径不能为空')
  if (process.platform === 'win32')
    assertWindowsPath(input)
  const prefix = path.parse(input).root
  const parts = input.slice(prefix.length).split(process.platform === 'win32' ? /[\\/]/ : path.sep)
  const last = parts.lastIndexOf('..')
  let dir = prefix || process.cwd()
  for (const part of parts.slice(0, last + 1)) {
    if (part === '..' && isSystemAlias(dir))
      throw new TargetError(`不能跨越系统符号链接 ${displayPath(dir)} 使用 ..，请直接指定实际路径：${displayPath(input)}`)
    dir = path.resolve(dir, part)
    const info = stat(dir)
    if (!info?.isDirectory() && !isSystemAlias(dir))
      throw new TargetError(`无法安全解析目标路径：${displayPath(input)}（请检查 ${displayPath(dir)}）`)
  }
  const end = parts.at(-1)
  return { root: path.resolve(input), directoryOnly: end === '' || end === '.' || end === '..' }
}

function isProtected(root: string, current?: BigIntStats) {
  if (root === path.parse(root).root || root.split(path.sep).some(part => part.toLowerCase() === '.git'))
    return true
  if (!current?.isDirectory())
    return false

  // 比较实际目录，避免大小写差异或系统别名绕过保护。当前目录本身允许显式重建。
  const sameDirectory = (dir: string) => {
    const info = fs.statSync(dir, { bigint: true, throwIfNoEntry: false })
    return info && identity(current) === identity(info)
  }
  if (sameDirectory(os.homedir()))
    return true
  for (let dir = path.dirname(process.cwd()); ; dir = path.dirname(dir)) {
    if (sameDirectory(dir))
      return true
    if (path.dirname(dir) === dir)
      return false
  }
}

export function inspectTarget(input: string): Target {
  const { root, directoryOnly } = resolveTarget(input)
  // 向下检查路径，不沿用户的软链穿到另一个目录。macOS 的系统别名除外。
  const chain: string[] = []
  for (let dir = path.dirname(root); dir !== path.dirname(dir); dir = path.dirname(dir))
    chain.push(dir)
  let parent = path.parse(root).root
  for (const dir of chain.reverse()) {
    const info = stat(dir)
    if (!info)
      break
    if (info.isSymbolicLink() && !isSystemAlias(dir))
      throw new TargetError(`父目录是符号链接：${displayPath(dir)}`)
    if (!fs.statSync(dir).isDirectory())
      throw new TargetError(`ENOTDIR：父路径不是目录 ${displayPath(dir)}，请检查父路径或更换目标目录。`)
    parent = dir
  }
  const current = stat(root)
  if (isProtected(root, current))
    throw new TargetError(`拒绝在受保护的路径中创建项目：${displayPath(root)}`)
  if (current?.isSymbolicLink())
    throw new TargetError(`目标是符号链接：${displayPath(root)}`)
  if (current?.isFile() && directoryOnly)
    throw new TargetError(`ENOTDIR：目标要求目录，但实际是文件：${displayPath(input)}，请更换目标目录。`)
  if (current && !current.isFile() && !current.isDirectory())
    throw new TargetError(`目标不是普通文件或目录：${displayPath(root)}`)

  const kind = !current ? 'missing' : current.isDirectory() ? 'dir' : 'file'
  const entries = kind === 'dir' ? fs.readdirSync(root).sort() : []
  // 只记录元数据，避免把已有项目内容读入内存。保留的 .git 不遍历。
  const hash = createHash('sha256')
  hash.update(identity(fs.statSync(parent, { bigint: true })))
  if (current)
    hash.update(stamp(current))
  const originals = new Map<string, string>()
  const files = kind === 'file' ? [root] : entries.filter(name => name.toLowerCase() !== '.git').map(name => path.join(root, name))
  for (const file of files) {
    const digest = fingerprint(file)
    originals.set(file, digest)
    hash.update(JSON.stringify([file, digest]))
  }
  return { input, root, parent, kind, entries, originals, signature: hash.digest('hex') }
}

// 备份会改变顶层路径和 ctime，比较移动前后时仅忽略这两项。
export function fingerprint(file: string) {
  const hash = createHash('sha256')
  function record(item: string) {
    const info = fs.lstatSync(item, { bigint: true })
    hash.update(JSON.stringify([path.relative(file, item), identity(info), String(info.mode), String(info.size), String(info.mtimeNs)]))
    if (item !== file)
      hash.update(String(info.ctimeNs))
    if (info.isDirectory()) {
      for (const name of fs.readdirSync(item).sort())
        record(path.join(item, name))
    }
  }
  record(file)
  return hash.digest('hex')
}

export function assertUnchanged(target: Target) {
  const next = inspectTarget(target.input)
  if (target.root !== next.root || target.parent !== next.parent || target.signature !== next.signature)
    throw new TargetError(`目标在等待期间发生变化，请检查后重试：${displayPath(target.root)}`)
}
