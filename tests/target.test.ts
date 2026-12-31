import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { expect, it } from 'vitest'
import { assertWindowsPath, displayPath, inspectTarget } from '../src/target'

it.each(['app\u0085', 'C:app', 'C:', 'dir/app.', 'dir/a /x', 'NUL.txt', 'PRN', 'dir\\com1.js', 'LPT²', 'a:stream', '\\\\?\\C:\\app', '\\\\.\\NUL', '\\\\host\\share\\app'])('拒绝 Windows 歧义路径 %s', (input) => {
  expect(() => assertWindowsPath(input)).toThrow(/Windows 路径/)
})

it.each(['C:\\work\\app', 'c:/a b/项目', ' app', 'dir/./app', '../app', 'com12.txt'])('正常 Windows 路径 %s', (input) => {
  expect(() => assertWindowsPath(input)).not.toThrow()
})

it('原始空白、换行和正常路径分别展示', () => {
  expect(displayPath(' app')).toBe('" app"')
  expect(displayPath('a\nb')).toBe('"a\\nb"')
  expect(displayPath('app')).toBe('app')
  expect(() => inspectTarget('  ')).toThrow(/空/)
})

it.skipIf(process.platform !== 'darwin')('系统别名下可回退真实子目录', () => {
  const dir = fs.mkdtempSync('/tmp/ctv-real-')
  try {
    fs.mkdirSync(path.join(dir, 'child'))
    const target = inspectTarget(`${dir}/child/../app`)
    expect(target.root).toBe(path.join(dir, 'app'))
    expect(target.kind).toBe('missing')
  }
  finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
