import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const pending = '.git/create-todo-vue/husky-pending'
const destination = '.husky/_'
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false })

function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8' })
  if (result.status === 1 && args[0] === 'config' && !result.stderr)
    return null
  if (result.status !== 0)
    throw new Error('无法确认 Git 仓库及配置')
  return result.stdout.replace(/\r?\n$/, '')
}

function repositoryIssue() {
  if (process.env.HUSKY === '0')
    return 'HUSKY=0'
  if (Object.keys(process.env).some(key => /^GIT_(?:DIR|COMMON_DIR|WORK_TREE|INDEX_FILE|CONFIG_PARAMETERS|CONFIG_COUNT)$/i.test(key)))
    return 'Git 环境被重定向'
  if (!stat('.git')?.isDirectory())
    return '项目不是独立 Git 仓库'
  const root = fs.realpathSync('.')
  const meta = path.join(root, '.git')
  for (const [flag, expected] of [['--show-toplevel', root], ['--git-dir', meta], ['--git-common-dir', meta]]) {
    if (fs.realpathSync(git('rev-parse', '--path-format=absolute', flag)) !== expected)
      return '仓库归属不明确'
  }
  if (stat('.git/worktrees') || git('rev-parse', '--show-superproject-working-tree'))
    return '存在关联工作树或父项目'
  const config = stat('.git/config')
  if (!config?.isFile() || config.nlink !== 1 || !stat('.husky')?.isDirectory())
    return '仓库配置或钩子目录异常'

  return null
}

function readPendingMarker() {
  const ids = []
  for (const dir of ['.', '.git', path.dirname(pending)]) {
    const info = fs.lstatSync(dir, { bigint: true, throwIfNoEntry: false })
    if (!info?.isDirectory())
      return
    ids.push(info.dev, info.ino)
  }
  const file = fs.lstatSync(pending, { bigint: true, throwIfNoEntry: false })
  if (file?.isFile() && file.nlink === 1n && file.size === 2n && fs.readFileSync(pending, 'utf8') === '1\n')
    return [...ids, file.dev, file.ino, file.ctimeNs].join(':')
}

function removePendingMarker(marker) {
  if (!marker)
    return
  // 安装会执行外部代码，不能消费其间新出现的另一份授权。
  try {
    if (!repositoryIssue() && readPendingMarker() === marker) {
      fs.unlinkSync(pending)
      return
    }
  }
  catch {
    // 已完成的安装不因标记清理失败而回退。
  }
  console.warn('无法安全清理 Husky 授权标记，请检查仓库和标记文件')
}

function runtimeReady() {
  return ['h', 'pre-commit', 'commit-msg'].every((name) => {
    const file = stat(path.join(destination, name))
    return file?.isFile() && file.size > 0
  })
}

function skipReason(marker) {
  const configured = git('config', '--get-all', 'core.hooksPath')
  const local = git('config', '--local', '--get-all', 'core.hooksPath')
  const hooks = stat('.git/hooks')
  // 目录名相同不代表文件由 Husky 生成，已有内容一律原样保留。
  const runtime = stat(destination)
  const populated = runtime && (!runtime.isDirectory() || fs.readdirSync(destination).length > 0)
  // Husky 先写 hooksPath 和 .gitignore，再复制 h 和入口。中断后不能把残缺的运行目录当成已接入。
  if (populated && runtime.isDirectory() && local === destination && configured === destination) {
    const ignore = path.join(destination, '.gitignore')
    if ((marker || (stat(ignore)?.isFile() && fs.readFileSync(ignore, 'utf8') === '*')) && !runtimeReady())
      return new Error('Husky 运行目录不完整，请检查并备份 .husky/_，移走残留目录后运行 hooks:install')
  }
  if (populated || (configured !== null && (configured !== destination || local !== destination))
    || (hooks && (!hooks.isDirectory() || fs.readdirSync('.git/hooks').some(name => !name.endsWith('.sample'))))) {
    removePendingMarker(marker)
    return '已保留现有 Git Hooks 配置'
  }
  if (!marker && local !== destination && process.argv[2] !== '--manual')
    return '已有仓库请确认后运行 hooks:install'
  return null
}

async function prepare() {
  let reason
  let marker
  try {
    reason = repositoryIssue()
    if (!reason) {
      marker = readPendingMarker()
      reason = skipReason(marker)
    }
  }
  catch {
    reason = '无法核实 Git 仓库或配置'
  }
  if (reason instanceof Error)
    throw reason
  if (reason) {
    console.log(`跳过 Husky 初始化：${reason}`)
    return
  }
  const { default: install } = await import('husky')
  const error = install()
  if (error || git('config', '--local', '--get-all', 'core.hooksPath') !== destination
    || !runtimeReady()) {
    throw new Error(error || '初始化结果异常')
  }
  removePendingMarker(marker)
  console.log('Husky 提交检查已启用')
}

prepare().catch((error) => {
  console.error(`Husky 初始化失败：${error.message}`)
  process.exitCode = 1
})
