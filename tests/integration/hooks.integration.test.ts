import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createTestRepository } from '../helpers/git-repository'

let repo: ReturnType<typeof createTestRepository>
let git: typeof repo.git

let base: string
let cwd: string
let env: NodeJS.ProcessEnv
function run(cmd: string, ...args: string[]) {
  return execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim()
}
function copy() {
  fs.cpSync('template-vue-dev', cwd, { recursive: true })
  fs.symlinkSync(path.resolve('node_modules'), path.join(cwd, 'node_modules'), 'junction')
}
function authorize() {
  fs.mkdirSync(path.join(cwd, '.git/create-todo-vue'))
  fs.writeFileSync(path.join(cwd, '.git/create-todo-vue/husky-pending'), '1\n')
}
function hooks() {
  return run('git', 'config', '--local', '--list').split('\n').filter(line => line.startsWith('core.hookspath='))
}
beforeEach(() => {
  repo = createTestRepository()
  ;({ base, cwd, env, git } = repo)
  copy()
})
afterEach(() => repo?.cleanup())

it('已有空仓库需要显式接入，重复安装仍然可用', () => {
  run('npm', 'run', 'prepare')
  expect(hooks()).toEqual([])
  run('npm', 'run', 'hooks:install')
  expect(hooks()).toEqual(['core.hookspath=.husky/_'])
  run('npm', 'run', 'prepare')
  expect(fs.existsSync(path.join(cwd, '.husky/_/pre-commit'))).toBe(true)
})

it('一次授权支持延后安装，禁用时不启用', () => {
  authorize()
  env.HUSKY = '0'
  run('npm', 'run', 'prepare')
  expect(hooks()).toEqual([])
  env.HUSKY = '1'
  run('npm', 'run', 'prepare')
  expect(hooks()).toEqual(['core.hookspath=.husky/_'])
  expect(fs.existsSync(path.join(cwd, '.git/create-todo-vue/husky-pending'))).toBe(false)
})

it.each(['local', 'global', 'native', 'shared', 'linked', 'redirected'])('保护已有配置和共享工作树 %s', (kind) => {
  authorize()
  if (kind === 'local')
    git('config', 'core.hooksPath', 'custom-hooks')
  if (kind === 'global') {
    env.GIT_CONFIG_GLOBAL = path.join(base, 'global')
    fs.writeFileSync(env.GIT_CONFIG_GLOBAL, '[core]\n hooksPath = other\n')
  }
  if (kind === 'native')
    fs.writeFileSync(path.join(cwd, '.git/hooks/pre-commit'), '#!/bin/sh\n', { mode: 0o755 })
  if (kind === 'redirected')
    env.GIT_DIR = path.join(cwd, '.git')
  if (kind === 'shared' || kind === 'linked') {
    const other = repo.addWorktree(true)
    if (kind === 'linked') {
      cwd = other
      copy()
    }
  }
  for (const script of ['prepare', 'hooks:install']) {
    run('npm', 'run', script)
    expect(hooks()).toEqual(kind === 'local' ? ['core.hookspath=custom-hooks'] : [])
    expect(fs.existsSync(path.join(cwd, '.husky/_'))).toBe(false)
  }
})

it('同名 Hooks 路径中的用户脚本不得被重写', () => {
  git('config', 'core.hooksPath', '.husky/_')
  const file = path.join(cwd, '.husky/_/pre-commit')
  fs.mkdirSync(path.dirname(file))
  fs.writeFileSync(file, '#!/bin/sh\nexit 7\n', { mode: 0o755 })
  for (const script of ['prepare', 'hooks:install']) {
    run('npm', 'run', script)
    expect(fs.readFileSync(file, 'utf8')).toBe('#!/bin/sh\nexit 7\n')
    expect(fs.readdirSync(path.dirname(file))).toEqual(['pre-commit'])
  }
})

it.each(['硬链接', '软链接', '错误内容', '目录链接'])('自动和手动均保留异常标记 %s', (kind) => {
  authorize()
  const marker = path.join(cwd, '.git/create-todo-vue/husky-pending')
  const other = path.join(base, 'external')
  if (kind === '硬链接')
    fs.linkSync(marker, other)
  if (kind === '软链接') {
    // 链接本身也长两字节，避免大小检查掩盖跟随软链接的回退。
    fs.renameSync(marker, path.join(path.dirname(marker), 'ok'))
    fs.symlinkSync('ok', marker)
  }
  if (kind === '目录链接') {
    fs.renameSync(path.dirname(marker), other)
    fs.symlinkSync(other, path.dirname(marker), 'junction')
  }
  if (kind === '错误内容')
    fs.writeFileSync(marker, '0\n')
  const id = fs.lstatSync(marker).ino
  run('npm', 'run', 'prepare')
  expect(hooks()).toEqual([])
  run('npm', 'run', 'hooks:install')
  expect(hooks()).toEqual(['core.hookspath=.husky/_'])
  expect(fs.lstatSync(marker).ino).toBe(id)
  expect(fs.readFileSync(marker, 'utf8')).toBe(kind === '错误内容' ? '0\n' : '1\n')
})

it.each(['prepare', 'hooks:install'])('安装期间替换同内容标记也不能消费 %s', (script) => {
  authorize()
  const marker = path.join(cwd, '.git/create-todo-vue/husky-pending')
  const preload = path.join(cwd, 'replace.cjs')
  fs.writeFileSync(preload, [
    'const fs = require(\'node:fs\')',
    'const copy = fs.copyFileSync',
    'fs.copyFileSync = (from, to, ...rest) => {',
    '  if (require(\'node:path\').basename(to) === \'h\') {',
    '    const marker = \'.git/create-todo-vue/husky-pending\'',
    '    fs.renameSync(marker, marker + \'.old\')',
    '    fs.writeFileSync(marker, \'1\\n\')',
    '  }',
    '  return copy(from, to, ...rest)',
    '}',
  ].join('\n'))
  env.NODE_OPTIONS = '--require ./replace.cjs'
  run('npm', 'run', script)
  expect(hooks()).toEqual(['core.hookspath=.husky/_'])
  expect(fs.readFileSync(`${marker}.old`, 'utf8')).toBe('1\n')
  expect(fs.readFileSync(marker, 'utf8')).toBe('1\n')
})

it('安装失败保留授权，保护自定义钩子时消费有效授权', () => {
  authorize()
  const marker = path.join(cwd, '.git/create-todo-vue/husky-pending')
  const lock = path.join(cwd, '.git/config.lock')
  fs.writeFileSync(lock, 'busy')
  expect(() => run('npm', 'run', 'prepare')).toThrow(/Husky 初始化失败/)
  expect(fs.readFileSync(marker, 'utf8')).toBe('1\n')
  fs.unlinkSync(lock)
  git('config', 'core.hooksPath', 'custom')
  run('npm', 'run', 'prepare')
  expect(fs.existsSync(marker)).toBe(false)
  expect(hooks()).toEqual(['core.hookspath=custom'])
})

it.each(['prepare', 'hooks:install'])('中途写入失败后 %s 不能误判启用或消费授权', (script) => {
  authorize()
  const pending = path.join(cwd, '.git/create-todo-vue/husky-pending')
  const runtime = path.join(cwd, '.husky/_')
  fs.writeFileSync(path.join(cwd, 'interrupt.cjs'), `
    const fs = require('node:fs')
    const copy = fs.copyFileSync
    fs.copyFileSync = (from, to, ...rest) => {
      if (require('node:path').basename(to) === 'h') throw Error('ENOSPC fixture')
      return copy(from, to, ...rest)
    }
  `)
  env.NODE_OPTIONS = '--require ./interrupt.cjs'
  expect(() => run('npm', 'run', 'prepare')).toThrow(/ENOSPC fixture/)
  delete env.NODE_OPTIONS
  expect(hooks()).toEqual(['core.hookspath=.husky/_'])
  expect(fs.readdirSync(runtime)).toEqual(['.gitignore'])
  expect(() => run('npm', 'run', script)).toThrow(/不完整.*hooks:install/)
  expect(fs.readFileSync(pending, 'utf8')).toBe('1\n')
  expect(fs.readdirSync(runtime)).toEqual(['.gitignore'])
  fs.renameSync(runtime, path.join(base, 'saved'))
  run('npm', 'run', 'hooks:install')
  expect(fs.existsSync(pending)).toBe(false)
  for (const file of ['h', 'pre-commit', 'commit-msg'])
    expect(fs.statSync(path.join(runtime, file)).isFile()).toBe(true)
})

it.each(['h', 'pre-commit', 'commit-msg'])('识别已安装后丢失 %s 的 Husky 运行目录，保留剩余内容', (file) => {
  run('npm', 'run', 'hooks:install')
  const runtime = path.join(cwd, '.husky/_')
  fs.unlinkSync(path.join(runtime, file))
  const before = fs.readdirSync(runtime)
  expect(() => run('npm', 'run', 'hooks:install')).toThrow(/不完整.*hooks:install/)
  expect(fs.readdirSync(runtime)).toEqual(before)
})
