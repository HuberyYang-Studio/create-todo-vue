import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createTestRepository, initTestRepository } from '../helpers/git-repository'

let repo: ReturnType<typeof createTestRepository>
let git: typeof repo.git

let dir: string
let env: NodeJS.ProcessEnv
beforeEach(() => {
  repo = createTestRepository()
  ;({ cwd: dir, env, git } = repo)
})
afterEach(() => repo?.cleanup())

it('临时区位于父仓库时拒绝启动 CLI，原索引和配置不动', () => {
  env.TMPDIR = env.TEMP = env.TMP = dir
  git('config', 'core.hooksPath', '.husky/_')
  fs.writeFileSync(path.join(dir, 'pending'), 'pending')
  git('add', 'pending')
  const index = path.join(dir, '.git/index')
  const before = fs.readFileSync(index)
  const bin = path.join(dir, 'stop.mjs')
  fs.writeFileSync(bin, 'throw new Error("CLI started")')
  const result = spawnSync(process.execPath, ['scripts/check-vue-dev.mjs', 'npm', bin], { env, encoding: 'utf8' })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('临时目录位于已有仓库')
  expect(fs.readFileSync(index)).toEqual(before)
  expect(git('config', 'core.hooksPath')).toBe('.husky/_')
  expect(git('rev-list', '--all')).toBe('')
})

it('拒绝外部索引、已暂存文件、重新初始化的目录和符号链接', async () => {
  const { guardRepository } = await import('../../scripts/lib/git-sandbox.mjs')
  const project = dir
  const { check, base } = repo
  check()
  expect(() => guardRepository(base, project, { ...env, GIT_INDEX_FILE: path.join(base, 'other') })).toThrow(/索引/)
  fs.writeFileSync(path.join(project, 'pending'), 'test')
  git('add', 'pending')
  expect(() => guardRepository(base, project, env)).toThrow(/暂存/)
  fs.renameSync(project, path.join(base, 'saved'))
  fs.mkdirSync(project)
  initTestRepository(project)
  expect(check).toThrow(/变化/)
  const link = path.join(base, 'link')
  fs.symlinkSync(project, link, 'junction')
  expect(() => guardRepository(base, link, env)).toThrow()
})

it('完整构建不得缩减成部分模板', () => {
  const result = spawnSync(process.execPath, ['scripts/check-template-build.mjs', 'npm', 'unused', '["vue"]', '--full'], { env, encoding: 'utf8' })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('完整验证要求六个镜像模板')
})

it('模板生成失败要汇总后退出，保留后续模板的检查', () => {
  const bin = path.join(dir, 'fake.mjs')
  fs.writeFileSync(bin, 'console.log("probe", process.argv[2]); process.exitCode=2')
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-build-test-'))
  try {
    const result = spawnSync(process.execPath, ['scripts/check-template-build.mjs', 'npm', bin, '["vue","lit"]', '--selected'], {
      env: { ...env, TMPDIR: home, TMP: home, TEMP: home },
      encoding: 'utf8',
    })
    expect(result.status).toBe(1)
    expect(result.stdout).toContain('probe vue')
    expect(result.stdout).toContain('probe lit')
    expect(result.stdout).toContain('模板安装构建 0/2')
    expect(fs.readdirSync(home)).toEqual([])
  }
  finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})

it('禁止测试命令重定向仓库，即使目标是有效仓库', () => {
  expect(() => git('-C', dir, 'config', 'test.redirect', 'yes')).toThrow(/命令/)
  expect(() => git('--git-dir=.git', 'config', 'test.redirect', 'yes')).toThrow(/命令/)
  expect(fs.readFileSync(path.join(dir, '.git/config'), 'utf8')).not.toContain('redirect')
})

it('已有仓库被替换时停止写入配置', () => {
  const meta = path.join(dir, '.git')
  fs.renameSync(meta, `${dir}/original`)
  fs.cpSync(`${dir}/original`, meta, { recursive: true })
  const config = path.join(meta, 'config')
  const before = fs.readFileSync(config)
  expect(() => git('config', 'test.probe', '1')).toThrow(/变化/)
  expect(fs.readFileSync(config)).toEqual(before)
})

it('已有父仓库时拒绝初始化测试仓库', () => {
  const nested = path.join(dir, 'nested')
  fs.mkdirSync(nested)
  expect(() => initTestRepository(nested)).toThrow(/已有仓库/)
  expect(fs.existsSync(path.join(nested, '.git'))).toBe(false)
  repo.check.pristine()
})

it.each(['["vue","vue"]', '["other"]', '["lit","vanilla","vanilla-ts","vue","vue-ts","lit-ts"]'])('拒绝错误全量清单 %s', (list) => {
  const result = spawnSync(process.execPath, ['scripts/check-template-build.mjs', 'npm', 'unused', list, '--full'], { env, encoding: 'utf8' })
  expect(result.status).toBe(1)
  expect(result.stderr).toMatch(/模板清单无效|完整验证要求六个镜像模板/)
})

it('增量构建也必须拒绝重复模板', () => {
  const result = spawnSync(process.execPath, ['scripts/check-template-build.mjs', 'npm', 'unused', '["vue","vue"]', '--selected'], { env, encoding: 'utf8' })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('模板清单无效')
})
