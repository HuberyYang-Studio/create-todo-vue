import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { applyExemptions, classify, diffDeps, flatten, MIRRORED_TEMPLATES, parseManifest } from '../scripts/sync-check.ts'
import { FRAMEWORKS } from '../src/constants'

// vue-dev 有自己的上游（Hub-yang/my-vue-dev-template），不镜像 create-vite 官方，显式排除。
const OWN_UPSTREAM = ['vue-dev']

describe('diffDeps', () => {
  it('两边完全一致时没有差异', () => {
    expect(diffDeps({ vite: '^8.3.0' }, { vite: '^8.3.0' })).toEqual([])
  })

  it('版本不同要报出来，并同时带上两边的值', () => {
    expect(diffDeps({ vite: '^8.2.2' }, { vite: '^8.3.0' }))
      .toEqual([{ name: 'vite', ours: '^8.2.2', theirs: '^8.3.0' }])
  })

  it('只有我们有的依赖（官方已删）要报出来', () => {
    expect(diffDeps({ foo: '^1.0.0' }, {}))
      .toEqual([{ name: 'foo', ours: '^1.0.0', theirs: undefined }])
  })

  it('只有官方有的依赖（我们漏了）要报出来', () => {
    expect(diffDeps({}, { bar: '^2.0.0' }))
      .toEqual([{ name: 'bar', ours: undefined, theirs: '^2.0.0' }])
  })

  it('结果按名字升序，跟入参顺序无关', () => {
    const out = diffDeps({ zzz: '1', aaa: '1' }, { zzz: '2', aaa: '2' })
    expect(out.map(d => d.name)).toEqual(['aaa', 'zzz'])
  })
})

describe('flatten', () => {
  it('dependencies 与 devDependencies 都有时合并成一张表', () => {
    expect(flatten({ dependencies: { vue: '^3.5.0' }, devDependencies: { vite: '^8.3.0' } }))
      .toEqual({ vue: '^3.5.0', vite: '^8.3.0' })
  })

  it('只有 dependencies 时原样返回', () => {
    expect(flatten({ dependencies: { vue: '^3.5.0' } })).toEqual({ vue: '^3.5.0' })
  })

  it('只有 devDependencies 时原样返回', () => {
    expect(flatten({ devDependencies: { vite: '^8.3.0' } })).toEqual({ vite: '^8.3.0' })
  })

  it('两者都没有时返回空对象', () => {
    expect(flatten({})).toEqual({})
  })

  it('同名依赖同时出现在两边时，devDependencies 的值覆盖 dependencies', () => {
    expect(flatten({ dependencies: { vite: '^7.0.0' }, devDependencies: { vite: '^8.3.0' } }))
      .toEqual({ vite: '^8.3.0' })
  })
})

describe('分模板同步', () => {
  it('只允许 vue-ts 的已知 node 类型偏差，不能掩盖缺失、多余或错误主版本', () => {
    const diff = { name: '@types/node', ours: '^24.13.5', theirs: '^26.6.12' }
    expect(applyExemptions('vue-ts', [diff]).drift).toEqual([])
    expect(applyExemptions('lit-ts', [diff]).drift).toEqual([diff])
    for (const other of [{ ...diff, ours: undefined }, { ...diff, theirs: undefined }, { ...diff, ours: '^28.0.0' }, { ...diff, theirs: '^24.14.0' }])
      expect(applyExemptions('vue-ts', [other]).drift).toEqual([other])
  })

  it.each([
    [undefined, '^1.0.0', '上游新增'],
    ['~1.2.0', undefined, '上游删除'],
    ['~6.0.2', '~7.1.2', '跨主版本'],
    ['^8.3.0', '^8.4.5', '版本变化'],
    ['latest', '^1.0.0', '需人工核对'],
  ])('区分 %s 与 %s', (ours, theirs, label) => {
    expect(classify({ name: 'pkg', ours, theirs })).toBe(label)
  })

  it.each(['invalid', '{}', 'null', '{"dependencies":[]}', '{"devDependencies":{"vite":1}}'])('上游损坏不能当作删除依赖 %s', (body) => {
    expect(() => parseManifest(body)).toThrow(/上游清单/)
  })
})

describe('mirroredTemplates', () => {
  it('与 FRAMEWORKS 派生的内置模板集合一致（不含 custom-* 与自带上游的 vue-dev）', () => {
    // 与脚本里的 MIRRORED_TEMPLATES 是不同的源：这里从 FRAMEWORKS 派生，
    // 不是从被测数据本身派生，所以不是恒等式——改任一边都能让这条断言变红。
    const builtinTemplates = FRAMEWORKS
      .flatMap(f => f.variants?.length ? f.variants : [f])
      .filter(v => !('customCommand' in v && v.customCommand))
      .map(v => v.name)
      .filter(name => !OWN_UPSTREAM.includes(name))

    expect([...MIRRORED_TEMPLATES].sort()).toEqual([...builtinTemplates].sort())
  })
})

it('镜像顺序固定，生产脚本共用冻结清单，工作流保持独立', () => {
  const expected = ['vanilla', 'vanilla-ts', 'vue', 'vue-ts', 'lit', 'lit-ts']
  expect(MIRRORED_TEMPLATES).toEqual(expected)
  expect(Object.isFrozen(MIRRORED_TEMPLATES)).toBe(true)
  for (const file of ['sync-check.ts', 'ci-scope.mjs', 'check-template-files.ts', 'check-template-build.mjs']) {
    expect(fs.readFileSync(`scripts/${file}`, 'utf8')).toMatch(/^import \{ MIRRORED_TEMPLATES(?: as mirrors)? \} from '\.\/lib\/mirrored-templates\.mjs'/m)
  }
  const compatibility = parse(fs.readFileSync('.github/workflows/compatibility.yml', 'utf8'))
  expect(JSON.parse(compatibility.on.workflow_call.inputs.templates.default)).toEqual(expected)
  const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8')
  expect(ci.split(JSON.stringify(expected))).toHaveLength(2)
})
