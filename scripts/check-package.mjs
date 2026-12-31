// 只使用 Node 内置模块，直接在最低运行时验证解包后的 CLI。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { verificationEnv } from './lib/verification-env.mjs'

const root = path.resolve(process.argv[2])
const read = file => fs.readFileSync(file, 'utf8')
const pkg = JSON.parse(read(path.join(root, 'package.json')))
const repo = 'https://github.com/HuberyYang-Studio/create-todo-vue'
assert.equal(pkg.name, '@huberyyang/create-todo-vue')
assert.equal(pkg.homepage, repo)
assert.equal(pkg.repository.url, `git+${repo}.git`)
assert.equal(pkg.bugs.url, `${repo}/issues`)
assert.equal(pkg.bin['create-todo-vue'], 'bin/index.js')
if (process.argv[3])
  assert.equal(pkg.version, process.argv[3])

const required = {
  'vanilla': ['src/main.js', 'src/counter.js'],
  'vanilla-ts': ['src/main.ts', 'src/counter.ts'],
  'vue': ['src/main.js', 'src/App.vue'],
  'vue-ts': ['src/main.ts', 'src/App.vue'],
  'vue-dev': ['src/main.ts', 'src/App.vue', 'vite.config.ts', 'pnpm-workspace.yaml', '.husky/pre-commit', '.husky/commit-msg', 'lint-staged.config.mjs', 'typed-router.d.ts', 'auto-imports.d.ts', 'components.d.ts'],
  'lit': ['src/my-element.js'],
  'lit-ts': ['src/my-element.ts'],
}
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-packed-'))
function run(args, expected = 0) {
  const result = spawnSync(process.execPath, [path.join(root, 'bin/index.js'), ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 15000,
    env: { ...verificationEnv(cwd), npm_config_user_agent: 'npm/11' },
  })
  if (result.error)
    throw result.error
  assert.equal(result.status, expected, [args.join(' '), result.stdout, result.stderr].join('\n'))
  return result.stdout
}

try {
  assert.equal(run(['--version']).trim(), pkg.version)
  assert.match(run(['--help']), /--no-immediate/)
  for (const [name, entries] of Object.entries(required)) {
    const dir = path.join(cwd, name)
    const output = run([name, '-t', name, '--no-immediate'])
    assert.ok(output.includes(repo))
    for (const entry of ['.gitignore', 'README.md', 'index.html', ...entries])
      assert.ok(read(path.join(dir, entry)).trim(), `${name}/${entry}`)
    assert.equal(JSON.parse(read(path.join(dir, 'package.json'))).name, name)
    assert.ok(read(path.join(dir, 'index.html')).includes(`<title>${name}</title>`))
  }
  fs.mkdirSync(path.join(cwd, '1'))
  const original = path.join(cwd, '1/keep')
  fs.writeFileSync(original, '原件')
  run(['--overwrite', '001', '-t', 'vue', '--no-immediate'])
  assert.equal(JSON.parse(read(path.join(cwd, '001/package.json'))).name, '001')
  run(['1', '--overwrite=0', '-t', 'vue', '--no-immediate'], 1)
  run(['1', '--overwrite', '-t', 'vue'], 1)
  run(['1/keep/.', '--overwrite', '-t', 'vue', '--no-immediate'], 1)
  if (process.platform === 'win32') {
    for (const name of ['1.', '1 ', '1\\keep\\', '1\\NUL.txt']) {
      const output = run([name, '--package-name=probe', '-t', 'vue', '--no-immediate'], 1)
      assert.match(output, /Windows 路径|ENOTDIR/)
    }
    run([path.join(cwd, 'absolute'), '-t', 'vue', '--no-immediate'])
    assert.ok(fs.existsSync(path.join(cwd, 'absolute/package.json')))
  }
  assert.equal(read(original), '原件')
  console.log(process.platform, process.version, pkg.version, 'CLI 运行时 · 内置模板生成 7/7')
}
finally {
  fs.rmSync(cwd, { force: true, recursive: true })
}
