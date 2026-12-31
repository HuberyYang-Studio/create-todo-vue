import type { Fixture } from './helpers/fixture'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assertOk, runCli } from './helpers/cli'
import { createFixture } from './helpers/fixture'

let fixture: Fixture
beforeEach(() => {
  fixture = createFixture()
})
afterEach(ctx => fixture.cleanup(ctx.task.result?.state === 'fail'))

describe('进程状态', () => {
  it.skipIf(process.platform === 'win32').each(['SIGTERM', 'SIGKILL', 'SIGINT'])('主动 %s 不能算成功或超时', async (signal) => {
    fixture.write('stop.cjs', `process.kill(process.pid, "${signal}")`)
    const result = await runCli(fixture, ['--version'], { env: { NODE_OPTIONS: '--require ./stop.cjs' } })
    expect(result).toMatchObject({ signal, exitCode: null, timedOut: false })
    expect(() => assertOk(result, fixture)).toThrow(signal)
  })

  it('真实超时不能算成功', async () => {
    const result = await runCli(fixture, [], { timeoutMs: 400, cancelAfterStdout: '不会出现的文本' })
    expect(result.timedOut).toBe(true)
    expect(() => assertOk(result, fixture)).toThrow('超时')
  })

  it.each(['custom-create-vue', 'custom-nuxt', 'custom-vike-vue'])('%s 未启动时失败', async (template) => {
    const result = await runCli(fixture, ['app', '-t', template], { env: { PATH: fixture.dir } })
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('npm')
    expect(result.stderr).toContain('未找到')
    expect(result.stdoutRaw).toContain('\x1B[?25h')
    expect(fixture.tree()).toEqual([])
  })

  it.skipIf(process.platform === 'win32')('上游被信号终止', async () => {
    fixture.write('npm', '#!/bin/sh\nkill -TERM $$\n')
    fs.chmodSync(path.join(fixture.dir, 'npm'), 0o755)
    const res = await runCli(fixture, ['app', '-t', 'custom-nuxt'], { env: { PATH: fixture.dir } })
    expect(res.exitCode).toBe(1)
    expect(res.stderr).toContain('SIGTERM')
  })
})

describe('包名与分流', () => {
  it.each(['node_modules', 'favicon.ico', 'fs', 'a'.repeat(215), 'foo~bar'])('写入前拒绝非法包名 #%#', async (name) => {
    fixture.write('app/keep', '原文件')
    const res = await runCli(fixture, ['app', '--package-name', name, '-t', 'vue', '--overwrite', '--no-immediate'])
    expect(res.exitCode).toBe(1)
    expect(res.stdout).toBe('')
    expect(res.stderr).toContain('无效的 package.json name')
    expect(fixture.read('app/keep')).toBe('原文件')
  })
  it.each(['@team/app', 'a'.repeat(214)])('合法包名写入两处 #%#', async (name) => {
    assertOk(await runCli(fixture, ['app', '-t', 'vue', '--package-name', name, '--no-immediate']), fixture)
    expect(fixture.readJson('app/package.json').name).toBe(name)
    expect(fixture.read('app/index.html')).toContain(`<title>${name}</title>`)
  })
  it('推导保留名时用合法建议', async () => {
    const res = await runCli(fixture, ['node_modules', '-t', 'vue', '--no-immediate'], {
      respondAfterStdout: { after: 'package.json name', send: '\r' },
    })
    assertOk(res, fixture)
    expect(fixture.readJson('node_modules/package.json').name).toBe('my-app')
  })
  it('外部模板忽略不适用参数，不补问包名', async () => {
    const res = await runCli(fixture, ['.demo', '-t', 'custom-create-vue', '--overwrite', '--no-immediate'], { stubPackageManager: true })
    assertOk(res, fixture)
    expect(res.stdout).toContain('vue@latest .demo')
    expect(res.stdout).toContain('由上游')
    expect(res.stdout).toContain('--no-immediate')
    expect(res.stdout).not.toContain('请输入package')
  })
  it('菜单选外部模板也不问包名和安装', async () => {
    const res = await runCli(fixture, ['.demo'], { stubPackageManager: true, timeoutMs: 4000, respondAfterStdout: [
      { after: '选择模板', send: '\x1B[B\r' },
      { after: '选择预设', send: '\x1B[B\x1B[B\x1B[B\r' },
    ] })
    assertOk(res, fixture)
    expect(res.stdout).toContain('vue@latest .demo')
    expect(res.stdout).not.toContain('是否立即使用')
  })
  it('目标错误不打印内部栈', async () => {
    fixture.write('taken', '原件')
    const res = await runCli(fixture, ['taken/app', '-t', 'vue'])
    expect(res.exitCode).toBe(1)
    expect(res.stderr).not.toContain('    at ')
    expect(res.stdout).toContain('ENOTDIR')
  })
})

describe('vue-dev 环境', () => {
  beforeEach(() => {
    fixture.write('runtime.cjs', 'Object.defineProperty(process, "version", {value:"v20.19.0"})')
  })
  const options = { env: { NODE_OPTIONS: '--require ./runtime.cjs' }, stubPackageManager: true }
  it('低版本显式安装必须在写入前停止', async () => {
    fixture.write('app/keep', '原件')
    const result = await runCli(fixture, ['app', '-t', 'vue-dev', '-i', '--overwrite'], options)
    expect(result.exitCode).toBe(1)
    expect(result.stdout).toContain('--no-immediate')
    expect(fixture.read('app/keep')).toBe('原件')
  })
  it('低版本明确只生成时提示版本，保留项目', async () => {
    const result = await runCli(fixture, ['app', '-t', 'vue-dev', '--no-immediate'], options)
    assertOk(result, fixture)
    expect(result.stdout).toContain('22.22.2')
    expect(result.stdout).toContain('升级')
    expect(fixture.readJson('app/package.json').engines.node).toBe('^22.22.2 || >=24.15.0')
  })
  it('低版本交互确认只生成', async () => {
    const result = await runCli(fixture, ['app', '-t', 'vue-dev'], {
      ...options,
      timeoutMs: 4000,
      respondAfterStdout: { after: '仅生成', send: 'y\r' },
    })
    assertOk(result, fixture)
    expect(result.stdout).not.toContain('[stub')
    expect(fixture.exists('app/package.json')).toBe(true)
  })
})

describe('用户提示', () => {
  it('帮助分组并给出安全示例', async () => {
    const res = await runCli(fixture, ['--help'])
    expect(res.stdout).toContain('create-todo-vue my-app -t vue-ts --no-immediate')
    expect(res.stdout).toContain('内置模板:')
    expect(res.stdout).toContain('外部脚手架:')
    expect(res.stdout).toContain('新项目无需 --overwrite')
  })
  it('模板名出错时解释如何重试', async () => {
    fixture.write('app/keep', '原件')
    const res = await runCli(fixture, ['app', '-t', 'vue-tss', '--overwrite', '--no-immediate'])
    expect(res.stdout).toContain('vue-tss')
    expect(res.stdout).toContain('vue-ts')
    expect(res.stdout).toContain('目标目录尚未修改')
    expect(fixture.read('app/keep')).toBe('原件')
  })
  it('安装失败时打印补装及后续启动命令', async () => {
    const res = await runCli(fixture, ['app', '-t', 'vue', '-i'], { stubPackageManager: { exitCode: 7 } })
    expect(res.exitCode).toBe(7)
    expect(res.stdout).toMatch(/npm install[\s\S]*npm run dev/)
  })
})
