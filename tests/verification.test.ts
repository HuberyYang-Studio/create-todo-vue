import os from 'node:os'
import process from 'node:process'
import spawn from 'cross-spawn'
import { expect, it, vi } from 'vitest'
import { setup } from './e2e/global-setup'

it('验收只保留必要工具，隔离用户环境和外部配置', async () => {
  const { verificationEnv } = await import('../scripts/lib/verification-env.mjs')
  const dir = os.tmpdir()
  const isolated = verificationEnv(dir, 'npm', {
    PATH: process.env.PATH,
    NODE_OPTIONS: '--trace-warnings',
    NODE_PATH: '/outside',
    npm_config_prefix: 'outside',
    GITHUB_TOKEN: 'test',
    GIT_DIR: 'outside',
    GIT_CONFIG_PARAMETERS: 'outside',
    HUSKY: '0',
    npm_config_user_agent: 'yarn',
  })
  expect(isolated).toMatchObject({ HOME: dir, USERPROFILE: dir, TMPDIR: dir, GIT_CONFIG_NOSYSTEM: '1', HUSKY: '1', npm_config_user_agent: 'npm/test' })
  for (const key of ['NODE_OPTIONS', 'NODE_PATH', 'npm_config_prefix', 'GITHUB_TOKEN', 'GIT_DIR', 'GIT_CONFIG_PARAMETERS'])
    expect(isolated).not.toHaveProperty(key)
})

it('启动 E2E 构建进程时显式隔离环境', () => {
  const sync = vi.spyOn(spawn, 'sync').mockImplementation(() => {
    throw new Error('probe')
  })
  try {
    vi.stubEnv('E2E_SKIP_BUILD', '0')
    vi.stubEnv('NODE_OPTIONS', '--require=outside')
    expect(setup).toThrow('probe')
    const child = sync.mock.calls[0][2]?.env
    expect(child).toBeDefined()
    expect(child).not.toHaveProperty('NODE_OPTIONS')
    expect(child?.HOME).not.toBe(process.env.HOME)
  }
  finally {
    sync.mockRestore()
    vi.unstubAllEnvs()
  }
})
