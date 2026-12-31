import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export function assertOutsideRepository(base) {
  for (let dir = fs.realpathSync(base); ; dir = path.dirname(dir)) {
    if (fs.lstatSync(path.join(dir, '.git'), { throwIfNoEntry: false }))
      throw new Error('临时目录位于已有仓库，请调整临时目录后重试')
    if (path.dirname(dir) === dir)
      break
  }
}

function directoryId(dir) {
  const info = fs.lstatSync(dir, { bigint: true })
  assert(info.isDirectory(), '验收项目及 .git 必须是独立的真实目录')
  return [info.dev, info.ino]
}

// 每次使用真实项目路径核对 Git 实际选择的工作树、公共目录和索引。
export function guardRepository(base, cwd, env) {
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).replace(/\r?\n$/, '')
  const root = fs.realpathSync(cwd)
  assert.equal(path.dirname(root), fs.realpathSync(base), '项目超出验收目录')
  const meta = path.join(root, '.git')
  const id = () => [directoryId(cwd), directoryId(meta)]
  const initial = id()
  function check() {
    assert.deepEqual(id(), initial, '验收仓库发生变化')
    const resolve = (...args) => git('rev-parse', '--path-format=absolute', ...args)
    assert.equal(fs.realpathSync(resolve('--show-toplevel')), root, '工作树归属异常')
    for (const option of ['--git-dir', '--git-common-dir'])
      assert.equal(fs.realpathSync(resolve(option)), meta, '仓库元数据归属异常')
    const index = path.join(meta, 'index')
    assert.equal(resolve('--git-path', 'index'), index, '索引路径异常')
    for (const file of ['index', 'config', 'HEAD', 'objects', 'refs', 'hooks', 'worktrees', 'commondir']) {
      const info = fs.lstatSync(path.join(meta, file), { throwIfNoEntry: false })
      assert(!info?.isSymbolicLink() && !(info?.isFile() && info.nlink !== 1), 'Git 元数据不是独立文件')
    }
    assert(!fs.existsSync(path.join(meta, 'worktrees')), '不能在共享仓库中执行提交验收')
  }
  check()
  function pristine() {
    check()
    assert.equal(git('rev-list', '--all', '--max-count=1'), '', '验收仓库已有提交')
    assert.equal(git('ls-files', '-z'), '', '验收仓库已有暂存文件')
  }
  pristine()
  return Object.assign(check, { pristine })
}

function independentFile(file, label) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false })
  assert(info?.isFile() && info.nlink === 1, `${label}不是独立文件`)
}

// 源码仓库允许已有提交、意向添加及共享对象库，但不能借用上层工作树的索引。
export function assertSourceRepository(cwd, env) {
  const root = fs.realpathSync(cwd)
  const marker = path.join(root, '.git')
  const info = fs.lstatSync(marker, { throwIfNoEntry: false })
  assert(info?.isDirectory() || info?.isFile(), '缺少有效 Git 仓库，无法核对模板索引')
  const resolve = (...args) => path.normalize(execFileSync('git', ['rev-parse', '--path-format=absolute', ...args], { cwd: root, env, encoding: 'utf8' }).replace(/\r?\n$/, ''))
  assert.equal(fs.realpathSync(resolve('--show-toplevel')), root, '工作树归属异常')
  const meta = resolve('--git-dir')
  const common = resolve('--git-common-dir')
  assert.equal(fs.realpathSync(meta), meta, 'Git 元数据路径异常')
  if (info.isDirectory()) {
    assert(meta === marker && common === marker, 'Git 元数据归属异常')
  }
  else {
    independentFile(marker, 'Git 工作树指针')
    assert.equal(path.dirname(meta), path.join(common, 'worktrees'), 'Git 工作树管理目录异常')
    const backlink = path.join(meta, 'gitdir')
    independentFile(backlink, 'Git 工作树反向指针')
    independentFile(path.join(meta, 'commondir'), 'Git 公共目录指针')
    const target = fs.readFileSync(backlink, 'utf8').replace(/\r?\n$/, '')
    assert.equal(fs.realpathSync(path.resolve(meta, target)), marker, 'Git 工作树反向关联异常')
  }
  const index = resolve('--git-path', 'index')
  assert.equal(index, path.join(meta, 'index'), 'Git 索引路径异常')
  independentFile(index, 'Git 索引')
}
