import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import spawn from 'cross-spawn'
import { verifyPackedFiles } from './check-template-files.ts'
import { registryArgs, registryFailure, runRegistryCommand } from './lib/npm-registry.ts'
import { createPackageRepository } from './lib/package-repository.ts'
import { verificationEnv } from './lib/verification-env.mjs'

interface Result {
  status: number | null
  signal?: string | null
  error?: Error
  stdout: string
  stderr: string
}

type Run = (file: string, args: string[]) => Result

function check(stage: string, result: Result) {
  if (result.error || result.status !== 0) {
    const reason = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n').slice(0, 1200)
    const help = /EACCES|EPERM|EROFS/.test(reason) ? '请检查缓存及目标目录写权限。' : ''
    throw new Error(`${stage} 失败（${result.signal ?? result.status}）\n${reason}\n${help}`)
  }
}

// npm pack 会执行 Husky 的 prepare。所有本地入口都在独立仓库内运行它，解包后再与原工作区比对。
function packLocal(source: string, dir: string, args: string[]) {
  const repo = createPackageRepository(source)
  try {
    repo.check()
    const result = spawn.sync('npm', args, { cwd: repo.cwd, env: verificationEnv(dir, 'npm'), encoding: 'utf8' })
    if (!result.error && result.status === 0 && repo.git('config', '--local', 'core.hooksPath') !== '.husky/_')
      throw new Error('临时仓库没有执行 Husky prepare')
    return result
  }
  finally {
    repo.cleanup()
  }
}

/** 本地保留 prepare，线上只下载指定版本。调用方负责清理独立临时目录。 */
export function packAndExtract(dir: string, options: { cwd?: string, run?: Run, published?: { spec: string, registry: string } } = {}): string[] {
  const { cwd = process.cwd(), run, published } = options
  const execute: Run = run ?? ((file, args) => {
    if (file === 'npm')
      return published ? runRegistryCommand(dir, args) : packLocal(cwd, dir, args)
    return spawn.sync(file, args, { cwd: dir, env: verificationEnv(dir, 'npm'), encoding: 'utf8' })
  })
  const source = published ? [published.spec, '--ignore-scripts', ...registryArgs(published.registry)] : []
  const result = execute('npm', ['pack', ...source, '--json', '--pack-destination', dir])
  if (published && !result.error && result.status !== 0)
    throw registryFailure('npm pack', result)
  check('npm pack', result)
  let manifest
  try {
    manifest = JSON.parse(result.stdout)
  }
  catch {
    if (published)
      throw new Error('线上 npm pack 输出非 JSON')
    const detail = [result.stdout, result.stderr].filter(Boolean).join('\n').slice(0, 1000)
    throw new Error(`npm pack 输出非 JSON（退出码 0）\n${detail}\n请检查 .git 上下文、Husky 和 prepare 的额外输出。`)
  }
  const item = Array.isArray(manifest) && manifest.length === 1 ? manifest[0] : null
  if (typeof item?.filename !== 'string' || !/^[^/\\]+\.tgz$/.test(item.filename)
    || !Array.isArray(item.files) || !item.files.length || item.files.some((file: { path?: unknown }) => typeof file?.path !== 'string')) {
    throw new Error('npm pack 清单异常，请检查文件名和 files 列表')
  }

  const files: string[] = item.files.map((file: { path: string }) => file.path)
  for (const file of files) {
    if (/^[a-z]:/i.test(file) || file.includes('\\') || file.split('/').some(part => !part || part === '.' || part === '..'))
      throw new Error(`npm 清单归档路径异常：${file}`)
  }

  const archive = path.join(dir, item.filename)
  if (!fs.lstatSync(archive, { throwIfNoEntry: false })?.isFile())
    throw new Error(`npm pack 缺少产物：${archive}`)
  check(`tar -xzf ${item.filename}`, execute('tar', ['-xzf', archive, '-C', dir]))
  // 正式包由发布核验按标签和候选记录检查，不能拿当前工作树做基准。
  if (!published)
    verifyPackedFiles(cwd, path.join(dir, 'package'), files)
  return files
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = path.resolve(process.argv[2])
  fs.mkdirSync(dir)
  packAndExtract(dir)
}
