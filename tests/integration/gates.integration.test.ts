import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { parse } from 'yaml'
import { verificationEnv } from '../../scripts/lib/verification-env.mjs'

let home: string
let env: NodeJS.ProcessEnv
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-gates-'))
  env = verificationEnv(home)
})
afterEach(() => fs.rmSync(home, { recursive: true, force: true }))

it('三套 Vitest 配置各自收录所属测试，无遗漏或重复', () => {
  const tests = fs.readdirSync('tests', { recursive: true, encoding: 'utf8' }).filter(file => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file))
  for (const suite of ['unit', 'integration', 'e2e']) {
    const file = suite === 'unit' ? 'vitest.config.ts' : `vitest.${suite}.config.ts`
    const args = ['node_modules/vitest/vitest.mjs', 'list', '--filesOnly', '--json', '--config', file]
    const listed = JSON.parse(execFileSync(process.execPath, args, { env, encoding: 'utf8' }))
    const expected = tests.filter((test) => {
      const top = test.split(path.sep)[0]
      return (['integration', 'e2e'].includes(top) ? top : 'unit') === suite
    })
    expect(expected.length).toBeGreaterThan(0)
    expect(listed.map((item: { file: string }) => path.relative('tests', item.file)).sort()).toEqual(expected.sort())
  }
})

it.each([
  ['workflow_dispatch', 'v1.12.0', false, false],
  ['workflow_dispatch', 'v1.11.10', false, false],
  ['workflow_dispatch', 'v1.12.1', true, false],
  ['workflow_dispatch', 'v1.12.0-rc.1', true, false],
  ['workflow_dispatch', 'v2.0.0', true, false],
  ['push', 'v1.12.0', true, false],
  ['workflow_dispatch', 'v1.12.0', true, true],
] as const)('补发历史标签的集成门禁 %s %s 必跑=%s', (event, tag, required, hasConfig) => {
  if (hasConfig)
    fs.writeFileSync(path.join(home, 'vitest.integration.config.ts'), '')
  const steps = parse(fs.readFileSync('.github/workflows/release.yml', 'utf8')).jobs.release.steps
  const step = steps.find((step: { run?: string }) => step.run?.includes('test:integration'))
  expect(step?.shell).toBe('bash')
  const script = `pnpm() { echo "$*"; return 17; }\n${step.run}`
  const result = spawnSync('bash', ['-eo', 'pipefail', '-c', script], {
    cwd: home,
    env: { ...env, TAG: tag, GITHUB_EVENT_NAME: event },
    encoding: 'utf8',
  })
  expect(result.status).toBe(required ? 17 : 0)
  expect(result.stdout.includes('test:integration')).toBe(required)
})
