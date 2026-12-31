import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import spawn from 'cross-spawn'
import { lte, valid } from 'semver'
import { registryArgs, registryFailure, resolveRegistry, runRegistryCommand } from './lib/npm-registry.ts'
import { candidateRecord, packageName as pkg, verifyPublishedFiles } from './lib/release-manifest.ts'
import { verificationEnv } from './lib/verification-env.mjs'
import { packAndExtract } from './pack.ts'

const project = 'HuberyYang-Studio/create-todo-vue'
type Run = (...args: string[]) => string

const execute: Run = (file, ...args) => {
  const stream = file === 'pnpm' || file === process.execPath
  const home = file === 'npm' && args[0] === 'view' ? fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-view-')) : undefined
  let result
  try {
    result = home
      ? runRegistryCommand(home, args)
      : spawn.sync(file, args, { encoding: 'utf8', stdio: stream ? 'inherit' : 'pipe' })
  }
  finally {
    if (home)
      fs.rmSync(home, { recursive: true, force: true })
  }
  if (result.error)
    throw result.error
  if (home && result.status !== 0)
    throw registryFailure('npm view', result)
  if (result.status !== 0)
    throw new Error(`${file} ${args.join(' ')} 失败 (${result.signal ?? result.status}) ${result.stderr ?? ''}`)
  return result.stdout?.trim() ?? ''
}

function refs(run: Run, ...names: string[]) {
  const output = run('git', 'ls-remote', 'origin', ...names)
  return new Map(output.split('\n').map((line) => {
    const [sha, ref] = line.split(/\s+/)
    return [ref, sha]
  }))
}

function checkTag(run: Run, version: string) {
  const tag = `refs/tags/v${version}`
  const sha = run('git', 'rev-parse', `${tag}^{commit}`)
  const remote = refs(run, tag, `${tag}^{}`, 'refs/heads/main')
  assert.equal(remote.get(`${tag}^{}`) ?? remote.get(tag), sha, '远端与本地标签不一致')
  assert.equal(JSON.parse(run('git', 'show', `${sha}:package.json`)).version, version, '标签版本不匹配')
  const main = remote.get('refs/heads/main')
  assert(main, '未找到 origin/main')
  run('git', 'merge-base', '--is-ancestor', sha, main)
  return sha
}

function checkCI(run: Run, sha: string) {
  const api = `repos/${project}/actions`
  const runs = JSON.parse(run('gh', 'api', `${api}/workflows/ci.yml/runs?head_sha=${sha}`)).workflow_runs
  const latest = runs.find((r: { head_sha: string, event: string, head_branch: string }) =>
    r.head_sha === sha && ((r.event === 'push' && r.head_branch === 'dev')
      || (r.event === 'workflow_dispatch' && ['dev', 'main'].includes(r.head_branch))))
  assert.equal(latest?.conclusion, 'success', '当前 SHA 尚无成功的 CI，请在 dev 或 main 手动运行 CI')
  const attempt = latest.run_attempt
  assert(Number.isInteger(attempt) && attempt > 0, '无法确认当前 CI 轮次')
  const { jobs } = JSON.parse(run('gh', 'api', `${api}/runs/${latest.id}/attempts/${attempt}/jobs?per_page=100`))
  const required = [
    'gate',
    'compatibility / pack',
    'compatibility / runtime ubuntu-latest 20.19.0',
    'compatibility / runtime ubuntu-latest 22.12.0',
    'compatibility / runtime ubuntu-latest 24.x',
    'compatibility / runtime windows-latest 24.x',
    ...['npm', 'pnpm'].flatMap(pm => [
      `compatibility / templates ${pm}`,
      `compatibility / dev 22.22.2 ${pm}`,
      `compatibility / dev 24.15.0 ${pm}`,
    ]),
    'compatibility / full-verification',
  ]
  interface Job { name: string, conclusion: string, head_sha: string, run_attempt?: number }
  for (const name of required) {
    const matches = jobs.filter((job: Job) => job.name === name)
    const [job] = matches
    assert(matches.length === 1 && job.conclusion === 'success' && job.head_sha === sha
      && (job.run_attempt === undefined || job.run_attempt === attempt), `完整矩阵未通过：${name}，请在当前 SHA 上手动运行完整 CI`)
  }
}

function readLatest(run: Run, registry: string) {
  if (run === execute) {
    console.log('npm registry', registry)
    if (registry.startsWith('http:'))
      console.warn('当前 registry 使用 HTTP，连接未加密')
  }
  const version = run('npm', 'view', `${pkg}@latest`, 'version', ...registryArgs(registry))
  assert(valid(version) === version, 'npm latest 响应异常，预期单个有效版本号')
  return version
}

function assertGitEnvironment() {
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'])
    assert(process.env[key] === undefined, `请取消 Git 来源覆盖：${key}`)
}

export function preflight(run: Run, version: string, prepare: typeof prepareCandidate) {
  assertGitEnvironment()
  // status 默认可能刷新索引，必须先拒绝链接索引和归属异常的工作树。
  run('node', 'scripts/check-template-files.ts', '--templates')
  function cleanHead() {
    assert.equal(run('git', 'branch', '--show-current'), 'main', '仅在 main 发版')
    assert.equal(run('git', '--no-optional-locks', 'status', '--porcelain', '--untracked-files=all'), '', '工作区有未提交改动')
    return run('git', 'rev-parse', 'HEAD')
  }
  const sha = cleanHead()
  const remote = refs(run, 'refs/heads/main', 'refs/heads/dev')
  for (const branch of ['main', 'dev'])
    assert.equal(remote.get(`refs/heads/${branch}`), sha, `origin/${branch} 与 HEAD 不一致`)
  checkCI(run, sha)
  checkTag(run, version)
  const latest = readLatest(run, resolveRegistry(run))
  assert.equal(latest, version, `npm latest 与目标版本不一致，预期 ${version}，实际 ${latest}`)
  run('pnpm', 'build:prod')
  const save = prepare(sha, version)
  assert.equal(cleanHead(), sha, '构建期间 HEAD 已改变')
  save()
}

function withPackage<T>(version: string, inspect: (packed: string, files: string[]) => T, published?: { spec: string, registry: string }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-release-'))
  try {
    const files = packAndExtract(dir, { published })
    const inspected = inspect(path.join(dir, 'package'), files)
    const result = spawn.sync(process.execPath, ['scripts/check-package.mjs', path.join(dir, 'package'), version], {
      env: verificationEnv(dir),
      stdio: 'inherit',
    })
    if (result.error || result.status !== 0)
      throw result.error ?? new Error(`实包运行核验失败（${result.signal ?? result.status}）`)
    return inspected
  }
  finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

export function prepareCandidate(sha: string, version: string) {
  return withPackage(version, (packed, files) => candidateRecord(process.cwd(), sha, version, packed, files))
}

function checkPublished(version: string, registry: string, sha?: string) {
  assert(valid(version) === version, '目标版本格式异常')
  const legacy = lte(version, '1.12.0')
  if (!legacy && !sha)
    throw new Error('未确认发布标签，无法验证实包来源')
  withPackage(version, (packed, files) => {
    if (legacy)
      console.log('历史版本仅核验包信息及运行行为，未核对候选记录')
    else if (sha)
      verifyPublishedFiles(process.cwd(), sha, version, packed, files)
  }, { spec: `${pkg}@${version}`, registry })
}

export function verifyRelease(run: Run, version: string, checkPack?: (version: string, registry: string) => void) {
  let tag: string | undefined
  let registry: string | undefined
  const checks: Record<string, () => void> = {
    'Git tag': () => {
      assertGitEnvironment()
      run('node', 'scripts/check-template-files.ts', '--repository')
      tag = checkTag(run, version)
    },
    'GitHub Release': () => {
      const release = JSON.parse(run('gh', 'api', `repos/${project}/releases/tags/v${version}`))
      assert.equal(release?.tag_name, `v${version}`, `GitHub Release 标签与目标版本不一致，预期 v${version}，实际 ${release?.tag_name}`)
      assert.equal(release.draft, false, release.draft === true ? 'GitHub Release 尚未正式发布' : 'GitHub Release 草稿状态异常')
    },
    'npm latest': () => {
      registry = resolveRegistry(run)
      const latest = readLatest(run, registry)
      assert.equal(latest, version, `npm latest 与目标版本不一致，预期 ${version}，实际 ${latest}`)
    },
    'npm tarball': () => {
      if (!registry)
        throw new Error('未执行，无法确认 npm registry')
      if (checkPack)
        checkPack(version, registry)
      else
        checkPublished(version, registry, tag)
    },
  }
  return Object.entries(checks).map(([name, check]) => {
    try {
      check()
      return { name, ok: true }
    }
    catch (error) {
      return { name, ok: false, error: String(error) }
    }
  })
}

export function reportRelease(rows: ReturnType<typeof verifyRelease>, log = console.log) {
  for (const row of rows)
    log(row.name, row.ok ? '通过' : row.error)
  return rows.every(row => row.ok) ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
    if (process.argv[2] === 'check') {
      preflight(execute, version, prepareCandidate)
      console.log('发布前检查通过')
    }
    else {
      assert.equal(process.argv[2], 'verify')
      process.exitCode = reportRelease(verifyRelease(execute, version))
    }
  }
  catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
