import type { ScaffoldOptions } from './scaffold'
import type { Target } from './target'
import fs from 'node:fs'
import path from 'node:path'
import { displayErrorText, formatFsError } from './fs-errors'
import { scaffoldTemplate } from './scaffold'
import { assertUnchanged, displayPath, fingerprint, identity, stamp, stat, TargetError } from './target'

export class TransactionError extends TargetError {
  readonly rollbackErrors: readonly unknown[]

  constructor(message: string, cause: unknown, failures: unknown[]) {
    super(message, { cause })
    this.rollbackErrors = failures
  }
}

function describeFailure(error: unknown) {
  return formatFsError(error) ?? displayErrorText(error)
}

interface ApplyOptions extends Omit<ScaffoldOptions, 'root'> {
  target: Target
  replace: boolean
  confirm: (conflicts: string[]) => Promise<boolean>
}

function conflicts(stage: string, root: string, prefix = ''): string[] {
  const result: string[] = []
  for (const entry of fs.readdirSync(path.join(stage, prefix), { withFileTypes: true })) {
    const name = path.join(prefix, entry.name)
    const existing = stat(path.join(root, name))
    if (!existing)
      continue
    if (existing.isDirectory() && entry.isDirectory())
      result.push(...conflicts(stage, root, name))
    else
      result.push(name)
  }
  return result
}

type Undo = () => void

// 提交或撤销前复核整条目录链，避免对被替换的目录继续写入。
function guardDirectory(dir: string, checkParent?: () => void) {
  const initial = stat(dir)
  if (!initial?.isDirectory())
    throw new TargetError(`目录已变化：${displayPath(dir)}`)
  return () => {
    checkParent?.()
    const info = stat(dir)
    if (!info?.isDirectory() || identity(info) !== identity(initial))
      throw new TargetError(`目录已变化：${displayPath(dir)}`)
  }
}

function moveAside(target: Target, backup: string, undo: Undo[], check: () => void) {
  fs.mkdirSync(backup)
  const checkBackup = guardDirectory(backup)
  for (const [from, expected] of target.originals) {
    check()
    checkBackup()
    if (fingerprint(from) !== expected)
      throw new TargetError(`备份前内容发生变化：${displayPath(from)}`)
    const to = path.join(backup, path.basename(from))
    fs.renameSync(from, to)
    undo.push(() => {
      check()
      checkBackup()
      if (stat(from))
        throw new TargetError(`恢复位置已被占用：${displayPath(from)}`)
      fs.renameSync(to, from)
    })
  }
  return () => {
    checkBackup()
    for (const [from, expected] of target.originals) {
      if (fingerprint(path.join(backup, path.basename(from))) !== expected)
        throw new TargetError(`备份内容发生变化：${displayPath(from)}`)
    }
  }
}

// 文件或目录已落盘。先登记撤销，再读取身份，避免读取失败被误报为完整恢复。
function recordCreation<T>(file: string, undo: Undo[], identify: () => T, remove: (proof: T) => void) {
  let proof: T | undefined
  undo.push(() => {
    if (proof === undefined)
      throw new TargetError(`无法确认新建项身份，未自动删除：${displayPath(file)}`)
    remove(proof)
  })
  proof = identify()
  return proof
}

function createDirectory(dir: string, undo: Undo[], checkParent: () => void) {
  checkParent()
  fs.mkdirSync(dir)
  return recordCreation(dir, undo, () => guardDirectory(dir, checkParent), (check) => {
    check()
    // 只移除空目录，不能连带删除其他程序写入的文件。
    fs.rmdirSync(dir)
  })
}

function writeTree(stage: string, dest: string, undo: Undo[], check: () => void) {
  for (const entry of fs.readdirSync(stage, { withFileTypes: true })) {
    check()
    const from = path.join(stage, entry.name)
    const to = path.join(dest, entry.name)
    if (entry.isDirectory()) {
      const existing = stat(to)
      const checkChild = existing ? guardDirectory(to, check) : createDirectory(to, undo, check)
      writeTree(from, to, undo, checkChild)
      continue
    }
    // 即使预检后又有文件出现，也绝不打开并截断它。
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL)
    recordCreation(to, undo, () => {
      check()
      return stamp(fs.lstatSync(to, { bigint: true }))
    }, (written) => {
      check()
      const info = stat(to)
      if (!info)
        return
      if (stamp(info) !== written)
        throw new TargetError(`文件已变化：${displayPath(to)}`)
      fs.unlinkSync(to)
    })
  }
}

function commit(target: Target, stage: string, backup: string, replace: boolean, undo: Undo[]) {
  const { root, kind, parent } = target
  const checkParent = guardDirectory(fs.realpathSync(parent))
  let check = kind === 'dir' ? guardDirectory(root, checkParent) : checkParent
  const checkBackup = replace && target.originals.size ? moveAside(target, backup, undo, check) : undefined
  if (kind !== 'dir') {
    let dir = parent
    for (const part of path.relative(parent, root).split(path.sep)) {
      dir = path.join(dir, part)
      check = createDirectory(dir, undo, check)
    }
  }
  writeTree(stage, root, undo, check)
  check()
  checkBackup?.()
}

export async function applyTemplate({ target, replace, confirm, ...options }: ApplyOptions): Promise<boolean> {
  assertUnchanged(target)
  const work = fs.mkdtempSync(path.join(target.parent, '.ctv-'))
  const checkWork = guardDirectory(work)
  const stage = path.join(work, 'new')
  const undo: Undo[] = []
  let preserve = false
  try {
    scaffoldTemplate({ ...options, root: stage })
    for (const name of ['package.json', 'index.html']) {
      if (!stat(path.join(stage, name))?.isFile())
        throw new TargetError(`模板缺少文件：${displayPath(name)}`)
    }
    if (fs.readdirSync(stage).some(name => name.toLowerCase() === '.git'))
      throw new TargetError('模板不能包含 .git')

    if (!replace && target.kind === 'dir') {
      const files = conflicts(stage, target.root)
      if (files.length > 0) {
        if (!await confirm(files))
          return false
        replace = true
      }
    }
    assertUnchanged(target)
    checkWork()
    commit(target, stage, path.join(work, 'backup'), replace, undo)
    return true
  }
  catch (error) {
    const failures: unknown[] = []
    for (const revert of undo.reverse()) {
      try {
        revert()
      }
      catch (cause) {
        failures.push(cause)
      }
    }
    if (!undo.length)
      throw error
    const reason = describeFailure(error)
    if (failures.length) {
      preserve = true
      throw new TransactionError([reason, ...failures.map(describeFailure), `自动恢复未完成，请检查现场与备份：${displayPath(work)}`].join('\n'), error, failures)
    }
    throw new TransactionError(`写入失败，已撤销本次更改并恢复原有内容。\n${reason}`, error, failures)
  }
  finally {
    if (!preserve) {
      try {
        checkWork()
        fs.rmSync(work, { recursive: true, force: true })
      }
      catch (error) {
        const detail = formatFsError(error) ?? displayErrorText(error, error instanceof Error ? error.stack : undefined)
        console.warn(`临时目录清理失败，请检查：${displayPath(work)}\n${detail}`)
      }
    }
  }
}
