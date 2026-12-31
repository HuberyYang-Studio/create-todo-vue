import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { assertOutsideRepository, guardRepository } from './lib/git-sandbox.mjs'
import { verificationEnv } from './lib/verification-env.mjs'

const [pm, bin = 'bin/index.js'] = process.argv.slice(2)
assert(['npm', 'pnpm'].includes(pm))
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-dev-'))
const cwd = path.join(base, 'example')
const env = verificationEnv(base, pm)

let check
function run(cmd, ...args) {
  check?.()
  return execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}
function rejected(message, hook) {
  const before = run('git', 'rev-parse', 'HEAD')
  assert.throws(() => run('git', 'commit', '-m', message), (error) => {
    const output = String(error.stderr) + String(error.stdout)
    assert.match(output, hook)
    assert.doesNotMatch(output, /command not found|not recognized/i)
    return true
  })
  assert.equal(run('git', 'rev-parse', 'HEAD'), before)
}
try {
  assertOutsideRepository(base)
  execFileSync(process.execPath, [path.resolve(bin), 'example', '-t', 'vue-dev', '--no-immediate'], { cwd: base, env })
  check = guardRepository(base, cwd, env)
  console.log(process.version, pm, run(pm, '--version'))
  if (pm === 'npm')
    assert.throws(() => run('pnpm', '--version'), { code: 'ENOENT' })
  const declarations = ['typed-router.d.ts', 'auto-imports.d.ts', 'components.d.ts']
  const read = file => fs.readFileSync(path.join(cwd, file), 'utf8')
  const original = declarations.map(read)
  for (const args of [['install'], ['run', 'lint'], ['run', 'tscheck'], ['run', 'build']]) {
    check.pristine()
    console.log(pm, ...args)
    execFileSync(pm, args, { cwd, env, stdio: 'inherit' })
    for (const [index, file] of declarations.entries())
      assert.equal(read(file), original[index], `${args.join(' ')} 改写了 ${file}`)
  }
  assert.equal(run('git', 'config', '--local', 'core.hooksPath'), '.husky/_')
  const file = path.join(cwd, 'src/probe.ts')
  fs.writeFileSync(file, 'export const probe = "value";\n')
  check.pristine()
  run('git', 'add', '.')
  assert.equal(run('git', 'diff', '--cached', '--name-only', '--', 'src/probe.ts'), 'src/probe.ts')
  run('git', 'commit', '-m', 'feat: initial project')
  assert.equal(run('git', 'show', 'HEAD:src/probe.ts'), 'export const probe = \'value\'')
  fs.writeFileSync(file, 'export const probe = 2\n')
  run('git', 'add', 'src/probe.ts')
  rejected('invalid', /subject-empty|type-empty/)
  fs.writeFileSync(file, 'export const =\n')
  run('git', 'add', 'src/probe.ts')
  rejected('fix: invalid code', /Parsing error/i)

  check()
  check = undefined
  // 复用已装依赖，模拟在父仓库内执行 prepare，不能改写父仓库的钩子。
  fs.renameSync(path.join(cwd, '.git'), path.join(base, 'saved-git'))
  execFileSync('git', ['init', '-q'], { cwd: base, env })
  const parent = guardRepository(path.dirname(base), base, env)
  execFileSync('git', ['config', '--local', 'core.hooksPath', 'parent-hooks'], { cwd: base, env })
  run(pm, 'run', 'prepare')
  parent.pristine()
  assert.equal(run('git', 'config', '--local', 'core.hooksPath'), 'parent-hooks')
  console.log('PASS', process.version, pm, '首次提交、自动修复、两类拦截和父仓库隔离')
}
finally {
  fs.rmSync(base, { recursive: true, force: true })
}
