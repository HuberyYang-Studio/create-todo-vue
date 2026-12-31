import fs from 'node:fs'
import path from 'node:path'
import { checkSource } from '../check-template-files.ts'
import { createTemporaryRepository } from './temporary-repository.ts'

export function createPackageRepository(source: string) {
  const files = checkSource(source)
  const repo = createTemporaryRepository()
  try {
    // 保留未提交的内容和可能被误发的目录。元数据、用户配置与已有钩子运行时不进入副本。
    const excluded = new Set(['.git', 'node_modules', '.cache', '.npmrc', path.join('.husky', '_')])
    fs.cpSync(source, repo.cwd, {
      recursive: true,
      filter(file) {
        const name = path.relative(source, file)
        if (excluded.has(name))
          return false
        if (fs.lstatSync(file).isSymbolicLink())
          throw new Error(`打包副本不接受链接：${name}`)
        return true
      },
    })
    fs.symlinkSync(fs.realpathSync(path.join(source, 'node_modules')), path.join(repo.cwd, 'node_modules'), 'junction')
    // 模板路径只取自原始索引，不能把副本中发现的任意文件登记为合法模板。
    repo.git('add', '-f', '--', ...[...files].filter(file => file.startsWith('template-')))
    return repo
  }
  catch (error) {
    repo.cleanup()
    throw error
  }
}
