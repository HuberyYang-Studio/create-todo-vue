import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as repositories from '../../scripts/lib/package-repository.ts'
import { verificationEnv } from '../../scripts/lib/verification-env.mjs'
import { packAndExtract } from '../../scripts/pack.ts'
import { FRAMEWORKS } from '../../src/constants'
import { gitState, packWorkspace } from './helpers/package-repository'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** 不带 customCommand 的变体，即需要仓库内置模板目录支撑的那些 */
const builtinTemplates = FRAMEWORKS
  .flatMap(f => f.variants?.length ? f.variants : [f])
  .filter(v => !('customCommand' in v && v.customCommand))
  .map(v => v.name)

/**
 * CTV-16：`package.json` 的 `files` 决定发布产物里有什么，它是「加一个模板要改的第四处」。
 *
 * **这条只能问 npm，不能自己实现通配去判。** 做本条目时实测过一次活生生的反例：
 * 把 `files` 从逐个列出改成 `template-*` 之后，产物从 82 个文件掉到 **5 个**——
 * 所有模板目录静默消失。npm 的规则不是「模式匹配到目录就包含其内容」：
 *
 * | 写法 | 产物文件数 |
 * |---|---|
 * | `template-*` | 5（全丢） |
 * | `template-*\/` | 5（全丢） |
 * | `template-**` | 5（全丢） |
 * | `template-*\/**` | 82 ✅ |
 * | `template-*\/*` | 82 |
 * | 逐个列出 6 个目录 | 82 |
 *
 * （表格里的 `*\/` 是转义写法，实际配置里没有那个反斜杠——不转义会把本注释提前闭合。）
 *
 * 裸目录名管用、通配到目录却不管用，这个差别**只在真实 tarball 里暴露**，
 * 读代码判断不出来（AGENTS.md 那条「发布产物必须实测」就是说的这个）。
 * 所以本文件调真的 `npm pack --json`，拿它的清单断言。
 *
 * 放 E2E 而不是单测：它断言的是**发布产物**，而且要 spawn 一个 npm 进程，
 * 不该拖慢每次 pre-commit 的单测。
 */
describe('发布产物清单', () => {
  let tmp: string
  let files: string[]
  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-pack-'))
    files = packWorkspace(REPO_ROOT, tmp)
  })
  afterAll(() => {
    if (tmp)
      fs.rmSync(tmp, { force: true, recursive: true })
  })

  it('模板清单与 Git 索引逐项一致，缺失组件也必须失败', () => {
    const tracked = execFileSync('git', ['ls-files', '-z', '--', 'template-*'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: verificationEnv(tmp),
    }).split('\0').filter(Boolean)
    expect(files.filter(file => file.startsWith('template-')).sort()).toEqual(tracked.sort())
    expect(files).toContain('template-vue/src/components/HelloWorld.vue')
  })

  it('从真实解包后的入口生成全部内置模板', () => {
    const outside = path.join(tmp, 'outside')
    fs.mkdirSync(outside)
    // 在验收脚本启动后再污染环境，以验证下一层 CLI 同样使用白名单。
    const inject = 'data:text/javascript,process.env.NODE_OPTIONS%3D%22--require%3Dctv-no-such-module%22'
    const log = execFileSync(process.execPath, ['--import', inject, 'scripts/check-package.mjs', path.join(tmp, 'package')], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...verificationEnv(tmp), GIT_DIR: outside },
    })
    expect(fs.readdirSync(outside)).toEqual([])
    expect(log).toContain('7/7')
  })

  it('每个内置模板的 package.json 都真的进了产物', () => {
    for (const name of builtinTemplates) {
      expect(files, `template-${name} 没进发布产物，用户装到的包里不会有这个模板`)
        .toContain(`template-${name}/package.json`)
    }
  })

  /**
   * npm 打包会**无条件剔除** `.gitignore`，所以仓库里存的是 `_gitignore`，
   * 靠 `RENAME_FILES` 在落地时改回来。这条钉住那个机制的前半截：
   * 下划线版本必须真的发得出去。
   */
  it('每个内置模板的 _gitignore 都真的进了产物', () => {
    for (const name of builtinTemplates) {
      expect(files, `template-${name}/_gitignore 没进产物，用户拿到的项目会缺 .gitignore`)
        .toContain(`template-${name}/_gitignore`)
    }
  })

  it('入口链路的两个文件都在', () => {
    expect(files).toContain('bin/index.js')
    expect(files).toContain('dist/index.js')
  })

  /**
   * 反向：产物里不许出现仓库自身的源码与测试。`files` 用通配之后这条更要紧——
   * 通配的风险正是「不该发的东西被捎带出去」。
   */
  it('产物里没有仓库自身的源码与测试', () => {
    const leaked = files.filter(f =>
      f.startsWith('src/') || f.startsWith('tests/') || f.includes('.e2e.') || f.startsWith('.docs/') || f === 'AGENTS.md' || f.startsWith('scripts/'),
    )

    expect(leaked, '这些文件不该出现在发布产物里').toEqual([])
  })
})

it('关联工作树按未提交内容打包，忽略调用者的 Git 覆盖，保留共享配置', () => {
  const repo = repositories.createPackageRepository(REPO_ROOT)
  try {
    const custom = fs.mkdtempSync(path.join(repo.base, 'custom-hooks-'))
    repo.git('config', 'core.hooksPath', custom)
    repo.git('add', '-f', '--', 'package.json', 'scripts', 'dist', 'bin', 'LICENSE', 'README.md', 'README.zh-CN.md')
    repo.git('commit', '-qm', 'fixture')
    const source = repo.addWorktree()
    fs.symlinkSync(fs.realpathSync('node_modules'), path.join(source, 'node_modules'), 'junction')
    const file = 'template-vue/src/App.vue'
    fs.writeFileSync(path.join(source, file), 'worktree fixture')
    const out = fs.mkdtempSync(path.join(repo.base, 'pack-'))
    vi.stubEnv('GIT_DIR', path.join(repo.cwd, '.git'))
    vi.stubEnv('GIT_INDEX_FILE', path.join(repo.cwd, '.git/index'))
    const before = gitState(repo.cwd)
    packWorkspace(source, out)
    expect(gitState(repo.cwd)).toBe(before)
    expect(fs.readdirSync(custom)).toEqual([])
    expect(fs.readFileSync(path.join(out, 'package', file), 'utf8')).toBe('worktree fixture')
  }
  finally {
    vi.unstubAllEnvs()
    repo.cleanup()
  }
})

it.each([
  ['prepack', /prepack failed/],
  ['prepare', /prepare failed/],
  ['files', /多出文件.*\.docs/],
  ['untracked', /额外文件/],
] as const)('打包失败也保留外层配置与钩子 %s', (stage, error) => {
  const repo = repositories.createPackageRepository(REPO_ROOT)
  try {
    const runtime = path.join(repo.cwd, '.husky/_')
    fs.mkdirSync(runtime, { recursive: true })
    fs.writeFileSync(path.join(runtime, 'pre-commit'), 'existing hook')
    const file = path.join(repo.cwd, 'package.json')
    const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (stage === 'files')
      pkg.files.push('.docs/roadmap.md')
    else if (stage === 'untracked')
      fs.writeFileSync(path.join(repo.cwd, 'template-vue/local-probe.ts'), 'fixture')
    else
      pkg.scripts[stage] += ` && node -e "console.error('${stage} failed');process.exitCode=1"`
    fs.writeFileSync(file, JSON.stringify(pkg))
    const out = fs.mkdtempSync(path.join(repo.base, 'pack-'))
    const before = gitState(repo.cwd)
    expect(() => packWorkspace(repo.cwd, out)).toThrow(error)
    // 解包后的二次核验也会报额外文件，必须证明打包前就已经拒绝。
    if (stage === 'untracked')
      expect(fs.readdirSync(out)).toEqual([])
    expect(gitState(repo.cwd)).toBe(before)
  }
  finally {
    repo.cleanup()
  }
})

it('副本准备后配置被硬链接时，打包前必须中止', () => {
  const repo = repositories.createPackageRepository(REPO_ROOT)
  try {
    fs.linkSync(path.join(repo.cwd, '.git/config'), path.join(repo.base, 'shared-config'))
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ctv-pack-'))
    const create = vi.spyOn(repositories, 'createPackageRepository').mockReturnValueOnce(repo)
    try {
      expect(() => packAndExtract(out)).toThrow(/Git 元数据不是独立文件/)
      expect(fs.readdirSync(out)).toEqual([])
      expect(fs.existsSync(repo.base)).toBe(false)
    }
    finally {
      create.mockRestore()
      fs.rmSync(out, { force: true, recursive: true })
    }
  }
  finally {
    repo.cleanup()
  }
})

it('直接运行打包脚本也不能修改调用仓库的 Hooks', () => {
  const repo = repositories.createPackageRepository(REPO_ROOT)
  try {
    repo.git('config', 'core.hooksPath', 'custom-hooks')
    const before = gitState(repo.cwd)
    const out = path.join(repo.base, 'artifact')
    execFileSync(process.execPath, ['scripts/pack.ts', out], { cwd: repo.cwd, env: repo.env })
    expect(gitState(repo.cwd)).toBe(before)
    expect(repo.git('config', '--local', 'core.hooksPath')).toBe('custom-hooks')
    expect(fs.existsSync(path.join(out, 'package/bin/index.js'))).toBe(true)
  }
  finally {
    repo.cleanup()
  }
})

it('检查原生钩子，不递归扫描仓库外的 hooksPath', () => {
  const repo = repositories.createPackageRepository(REPO_ROOT)
  try {
    const external = path.join(repo.base, 'custom')
    fs.mkdirSync(external)
    repo.git('config', 'core.hooksPath', external)
    const before = gitState(repo.cwd)
    fs.writeFileSync(path.join(external, 'other'), 'external change')
    expect(gitState(repo.cwd)).toBe(before)
    fs.writeFileSync(path.join(repo.cwd, '.git/hooks/pre-commit'), 'native change')
    expect(gitState(repo.cwd)).not.toBe(before)
  }
  finally {
    repo.cleanup()
  }
})
