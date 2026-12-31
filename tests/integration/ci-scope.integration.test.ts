import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { parse } from 'yaml'
import { createTestRepository } from '../helpers/git-repository'

let repo: ReturnType<typeof createTestRepository>
let git: typeof repo.git

const all = ['vanilla', 'vanilla-ts', 'vue', 'vue-ts', 'lit', 'lit-ts']
const full = { runtime: true, dev: true, templates: all, full: true }
let cwd: string
let env: NodeJS.ProcessEnv
let base: string
function write(file: string) {
  fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true })
  fs.writeFileSync(path.join(cwd, file), 'test')
}
function commit() {
  git('add', '.')
  git('commit', '-qm', 'test')
  return git('rev-parse', 'HEAD')
}
function scope(sha = base) {
  return JSON.parse(execFileSync(process.execPath, [path.resolve('scripts/ci-scope.mjs'), sha], { cwd, env, encoding: 'utf8' }))
}
beforeEach(() => {
  repo = createTestRepository()
  ;({ cwd, env, git } = repo)
  write('template-vue/original')
  base = commit()
})
afterEach(() => repo?.cleanup())

function workflowScope(source: string | null = fs.readFileSync('scripts/ci-scope.mjs', 'utf8'), event = 'pull_request', withModule = true) {
  const ci = parse(fs.readFileSync('.github/workflows/ci.yml', 'utf8'))
  const step = ci.jobs.gate.steps.find((s: { id: string }) => s.id === 'scope')
  const output = path.join(cwd, 'output')
  fs.mkdirSync(path.join(cwd, 'scripts'))
  if (withModule)
    fs.cpSync('scripts/lib/mirrored-templates.mjs', path.join(cwd, 'scripts/lib/mirrored-templates.mjs'))
  if (source !== null)
    fs.writeFileSync(path.join(cwd, 'scripts/ci-scope.mjs'), source)
  fs.writeFileSync(output, '')
  const script = path.join(cwd, 'scope.sh')
  fs.writeFileSync(script, step.run)
  const args = step.shell === 'bash' ? ['--noprofile', '--norc', '-eo', 'pipefail'] : ['-e']
  execFileSync('bash', [...args, script], { cwd, stdio: 'pipe', env: { ...env, GITHUB_EVENT_NAME: event, BASE: base, GITHUB_OUTPUT: output } })
  return fs.readFileSync(output, 'utf8')
}

it('范围步骤显式启用 Bash 管道失败检查', () => {
  const ci = parse(fs.readFileSync('.github/workflows/ci.yml', 'utf8'))
  expect(ci.jobs.gate.steps.find((s: { id: string }) => s.id === 'scope').shell).toBe('bash')
})

const docs = 'console.log(JSON.stringify({runtime:false,dev:false,full:false,templates:[]}))'
it.each([
  `${docs};process.exitCode=1`,
  'console.log(JSON.stringify({runtime:true,dev:false,full:false,templates:["vue"]}));process.exitCode=1',
  `${docs};${docs}`,
  'console.log("{")',
  '',
  null,
  'console.log(123)',
  ...[['lit', 'vue'], ['lit', 'lit'], ['other']].map(templates =>
    `console.log(JSON.stringify({runtime:true,dev:false,full:false,templates:${JSON.stringify(templates)}}))`),
  'console.log(JSON.stringify({runtime:false,dev:true,full:false,templates:[]}))',
])('范围异常回退完整验证 #%#', (source) => {
  const data = workflowScope(source)
  expect(data).toContain('runtime=true')
  expect(data).toContain('dev=true')
  expect(data).toContain('full=true')
  expect(data).toContain('templates=["vanilla","vanilla-ts","vue","vue-ts","lit","lit-ts"]')
})

it('手动触发即使存在基线也跑全量', () => {
  expect(workflowScope(undefined, 'workflow_dispatch')).toContain('full=true')
})

it('中文路径也必须实际触发两组矩阵', () => {
  write('template-vue-dev/src/pages/首页.vue')
  commit()
  const data = workflowScope()
  expect(data).toContain('runtime=true')
  expect(data).toContain('dev=true')
  expect(data).toContain('templates=[]')
})

it('删除、特殊文件名和跨模板改名均按累计历史识别', () => {
  git('rm', '-q', 'template-vue/original')
  const next = commit()
  expect(scope()).toEqual({ runtime: true, dev: false, templates: ['vue'], full: false })
  write('template-lit/组 件"\n.txt')
  commit()
  expect(scope(next).templates).toEqual(['lit'])
  expect(scope().templates).toEqual(['vue', 'lit'])
  const before = git('rev-parse', 'HEAD')
  fs.mkdirSync(path.join(cwd, 'template-lit-ts'))
  git('mv', 'template-lit/组 件"\n.txt', 'template-lit-ts/new')
  commit()
  expect(scope(before).templates).toEqual(['lit', 'lit-ts'])
})

it('纯文档可裁剪，未知基线、分叉、公共代码及未知模板均全量', () => {
  write('README.md')
  const docs = commit()
  expect(scope()).toEqual({ runtime: false, dev: false, templates: [], full: false })
  expect(scope('')).toEqual(full)
  expect(scope('a'.repeat(40))).toEqual(full)
  git('checkout', '-q', '-b', 'fork', base)
  write('README.zh-CN.md')
  const fork = commit()
  expect(scope(docs)).toEqual(full)
  write('template-new/file')
  const unknown = commit()
  expect(scope(fork)).toEqual(full)
  write('src/index.ts')
  commit()
  expect(scope(unknown)).toEqual(full)
})

it.each([['rm', 'template-vue/original'], ['mv', 'template-vue/original', 'new'], ['checkout', '-b', 'wrong']])('索引被硬链接时禁止 %s', (...args) => {
  const index = path.join(cwd, '.git/index')
  const other = path.join(cwd, 'other-index')
  fs.linkSync(index, other)
  const before = fs.readFileSync(other)
  expect(() => git(...args)).toThrow(/独立文件/)
  expect(fs.readFileSync(index)).toEqual(before)
  expect(fs.readFileSync(other)).toEqual(before)
  expect(fs.readFileSync(path.join(cwd, 'template-vue/original'), 'utf8')).toBe('test')
})

it('镜像模块缺失也用独立清单回退完整矩阵', () => {
  write('README.md')
  commit()
  const data = workflowScope(undefined, 'pull_request', false)
  expect(data).toContain('runtime=true')
  expect(data).toContain('dev=true')
  expect(data).toContain('full=true')
  expect(data).toContain('templates=["vanilla","vanilla-ts","vue","vue-ts","lit","lit-ts"]')
})
