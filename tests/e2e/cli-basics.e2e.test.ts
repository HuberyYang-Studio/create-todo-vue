import type { Fixture } from './helpers/fixture'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FRAMEWORKS, TEMPLATES } from '../../src/constants'
import { runCli } from './helpers/cli'
import { createFixture } from './helpers/fixture'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** 需要仓库内置 `template-*` 目录支撑的模板，即不走 customCommand 的那些 */
const BUILTIN_TEMPLATES = new Set(
  FRAMEWORKS
    .flatMap(f => f.variants?.length ? f.variants : [f])
    .filter(v => !('customCommand' in v && v.customCommand))
    .map(v => v.name),
)

describe('命令行基础行为', () => {
  let fixture: Fixture

  beforeEach(() => {
    fixture = createFixture()
  })

  afterEach((ctx) => {
    fixture.cleanup(ctx.task.result?.state === 'fail')
  })

  it('--help 打印用法并退出 0', async () => {
    const result = await runCli(fixture, ['--help'])

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('用法:')
    expect(result.stdout).toContain('-v, --version')
    expect(result.stdout).toContain('可用模板:')
  })

  it('-h 是 --help 的别名', async () => {
    const long = await runCli(fixture, ['--help'])
    const short = await runCli(fixture, ['-h'])

    expect(short.exitCode).toBe(0)
    expect(short.stdout).toBe(long.stdout)
  })

  // 「有目录」这个要求只对内置模板成立。CTV-30 起 help 也列出走 customCommand 的
  // `custom-*`，它们转交给上游脚手架、仓库里本就不该有对应目录——所以按类型分开断言，
  // 而不是放宽成「有目录的才检查」（那样内置模板漏掉目录就再也没人管了）。
  it('帮助里列出的模板都是有效模板名，内置的那些都有真实目录', async () => {
    const result = await runCli(fixture, ['--help'])
    const listed = result.stdout.split('可用模板:')[1].replace('内置模板:', '').replace('外部脚手架:', '').split(/\s+/).filter(Boolean)

    expect(listed.length).toBe(TEMPLATES.length)
    for (const name of listed) {
      expect(TEMPLATES, `帮助里列了 ${name}，但 TEMPLATES 里没有`).toContain(name)

      const hasDir = fs.existsSync(path.join(REPO_ROOT, `template-${name}`))
      if (BUILTIN_TEMPLATES.has(name))
        expect(hasDir, `内置模板 ${name} 缺少 template-${name} 目录`).toBe(true)
      else
        expect(hasDir, `${name} 转交上游，不该有 template-${name} 目录`).toBe(false)
    }
  })

  it('--version 打印的版本号与 package.json 一致', async () => {
    const expected = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf-8'),
    ).version
    const result = await runCli(fixture, ['--version'])

    expect(result.exitCode).toBe(0)
    expect(result.stdout.trim()).toBe(expected)
  })

  it('-v 是 --version 的别名', async () => {
    const long = await runCli(fixture, ['--version'])
    const short = await runCli(fixture, ['-v'])

    expect(short.exitCode).toBe(0)
    expect(short.stdout).toBe(long.stdout)
  })

  it('--version 不创建任何东西', async () => {
    await runCli(fixture, ['--version'])
    expect(fixture.tree()).toEqual([])
  })

  /**
   * ⚠️ 这条断言换过一次，理由值得留着。
   *
   * 原本第二句是 `expect(result.stdout).not.toContain('vitesse')`，注释写的是
   * 「已下架的 vitesse 不该再出现在选项里」。CTV-30 把 vitesse 作为转交上游的变体
   * 重新挂回了注册表，那个理由就此失效——**而断言仍然全绿**。实测确认它通过的真正
   * 原因从来不是 vitesse 下架，而是「变体那一层压根没被渲染」：非交互下第一个 prompt
   * 的 promise 永不 settle（机制见下面「取消操作的退出码」那段注释），第二层选择器
   * 根本走不到。也就是说它一直是一条靠巧合为真、理由却写错了的绿灯。
   *
   * 换成直接钉住那个真实不变量：第一层选择器列的就是三个框架，一个变体都不该混进来。
   *
   * 期望值**刻意硬编码**，不写成 `FRAMEWORKS.map(f => f.display)`。派生版实测是弱断言：
   * 改掉某个框架的 display 会同时改掉输出和期望，变异照样全绿（实测 `Vue` → `Vue.js`
   * 存活）。与 `constants.test.ts` 里硬编码 TEMPLATES 的做法一致——注册表的内容该由
   * 显式清单钉住，改注册表就该有测试红给你看。
   */
  it('无效模板名会回落到框架选择器，且只列出框架', async () => {
    const result = await runCli(fixture, ['x', '-t', 'nope', '--overwrite', '--no-immediate'])

    expect(result.timedOut).toBe(false)
    expect(result.stdout).toContain('nope不是有效的模板名')

    // clack 的选项行形如 `│  ● Vanilla` / `│  ○ Vue`
    const options = result.stdout
      .split('\n')
      .map(line => line.match(/^│\s+[●○]\s+(\S.*)$/)?.[1].trim())
      .filter(Boolean)
    expect(options).toEqual(['Vanilla', 'Vue', 'Lit'])

    // 没选中任何东西，不该留下半成品
    expect(fixture.exists('x')).toBe(false)
  })

  it('父路径是文件时说明如何修正，保留原件', async () => {
    fixture.write('taken', '原件')
    const result = await runCli(fixture, ['taken/sub', '-t', 'vue-ts', '--overwrite', '--no-immediate'])
    expect(result.exitCode).toBe(1)
    expect(result.stdout).toMatch(/ENOTDIR.*taken/)
    expect(result.stdout).toContain('更换目标目录')
    expect(result.stderr).not.toContain('    at ')
    expect(fixture.read('taken')).toBe('原件')
  })

  it('超长路径给出缩短建议，收框并恢复光标', async () => {
    const name = 'long-project-'.repeat(30)
    const result = await runCli(fixture, [name, '-t', 'vue', '--package-name=demo', '--no-immediate'])
    expect(result.exitCode).toBe(1)
    expect(result.stdout).toContain('ENAMETOOLONG')
    expect(result.stdout).toContain('缩短项目名称')
    expect(result.stdout).toContain('long-project-')
    expect(result.stdout).not.toContain(name)
    expect(result.stdout.trimEnd().endsWith('└  已中止')).toBe(true)
    expect(result.stdoutRaw).toContain('\u001B[?25h')
    expect(result.stderr).not.toContain('    at ')
    expect(fixture.tree()).toEqual([])
  })

  it.each([
    ['disk', 'ENOSPC', ['回滚 1', 'TypeError: 撤销 b', '回滚 2', 'TypeError: 撤销 a']],
    ['permission', 'EPERM', ['写入', 'TypeError: 主因']],
    ['shared', '主因', ['写入', 'TypeError: 主因']],
    ['all', '主因', ['写入', 'TypeError: 主因', '回滚 1', 'TypeError: 撤销 b', '回滚 2', 'TypeError: 撤销 a']],
  ] as const)('收框后输出未知异常栈，保留每份原件 %s', async (mode, reason, stacks) => {
    for (const name of ['a', 'b'])
      fixture.write(`broken/${name}`, name)
    // stdout 和 stderr 是两条管道，在子进程写出时记录先后，避免按父进程收到的顺序猜测。
    fixture.write('error.cjs', `
      const fs = require('node:fs'), path = require('node:path')
      const copy = fs.copyFileSync, move = fs.renameSync, main = new TypeError('主因')
      const mode = ${JSON.stringify(mode)}
      for (const stream of [process.stdout, process.stderr]) {
        const write = stream.write.bind(stream)
        stream.write = (chunk, ...args) => {
          if (String(chunk).includes('已中止')) fs.appendFileSync('order', 'close')
          if (stream === process.stderr && String(chunk).includes('TypeError:')) fs.appendFileSync('order', 'stack')
          return write(chunk, ...args)
        }
      }
      fs.copyFileSync = (src, dest, ...rest) => {
        if (path.basename(path.dirname(dest)) !== 'broken') return copy(src, dest, ...rest)
        throw mode === 'disk' ? Object.assign(new Error('disk'), { code:'ENOSPC', syscall:'copyfile' }) : main
      }
      fs.renameSync = (src, dest) => {
        if (path.basename(path.dirname(src)) !== 'backup') return move(src, dest)
        if (mode === 'shared') throw main
        if (mode === 'permission') throw Object.assign(new Error('deny'), { code:'EPERM', syscall:'rename' })
        throw new TypeError('撤销 ' + path.basename(src))
      }
    `)
    const result = await runCli(fixture, ['broken', '-t', 'vue', '--overwrite', '--no-immediate'], {
      env: { NODE_OPTIONS: '--require ./error.cjs' },
    })
    expect(result.exitCode).toBe(1)
    expect(result.stdout).toContain(reason)
    expect(result.stdout).toContain('自动恢复未完成')
    expect(result.stdout.trimEnd().endsWith('└  已中止')).toBe(true)
    expect(result.stdoutRaw).toContain('\u001B[?25h')
    for (const name of ['a', 'b']) {
      const file = fixture.tree().find(file => file.endsWith(`/backup/${name}`))
      expect(file).toBeDefined()
      expect(fixture.read(file!)).toBe(name)
    }
    expect(fixture.read('order')).toBe(`close${'stack'.repeat(stacks.length / 2)}`)
    expect(result.stderr.match(/^TypeError: .+\r?\n +at /gm)).toHaveLength(stacks.length / 2)
    let offset = -1
    for (const text of stacks) {
      const next = result.stderr.indexOf(text)
      expect(next).toBeGreaterThan(offset)
      offset = next
    }
    expect(result.stderr).not.toMatch(/Error: (disk|deny)/)
  })

  it('真实落盘保留目录原文，只在提示中转义双向控制符', async () => {
    const name = '演示🙂\u202Eapp'
    const result = await runCli(fixture, [name, '-t', 'vue', '--package-name', 'demo', '--no-immediate'])
    expect(result.exitCode).toBe(0)
    expect(fixture.readJson(`${name}/package.json`).name).toBe('demo')
    expect(result.stdoutRaw).not.toContain('\u202E')
    expect(result.stdout).toContain('请进入目录 "演示🙂\\u202eapp"')

    const refused = await runCli(fixture, [name, '-t', 'custom-create-vue'], { stubPackageManager: true })
    expect(refused.exitCode).toBe(1)
    expect(refused.stdoutRaw).not.toContain('\u202E')
    expect(refused.stdout).toContain('未转交')
    expect(refused.stdout).toContain('\\u202e')
  })

  it.each(['inspect', 'write', 'rollback', 'cleanup'])('未分类系统异常保留栈且转义两个路径 %s', async (stage) => {
    fixture.write('broken/keep', '原件')
    fixture.write('missing.cjs', `
      const fs = require('node:fs'), path = require('node:path')
      const fail = () => fs.renameSync('不存在\\u202e原件', '目标\\u2029位置')
      const stage = ${JSON.stringify(stage)}
      const stat = fs.lstatSync, copy = fs.copyFileSync
      fs.lstatSync = (file, ...args) => stage === 'inspect' && path.basename(file) === 'broken' ? fail() : stat(file, ...args)
      fs.copyFileSync = (src, dest, ...args) => {
        if (path.basename(path.dirname(dest)) === 'broken') {
          if (stage === 'write') fail()
          if (stage === 'rollback') {
            const move = fs.renameSync
            fs.renameSync = () => move('不存在\\u202e原件', '目标\\u2029位置')
            throw Object.assign(new Error('disk'), { code:'ENOSPC', syscall:'copyfile' })
          }
        }
        return copy(src, dest, ...args)
      }
      if (stage === 'cleanup') fs.rmSync = fail
    `)
    const result = await runCli(fixture, ['broken', '-t', 'vue', '--overwrite', '--no-immediate'], {
      env: { NODE_OPTIONS: '--require ./missing.cjs' },
    })
    expect(result.exitCode).toBe(stage === 'cleanup' ? 0 : 1)
    expect(result.stderr).toMatch(/ENOENT[\s\S]*\n +at /)
    for (const output of stage === 'cleanup' ? [result.stderr] : [result.stdoutRaw, result.stderr]) {
      expect(output).not.toMatch(/[\u202E\u2029]/)
      expect(output).toContain('不存在\\u202e原件')
      expect(output).toContain('目标\\u2029位置')
    }
  })

  it('回滚后仍然保留内部异常的堆栈', async () => {
    fixture.write('broken/keep', '原件')
    fixture.write('error.cjs', `
      const fs = require('node:fs')
      const copy = fs.copyFileSync
      fs.copyFileSync = (from, to, ...args) => {
        if (require('node:path').basename(require('node:path').dirname(to)) === 'broken')
          throw Object.assign(new TypeError('内部异常'), { code: 'EPERM' })
        return copy(from, to, ...args)
      }
    `)
    const result = await runCli(fixture, ['broken', '-t', 'vue', '--overwrite', '--no-immediate'], {
      env: { NODE_OPTIONS: '--require ./error.cjs' },
    })
    expect(result.exitCode).toBe(1)
    expect(result.stdout).toContain('恢复原有内容')
    expect(result.stderr).toMatch(/TypeError: 内部异常\s+at /)
    expect(fixture.read('broken/keep')).toBe('原件')
  })

  it.each([
    ['ENAMETOOLONG', '缩短项目名称'],
    ['ENOTDIR', '更换目标目录'],
    ['EROFS', '可写目录'],
    ['ENOSPC', '释放存储空间'],
    ['EACCES', '读写权限'],
    ['EPERM', '占用'],
    ['EXDEV', '同一文件系统'],
    ['ENOENT', null],
    ['EUNKNOWN', null],
  ])('文件系统错误 %s 仅为已识别原因隐藏堆栈', async (code, hint) => {
    fixture.write('error.cjs', `
      const fs = require('node:fs')
      const stat = fs.lstatSync
      fs.lstatSync = (file, ...args) => {
        if (require('node:path').basename(file) === 'broken')
          throw Object.assign(new Error('模拟异常'), { code: '${code}', syscall: 'lstat', path: 'bad\\nfile', dest: 'destination' })
        return stat(file, ...args)
      }
    `)
    const result = await runCli(fixture, ['broken', '-t', 'vue', '--no-immediate'], {
      env: { NODE_OPTIONS: '--require ./error.cjs' },
    })
    expect(result.exitCode).toBe(1)
    if (hint) {
      expect(result.stdout).toContain(code)
      expect(result.stdout).toContain(hint)
      expect(result.stdout).toContain('目标路径：destination')
      expect(result.stdout).toContain('"bad\\nfile"')
      expect(result.stderr).not.toContain('    at ')
    }
    else {
      expect(result.stderr).toMatch(/Error: 模拟异常\s+at /)
    }
  })
})

/**
 * CTV-29：取消操作必须以非零码退出。
 *
 * 这里断言的是**非交互**场景（stdin 关闭），也就是脚本化调用会踩的那个：
 * 以前它们退 0，调用方无从分辨「用户取消」和「创建成功」。
 *
 * ⚠️ **机制在 CTV-31 之后变了，这段注释是改写过的，别照着旧版本理解。**
 *
 * 旧机制：`@clack/core` 的 prompt 在 stdin 不可读时 **promise 永不 settle**，
 * `await` 之后一行都不执行，`isCancel` 分支和 `cancel()` 从来没被调用过；进程靠
 * 事件循环排空自然退出，退出码是 `runCli()` 预置的悲观值兜住的。那时候这几条
 * 用例**不能**断言任何提示文案，因为一句都不会打。
 *
 * 现机制（CTV-31）：`ask()` 拿 stdin 的 EOF 和 prompt 赛跑，EOF 赢就抛
 * `NonInteractiveError`，于是这条路径现在**会**打一句人话并走 `cancel()`。
 * 那句人话的内容由 `non-interactive.e2e.test.ts` 专门钉住，本组只管退出码与副作用，
 * 两边刻意不重叠。
 *
 * 没变的是：交互式 Ctrl+C 仍是**另一条**路径，由本组最后一条用例靠 `cancelAfterStdout`
 * 覆盖。两条路径都要有，缺一条就会有变异逃逸：实测过，只留非交互三条时
 * 「`cancelled()` 改成返回 0」这个变异能全绿存活。
 *
 * 仍有一条进不了 E2E，只有代码审查覆盖：非空目录时主动选中「取消操作」那个选项——
 * 它要求在选择器里真的选中某一项，喂一个取消键到不了。
 */
describe('取消操作的退出码', () => {
  let fixture: Fixture

  beforeEach(() => {
    fixture = createFixture()
  })

  afterEach((ctx) => {
    fixture.cleanup(ctx.task.result?.state === 'fail')
  })

  it('无效模板名导致取消时，以非零码退出且不留下任何东西', async () => {
    const result = await runCli(fixture, ['x', '-t', 'nope', '--overwrite', '--no-immediate'])

    expect(result.timedOut).toBe(false)
    expect(result.exitCode).toBe(1)
    expect(fixture.exists('x')).toBe(false)
  })

  it('未指定模板、在框架选择器上取消时，以非零码退出', async () => {
    const result = await runCli(fixture, ['y', '--overwrite', '--no-immediate'])

    expect(result.timedOut).toBe(false)
    expect(result.exitCode).toBe(1)
    expect(fixture.exists('y')).toBe(false)
  })

  // 这条覆盖的是**交互式**取消（Ctrl+C），也就是 `cancelled()` 真的被执行到的那一半。
  // 上面三条走不到它——stdin 不可读时 promise 永不 settle，退出码是靠悲观预置兜住的。
  it('交互式 Ctrl+C 取消时，打印提示并以非零码退出', async () => {
    const result = await runCli(fixture, ['z', '--overwrite', '--no-immediate'], {
      cancelAfterStdout: '选择模板',
    })

    expect(result.timedOut).toBe(false)
    expect(result.exitCode).toBe(1)
    expect(result.stdout).toContain('操作已取消')
    expect(fixture.exists('z')).toBe(false)
  })

  it('未指定目录、在项目名输入上取消时，以非零码退出', async () => {
    const result = await runCli(fixture, ['-t', 'vue-ts', '--overwrite', '--no-immediate'])

    expect(result.timedOut).toBe(false)
    expect(result.exitCode).toBe(1)
    expect(fixture.tree()).toEqual([])
  })
})

/**
 * CTV-17：mri 默认静默吞掉未声明的 flag。
 *
 * 实测过一个比「被忽略」更糟的后果：`--overwirte my-app` 会让 mri 把 `my-app` 当成
 * 那个拼错 flag 的值吃掉（得到 `{overwirte: 'my-app'}`，`_` 是空的），于是项目名也丢了，
 * CLI 会转而追问「项目名称」——用户完全看不出自己打错了什么。
 */
describe('未知参数校验', () => {
  let fixture: Fixture

  beforeEach(() => {
    fixture = createFixture()
  })

  afterEach((ctx) => {
    fixture.cleanup(ctx.task.result?.state === 'fail')
  })

  it('拼错的参数会被指出来，并以非零码退出', async () => {
    const result = await runCli(fixture, ['--overwirte', 'my-app'])

    expect(result.timedOut).toBe(false)
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('--overwirte')
  })

  it('报错后不进入交互，也不留下任何东西', async () => {
    const result = await runCli(fixture, ['--overwirte', 'my-app'])

    expect(result.stdout).not.toContain('项目名称')
    expect(fixture.tree()).toEqual([])
  })

  it('提示用户去看 --help', async () => {
    const result = await runCli(fixture, ['--bogus'])

    expect(result.stderr).toContain('--help')
  })

  it('合法参数组合不受影响', async () => {
    const result = await runCli(fixture, ['ok', '-t', 'vue-ts', '--overwrite', '--no-immediate'])

    expect(result.exitCode).toBe(0)
    expect(fixture.exists('ok/package.json')).toBe(true)
  })
})
