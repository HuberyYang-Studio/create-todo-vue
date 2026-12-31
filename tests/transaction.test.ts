import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { displayErrorText } from '../src/fs-errors'
import { inspectTarget } from '../src/target'
import { applyTemplate } from '../src/transaction'

let base: string
let root: string
let templateDir: string
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-tx-'))
  root = path.join(base, 'app')
  templateDir = path.join(base, 'template')
  fs.mkdirSync(templateDir)
  fs.writeFileSync(path.join(templateDir, 'package.json'), '{}')
  fs.writeFileSync(path.join(templateDir, 'index.html'), '<title>old</title>')
})
afterEach(() => {
  vi.restoreAllMocks()
  fs.rmSync(base, { recursive: true, force: true })
})

function apply(replace = true, target = inspectTarget(root), confirm = async (_files: string[]) => false) {
  return applyTemplate({ target, templateDir, packageName: 'app', renameFiles: {}, replace, confirm })
}

function failSecondCopy(interfere?: () => void) {
  const copy = fs.copyFileSync
  let count = 0
  vi.spyOn(fs, 'copyFileSync').mockImplementation((from, to, mode) => {
    if (String(to).startsWith(root + path.sep) && ++count === 2) {
      interfere?.()
      throw Object.assign(new Error('模拟磁盘写满'), { code: 'ENOSPC', syscall: 'copyfile', path: from, dest: to })
    }
    copy(from, to, mode)
  })
}

it('准备模板失败时，根本不移动原文件', async () => {
  fs.writeFileSync(root, '原件')
  fs.writeFileSync(path.join(templateDir, 'package.json'), '{')
  const move = vi.spyOn(fs, 'renameSync')
  await expect(apply()).rejects.toThrow()
  expect(move).not.toHaveBeenCalled()
  expect(fs.readFileSync(root, 'utf8')).toBe('原件')
  expect(fs.readdirSync(base).sort()).toEqual(['app', 'template'])
})

it('模板缺少入口文件时不替换', async () => {
  fs.writeFileSync(root, '原件')
  fs.unlinkSync(path.join(templateDir, 'index.html'))
  await expect(apply()).rejects.toThrow(/index.html/)
  expect(fs.readFileSync(root, 'utf8')).toBe('原件')
})

it('替换同名文件中断后恢复原文件', async () => {
  fs.writeFileSync(root, '原件')
  failSecondCopy()
  await expect(apply()).rejects.toThrow(/已撤销.*恢复原有内容[\s\S]*ENOSPC[\s\S]*释放存储空间/)
  expect(fs.readFileSync(root, 'utf8')).toBe('原件')
  expect(fs.readdirSync(base).sort()).toEqual(['app', 'template'])
})

it.each([true, false])('已有目录提交中断，原内容完整 replace=%s', async (replace) => {
  fs.mkdirSync(root)
  fs.writeFileSync(path.join(root, 'keep'), '原件')
  failSecondCopy()
  await expect(apply(replace)).rejects.toThrow(/已撤销.*恢复原有内容[\s\S]*ENOSPC[\s\S]*释放存储空间/)
  expect(fs.readdirSync(root)).toEqual(['keep'])
  expect(fs.readFileSync(path.join(root, 'keep'), 'utf8')).toBe('原件')
  expect(fs.readdirSync(base).sort()).toEqual(['app', 'template'])
})

it.each(['index.html', 'package.json', '.'])('创建 %s 后首次读取身份失败，保留现场且不宣称已恢复', async (name) => {
  const dest = path.join(root, name)
  if (dest !== root) {
    fs.mkdirSync(root)
    fs.writeFileSync(path.join(root, 'keep'), '原件')
  }
  const failure = Object.assign(new Error('读取身份失败'), { code: 'EIO', syscall: 'lstat', path: dest })
  const lstat = fs.lstatSync
  let injected = false
  vi.spyOn(fs, 'lstatSync').mockImplementation((file, options) => {
    const info = lstat(file, options)
    if (file === dest && info && !injected) {
      injected = true
      throw failure
    }
    return info
  })

  const error = await apply(false).catch(e => e)
  expect(error.message).toContain('自动恢复未完成')
  expect(error.cause).toBe(failure)
  expect(error.message).toContain(dest)
  const work = fs.readdirSync(base).find(item => item.startsWith('.ctv-'))!
  expect(work).toBeDefined()
  expect(error.message).toContain(path.join(base, work))
  expect(fs.readdirSync(root).sort()).toEqual(dest === root ? [] : ['keep', name].sort())
  if (dest !== root)
    expect(fs.readFileSync(path.join(root, 'keep'), 'utf8')).toBe('原件')
})

it('多级新目录写入失败时清理本次新建的父目录', async () => {
  root = path.join(root, 'nested', 'app')
  failSecondCopy()
  await expect(apply()).rejects.toThrow(/已撤销.*恢复原有内容[\s\S]*ENOSPC[\s\S]*释放存储空间/)
  expect(fs.readdirSync(base)).toEqual(['template'])
})

it('移动第二项失败时恢复第一项', async () => {
  fs.mkdirSync(root)
  for (const name of ['a', 'b'])
    fs.writeFileSync(path.join(root, name), name)
  const move = fs.renameSync
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    if (from === path.join(root, 'b'))
      throw new Error('无法备份')
    move(from, to)
  })
  await expect(apply()).rejects.toThrow('无法备份')
  expect(fs.readFileSync(path.join(root, 'a'), 'utf8')).toBe('a')
  expect(fs.readFileSync(path.join(root, 'b'), 'utf8')).toBe('b')
})

it('恢复路径被占用，保留新内容，报出含原件的备份路径', async () => {
  fs.mkdirSync(root)
  const keep = path.join(root, 'keep')
  fs.writeFileSync(keep, '原件')
  failSecondCopy(() => fs.writeFileSync(keep, '新内容'))
  const error = await apply().catch(e => e)
  expect(fs.readFileSync(keep, 'utf8')).toBe('新内容')
  const dir = fs.readdirSync(base).find(name => name.startsWith('.ctv-'))!
  expect(dir, '未保留工作目录').toBeDefined()
  expect(error.message).toContain('ENOSPC')
  expect(error.message.split('\n')).toContain(`自动恢复未完成，请检查现场与备份：${path.join(base, dir)}`)
  expect(error.message).toContain('恢复位置已被占用')
  expect(error.cause.message).toBe('模拟磁盘写满')
  expect(fs.existsSync(path.join(base, dir, 'backup', 'keep'))).toBe(true)
  expect(fs.readFileSync(path.join(base, dir, 'backup', 'keep'), 'utf8')).toBe('原件')
})

it('回滚不删除中途被他人改写的新文件', async () => {
  failSecondCopy(() => fs.writeFileSync(path.join(root, 'index.html'), '另一个进程'))
  await expect(apply()).rejects.toThrow(/恢复/)
  expect(fs.readFileSync(path.join(root, 'index.html'), 'utf8')).toBe('另一个进程')
})

it('等待交互时原目录内的文件变化，拒绝继续覆盖', async () => {
  fs.mkdirSync(root)
  const file = path.join(root, 'keep')
  fs.writeFileSync(file, '原件')
  const target = inspectTarget(root)
  fs.writeFileSync(file, '新内容')
  await expect(apply(false, target)).rejects.toThrow(/变化/)
  expect(fs.readFileSync(file, 'utf8')).toBe('新内容')
})

it('冲突确认后再检查，不能覆盖临时闯入的文件', async () => {
  fs.mkdirSync(root)
  fs.writeFileSync(path.join(root, 'package.json'), '原件')
  await expect(apply(false, inspectTarget(root), async (files) => {
    expect(files).toEqual(['package.json'])
    fs.writeFileSync(path.join(root, 'new'), '新内容')
    return true
  })).rejects.toThrow(/变化/)
  expect(fs.readFileSync(path.join(root, 'new'), 'utf8')).toBe('新内容')
})

it('冲突后可明确选择清空重建', async () => {
  fs.mkdirSync(root)
  fs.writeFileSync(path.join(root, 'index.html'), '原件')
  fs.writeFileSync(path.join(root, 'old'), '旧内容')
  expect(await apply(false, inspectTarget(root), async () => true)).toBe(true)
  expect(fs.existsSync(path.join(root, 'old'))).toBe(false)
  expect(fs.readFileSync(path.join(root, 'index.html'), 'utf8')).toBe('<title>app</title>')
})

it('拒绝目标软链和软链下的路径，追加不跟随模板路径上的链接', async () => {
  fs.symlinkSync(templateDir, root, 'dir')
  expect(() => inspectTarget(root)).toThrow(/符号链接/)
  expect(() => inspectTarget(path.join(root, 'new'))).toThrow(/符号链接/)
  fs.unlinkSync(root)
  fs.mkdirSync(root)
  fs.mkdirSync(path.join(templateDir, 'src'))
  fs.symlinkSync(templateDir, path.join(root, 'src'), 'dir')
  const confirm = vi.fn(async () => false)
  expect(await apply(false, inspectTarget(root), confirm)).toBe(false)
  expect(confirm).toHaveBeenCalledWith(['src'])
  expect(fs.readdirSync(root)).toEqual(['src'])
})

it('拒绝工作目录祖先及其文件系统别名', () => {
  const parent = path.dirname(process.cwd())
  const alias = path.join(path.dirname(parent), path.basename(parent).toUpperCase())
  expect(() => inspectTarget(parent)).toThrow(/受保护/)
  if (fs.existsSync(alias) && fs.statSync(parent).ino === fs.statSync(alias).ino)
    expect(() => inspectTarget(alias)).toThrow(/受保护/)
})

it('拒绝通过大小写别名覆写家目录', () => {
  const home = path.join(base, 'home')
  fs.mkdirSync(home)
  vi.spyOn(os, 'homedir').mockReturnValue(home)
  const alias = path.join(base, 'HOME')
  expect(() => inspectTarget(home)).toThrow(/受保护/)
  if (fs.existsSync(alias))
    expect(() => inspectTarget(alias)).toThrow(/受保护/)
})

it('备份第一项后改变第二项时停止，保留新内容和原件', async () => {
  fs.mkdirSync(root)
  const a = path.join(root, 'a')
  const b = path.join(root, 'b')
  fs.writeFileSync(a, '原件')
  fs.writeFileSync(b, '旧内容')
  const move = fs.renameSync
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    move(from, to)
    if (from === a)
      fs.writeFileSync(b, '新内容')
  })
  await expect(apply()).rejects.toThrow(/变化/)
  expect(fs.renameSync).not.toHaveBeenCalledWith(b, expect.anything())
  expect(fs.readFileSync(a, 'utf8')).toBe('原件')
  expect(fs.readFileSync(b, 'utf8')).toBe('新内容')
})

it('已移入备份的内容又被改写时不清理该内容', async () => {
  fs.mkdirSync(root)
  const a = path.join(root, 'a')
  fs.writeFileSync(a, '原件')
  const move = fs.renameSync
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    move(from, to)
    if (from === a)
      fs.writeFileSync(to, '备份中的新内容')
  })
  await expect(apply()).rejects.toThrow(/变化/)
  expect(fs.readFileSync(a, 'utf8')).toBe('备份中的新内容')
})

it('提交中根目录被换成链接，停止写入与原地恢复，保留备份', async () => {
  fs.mkdirSync(root)
  const old = path.join(root, 'old')
  fs.writeFileSync(old, '原件')
  const other = path.join(base, 'other')
  fs.mkdirSync(other)
  const move = fs.renameSync
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    move(from, to)
    if (from === old) {
      move(root, path.join(base, 'moved'))
      fs.symlinkSync(other, root, 'dir')
    }
  })
  await expect(apply()).rejects.toThrow(/恢复/)
  expect(fs.readdirSync(other)).toEqual([])
  const dir = fs.readdirSync(base).find(name => name.startsWith('.ctv-'))!
  expect(dir, '未保留工作目录').toBeDefined()
  expect(fs.readFileSync(path.join(base, dir, 'backup', 'old'), 'utf8')).toBe('原件')
})

it('追加中嵌套目录换成链接，不把剩余文件写到别处', async () => {
  for (const dir of [root, templateDir])
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
  for (const name of ['a', 'b'])
    fs.writeFileSync(path.join(templateDir, 'src', name), name)
  const other = path.join(base, 'other')
  fs.mkdirSync(other)
  const src = path.join(root, 'src')
  const copy = fs.copyFileSync
  vi.spyOn(fs, 'copyFileSync').mockImplementation((from, to, mode) => {
    copy(from, to, mode)
    if (to === path.join(src, 'a')) {
      fs.renameSync(src, path.join(base, 'moved'))
      fs.symlinkSync(other, src, 'dir')
    }
  })
  await expect(apply(false)).rejects.toThrow(/变化|恢复/)
  expect(fs.readdirSync(other)).toEqual([])
})

it('清理只读临时目录失败仅警告，保留创建结果', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(fs, 'rmSync').mockImplementationOnce(() => {
    throw Object.assign(new Error('read-only'), { code: 'EROFS', syscall: 'rm' })
  })
  await expect(apply()).resolves.toBe(true)
  expect(fs.existsSync(path.join(root, 'index.html'))).toBe(true)
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/临时目录清理失败.*\.ctv-[\s\S]*EROFS[\s\S]*可写目录/))
})

it('回滚遇到权限问题保留原始写入错误和第二个失败原因', async () => {
  fs.writeFileSync(root, '原件')
  const move = fs.renameSync
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    if (to === root)
      throw Object.assign(new Error('denied'), { code: 'EPERM', syscall: 'rename', path: from, dest: to })
    move(from, to)
  })
  failSecondCopy()
  const error = await apply().catch(e => e)
  expect(error.cause.code).toBe('ENOSPC')
  expect(error.message).toMatch(/ENOSPC[\s\S]*EPERM[\s\S]*文件占用[\s\S]*自动恢复未完成/)
  const dir = fs.readdirSync(base).find(name => name.startsWith('.ctv-'))!
  expect(dir, '未保留工作目录').toBeDefined()
  expect(fs.readFileSync(path.join(base, dir, 'backup', 'app'), 'utf8')).toBe('原件')
})

it('按撤销顺序保留原始异常对象和非 Error 原因', async () => {
  fs.mkdirSync(root)
  for (const name of ['a', 'b'])
    fs.writeFileSync(path.join(root, name), name)
  const original = new TypeError('撤销失败')
  const move = fs.renameSync
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    if (to === path.join(root, 'b'))
      throw original
    if (to === path.join(root, 'a'))
      // eslint-disable-next-line no-throw-literal -- 模拟外部代码抛出非 Error 值
      throw '撤销失败字符串'
    move(from, to)
  })
  failSecondCopy()
  const error = await apply().catch(e => e)
  expect(error.rollbackErrors[0]).toBe(original)
  expect(error.rollbackErrors[1]).toBe('撤销失败字符串')
  expect(error.message).toContain('撤销失败字符串')
})

it('拒绝危险目标时转义原文和解析路径', () => {
  expect(() => inspectTarget(path.join(root, 'a\u202Eb', '.git'))).toThrow(/a\\u202eb/)
  expect(() => inspectTarget(`${root}\u0085/../app`)).toThrow(process.platform === 'win32' ? /Windows 路径.*\\u0085/ : /\\u0085.*\\u0085/)
})

it('路径恰好是换行时保留未知异常栈的分行', () => {
  const error = Object.assign(new Error('missing \'\n\''), { syscall: 'stat', path: '\n' })
  const output = displayErrorText(error, error.stack)
  expect(output).toContain('"\\n"')
  expect(output).toMatch(/\n +at /)
})
