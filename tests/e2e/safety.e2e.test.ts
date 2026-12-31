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
afterEach((ctx) => {
  fixture.cleanup(ctx.task.result?.state === 'fail')
})

const vanilla = ['-t', 'vanilla', '--no-immediate']

describe('交互目标原文', () => {
  const input = (name: string) => ({ respondAfterStdout: { after: '项目名称', send: `${name}\r` } })

  it.skipIf(process.platform === 'win32').each([' app ', ' app', 'app '])('覆盖只作用于 "%s"', async (name) => {
    fixture.write('app/keep', '相邻原件')
    fixture.write(`${name}/old`, '要替换')
    assertOk(await runCli(fixture, [...vanilla, '--package-name=chosen', '--overwrite'], input(name)), fixture)
    expect(fixture.read('app/keep')).toBe('相邻原件')
    expect(fixture.exists(`${name}/old`)).toBe(false)
    expect(fixture.readJson(`${name}/package.json`).name).toBe('chosen')
  })

  it.each([
    ['\u202E', '\\u202e'],
    ['\u2066', '\\u2066'],
    ['\u2028', '\\u2028'],
    ['\u2029', '\\u2029'],
    ['\u0085', '\\u0085'],
  ])('交互输入和提交回显都转义控制符，保留平台路径规则 #%#', async (char, escaped) => {
    const name = `演示${char}app`
    const result = await runCli(fixture, [...vanilla, '--overwrite', '--package-name=chosen'], input(name))
    expect(result.stdoutRaw).not.toContain(char)
    const prompt = result.stdout.split('模板创建成功')[0]
    expect(prompt).toContain(`演示${escaped}a`)
    expect(prompt.split(`演示${escaped}app`).length).toBeGreaterThanOrEqual(3)
    if (process.platform === 'win32' && char === '\u0085') {
      expect(result.exitCode).toBe(1)
      expect(result.stdout).toContain('Windows 路径')
      expect(fixture.tree()).toEqual([])
      return
    }
    assertOk(result, fixture)
    expect(result.stdout).toContain(`请进入目录 "演示${escaped}app"`)
    expect(fixture.readJson(`${name}/package.json`).name).toBe('chosen')
  })

  it.each(['\u2028', '\u2029'])('常规终端粘贴分隔符不能丢掉目录前缀 #%#', async (char) => {
    const name = `前缀${char}app`
    fixture.write('app/keep', '不可改动')
    const result = await runCli(fixture, [...vanilla, '--overwrite', '--package-name=chosen'], {
      ...input(name),
      env: { TERM: 'xterm-256color' },
    })
    assertOk(result, fixture)
    expect(fixture.exists('app/keep')).toBe(true)
    expect(fixture.readJson(`${name}/package.json`).name).toBe('chosen')
    expect(result.stdoutRaw).not.toContain(char)
  })

  it('直接输入的转义文本、私用字符和真正的分隔符可以共存', async () => {
    const name = 'dir\\u2028私用\uE000\u2028尾'
    const result = await runCli(fixture, [...vanilla, '--overwrite', '--package-name=chosen'], {
      ...input(name),
      env: { TERM: 'xterm-256color' },
    })
    assertOk(result, fixture)
    expect(fixture.readJson(`${name}/package.json`).name).toBe('chosen')
    expect(result.stdoutRaw).not.toContain('\u2028')
  })

  it('退格删到转义字符中间时停止，不按残缺路径覆盖', async () => {
    const result = await runCli(fixture, [...vanilla, '--overwrite', '--package-name=chosen'], {
      ...input('前缀\u2028\x7F'),
      env: { TERM: 'xterm-256color' },
    })
    expect(result.exitCode).toBe(1)
    expect(result.stdout).toContain('请完整删除或重新输入转义字符')
    expect(fixture.tree()).toEqual([])
  })

  it('项目名和包名连续提问时，包名也不能丢掉前缀或回显控制符', async () => {
    const result = await runCli(fixture, [...vanilla, '--overwrite'], {
      env: { TERM: 'xterm-256color' },
      respondAfterStdout: [
        input('My App').respondAfterStdout,
        { after: '请输入 package.json name', send: 'bad\u2028chosen\r' },
      ],
    })
    expect(result.exitCode).toBe(1)
    expect(result.stdoutRaw).not.toContain('\u2028')
    expect(result.stdout).toContain('请使用合法的小写 npm 包名')
    expect(fixture.tree()).toEqual([])
  })

  it('交互直接回车使用默认目录', async () => {
    assertOk(await runCli(fixture, vanilla, input('')), fixture)
    expect(fixture.readJson('vue-project/package.json').name).toBe('vue-project')
  })

  it('交互纯空白不接受默认目录', async () => {
    const res = await runCli(fixture, [...vanilla, '--overwrite'], input('   '))
    expect(res.exitCode).toBe(1)
    expect(res.stdout).toContain('项目名称无效')
    expect(fixture.tree()).toEqual([])
  })

  it('取消时明确展示带空格的目标并保留原件', async () => {
    fixture.write(' app/keep', '原件')
    const res = await runCli(fixture, [...vanilla, '--package-name=chosen'], {
      respondAfterStdout: [input(' app').respondAfterStdout, { after: '请选择如何继续', send: '\r' }],
    })
    expect(res.exitCode).toBe(1)
    // 长临时路径可能折行，只去掉 clack 的续行前缀，保留路径里的空格。
    expect(res.stdout.replaceAll('\n│  ', '')).toContain(JSON.stringify(path.join(fs.realpathSync(fixture.dir), ' app')))
    expect(fixture.tree()).toEqual([' app/', ' app/keep'])
  })
})

describe('参数与覆盖授权', () => {
  it('覆盖参数后面的 001 不得指向 1', async () => {
    fixture.write('1/keep', '原件')
    fixture.write('001/old', '旧文件')
    assertOk(await runCli(fixture, ['--overwrite', '001', ...vanilla]), fixture)
    expect(fixture.read('1/keep')).toBe('原件')
    expect(fixture.readJson('001/package.json').name).toBe('001')
    expect(fixture.exists('001/old')).toBe(false)
  })

  it.each([
    ['--overwrite=0'],
    ['--overwrite=1'],
    ['--overwrite=maybe'],
    ['--overwrite='],
    ['--overwrite', 'false'],
    ['--overwrite', 'other'],
    ['--overwrite', '--overwrite'],
    ['--overwrite', '--template=vue'],
    ['--overwrite', '--immediate=false'],
  ])('歧义输入被拒绝 #%#', async (...extra) => {
    fixture.write('app/keep', '原件')
    const res = await runCli(fixture, ['app', ...vanilla, ...extra], { stubPackageManager: true })
    expect(res.exitCode).toBe(1)
    expect(res.stderr).toContain('参数')
    expect(fixture.tree()).toEqual(['app/', 'app/keep'])
  })

  it('显式 false 不允许清空', async () => {
    fixture.write('app/keep', '原件')
    expect((await runCli(fixture, ['app', ...vanilla, '--overwrite=false'])).exitCode).toBe(1)
    expect(fixture.read('app/keep')).toBe('原件')
  })

  it('分隔符之后按字面量保留目录名', async () => {
    fixture.write('app/keep', '原件')
    assertOk(await runCli(fixture, [...vanilla, '--package-name=x', '--overwrite=true', '--', ' app ']), fixture)
    expect(fixture.read('app/keep')).toBe('原件')
    expect(fixture.readJson(' app /package.json').name).toBe('x')
  })
})

describe('输入不完整或取消时不动目标', () => {
  it.each([
    ['app', '-t', 'typo', '--no-immediate'],
    ['app', '--no-immediate'],
    ['.foo', ...vanilla],
    ['app', '-t', 'vanilla'],
  ])('保持目录内容 #%#', async (target, ...args) => {
    fixture.write(`${target}/keep`, '原件')
    const res = await runCli(fixture, [target, '--overwrite', ...args])
    expect(res.exitCode).toBe(1)
    expect(fixture.read(`${target}/keep`)).toBe('原件')
    expect(fixture.tree(target)).toEqual(['keep'])
    expect(fixture.exists(`${target}/.git`)).toBe(false)
  })

  it.each(['选择模板', '是否立即使用'])('在%s时取消保留原文件', async (step) => {
    fixture.write('app', '原件')
    const args = step === '选择模板' ? [] : ['-t', 'vanilla']
    const res = await runCli(fixture, ['app', '--overwrite', ...args], { cancelAfterStdout: step, stubPackageManager: true })
    expect(res.stdout).toContain('操作已取消')
    expect(fixture.read('app')).toBe('原件')
  })

  it('安装意愿未知时不创建新目录', async () => {
    const res = await runCli(fixture, ['new/app', '-t', 'vanilla'])
    expect(res.stdout).toContain('--no-immediate')
    expect(fixture.tree()).toEqual([])
  })
})

describe('外部模板', () => {
  it.each(['app', 'app/keep', 'app/.git/config'])('禁止清理或转交已有内容 %s', async (file) => {
    fixture.write(file, '原件')
    const res = await runCli(fixture, ['app', '-t', 'custom-nuxt', '--overwrite'], { stubPackageManager: true })
    expect(res.exitCode).toBe(1)
    expect(res.stdout).toContain('空目录')
    expect(res.stdout).not.toContain('[stub')
    expect(fixture.read(file)).toBe('原件')
  })

  it('新目标只转交一次，路径保留字面量，透传上游退出码', async () => {
    const res = await runCli(fixture, ['app$&', '--package-name=app', '-t', 'custom-nuxt', '-i'], { stubPackageManager: { exitCode: 17 } })
    expect(res.exitCode).toBe(17)
    expect(res.stdout).toContain('nuxi init app$&')
    expect(res.stdout.match(/\[stub/g)).toHaveLength(1)
    expect(fixture.tree()).toEqual([])
  })
})

describe('已有目录', () => {
  const append = { respondAfterStdout: { after: '请选择如何继续', send: '\x1B[B\r' } }

  it('默认取消，不动已有内容', async () => {
    fixture.write('app/keep', '原件')
    const res = await runCli(fixture, ['app', ...vanilla], { respondAfterStdout: { after: '请选择如何继续', send: '\r' } })
    expect(res.exitCode).toBe(1)
    expect(fixture.tree('app')).toEqual(['keep'])
  })

  it('可向同名目录追加新文件', async () => {
    fixture.write('app/src/user.js', '原件')
    fixture.write('app/.git', 'gitdir: ../worktree')
    assertOk(await runCli(fixture, ['app', ...vanilla], append), fixture)
    expect(fixture.read('app/src/user.js')).toBe('原件')
    expect(fixture.exists('app/src/main.js')).toBe(true)
    expect(fixture.read('app/.git')).toBe('gitdir: ../worktree')
  })

  it.each(['package.json', '.gitignore', 'src', 'src/main.js', 'index.html/note'])('追加遇到 %s 冲突，整批不落盘', async (file) => {
    fixture.write(`app/${file}`, '原件')
    const before = fixture.tree()
    const res = await runCli(fixture, ['app', ...vanilla], append)
    expect(res.exitCode).toBe(1)
    expect(res.stdout).toContain('追加存在冲突，目标尚未修改')
    expect(res.stdout).toContain(file.replace('/note', ''))
    expect(fixture.tree()).toEqual(before)
    expect(fixture.read(`app/${file}`)).toBe('原件')
  })

  it('当前目录显式重建只保留 .git', async () => {
    fixture.write('.git/config', '原件')
    fixture.write('old/keep', '旧文件')
    assertOk(await runCli(fixture, ['.', ...vanilla, '--overwrite', '--package-name=app']), fixture)
    expect(fixture.read('.git/config')).toBe('原件')
    expect(fixture.exists('old')).toBe(false)
    expect(fixture.readJson('package.json').name).toBe('app')
  })
})

describe('目标路径检查', () => {
  it.each(['file/', 'file/.', 'file///', 'file/./'])('目录限定符不能授权替换普通文件 %s', async (input) => {
    fixture.write('file', '原件')
    const res = await runCli(fixture, [input, ...vanilla, '--overwrite'])
    expect(res.exitCode).toBe(1)
    expect(res.stdout).toContain('ENOTDIR')
    expect(fixture.read('file')).toBe('原件')
  })

  it('交互输入也保留末尾分隔符', async () => {
    fixture.write('file', '原件')
    const res = await runCli(fixture, [...vanilla, '--overwrite'], {
      respondAfterStdout: { after: '项目名称', send: 'file/\r' },
    })
    expect(res.exitCode).toBe(1)
    expect(res.stdout).toContain('ENOTDIR')
    expect(fixture.read('file')).toBe('原件')
  })

  it('允许目录限定符指向已有目录与新目录', async () => {
    fixture.write('app/old', '旧内容')
    assertOk(await runCli(fixture, ['app/.', ...vanilla, '--overwrite']), fixture)
    expect(fixture.exists('app/old')).toBe(false)
    expect(fixture.exists('app/package.json')).toBe(true)
    assertOk(await runCli(fixture, ['new/', ...vanilla]), fixture)
    expect(fixture.exists('new/package.json')).toBe(true)
  })

  it.skipIf(process.platform !== 'darwin').each(['/tmp', '/var'])('禁止回退穿越 %s 软链', async (alias) => {
    fixture.write('app/keep', '原件')
    const input = `${alias}/..${fs.realpathSync(fixture.dir)}/app`
    const res = await runCli(fixture, [input, ...vanilla, '--overwrite'])
    expect(res.exitCode).toBe(1)
    expect(res.stdout).toContain('系统符号链接')
    expect(fixture.read('app/keep')).toBe('原件')
    const upstream = await runCli(fixture, [`${input}-other`, '-t', 'custom-nuxt'], { stubPackageManager: true })
    expect(upstream.exitCode).toBe(1)
    expect(upstream.stdout).not.toContain('[stub')
  })

  it.each(['link', 'file', 'missing'])('拒绝被 .. 折叠的 %s 路径', async (name) => {
    fixture.write('app/keep', '原件')
    fixture.write('other/nested/a', '原件')
    fixture.write('file', '文件')
    fs.symlinkSync('other/nested', path.join(fixture.dir, 'link'))
    const res = await runCli(fixture, [`${name}/../app`, '--overwrite', ...vanilla])
    expect(res.exitCode).toBe(1)
    expect(fixture.read('app/keep')).toBe('原件')
    expect(fixture.exists('other/app')).toBe(false)
  })

  it('已有普通目录下使用 .. 仍可创建', async () => {
    fixture.write('sub/keep', '原件')
    assertOk(await runCli(fixture, ['sub/../app', ...vanilla]), fixture)
    expect(fixture.read('sub/keep')).toBe('原件')
    expect(fixture.exists('app/package.json')).toBe(true)
  })

  it('现有目标为软链时不清空链接指向的目录', async () => {
    fixture.write('other/keep', '原件')
    fs.symlinkSync('other', path.join(fixture.dir, 'app'))
    const res = await runCli(fixture, ['app', '--overwrite', ...vanilla])
    expect(res.exitCode).toBe(1)
    expect(fixture.read('other/keep')).toBe('原件')
    expect(fs.lstatSync(path.join(fixture.dir, 'app')).isSymbolicLink()).toBe(true)
  })

  it('不接受否定形式的包名', async () => {
    const res = await runCli(fixture, ['app', '--no-package-name', ...vanilla])
    expect(res.exitCode).toBe(1)
    expect(res.stderr).toContain('--no-package-name')
    expect(fixture.tree()).toEqual([])
  })
})

describe('冲突后二次确认', () => {
  it.each([
    { send: '\r', status: 1 },
    { send: 'y\r', status: 0 },
  ])('列出全部冲突，默认取消，只有主动确认才清空，退出码 $status', async ({ send, status }) => {
    fixture.write('app/src/main.js', '原件')
    fixture.write('app/.gitignore', '原件')
    fixture.write('app/keep', '无关内容')
    const res = await runCli(fixture, ['app', ...vanilla], {
      respondAfterStdout: [
        { after: '请选择如何继续', send: '\x1B[B\r' },
        { after: '是否清空', send },
      ],
      timeoutMs: 5000,
    })
    expect(res.timedOut).toBe(false)
    expect(res.exitCode).toBe(status)
    expect(res.stdout).toContain('2 处冲突')
    expect(res.stdout).toContain('.gitignore')
    expect(res.stdout).toContain('src/main.js')
    if (status === 1) {
      expect(fixture.read('app/src/main.js')).toBe('原件')
      expect(fixture.read('app/.gitignore')).toBe('原件')
      expect(fixture.read('app/keep')).toBe('无关内容')
      expect(fixture.exists('app/package.json')).toBe(false)
    }
    else {
      expect(fixture.exists('app/keep')).toBe(false)
      expect(fixture.readJson('app/package.json').name).toBe('app')
    }
  })
})

describe('明确授权的边界', () => {
  it('外部模板可接收空目录，不附带 Git 和安装操作', async () => {
    fs.mkdirSync(path.join(fixture.dir, 'app'))
    const res = await runCli(fixture, ['app', '-t', 'custom-create-vue', '--overwrite', '-i'], { stubPackageManager: true })
    assertOk(res, fixture)
    expect(res.stdout).toContain('vue@latest app')
    expect(res.stdout.match(/\[stub/g)).toHaveLength(1)
    expect(fs.readdirSync(path.join(fixture.dir, 'app'))).toEqual([])
  })

  it('安装失败保留已提交的替换结果和 Git 目录', async () => {
    fixture.write('app/old', '旧内容')
    fixture.write('app/.git/config', '原件')
    const res = await runCli(fixture, ['app', '-t', 'vue', '--overwrite', '-i'], { stubPackageManager: { exitCode: 19 } })
    expect(res.exitCode).toBe(19)
    expect(fixture.read('app/.git/config')).toBe('原件')
    expect(fixture.readJson('app/package.json').name).toBe('app')
    expect(fixture.exists('app/old')).toBe(false)
    expect(fs.readdirSync(fixture.dir)).toEqual(['app'])
  })

  it('布尔值与路径之间需要明确的分隔符', async () => {
    fixture.write('false/keep', '原件')
    const res = await runCli(fixture, ['--overwrite', 'false', ...vanilla])
    expect(res.exitCode).toBe(1)
    expect(fixture.read('false/keep')).toBe('原件')
    assertOk(await runCli(fixture, [...vanilla, '--overwrite', '--', 'false']), fixture)
    expect(fixture.readJson('false/package.json').name).toBe('false')
    expect(fixture.exists('false/keep')).toBe(false)
  })
})

it('外部模板接收短横线开头的目录时，显式标记为相对路径', async () => {
  const res = await runCli(fixture, ['-t', 'custom-nuxt', '--package-name=app', '--', '--force'], { stubPackageManager: true })
  assertOk(res, fixture)
  expect(res.stdout).toContain('nuxi init ./--force')
})
