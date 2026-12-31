import type { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { checkPackedTree, releaseFiles } from '../check-template-files.ts'
import { assertSourceRepository } from './git-sandbox.mjs'
import { verificationEnv } from './verification-env.mjs'

export const packageName = '@huberyyang/create-todo-vue'

interface RecordData {
  schemaVersion: number
  packageName: string
  sourceCommit: string
  sourceVersion: string
  files: Record<string, string>
}

function recordPath(root: string, sha: string, create: boolean) {
  assert.match(sha, /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)
  let dir = fs.realpathSync(root)
  for (const part of ['.cache', 'create-todo-vue', 'release']) {
    dir = path.join(dir, part)
    if (create && !fs.lstatSync(dir, { throwIfNoEntry: false }))
      fs.mkdirSync(dir, { mode: 0o700 })
    assert(fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory(), `候选记录目录缺失或异常：${dir}`)
  }
  const dest = path.join(dir, `${sha}.json`)
  const stat = fs.lstatSync(dest, { throwIfNoEntry: false })
  assert(stat ? stat.isFile() && stat.nlink === 1 : create, `候选记录缺失或异常：${dest}`)
  return dest
}

function save(root: string, data: RecordData) {
  const dest = recordPath(root, data.sourceCommit, true)
  const temp = `${dest}.${randomUUID()}.tmp`
  const fd = fs.openSync(temp, 'wx', 0o600)
  try {
    try {
      fs.writeFileSync(fd, `${JSON.stringify(data, null, 2)}\n`)
    }
    finally {
      fs.closeSync(fd)
    }
    fs.renameSync(temp, dest)
  }
  finally {
    fs.rmSync(temp, { force: true })
  }
  console.log(`请保留发布候选记录：${dest}`)
}

function repository(root: string) {
  const env = verificationEnv(root)
  assertSourceRepository(root, env)
  // 不允许本地替换对象把已核对的标签 SHA 映射到另一份内容。
  return (...args: string[]) => execFileSync('git', ['--no-replace-objects', ...args], { cwd: root, env })
}

type Git = ReturnType<typeof repository>

function sourceFiles(git: Git, commit: string) {
  const entries = new Map<string, string>()
  for (const line of git('ls-tree', '-rz', commit).toString().split('\0')) {
    if (!line)
      continue
    const tab = line.indexOf('\t')
    entries.set(line.slice(tab + 1), line.slice(0, tab))
  }
  const expected = releaseFiles(entries.keys())
  return { entries, expected }
}

function digest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex')
}

// Git blob 的对象名包含类型和长度。直接核对原始字节，避免 checkout 的换行转换和逐文件启动 Git。
function checkBlob(entry: string | undefined, file: string, bytes: Buffer) {
  assert(entry && /^100(?:644|755) blob [a-f0-9]+$/.test(entry), `Git 来源缺失或类型异常：${file}`)
  const oid = entry.split(' ')[2]
  const actual = createHash(oid.length === 64 ? 'sha256' : 'sha1')
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest('hex')
  assert(actual === oid, `与 Git 文件内容不同：${file}`)
}

function inspect(git: Git, commit: string, packed: string, manifest: string[]) {
  const { entries, expected } = sourceFiles(git, commit)
  checkPackedTree(expected, packed, manifest)
  const files: Record<string, string> = {}
  for (const file of expected) {
    const bytes = fs.readFileSync(path.join(packed, file))
    if (file !== 'dist/index.js')
      checkBlob(entries.get(file), file, bytes)
    files[file] = digest(bytes)
  }
  return files
}

export function candidateRecord(root: string, sha: string, version: string, packed: string, manifest: string[]) {
  const git = repository(root)
  assert.equal(git('rev-parse', 'HEAD').toString().trim(), sha, '候选提交与 HEAD 不一致')
  const files = inspect(git, sha, packed, manifest)
  const pkg = JSON.parse(fs.readFileSync(path.join(packed, 'package.json'), 'utf8'))
  assert(pkg.name === packageName && pkg.version === version, '候选包名称或版本错误')
  return () => save(root, { schemaVersion: 1, packageName, sourceCommit: sha, sourceVersion: version, files })
}

export function verifyPublishedFiles(root: string, sha: string, version: string, packed: string, manifest: string[]) {
  const git = repository(root)
  const tag = git('rev-parse', `refs/tags/v${version}^{commit}`).toString().trim()
  assert.equal(tag, sha, '发布标签已改变')
  const [head, parent, other] = git('rev-list', '--parents', '-1', sha).toString().trim().split(' ')
  assert(head === sha && parent && !other, '发布标签必须有唯一父提交，请核对完整历史')
  const changed = git('diff-tree', '--no-commit-id', '-r', '--no-renames', '--name-only', '-z', parent, sha).toString()
  assert(changed === 'package.json\0', '发布提交只能更新 package.json 版本')
  const mode = (commit: string) => git('ls-tree', commit, '--', 'package.json').toString().slice(0, 6)
  assert.equal(mode(parent), mode(sha), '发布提交不能改变 package.json 权限')
  const before = git('cat-file', 'blob', `${parent}:package.json`)
  const source = JSON.parse(before.toString())
  const published = JSON.parse(git('cat-file', 'blob', `${sha}:package.json`).toString())
  assert(source.name === packageName && source.version !== version, '发布包名称或版本异常')
  assert.deepEqual(published, { ...source, version }, '发布提交包含版本以外的配置变化')
  const files = inspect(git, sha, packed, manifest)
  const dest = recordPath(root, parent, false)
  const saved: RecordData = JSON.parse(fs.readFileSync(dest, 'utf8'))
  assert(saved?.schemaVersion === 1 && saved.packageName === packageName && saved.sourceCommit === parent
    && saved.sourceVersion === source.version && saved.files && typeof saved.files === 'object', '候选记录与发布来源不符')
  // npm 正式包使用标签中的新版本，候选记录对应改版本前的父提交。
  files['package.json'] = digest(before)
  assert(Object.keys(files).length === Object.keys(saved.files).length, '候选记录文件数量异常')
  for (const [file, hash] of Object.entries(files))
    assert(saved.files[file] === hash, `与候选记录内容不同：${file}`)
  console.log(`标签与候选包完整性通过，共 ${manifest.length} 个文件`)
}
