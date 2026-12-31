import fs from 'node:fs'
import { expect, it } from 'vitest'
import { parse } from 'yaml'

it('生产构建按顺序执行三层测试，监听命令与门禁分开', () => {
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  expect(scripts).toMatchObject({
    'test': 'vitest run',
    'test:watch': 'vitest',
    'test:integration': 'vitest run --config vitest.integration.config.ts',
    'test:integration:watch': 'vitest --config vitest.integration.config.ts',
    'test:e2e': 'vitest run --config vitest.e2e.config.ts',
    'build:prod': 'pnpm typecheck && pnpm lint:fix && pnpm test && pnpm test:integration && pnpm build && pnpm test:e2e',
  })
})

it.each([['ci', 'gate'], ['release', 'release']])('%s 独立执行集成测试，失败阻止后续构建', (name, job) => {
  const gate = parse(fs.readFileSync(`.github/workflows/${name}.yml`, 'utf8')).jobs[job]
  expect(gate['continue-on-error']).toBeUndefined()
  expect(gate.if).toBe(name === 'ci' ? 'github.event_name != \'push\' || !startsWith(github.event.head_commit.message, \'chore: release v\')' : undefined)
  const steps: { run?: string }[] = gate.steps
  const start = steps.findIndex(step => step.run?.trim() === 'pnpm typecheck')
  expect(start).toBeGreaterThanOrEqual(0)
  const checks = steps.slice(start, start + 6)
  for (const step of checks) {
    expect(step).not.toHaveProperty('if')
    expect(step).not.toHaveProperty('continue-on-error')
  }
  expect(checks.map(step => step.run?.trim())).toEqual([
    'pnpm typecheck',
    'pnpm lint',
    'pnpm test',
    name === 'ci' ? 'pnpm test:integration' : expect.stringMatching(/\npnpm test:integration$/),
    'pnpm build',
    'pnpm test:e2e',
  ])
})

it('提交执行全量类型、修复和单测，使用显式配置', () => {
  expect(fs.readFileSync('.husky/pre-commit', 'utf8')).toMatch(/^npx lint-staged --config lint-staged\.config\.mjs$/m)
  const config = fs.readFileSync('lint-staged.config.mjs', 'utf8')
  expect(config).toMatch(/'\*':\s*\[/)
  expect([...config.matchAll(/\(\) => '([^']+)'/g)].map(match => match[1])).toEqual(['pnpm typecheck', 'pnpm lint:fix', 'pnpm test'])
})

it('集成清单审查不能随集成配置缩减而消失', async () => {
  const { configDefaults } = await import('vitest/config')
  const config = (await import('../vitest.integration.config')).default
  expect(config.test?.include).toEqual(['tests/integration/**/*.integration.test.ts'])
  expect(config.test?.exclude).toEqual([...configDefaults.exclude, 'template-*'])
})
