import type { SpawnOptions } from 'node:child_process'
import type { PkgInfo } from './commands'
import type { FrameworkVariant } from './constants'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import * as prompts from '@clack/prompts'
import { log } from '@clack/prompts'
import spawn from 'cross-spawn'
import { underline } from 'picocolors'
import validateName from 'validate-npm-package-name'
import { getInstallCommand } from './commands'

/**
 * 从起始目录逐级向上查找 package.json
 *
 * 不写死相对层级，是因为 CLI 在开发态（src/）和发布态（dist/）下与 package.json
 * 的相对位置不同，写死会在其中一态静默读到错误的文件。
 * @param {string} startDir - 起点目录
 * @returns 命中的绝对路径；一路到文件系统根都没有则返回 undefined
 */
export function findPackageJson(startDir: string): string | undefined {
  let dir = path.resolve(startDir)
  while (true) {
    const candidate = path.join(dir, 'package.json')
    if (fs.existsSync(candidate)) {
      return candidate
    }
    const parent = path.dirname(dir)
    // 到达文件系统根时 dirname 会返回自身，以此终止
    if (parent === dir) {
      return undefined
    }
    dir = parent
  }
}

export interface PkgMeta {
  version: string
  author: string
}

/**
 * 读取自身 package.json 里对外露脸的那几项
 * @param {string} startDir - 查找 package.json 的起点
 * @returns 版本与作者；读不到时给 'unknown'（打个头部字标不该让 CLI 崩掉）
 */
export function getPkgMeta(startDir: string): PkgMeta {
  const pkgPath = findPackageJson(startDir)
  if (!pkgPath) {
    return { version: 'unknown', author: 'unknown' }
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'))
    return {
      version: pkg.version ?? 'unknown',
      author: pkg.author ?? 'unknown',
    }
  }
  catch {
    return { version: 'unknown', author: 'unknown' }
  }
}

/**
 * 读取自身版本号
 * @param {string} startDir - 查找 package.json 的起点
 * @returns 版本号；读不到时返回 'unknown'（查版本不该让 CLI 崩掉）
 */
export function getVersion(startDir: string): string {
  return getPkgMeta(startDir).version
}

export function pkgFromUserAgent(userAgent: string | undefined): PkgInfo | undefined {
  if (!userAgent) {
    return undefined
  }

  const pkgSpec = userAgent.split(' ')[0]
  const pkgSpecArr = pkgSpec.split('/')
  return {
    name: pkgSpecArr[0],
    version: pkgSpecArr[1],
  }
}

export function cancel() {
  return prompts.cancel('操作已取消')
}

/**
 * 校验包名
 */
export function isValidPackageName(projectName: string) {
  return typeof projectName === 'string' && validateName(projectName).validForNewPackages
}

/**
 * 转换为有效包名
 */
export function toValidPackageName(projectName: string) {
  const suggestion = projectName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/^[._]/, '')
    .replace(/[^a-z\d\-_]+/g, '-')
  return isValidPackageName(suggestion) ? suggestion : 'my-app'
}

/**
 * 获取框架预设终端标题
 */
export function getLabel(variant: FrameworkVariant) {
  const { display, name, color, link } = variant
  const labelText = display || name
  let label = color(labelText)
  if (link) {
    label += ` ${underline(link)}`
  }
  return label
}

/**
 * 拷贝文件夹
 * @param {string} srcDir - 源文件夹地址
 * @param {string} destDir - 目标文件夹地址
 */
export function copyDir(srcDir: string, destDir: string) {
  fs.mkdirSync(destDir, { recursive: true })
  for (const file of fs.readdirSync(srcDir)) {
    const srcFile = path.resolve(srcDir, file)
    const destFile = path.resolve(destDir, file)
    copy(srcFile, destFile)
  }
}

/**
 * 拷贝文件
 * @param {string} src - 源文件地址
 * @param {string} dest - 目标文件地址
 */
export function copy(src: string, dest: string) {
  const state = fs.statSync(src)
  if (state.isDirectory()) {
    copyDir(src, dest)
  }
  else {
    fs.copyFileSync(src, dest)
  }
}

/**
 * 跑一个子命令，把结果**交回给调用方**，自己绝不退出进程。
 *
 * 这里曾经是 `process.exit(status)`（CTV-39 改掉）。那样做会跳过 `runCli()` 的
 * `finally`，于是安装失败时 clack 的框留着开、光标不恢复——CTV-34 那套
 * 「框线有主人」的保证里唯一的漏网之鱼。`src/` 里现在没有任何 `process.exit()`。
 * @returns 0 表示成功；非零是子命令的退出码，或命令根本跑不起来时的 1
 */
export function run([command, ...args]: string[], options?: SpawnOptions): number {
  const { status, error, signal } = spawn.sync(command, args, options)
  if (error) {
    const code = 'code' in error ? error.code : undefined
    const reason = code === 'ENOENT' ? '未找到命令，请检查安装和 PATH' : code === 'EACCES' ? '没有执行权限' : error.message
    console.error(`无法启动 ${command}：${reason}`)
    return 1
  }
  if (signal || status === null) {
    console.error(`${command} 异常终止（${signal ?? '无退出码'}）`)
    return 1
  }
  return status
}

/**
 * 在目标目录里装依赖
 * @param {string} root - 目标目录
 * @param {string} pkgManager - 包管理器名
 * @returns 包管理器的退出码，0 表示装成功。**原样透传**——压成 1 会让调用方
 * 分不清「装不上」和「参数写错」，而且那是既有行为（实测退 7 会原样出去）
 */
export function install(root: string, pkgManager: string): number {
  log.step(`使用 ${pkgManager} 安装依赖...`)
  return run(getInstallCommand(pkgManager), {
    stdio: 'inherit',
    cwd: root,
  })
}

/**
 * 逐级向上查找 `.git`，用来判断某个路径是不是已经落在一个 git 仓库里
 *
 * 形状刻意与 `findPackageJson()` 一致，包括「到文件系统根时 `dirname` 返回自身」
 * 这个终止条件。
 *
 * 用 `existsSync` 而不是判断「是不是目录」：git worktree 与 submodule 里的 `.git`
 * 是一个**文件**（内容是 `gitdir: …`），那同样意味着已经在仓库里了。
 *
 * @param {string} startDir - 查找起点
 * @returns 找到的 `.git` 路径；一路到根都没有则返回 undefined
 */
export function findGitDir(startDir: string): string | undefined {
  let dir = path.resolve(startDir)
  while (true) {
    const candidate = path.join(dir, '.git')
    if (fs.existsSync(candidate)) {
      return candidate
    }
    const parent = path.dirname(dir)
    if (parent === dir) {
      return undefined
    }
    dir = parent
  }
}

/**
 * 在目标目录里初始化 git 仓库
 *
 * `stdio: 'ignore'` 是必需的：git init 会打一句 "Initialized empty Git repository
 * in …"，那行字会落在 clack 的框里，把我们自己维护的渲染撞乱（同 CTV-34 的立场）。
 *
 * @param {string} root - 目标目录
 * @returns git 的退出码，0 表示成功
 */
export function gitInit(root: string): number {
  // 不让外层 Git 命令把初始化重定向到其他仓库。
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (/^GIT_(?:DIR|COMMON_DIR|INDEX_FILE|WORK_TREE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/i.test(key))
      delete env[key]
  }
  return run(['git', 'init'], { stdio: 'ignore', cwd: root, env })
}

export function authorizeHusky(root: string) {
  try {
    const dir = path.join(root, '.git')
    if (!fs.lstatSync(dir).isDirectory())
      return false
    for (const [flag, expected] of [['--show-toplevel', root], ['--absolute-git-dir', dir], ['--git-common-dir', dir]]) {
      const result = spawn.sync('git', ['rev-parse', '--path-format=absolute', flag], { cwd: root, encoding: 'utf8' })
      if (result.status !== 0 || fs.realpathSync(result.stdout.replace(/\r?\n$/, '')) !== fs.realpathSync(expected))
        return false
    }
    const marker = path.join(dir, 'create-todo-vue')
    fs.mkdirSync(marker, { mode: 0o700 })
    fs.writeFileSync(path.join(marker, 'husky-pending'), '1\n', { flag: 'wx', mode: 0o600 })
    return true
  }
  catch {
    return false
  }
}
