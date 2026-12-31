import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as distribution from '../scripts/check-template-files.ts'
import { packAndExtract } from '../scripts/pack.ts'

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-pack-unit-'))
})
afterEach(() => fs.rmSync(dir, { force: true, recursive: true }))

const success = { status: 0, stdout: '[{"filename":"test.tgz","files":[{"path":"bin/index.js"}]}]', stderr: '' }

it('npm 失败保留状态和缓存诊断', () => {
  expect(() => packAndExtract(dir, { run: () => ({ status: 13, stderr: 'EACCES cache', stdout: '' }) })).toThrow(/npm pack.*13.*EACCES cache.*缓存/s)
})

it('git 上下文异常时保留输出并提示检查 prepare', () => {
  expect(() => packAndExtract(dir, { run: () => ({ ...success, stdout: '.git can\'t be found\n[]' }) })).toThrow(/npm pack.*JSON.*\.git.*prepare/s)
})

it.each(['{}', '[]', '[{"filename":"../other.tgz","files":[{"path":"bin/index.js"}]}]', '[{"filename":"test.tgz","files":[{}]}]'])('受损清单 %s 不能解包', (stdout) => {
  expect(() => packAndExtract(dir, { run: () => ({ ...success, stdout }) })).toThrow(/清单/)
})

it('找不到 tarball 时给出阶段和文件名', () => {
  expect(() => packAndExtract(dir, { run: () => success })).toThrow(/缺少.*test.tgz/)
})

it('本地解包后必须把同一份清单和解包目录交给文件校验', () => {
  fs.writeFileSync(path.join(dir, 'test.tgz'), 'test')
  const verify = vi.spyOn(distribution, 'verifyPackedFiles').mockImplementation(() => {
    throw new Error('实包被拒绝')
  })
  try {
    expect(() => packAndExtract(dir, { run: () => success })).toThrow('实包被拒绝')
    expect(verify).toHaveBeenCalledWith(expect.any(String), path.join(dir, 'package'), ['bin/index.js'])
  }
  finally {
    verify.mockRestore()
  }
})

it('报告解包时的工具错误', () => {
  fs.writeFileSync(path.join(dir, 'test.tgz'), 'bad')
  expect(() => packAndExtract(dir, { run: file => file === 'npm' ? success : { ...success, status: 2, stderr: 'invalid archive' } })).toThrow(/tar -xzf[^2]*2.*invalid archive/s)
})

it.each(['../other', '/etc/file', 'src/../extra', 'D:/extra', 'src\\file', 'src//file'])('拒绝异常归档路径 %s，不能启动解包', (file) => {
  fs.writeFileSync(path.join(dir, 'test.tgz'), 'fixture')
  const run = vi.fn(() => ({ ...success, stdout: JSON.stringify([{ filename: 'test.tgz', files: [{ path: file }] }]) }))
  expect(() => packAndExtract(dir, { run, published: { spec: 'fixture@2.0.0', registry: 'https://example.com/' } })).toThrow(/归档路径/)
  expect(run).toHaveBeenCalledTimes(1)
})

it('线上包精确指定来源与版本，禁止运行下载包脚本且不显示服务端正文', () => {
  const run = vi.fn(() => ({ status: 1, stdout: 'secret', stderr: 'npm error code E404\nsecret' }))
  const published = { spec: '@huberyyang/create-todo-vue@2.0.0', registry: 'https://example.com/npm/' }
  expect(() => packAndExtract(dir, { run, published })).toThrow(/^npm pack 失败（E404）$/)
  expect(run).toHaveBeenCalledExactlyOnceWith('npm', [
    'pack',
    '@huberyyang/create-todo-vue@2.0.0',
    '--ignore-scripts',
    '--registry=https://example.com/npm/',
    '--@huberyyang:registry=https://example.com/npm/',
    '--json',
    '--pack-destination',
    dir,
  ])
})
