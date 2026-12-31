import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { checkSource, verifyPackedFiles } from '../../scripts/check-template-files.ts'
import { createTestRepository } from '../helpers/git-repository'

let repo: ReturnType<typeof createTestRepository>
let git: typeof repo.git

const names = ['vanilla', 'vanilla-ts', 'vue', 'vue-ts', 'lit', 'lit-ts', 'vue-dev']
const core = ['package.json', 'README.md', 'README.zh-CN.md', 'LICENSE', 'bin/index.js', 'dist/index.js']
const templates = names.map(name => `template-${name}/package.json`)
const extra = 'template-vue-dev/src/新 目录/页面.vue'
const files = [...core, ...templates, extra]
let base: string
let root: string
let packed: string

function write(dir: string, file: string, text = 'fixture') {
  const dest = path.join(dir, file)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, text)
}

beforeEach(() => {
  repo = createTestRepository()
  ;({ base, cwd: root, git } = repo)
  packed = path.join(base, 'package')
  for (const file of files) {
    write(root, file)
    write(packed, file)
  }
  git('update-index', '--add', '--', ...templates, extra)
})
afterEach(() => repo?.cleanup())

it('跟踪清单允许中文、空格和已登记示例配置', () => {
  const example = 'template-vue-dev/.env.example'
  write(root, example)
  git('update-index', '--add', '--', example)
  write(packed, example)
  expect(() => verifyPackedFiles(root, packed, [...files, example])).not.toThrow()
})

it.each(['.env.local', 'tmp.log', 'node_modules/a/index.js', 'dist/app.js', 'new.txt'])('忽略项和额外文件也必须阻止打包 %s', (name) => {
  const file = `template-vue-dev/${name}`
  write(root, '.gitignore', '*')
  write(root, file, 'PRIVATE_FIXTURE')
  expect(() => checkSource(root)).toThrow(/template-vue-dev\//)
  expect(() => checkSource(root)).not.toThrow(/PRIVATE_FIXTURE/)
  expect(fs.readFileSync(path.join(root, file), 'utf8')).toBe('PRIVATE_FIXTURE')
})

it.each(['.env', '.env.production.local', 'private.pem', 'client.p12', 'foo.log', 'package-lock.json', 'pnpm-lock.yaml', 'node_modules/x', 'dist/x', 'coverage/x'])('即使跟踪也禁止 %s', (name) => {
  const file = `template-vue/${name}`
  write(root, file)
  git('update-index', '--add', '--', file)
  expect(() => checkSource(root)).toThrow(/禁止/)
})

it('拒绝额外空目录并保留原目录', () => {
  const dir = path.join(root, 'template-vue-dev/dist')
  fs.mkdirSync(dir)
  expect(() => checkSource(root)).toThrow('额外目录：template-vue-dev/dist/')
  expect(fs.readdirSync(dir)).toEqual([])
})

it('模板缺文件时报告具体路径', () => {
  fs.unlinkSync(path.join(root, extra))
  expect(() => checkSource(root)).toThrow(/缺少.*页面.vue/)
})

it('未注册的模板也不能随通配符发布', () => {
  write(root, 'template-unlisted/package.json')
  git('update-index', '--add', '--', 'template-unlisted/package.json')
  expect(() => checkSource(root)).toThrow(/template-unlisted/)
})

it('已跟踪模板被整目录删除时拒绝', () => {
  fs.rmSync(path.join(root, 'template-lit'), { recursive: true })
  expect(() => checkSource(root)).toThrow(/template-lit/)
})

it('即使链接目标内容相同也不允许跟随', () => {
  const dest = path.join(root, 'template-vue')
  fs.renameSync(dest, path.join(base, 'other'))
  fs.symlinkSync(path.join(base, 'other'), dest, 'junction')
  expect(() => checkSource(root)).toThrow(/链接|类型/)
})

it('无索引、无仓库都不能跳过检查', () => {
  fs.unlinkSync(path.join(root, '.git/index'))
  expect(() => checkSource(root)).toThrow(/索引/)
  fs.renameSync(path.join(root, '.git'), path.join(base, 'saved'))
  expect(() => checkSource(root)).toThrow(/Git/)
})

it.each(['bin/helper.js', 'dist/local.txt', 'README.private.md'])('额外分发入口 %s 必须拒绝', (file) => {
  write(root, file)
  expect(() => checkSource(root)).toThrow(/额外|禁止/)
})

it('npm 清单漏发、重复或多发都拒绝', () => {
  for (const list of [files.slice(0, -1), [...files, extra], [...files, 'unexpected']])
    expect(() => verifyPackedFiles(root, packed, list)).toThrow(/清单/)
})

it('根清单在相同路径被替换也要中止', () => {
  write(packed, 'package.json', '{}')
  expect(() => verifyPackedFiles(root, packed, files)).toThrow('实包文件内容不同：package.json')
})

it('解包目录独立比对文件范围和字节', () => {
  write(packed, extra, 'changed')
  expect(() => verifyPackedFiles(root, packed, files)).toThrow(/内容.*页面.vue/)
  fs.unlinkSync(path.join(packed, extra))
  expect(() => verifyPackedFiles(root, packed, files)).toThrow(/缺少.*页面.vue/)
  write(packed, extra)
  write(packed, 'template-lit/leak.txt')
  expect(() => verifyPackedFiles(root, packed, files)).toThrow(/额外.*leak.txt/)
})

it('空 .git 不能借用已完整跟踪模板的父仓库', () => {
  const copy = path.join(root, 'copy')
  for (const file of files)
    write(copy, file)
  git('add', 'copy')
  const before = git('ls-files', '--stage')
  fs.mkdirSync(path.join(copy, '.git'))
  expect(() => checkSource(copy)).toThrow(/工作树/)
  expect(git('ls-files', '--stage')).toBe(before)
})

it.each(['目录链接', '索引软链接', '索引硬链接'])('拒绝%s', (kind) => {
  const source = path.join(root, kind === '目录链接' ? '.git' : '.git/index')
  const moved = path.join(base, 'saved')
  fs.renameSync(source, moved)
  if (kind === '索引硬链接')
    fs.linkSync(moved, source)
  else
    fs.symlinkSync(moved, source, kind === '目录链接' ? 'junction' : 'file')
  expect(() => checkSource(root)).toThrow(/索引|Git/)
})

it('意向添加、正常工作树及独立索引可用，伪造的反向关联被拒绝', () => {
  const added = 'template-vue/src/future.vue'
  write(root, added)
  git('add', '-N', added)
  expect(checkSource(root).has(added)).toBe(true)
  git('add', '-f', '--', ...files, added)
  git('commit', '-qm', 'fixture')
  const linked = repo.addWorktree()
  expect(checkSource(linked).has(added)).toBe(true)
  expect(checkSource(root).has(added)).toBe(true)
  const metadata = fs.readFileSync(path.join(linked, '.git'), 'utf8').trim().slice(8)
  fs.writeFileSync(path.join(metadata, 'gitdir'), path.join(root, '.git'))
  expect(() => checkSource(linked)).toThrow(/工作树/)
})

it.each([
  'id_dsa',
  'id_ed25519_sk',
  'id_ecdsa_sk',
  'sub/ID_ECDSA_SK',
  '.git-credentials',
  '.pypirc',
  'sub/.SSH/config',
  '.aws/credentials',
  '.gnupg/keyring',
  '.kube/config',
])('忽略或已跟踪的凭据路径均拒绝且不输出内容 %s', (name) => {
  const file = `template-vue/${name}`
  write(root, '.gitignore', '*')
  write(root, file, 'PRIVATE_FIXTURE')
  expect(() => checkSource(root)).toThrow(/额外/)
  git('add', '-f', '--', file)
  expect(() => checkSource(root)).toThrow(`禁止发布：${file}`)
  expect(() => checkSource(root)).not.toThrow('PRIVATE_FIXTURE')
  expect(fs.readFileSync(path.join(root, file), 'utf8')).toBe('PRIVATE_FIXTURE')
})

it('保留占位文件及非凭据文件', () => {
  const allowed = ['_gitignore', '_npmrc', 'id_guide.ts', 'id_dsa.pub'].map(name => `template-vue/${name}`)
  for (const file of allowed)
    write(root, file)
  git('add', '--', ...allowed)
  expect([...checkSource(root)]).toEqual(expect.arrayContaining(allowed))
})
