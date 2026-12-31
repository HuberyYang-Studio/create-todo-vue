import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { assertOutsideRepository, guardRepository } from './git-sandbox.mjs'
import { verificationEnv } from './verification-env.mjs'

export function initTemporaryRepository(cwd: string) {
  const base = path.dirname(cwd)
  if (!fs.lstatSync(cwd).isDirectory())
    throw new Error('临时仓库必须是真实目录')
  assertOutsideRepository(cwd)
  // 调用方可能携带 Git 重定向变量，准备临时仓库时使用独立环境。
  const env = verificationEnv(base, 'npm')
  const run = (...args: string[]) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim()
  run('init', '-q', '-b', 'main')
  const check = guardRepository(base, cwd, env)
  function git(...args: string[]) {
    if (!/^(?:add|checkout|commit|commit-tree|config|diff|ls-files|ls-tree|mv|read-tree|rev-list|rev-parse|rm|tag|update-index|write-tree)$/.test(args[0])
      || (args[0] === 'config' && args.slice(1).some(arg => arg.startsWith('-') && arg !== '--local'))) {
      throw new Error('不允许重定向或未登记的临时仓库 Git 命令')
    }
    check()
    return run(...args)
  }
  function addWorktree(orphan = false) {
    const other = path.join(base, 'linked')
    check()
    if (orphan)
      run('worktree', 'add', '--orphan', '-b', 'test', other)
    else
      run('worktree', 'add', '-q', '--detach', other, 'HEAD')
    return other
  }
  return { cwd, base, env: { ...env }, git, check, addWorktree }
}

export function createTemporaryRepository() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-git-'))
  const cleanup = () => fs.rmSync(base, { recursive: true, force: true })
  try {
    const cwd = path.join(base, 'project')
    fs.mkdirSync(cwd)
    return { ...initTemporaryRepository(cwd), cleanup }
  }
  catch (error) {
    cleanup()
    throw error
  }
}
