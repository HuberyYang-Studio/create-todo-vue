import { readFileSync } from 'node:fs'
import process from 'node:process'
import spawn from 'cross-spawn'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import pkg from '../package.json'
import * as packing from '../scripts/pack.ts'
import { preflight, reportRelease, verifyRelease } from '../scripts/release'

// 从 pre-commit 启动时，外层 Git 可能设置了自己的索引。
beforeEach(() => {
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'])
    vi.stubEnv(key, undefined)
})
afterEach(() => vi.unstubAllEnvs())

const sha = 'e'.repeat(40)
const version = '1.2.3'
const required = [
  'gate',
  'compatibility / pack',
  'compatibility / runtime ubuntu-latest 20.19.0',
  'compatibility / runtime ubuntu-latest 22.12.0',
  'compatibility / runtime ubuntu-latest 24.x',
  'compatibility / runtime windows-latest 24.x',
  'compatibility / templates npm',
  'compatibility / templates pnpm',
  'compatibility / dev 22.22.2 npm',
  'compatibility / dev 22.22.2 pnpm',
  'compatibility / dev 24.15.0 npm',
  'compatibility / dev 24.15.0 pnpm',
  'compatibility / full-verification',
]
const complete = required.map(name => ({ name, conclusion: 'success', head_sha: sha, run_attempt: 2 }))
function fixture(patch: Record<string, string | Error> = {}) {
  const calls: string[] = []
  const run = (...args: string[]) => {
    const cmd = args.join(' ')
    calls.push(cmd)
    for (const [key, value] of Object.entries(patch)) {
      if (!cmd.includes(key))
        continue
      if (value instanceof Error)
        throw value
      return value
    }
    if (cmd.includes('branch --show-current'))
      return 'main'
    if (cmd.includes('ls-remote'))
      return ['heads/main', 'heads/dev', 'tags/v1.2.3'].map(ref => `${sha}\trefs/${ref}`).join('\n')
    if (cmd.includes('rev-parse'))
      return sha
    if (cmd.includes('git show'))
      return JSON.stringify({ version })
    if (cmd === 'npm config get @huberyyang:registry --no-update-notifier')
      return 'undefined'
    if (cmd === 'npm config get registry --no-update-notifier')
      return 'https://registry.npmjs.org/'
    if (cmd.startsWith('npm view @huberyyang/create-todo-vue@latest version'))
      return version
    if (cmd.includes('ci.yml/runs'))
      return JSON.stringify({ workflow_runs: [{ head_sha: sha, run_attempt: 2, head_branch: 'dev', event: 'push', conclusion: 'success', id: 7 }] })
    if (cmd.includes('/jobs'))
      return JSON.stringify({ jobs: complete })
    if (cmd.includes('releases/tags'))
      return JSON.stringify({ tag_name: 'v1.2.3', draft: false })
    return ''
  }
  return { calls, run }
}

it('发布前后检查均不能自行发布，构建后再次检查工作区', () => {
  const { run, calls } = fixture()
  preflight(run, version, () => vi.fn())
  expect(calls.filter(x => x.includes('git --no-optional-locks status'))).toHaveLength(2)
  expect(calls).toContain('pnpm build:prod')
  expect(calls.join(' ')).toContain('/runs/7/attempts/2/jobs')
  const sourceCheck = calls.indexOf('node scripts/check-template-files.ts --templates')
  expect(sourceCheck).toBeGreaterThan(-1)
  expect(sourceCheck).toBeLessThan(calls.findIndex(cmd => cmd.startsWith('git ')))
  expect(pkg.scripts).toHaveProperty('prepack', 'node scripts/check-template-files.ts')
  expect(calls.join(' ')).not.toMatch(/publish|bumpp|git push/)
  expect(pkg.scripts.release).toBe('pnpm release:check && bumpp --no-verify && npm publish')
  expect(pkg.scripts).not.toHaveProperty('publish')
})

it.each([
  ['git --no-optional-locks status', ' M src/index.ts'],
  ['branch --show-current', 'dev'],
  ['ls-remote', 'stale refs/heads/main'],
  ['ci.yml/runs', JSON.stringify({ workflow_runs: [{ head_sha: 'other', head_branch: 'dev', event: 'push', conclusion: 'success', id: 7 }] })],
  ['/jobs', JSON.stringify({ jobs: [{ name: 'gate', conclusion: 'skipped' }] })],
  ['npm view', '1.2.2'],
])('发版前拒绝异常状态 %s', (key, value) => {
  const { run, calls } = fixture({ [key]: value })
  expect(() => preflight(run, version, () => vi.fn())).toThrow()
  expect(calls).not.toContain('pnpm build:prod')
})

it.each([
  ['只有增量验证', complete.slice(0, 1)],
  ['未跑 pnpm', complete.filter(job => job.name !== 'compatibility / templates pnpm')],
  ['Windows 跳过', complete.map(job => job.name.includes('windows') ? { ...job, conclusion: 'skipped' } : job)],
  ['开发链取消', complete.map(job => job.name.endsWith('22.22.2 npm') ? { ...job, conclusion: 'cancelled' } : job)],
  ['缺少汇总', complete.slice(0, -1)],
  ['上次重试', complete.map(job => ({ ...job, run_attempt: 1 }))],
  ['其他提交', complete.map(job => ({ ...job, head_sha: 'other' }))],
] as const)('完整矩阵拒绝%s', (_, jobs) => {
  const { run, calls } = fixture({ '/jobs': JSON.stringify({ jobs }) })
  expect(() => preflight(run, version, () => vi.fn())).toThrow(/完整矩阵/)
  expect(calls).not.toContain('pnpm build:prod')
})

function verify(patch: Record<string, string | Error> = {}, checkPack = vi.fn()) {
  const { run, calls } = fixture(patch)
  const rows = verifyRelease(run, version, checkPack)
  expect(rows.map(row => row.name).sort()).toEqual(['Git tag', 'GitHub Release', 'npm latest', 'npm tarball'])
  expect(checkPack).toHaveBeenCalledExactlyOnceWith('1.2.3', 'https://registry.npmjs.org/')
  expect(calls).toContain('gh api repos/HuberyYang-Studio/create-todo-vue/releases/tags/v1.2.3')
  expect(calls.join(' ')).not.toMatch(/publish|bumpp|git push/)
  return rows
}

it('正式 Release、远端标签、npm 和实包均正确时核验成功', () => {
  const rows = verify()
  expect(rows.filter(row => !row.ok)).toEqual([])
  expect(reportRelease(rows, vi.fn())).toBe(0)
})

it.each([
  ['草稿', '{"tag_name":"v1.2.3","draft":true}', '尚未正式发布'],
  ['错误标签', '{"tag_name":"v1.2.2","draft":false}', '标签与目标版本不一致'],
  ['缺失标签', '{"draft":false}', '标签与目标版本不一致'],
  ['缺失草稿状态', '{"tag_name":"v1.2.3"}', '草稿状态异常'],
  ['不存在', new Error('HTTP 404: Not Found'), 'HTTP 404'],
  ['请求失败', new Error('gh api timeout'), 'gh api timeout'],
  ['响应不是 JSON', '{', 'SyntaxError'],
] as const)('独立识别 Release %s，继续核验其他三项', (_, response, reason) => {
  const rows = verify({ 'releases/tags': response })
  expect(rows.filter(row => !row.ok)).toEqual([
    { name: 'GitHub Release', ok: false, error: expect.stringContaining(reason) },
  ])
  expect(reportRelease(rows, vi.fn())).toBe(1)
})

it.each([
  ['Git tag', { 'ls-remote': 'stale refs/tags/v1.2.3' }, '远端与本地标签不一致'],
  ['npm latest', { 'npm view': '1.2.2' }, 'npm latest 与目标版本不一致'],
  ['npm tarball', {}, '缺文件'],
] as const)('独立识别 %s 失败', (name, patch, reason) => {
  const pack = vi.fn()
  if (name === 'npm tarball') {
    pack.mockImplementation(() => {
      throw new Error('缺文件')
    })
  }
  const rows = verify(patch, pack)
  expect(rows.filter(row => !row.ok)).toEqual([
    { name, ok: false, error: expect.stringContaining(reason) },
  ])
  expect(reportRelease(rows, vi.fn())).toBe(1)
})

it('多个失败全部报告，后续成功不能重置退出码', () => {
  const rows = verify({ 'npm view': '1.2.2', 'releases/tags': '{"tag_name":"v1.2.3","draft":true}' })
  const log = vi.fn()
  expect(reportRelease(rows, log)).toBe(1)
  expect(log).toHaveBeenCalledTimes(4)
  expect(log).toHaveBeenCalledWith('Git tag', '通过')
  expect(log).toHaveBeenCalledWith('GitHub Release', expect.stringContaining('尚未正式发布'))
  expect(log).toHaveBeenCalledWith('npm latest', expect.stringContaining('npm latest 与目标版本不一致'))
  expect(log).toHaveBeenCalledWith('npm tarball', '通过')
})

it('仅 dev 推送、PR 与手动触发 CI，发版复用同一实包矩阵', () => {
  const workflow = (name: string) => parse(readFileSync(`.github/workflows/${name}.yml`, 'utf8'))
  const ci = workflow('ci')
  expect(ci.on.push.branches).toEqual(['dev'])
  expect(ci.on).toHaveProperty('pull_request')
  expect(ci.on).toHaveProperty('workflow_dispatch')
  expect(ci.jobs.gate.if).toContain('chore: release v')
  const scope = ci.jobs.gate.steps.find((step: { id: string }) => step.id === 'scope')
  expect(scope.env.BASE).not.toContain('github.event.before')
  expect(scope.run).toContain('branch=dev&event=push&status=success')
  const release = workflow('release')
  expect(release.jobs.release.needs).toContain('compatibility')
  expect(release.jobs.compatibility.uses).toBe(ci.jobs.compatibility.uses)
  expect(release.jobs.compatibility.with.dev).toBe(true)
  expect(release.jobs.compatibility.with.full).toBe(true)
  const jobs = workflow('compatibility').jobs
  const { runtime, dev, pack, templates } = jobs
  expect(templates.strategy.matrix.pm).toEqual(['npm', 'pnpm'])
  expect(templates.steps.at(-1).run).toContain('node scripts/check-template-build.mjs')
  expect(jobs['full-verification'].needs).toEqual(['pack', 'runtime', 'templates', 'dev'])
  expect(jobs['full-verification'].if).toContain('inputs.full')
  expect(ci.jobs.compatibility.with.templates).toContain('needs.gate.outputs.templates')
  const packageStep = pack.steps.find((step: { id?: string }) => step.id === 'pack')
  expect(packageStep.run).toContain('node scripts/pack.ts "$RUNNER_TEMP/cli-tarball"')
  expect(pack.steps.at(-1).with.path).toBe(`\${{ runner.temp }}/cli-tarball/*.tgz`)
  expect(runtime.strategy.matrix.include).toEqual(expect.arrayContaining([
    { os: 'ubuntu-latest', node: '20.19.0' },
    { os: 'ubuntu-latest', node: '22.12.0' },
    { os: 'windows-latest', node: '24.x' },
  ]))
  expect(dev.strategy.matrix.node).toEqual(['22.22.2', '24.15.0'])
  expect(dev.strategy.matrix.pm).toEqual(['npm', 'pnpm'])
})

it('发布后核验启动时即隔离 Git 与 Node 配置', () => {
  const pack = vi.spyOn(packing, 'packAndExtract').mockReturnValue([])
  const sync = vi.spyOn(spawn, 'sync').mockImplementation(() => {
    throw new Error('probe')
  })
  try {
    vi.stubEnv('GIT_DIR', 'outside')
    vi.stubEnv('NODE_OPTIONS', '--require=outside')
    const checked = verifyRelease(fixture().run, version)
    expect(checked.find(row => row.name === 'npm tarball')?.error).toContain('probe')
    const [cmd, args, options] = sync.mock.calls[0]
    expect(cmd).toBe(process.execPath)
    expect(args?.[0]).toBe('scripts/check-package.mjs')
    expect(options?.env).toBeDefined()
    expect(options?.env).not.toHaveProperty('GIT_DIR')
    expect(options?.env).not.toHaveProperty('NODE_OPTIONS')
  }
  finally {
    pack.mockRestore()
    sync.mockRestore()
    vi.unstubAllEnvs()
  }
})

it('发布前后均精确查询 @latest，不使用用户配置的默认标签', () => {
  const { run } = fixture()
  const execute = vi.fn(run)
  preflight(execute, version, () => vi.fn())
  verifyRelease(execute, version, vi.fn())
  const command = ['npm', 'view', '@huberyyang/create-todo-vue@latest', 'version', '--registry=https://registry.npmjs.org/', '--@huberyyang:registry=https://registry.npmjs.org/']
  expect(execute.mock.calls.filter(([, op]) => op === 'view')).toEqual([command, command])
})

it.each([
  ['', 'latest 响应异常'],
  ['1.2.3\n1.2.4', 'latest 响应异常'],
  ['unknown', 'latest 响应异常'],
  [new Error('E403'), 'E403'],
  [new Error('E404'), 'E404'],
] as const)('发布前后拒绝异常 latest，保留原因 #%#', (response, reason) => {
  const { run, calls } = fixture({ 'npm view': response })
  expect(() => preflight(run, version, () => vi.fn())).toThrow(reason)
  expect(calls).not.toContain('pnpm build:prod')
  const rows = verifyRelease(run, version, vi.fn())
  expect(rows.find(row => row.name === 'npm latest')?.error).toContain(reason)
})

it('候选包通过后复查 HEAD，最后才允许保存记录', () => {
  const save = vi.fn()
  const prepare = vi.fn(() => save)
  const { run } = fixture()
  preflight(run, version, prepare)
  expect(prepare).toHaveBeenCalledWith(sha, version)
  expect(save).toHaveBeenCalledOnce()
  let changed = false
  const dirty = (...args: string[]) => changed && args.includes('status') ? ' M package.json' : run(...args)
  expect(() => preflight(dirty, version, () => {
    changed = true
    return save
  })).toThrow(/工作区/)
  expect(save).toHaveBeenCalledOnce()
})

it('新版标签不可确认时仍检查远端但禁止运行 CLI', () => {
  const pack = vi.spyOn(packing, 'packAndExtract').mockReturnValue([])
  const sync = vi.spyOn(spawn, 'sync').mockImplementation(() => {
    throw new Error('不应运行')
  })
  try {
    const rows = verifyRelease(fixture({ 'ls-remote': new Error('标签不可用') }).run, '1.12.1')
    expect(rows).toHaveLength(4)
    expect(rows.find(row => row.name === 'npm tarball')?.error).toContain('标签')
    expect(sync).not.toHaveBeenCalled()
  }
  finally {
    pack.mockRestore()
    sync.mockRestore()
  }
})

it.each(['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'])('发布前后拒绝改变 Git 来源的 %s', (key) => {
  const { run, calls } = fixture()
  vi.stubEnv(key, 'outside')
  try {
    expect(() => preflight(run, version, () => vi.fn())).toThrow(key)
    expect(calls).toEqual([])
    const rows = verifyRelease(run, '1.13.0')
    expect(rows[0].error).toContain(key)
    expect(rows[3].error).toContain('未确认发布标签')
    expect(calls.filter(cmd => cmd.startsWith('git '))).toEqual([])
  }
  finally {
    vi.unstubAllEnvs()
  }
})

it.each(['', 'http://', 'file:///tmp/test', 'https://user:secret@example.com/', 'https://example.com/?secret', 'https://example.com/#secret', 'https://a.test/\nhttps://b.test/', new Error('secret')])('非法或不可读的 scope 不允许降级，仍核验 Git 与 Release #%#', (value) => {
  const { calls, run } = fixture({ 'config get @huberyyang:registry': value })
  expect(() => preflight(run, version, () => vi.fn())).toThrow(/registry/)
  const pack = vi.fn()
  const rows = verifyRelease(run, version, pack)
  expect(rows.map(row => row.ok)).toEqual([true, true, false, false])
  expect(rows[2].error).toContain('registry')
  expect(rows[3].error).toContain('未执行')
  expect(JSON.stringify(rows)).not.toContain('secret')
  expect(calls.join(' ')).not.toMatch(/config get registry|npm view|build:prod/)
  expect(pack).not.toHaveBeenCalled()
})

it('scope 优先，latest 请求失败仍从同一子路径下载精确版本', () => {
  const { calls, run } = fixture({ 'config get @huberyyang:registry': 'https://mirror.example/studio', 'npm view': new Error('E403') })
  const pack = vi.fn()
  const rows = verifyRelease(run, version, pack)
  expect(calls.filter(c => c.startsWith('npm'))).toEqual([
    'npm config get @huberyyang:registry --no-update-notifier',
    'npm view @huberyyang/create-todo-vue@latest version --registry=https://mirror.example/studio/ --@huberyyang:registry=https://mirror.example/studio/',
  ])
  expect(rows.map(row => row.ok)).toEqual([true, true, false, true])
  expect(rows[2].error).toContain('E403')
  expect(pack).toHaveBeenCalledExactlyOnceWith('1.2.3', 'https://mirror.example/studio/')
})
