import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { expect } from 'vitest'
import { assertSourceRepository } from '../../../scripts/lib/git-sandbox.mjs'
import { verificationEnv } from '../../../scripts/lib/verification-env.mjs'
import { packAndExtract } from '../../../scripts/pack.ts'

export function gitState(root: string) {
  const env = verificationEnv(root)
  assertSourceRepository(root, env)
  const resolve = (...args: string[]) => execFileSync('git', ['rev-parse', '--path-format=absolute', ...args], {
    cwd: root,
    env,
    encoding: 'utf8',
  }).trimEnd()
  const hash = createHash('sha256')
  function record(file: string) {
    const info = fs.lstatSync(file, { throwIfNoEntry: false })
    hash.update(file).update(String(info?.ino))
    if (info?.isDirectory())
      fs.readdirSync(file).sort().forEach(entry => record(path.join(file, entry)))
    else if (info?.isFile())
      hash.update(fs.readFileSync(file))
  }
  // --git-path hooks 会跟随用户自定义的 hooksPath，不能递归读取仓库外目录。
  const common = resolve('--git-common-dir')
  record(resolve('--git-path', 'index'))
  record(path.join(common, 'config'))
  record(path.join(common, 'hooks'))
  record(path.join(root, '.husky'))
  return hash.digest('hex')
}

export function packWorkspace(source: string, output: string) {
  const before = gitState(source)
  try {
    return packAndExtract(output, { cwd: source })
  }
  finally {
    expect(gitState(source), '打包不能改写开发仓库配置、索引或 Hooks').toBe(before)
  }
}
