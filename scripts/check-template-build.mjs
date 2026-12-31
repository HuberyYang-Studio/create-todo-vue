import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { assertOutsideRepository, guardRepository } from './lib/git-sandbox.mjs'
import { MIRRORED_TEMPLATES as mirrors } from './lib/mirrored-templates.mjs'
import { verificationEnv } from './lib/verification-env.mjs'

const [pm, bin, selected, mode] = process.argv.slice(2)
const names = JSON.parse(selected)
assert(['npm', 'pnpm'].includes(pm))
assert(Array.isArray(names) && names.length && new Set(names).size === names.length && names.every(name => mirrors.includes(name)), '模板清单无效')
if (mode === '--full')
  assert.deepEqual(names, mirrors, '完整验证要求六个镜像模板')

function validate(name, base) {
  const env = verificationEnv(base, pm)
  const cwd = path.join(base, name)
  assertOutsideRepository(base)
  execFileSync(process.execPath, [path.resolve(bin), name, '-t', name, '--no-immediate'], { cwd: base, env, stdio: 'inherit' })
  const check = guardRepository(base, cwd, env)
  assert.equal(JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8')).name, name)
  for (const args of [['install'], ['run', 'build']]) {
    check.pristine()
    console.log(process.version, pm, name, ...args)
    execFileSync(pm, args, { cwd, env, stdio: 'inherit' })
  }
  check.pristine()
  const dist = path.join(cwd, 'dist')
  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
  const assets = Array.from(html.matchAll(/<script\b[^>]+\bsrc="([^"]+\.js)"/g), match => match[1])
  assert(assets.length > 0, '缺少构建入口')
  for (const asset of assets) {
    const file = path.join(dist, asset)
    assert(file.startsWith(dist + path.sep) && fs.statSync(file).size > 0, '入口资源无效')
  }
}

let passed = 0
for (const name of names) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-build-'))
  try {
    validate(name, base)
    passed++
  }
  catch (error) {
    console.error(process.version, pm, name, error.message)
    process.exitCode = 1
  }
  finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
}
console.log(process.version, pm, '模板安装构建', `${passed}/${names.length}`)
