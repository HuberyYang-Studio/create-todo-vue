import fs from 'node:fs'
import { expect, it } from 'vitest'
import { parseCliArgs } from '../src/args'
import { HELP_MESSAGE } from '../src/constants'
import { CLI_OPTIONS, optionLabel } from '../src/options'

const flags = [
  '-h, --help',
  '-v, --version',
  '-t, --template <name>',
  '-i, --immediate',
  '--no-immediate',
  '--overwrite',
  '--no-overwrite',
  '--package-name <name>',
]

it('帮助列出完整的选项、别名和值类型', () => {
  const lines = HELP_MESSAGE.split('参数:\n')[1].split('可用模板:')[0].trim().split('\n')
  expect(lines.map(row => row.trim().split(/ {2,}/)[0])).toEqual(flags)
})

it.each(['README.md', 'README.zh-CN.md'])('%s 选项列包含准确的别名和占位符', (file) => {
  const rows = fs.readFileSync(file, 'utf8').split('\n').filter(line => line.startsWith('| `-')).map(line => line.split('`')[1])
  expect(rows.sort()).toEqual(CLI_OPTIONS.map(optionLabel).sort())
})

it('重复解析不污染配置，否定形式与正向布尔值等价', () => {
  expect(parseCliArgs(['-t', 'vue', '-i', '001', '--no-overwrite'])).toEqual({ template: 'vue', immediate: true, target: '001', overwrite: false })
  expect(parseCliArgs(['--immediate=false', '--overwrite', '001'])).toEqual({ immediate: false, overwrite: true, target: '001' })
  expect(parseCliArgs(['--package-name=app', '--no-immediate'])).toEqual({ packageName: 'app', immediate: false })
})

it('npm 和帮助都区分轻量起步、工程模板与其他框架', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  expect(pkg.description).toMatch(/Vue.*lightweight.*tooling-ready.*Vanilla.*Lit/)
  expect(HELP_MESSAGE).toContain('轻量 Vue 项目或预配置开发工具的 Vue 工程')
  expect(HELP_MESSAGE).toContain('^22.22.2 || >=24.15.0')
})

it.each(['README.md', 'README.zh-CN.md'])('%s 包含工程开发入口及可删示例路径', (file) => {
  const doc = fs.readFileSync(file, 'utf8')
  for (const text of ['DEV_PROXY_TARGET', 'src/pages/article/[id].vue', 'src/pages/test.vue', 'typed-router.d.ts', 'auto-imports.d.ts', 'components.d.ts', 'tscheck'])
    expect(doc).toContain(text)
})
