import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import spawn from 'cross-spawn'
import { expect, it } from 'vitest'
import { resolveRegistry } from '../../scripts/lib/npm-registry.ts'
import { verificationEnv } from '../../scripts/lib/verification-env.mjs'

it('由 npm 解析用户、环境和项目配置，只在作用域缺省时使用默认源', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-npm-config-'))
  try {
    const cwd = path.join(home, 'project')
    fs.mkdirSync(cwd)
    fs.writeFileSync(path.join(cwd, 'package.json'), '{}')
    const env: NodeJS.ProcessEnv = verificationEnv(home, 'npm')
    const user = path.join(home, '.npmrc')
    fs.writeFileSync(user, 'registry=https://user.example/base/\n')
    function run(cmd: string, ...args: string[]) {
      const result = spawn.sync(cmd, args, { cwd, env, encoding: 'utf8' })
      if (result.status !== 0)
        throw new Error(result.stderr)
      return result.stdout.trim()
    }
    expect(resolveRegistry(run)).toBe('https://user.example/base/')
    env.npm_config_registry = 'https://env.example/'
    expect(resolveRegistry(run)).toBe('https://env.example/')
    fs.appendFileSync(user, '@huberyyang:registry=https://scoped.example/repo\n')
    expect(resolveRegistry(run)).toBe('https://scoped.example/repo/')
    fs.writeFileSync(path.join(cwd, '.npmrc'), '@huberyyang:registry=http://127.0.0.1:1234/project/\n')
    expect(resolveRegistry(run)).toBe('http://127.0.0.1:1234/project/')
  }
  finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
}, 20000)
