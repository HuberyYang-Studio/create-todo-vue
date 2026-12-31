import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { satisfies, subset } from 'semver'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { FRAMEWORKS, HELP_MESSAGE, REPO_URL, TEMPLATES } from '../src/constants'
import { CLI_OPTIONS } from '../src/options'
import { getLabel } from '../src/utils'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** picocolors 在 TTY 下会真的注入 ANSI 转义码，断言前统一剥掉 */
// eslint-disable-next-line no-control-regex
const stripAnsi = (s: string) => s.replace(/\u001B\[\d+m/g, '')

/** 不带 customCommand 的变体，即需要仓库内置模板目录支撑的那些 */
const builtinTemplates = FRAMEWORKS
  .flatMap(f => f.variants?.length ? f.variants : [f])
  .filter(v => !('customCommand' in v && v.customCommand))
  .map(v => v.name)

/** 递归列出目录下的全部文件（绝对路径），给按内容断言的用例用 */
function collectFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? collectFiles(full) : [full]
  })
}

describe('模板注册表', () => {
  it('注册表 TEMPLATES 恰好是 FRAMEWORKS 派生出的全部变体名', () => {
    expect(TEMPLATES).toEqual([
      'vanilla-ts',
      'vanilla',
      'vue-ts',
      'vue',
      'vue-dev',
      'custom-create-vue',
      'custom-nuxt',
      'custom-vike-vue',
      'lit-ts',
      'lit',
    ])
  })

  /**
   * CTV-58：vue-dev 是唯一带 `link` 的内置模板——其余带链接的都是 `custom-*` 转交项。
   * 这条钉的是「标签把上游仓库亮出来」这个约定，期望值写死字面量而非从 FRAMEWORKS 派生：
   * 改 `display`、改 `link`、或动 getLabel 的拼接，三处任意一处它都变红。
   *
   * URL 里的 `Hub-yang` 不是漏改——本仓库已迁到组织 `HuberyYang-Studio`，
   * 但 my-vue-dev-template 仍在个人账号下（见 AGENTS.md 的现役禁令）。
   */
  it('vue-dev 的标签亮出上游仓库地址', () => {
    const vueDev = FRAMEWORKS
      .find(f => f.name === 'vue')
      ?.variants
      ?.find(v => v.name === 'vue-dev')

    expect(vueDev, 'FRAMEWORKS 里找不到 vue-dev').toBeDefined()
    expect(stripAnsi(getLabel(vueDev!)))
      .toBe('Vue Dev Template https://github.com/Hub-yang/my-vue-dev-template')
  })

  it('每个内置模板都有真实存在的 template-* 目录', () => {
    for (const name of builtinTemplates) {
      const dir = path.join(repoRoot, `template-${name}`)
      expect(fs.existsSync(dir), `缺少目录 template-${name}`).toBe(true)
    }
  })

  // CTV-30：反向钉子。上面那条只保证「注册表里的每个内置模板都有目录」，
  // 管不住反过来的「目录还在、注册表里已经没有它」——而删模板目录这件事
  // 恰好只发生在这个方向上，没有这条断言就一条测试都碰不到它。
  it('仓库里没有 FRAMEWORKS 未声明的孤儿 template-* 目录', () => {
    const orphans = fs
      .readdirSync(repoRoot, { withFileTypes: true })
      .filter(e => e.isDirectory() && e.name.startsWith('template-'))
      .map(e => e.name.slice('template-'.length))
      .filter(name => !builtinTemplates.includes(name))

    expect(orphans, '这些目录在 FRAMEWORKS 里没有对应的内置模板，应当删除或挂回注册表')
      .toEqual([])
  })

  it('每个内置模板目录都带 package.json', () => {
    for (const name of builtinTemplates) {
      const pkg = path.join(repoRoot, `template-${name}`, 'package.json')
      expect(fs.existsSync(pkg), `template-${name} 缺少 package.json`).toBe(true)
    }
  })

  // CTV-25：模板 README 一律收敛成「模板名占位」。此前只有 vue / vue-ts 两个模板
  // 带 README，而且是 Vite 官方模板的英文原文（讲的是上游模板的事，跟用户手上这个
  // 项目没关系），另外 4 个模板干脆一份都没有。
  //
  // 期望值从模板名拼出来不构成恒等式：被断言的是 README 文件的内容，期望值来自
  // 目录名，两者是不同的源——改任一份 README 的正文都能让这条红。
  it('每个内置模板都带一份占位 README，内容就是模板名', () => {
    for (const name of builtinTemplates) {
      const readme = path.join(repoRoot, `template-${name}`, 'README.md')
      expect(fs.existsSync(readme), `template-${name} 缺少 README.md`).toBe(true)
      expect(fs.readFileSync(readme, 'utf-8'), `template-${name}/README.md 的内容不是占位模板名`)
        .toBe(`# ${name}\n`)
    }
  })

  /**
   * CTV-41：模板从别处拷进来时必须剥掉上游的身份信息。
   *
   * `template-vue-dev` 来自 `Hub-yang/my-vue-dev-template`，上游的 package.json 带着
   * author / homepage / repository / bugs 四个字段。这些字段是**机器读的**——用户拿模板
   * 建了项目再 `npm publish`，npm 页面上的「Repository」和「Report issues」会指回上游，
   * 别人提的 issue 会落到错的仓库去。页面上可见的署名链接（模板 footer 里那个 GitHub 图标）
   * 是另一回事，用户想删随手就删，不在这条的管辖范围内。
   *
   * 禁止字段清单是硬编码的，不从被测数据派生：被测的是模板 package.json 的内容，
   * 期望来自「我们的规矩」，两边是不同的源。往任一模板加个 author 字段就能让它红。
   */
  it('内置模板的 package.json 不带上游作者的身份字段', () => {
    const forbidden = ['author', 'homepage', 'repository', 'bugs', 'funding', 'maintainers']
    for (const name of builtinTemplates) {
      const pkg = JSON.parse(fs.readFileSync(
        path.join(repoRoot, `template-${name}`, 'package.json'),
        'utf-8',
      ))
      for (const field of forbidden) {
        expect(pkg, `template-${name}/package.json 带了 ${field}，会把用户的项目指回上游`)
          .not
          .toHaveProperty(field)
      }
    }
  })

  /**
   * CTV-41：模板不该替用户锁死包管理器。
   *
   * 这个 CLI 支持 5 种包管理器（`pkgFromUserAgent` 认出来之后连安装命令都会跟着变），
   * 模板里留一个 `packageManager: "pnpm@x.y.z"` 等于把用 npm/yarn/bun 的用户按回 pnpm；
   * 而且 pnpm 11 默认开启 manage-package-manager-versions，会真的去 registry 拉那个版本。
   */
  it('内置模板的 package.json 不锁 packageManager', () => {
    for (const name of builtinTemplates) {
      const pkg = JSON.parse(fs.readFileSync(
        path.join(repoRoot, `template-${name}`, 'package.json'),
        'utf-8',
      ))
      expect(pkg, `template-${name} 锁了 packageManager，会挡掉用其它包管理器的用户`)
        .not
        .toHaveProperty('packageManager')
    }
  })

  it('模板明确禁用 watcher 构建脚本，不能只检查键是否存在', () => {
    const yaml = path.join(repoRoot, 'template-vue-dev', 'pnpm-workspace.yaml')
    expect(fs.existsSync(yaml), 'template-vue-dev 缺少 pnpm-workspace.yaml，pnpm 11 装依赖会退 1').toBe(true)

    const content = fs.readFileSync(yaml, 'utf-8')
    expect(parse(content).allowBuilds).toEqual({ '@parcel/watcher': false })
  })

  // CTV-01：catalog: 是 pnpm workspace 专有协议，需要 pnpm-workspace.yaml 提供定义源。
  // 模板目录里没有那个文件，任何 catalog: 引用都会让生成的项目装不上依赖。
  it('内置模板的 package.json 不含 catalog: 协议', () => {
    for (const name of builtinTemplates) {
      const content = fs.readFileSync(
        path.join(repoRoot, `template-${name}`, 'package.json'),
        'utf-8',
      )
      expect(content, `template-${name} 含 catalog: 引用但无 pnpm-workspace.yaml`)
        .not
        .toMatch(/"catalog:/)
    }
  })

  /**
   * CTV-42：pnpm 11 起，依赖带 build script 却没被显式放行时 `pnpm install` 直接退出码 1
   * （pnpm 10 只是警告）。vite 7 依赖 `esbuild`（`postinstall: node install.js`），于是
   * 六个内置模板对 pnpm 用户全都装不上，连带 `build` / `dev` 一起挂（pnpm 跑 script 前的
   * 依赖状态检查会重跑 install）。而 CTV-39 让 `-i` 原样透传退出码，用户看到的就是
   * 「└ 依赖安装失败」。vite 8 改用 rolldown，依赖树里连 esbuild 都不存在。
   *
   * 这条是那个不变量的**静态代理**：真正要保证的是「模板不引入未放行的 build script」，
   * 那件事只有真装一次才证得了（2026-09-10 已在沙箱实测 6/6 退 0、esbuild 包数归零），
   * 这里钉住的是能静态查到的那个因。期望值 8 硬编码，不从模板数据派生——
   * 派生过来两边同源，断言就退化成恒等式。
   */
  it('内置模板的 vite 主版本不低于 8（vite 7 的 esbuild 会让 pnpm 装依赖退 1）', () => {
    for (const name of builtinTemplates) {
      const pkg = JSON.parse(fs.readFileSync(
        path.join(repoRoot, `template-${name}`, 'package.json'),
        'utf-8',
      ))
      const range: string | undefined = pkg.devDependencies?.vite ?? pkg.dependencies?.vite
      expect(range, `template-${name} 没有声明 vite`).toBeTruthy()

      const major = Number.parseInt(range!.replace(/^\D*/, ''), 10)
      expect(
        major,
        `template-${name} 声明的是 vite ${range}，vite 7 会把带 postinstall 的 esbuild 带进依赖树`,
      ).toBeGreaterThanOrEqual(8)
    }
  })

  /**
   * CTV-46：typescript 跨大版本对齐官方（5.9 → 6.0）。这三个模板不装 eslint，
   * 所以不受本仓库「TS 压在 6.x 是因为 typescript-eslint peer 卡 <6.1.0」那条约束——
   * 那条只管本仓库和 template-vue-dev。
   */
  it('tS 模板的 typescript 主版本不低于 6（对齐官方 create-vite）', () => {
    for (const name of ['vanilla-ts', 'lit-ts', 'vue-ts']) {
      const pkg = JSON.parse(fs.readFileSync(
        path.join(repoRoot, `template-${name}`, 'package.json'),
        'utf-8',
      ))
      const range: string | undefined = pkg.devDependencies?.typescript
      expect(range, `template-${name} 没有声明 typescript`).toBeTruthy()
      const major = Number.parseInt(range!.replace(/^\D*/, ''), 10)
      expect(major, `template-${name} 声明的是 typescript ${range}，官方已在 ~6.0.2`)
        .toBeGreaterThanOrEqual(6)
    }
  })

  it('vue-ts 保留 Node 24 类型基线，避免默认引入更新的 API', () => {
    const pkg = JSON.parse(fs.readFileSync(
      path.join(repoRoot, 'template-vue-ts', 'package.json'),
      'utf-8',
    ))
    const range: string | undefined = pkg.devDependencies?.['@types/node']
    expect(range, 'template-vue-ts 没有声明 @types/node').toBeTruthy()
    const major = Number.parseInt(range!.replace(/^\D*/, ''), 10)
    expect(major, `template-vue-ts 声明的是 @types/node ${range}，超出了模板类型基线`)
      .toBeLessThanOrEqual(24)
  })

  /**
   * CTV-43：`<script setup>` 不带 `lang="ts"` 时 vue-tsc 认为这个 SFC 没有类型信息，
   * 于是 import 它的 `main.ts` 报 `TS7016 implicitly has an 'any' type`，
   * `vue-tsc -b && vite build` 直接失败。**与包管理器无关**，npm 用户一样构建不了。
   *
   * vue-dev 的纯模板组件允许没有脚本，但只要存在脚本就必须声明 TypeScript。
   */
  it.each(['vue-ts', 'vue-dev'])('%s 的每个脚本块都标了 lang="ts"', (template) => {
    const srcDir = path.join(repoRoot, `template-${template}`, 'src')
    const vueFiles = collectFiles(srcDir).filter(f => f.endsWith('.vue'))
    expect(vueFiles.length).toBeGreaterThan(0)

    for (const file of vueFiles) {
      const rel = path.relative(repoRoot, file)
      const scripts = fs.readFileSync(file, 'utf-8').match(/<script\b[^>]*>/g) ?? []
      if (template === 'vue-ts')
        expect(scripts, rel).not.toHaveLength(0)
      for (const tag of scripts)
        expect(tag, rel).toMatch(/\slang="ts"/)
    }
  })

  it('vue-dev 仅编译 TypeScript，启动参数默认不打开浏览器', () => {
    const read = (file: string) => JSON.parse(fs.readFileSync(path.join(repoRoot, 'template-vue-dev', file), 'utf8'))
    expect(read('tsconfig.json').compilerOptions.allowJs).toBe(false)
    expect(read('package.json').scripts.dev).toBe('vite')
  })

  it.each([
    ['micromark-extension-math@3', 'katex', '^0.19.0'],
    ['oxfmt@0.35', 'tinypool', '^2.1.2'],
    ['svgo@3', 'css-select', '^7.0.0'],
    ['svgo@3', 'css-what', '^8.1.0'],
  ])('vue-dev 的 npm 与 pnpm 均限制 %s > %s 在 %s 范围内', (parent, dependency, allowed) => {
    const read = (file: string) => fs.readFileSync(path.join(repoRoot, 'template-vue-dev', file), 'utf8')
    const npm = JSON.parse(read('package.json')).overrides?.[parent]?.[dependency]
    const pnpm = parse(read('pnpm-workspace.yaml')).overrides?.[`${parent}>${dependency}`]

    expect(subset(npm ?? '*', allowed)).toBe(true)
    expect(pnpm).toBe(npm)
  })

  /**
   * CTV-44：`template-vue-dev` 是唯一自带 eslint 的模板，它的 `@antfu/eslint-config`
   * 会带上 `eslint-plugin-pnpm`，那个插件强制要求 `minimumReleaseAgeExcludePrune` /
   * `shellEmulator` / `trustPolicy` 三条设置，缺任何一条 `pnpm lint` 就红。
   *
   * **但那三条不能照单全收**：`trustPolicy: no-downgrade` 会让这个模板的
   * `pnpm install` 直接退出码 1——2026-09-10 实测 `ERR_PNPM_TRUST_DOWNGRADE`，
   * `semver@6.3.1` 经 `vite-plugin-vue-devtools` → `vite-plugin-vue-inspector`
   * → `@babel/core` 传递进来。**让 lint 变绿的代价是让装依赖变红**，而装不上依赖
   * 比 lint 报错严重得多（CTV-39 让 `-i` 透传退出码，用户直接看到创建失败）。
   *
   * 所以走的是另一条路：模板的 `eslint.config.ts` 关掉这条规则。两条断言配套——
   * 一条钉住「不许再把 trustPolicy 加回来」，一条钉住「关规则那段不许被删」，
   * 少了任何一条，`pnpm install` 与 `pnpm lint` 之中就会有一个退 1。
   */
  // 上游的两份排除名单绑定具体版本，复制到模板后很快就会过期。
  it.each(['trustPolicy', 'minimumReleaseAgeExclude', 'trustPolicyExclude'])('template-vue-dev 的 pnpm-workspace.yaml 不设 %s', (field) => {
    const content = fs.readFileSync(
      path.join(repoRoot, 'template-vue-dev', 'pnpm-workspace.yaml'),
      'utf-8',
    )
    expect(parse(content)).not.toHaveProperty(field)
  })

  it('template-vue-dev 的 eslint 配置关掉了 pnpm/yaml-enforce-settings', () => {
    const content = fs.readFileSync(
      path.join(repoRoot, 'template-vue-dev', 'eslint.config.ts'),
      'utf-8',
    )
    expect(content, '没关掉这条规则，生成的项目跑 pnpm lint 会因缺三条 pnpm 设置而退 1')
      .toMatch(/'pnpm\/yaml-enforce-settings':\s*'off'/)
  })

  /**
   * CTV-44：同一个模板的 `package.json` 还要过 `jsonc/sort-keys`。antfu 那套要求的次序是
   * `name` → `type` → `version` → `private`，而 Vite 官方模板的原始顺序是
   * `name` → `private` → `version` → `type`，照拷进来就是两个 lint 错误。
   *
   * 只钉 vue-dev：其余六个模板没有 eslint 配置，key 顺序对它们没有约束力。
   */
  it('template-vue-dev 的 package.json key 顺序满足 jsonc/sort-keys', () => {
    const keys: string[] = Object.keys(JSON.parse(fs.readFileSync(
      path.join(repoRoot, 'template-vue-dev', 'package.json'),
      'utf-8',
    )))
    const at = (k: string) => keys.indexOf(k)

    expect(at('name'), 'package.json 缺 name').toBe(0)
    expect(at('type'), 'type 应排在 version 之前').toBeLessThan(at('version'))
    expect(at('version'), 'version 应排在 private 之前').toBeLessThan(at('private'))
  })

  // CTV-16 / CTV-05：按表头定位模板列，排除说明里的命令和包名。
  it.each([
    ['README.md', 'Template'],
    ['README.zh-CN.md', '模板名'],
  ])('%s 的内置模板和上游脚手架与注册表一致', (filename, header) => {
    const readme = fs.readFileSync(path.join(repoRoot, filename), 'utf-8')
    const tables = readme.split(/\r?\n\r?\n/)
      .filter(block => block.startsWith('|'))
      .map(block => block.trim().split(/\r?\n/).map(row => row.split('|').map(cell => cell.trim())))
      .filter(rows => rows[0]?.includes(header))

    expect(tables).toHaveLength(2)
    const listed = tables.map(([head, , ...rows]) => {
      const column = head!.indexOf(header)
      return rows.flatMap(row => Array.from((row[column] ?? '').matchAll(/`([^`]+)`/g), m => m[1]))
    })
    expect(listed[0].sort()).toEqual([...builtinTemplates].sort())
    expect(listed[1].sort()).toEqual(['custom-create-vue', 'custom-nuxt', 'custom-vike-vue'])
  })

  it('帮助分组中的两套名单各自完整', () => {
    const [builtin, external] = stripAnsi(HELP_MESSAGE).split('内置模板:')[1].split('外部脚手架:')
    expect(builtin.trim().split(/\s+/).sort()).toEqual([...builtinTemplates].sort())
    expect(external.trim().split(/\s+/).sort()).toEqual(['custom-create-vue', 'custom-nuxt', 'custom-vike-vue'])
  })

  // help 里「可用模板」区块的所有词。**按空白切成词、而不是拿 HELP_MESSAGE 做子串匹配**：
  // 模板名之间存在包含关系（`vue` 是 `vue-ts` 的子串，`lit` 是 `lit-ts` 的子串），
  // 子串匹配会让「漏掉短的那个」全绿蒙混过去。
  const listed = stripAnsi(HELP_MESSAGE)
    .split('可用模板:')[1]
    .replace('内置模板:', '')
    .replace('外部脚手架:', '')
    .split(/\s+/)
    .filter(Boolean)

  it('帮助信息里能抓到模板名，切词没有失灵', () => {
    expect(listed.length).toBe(TEMPLATES.length)
  })

  it('帮助信息列出的模板名都在 TEMPLATES 里', () => {
    for (const name of listed) {
      expect(TEMPLATES, `HELP_MESSAGE 列了 ${name}，但 TEMPLATES 里没有`).toContain(name)
    }
  })

  // 覆盖全部 TEMPLATES 而不只是内置模板：`custom-*` 同样是 `-t` 真正接受的合法值
  // （校验就是拿 TEMPLATES 比对），help 不写它们等于对用户瞒着一半的可选项。
  it('帮助信息覆盖了全部模板，含转交上游的 custom-*', () => {
    for (const name of TEMPLATES) {
      expect(listed, `HELP_MESSAGE 漏了 ${name}`).toContain(name)
    }
  })
})

/**
 * CTV-17 引入未知参数校验之后，`HELP_MESSAGE` 与 `CLI_OPTIONS` 脱节的后果变严重了：
 * 帮助里写了但配置里没有 → CLI 会拒绝自己文档宣传的参数；配置里有但帮助里没写 →
 * 用户无从知道它存在。两个方向都钉住。
 */
describe('参数清单与帮助信息', () => {
  /** 从 help 的「参数」区块里抓出所有 -x / --xxx，去掉前导横线 */
  const documented = [...new Set(
    stripAnsi(HELP_MESSAGE)
      .split('参数:')[1]
      .split('可用模板:')[0]
      .match(/--?[a-z][\w-]*/gi) ?? [],
  )].map(flag => flag.replace(/^--?/, ''))

  const known = CLI_OPTIONS.flatMap(o => o.short ? [o.name, o.short] : [o.name])

  it('帮助里能抓到参数，正则没有失灵', () => {
    expect(documented.length).toBeGreaterThanOrEqual(5)
  })

  it('帮助里写的每个参数都是 CLI 真正接受的', () => {
    for (const flag of documented) {
      expect(known, `HELP_MESSAGE 写了 --${flag}，但 CLI_OPTIONS 没声明——CLI 会拒绝它`)
        .toContain(flag)
    }
  })

  it('cLI 接受的每个参数在帮助里都有交代', () => {
    for (const flag of known) {
      expect(documented, `CLI_OPTIONS 声明了 ${flag}，但 HELP_MESSAGE 没写`)
        .toContain(flag)
    }
  })
})

describe('根项目依赖', () => {
  const requireFromCli = createRequire(path.join(repoRoot, 'src/index.ts'))

  // 这两个开发依赖会被打入 CLI，生产依赖审计看不到它们。
  it.each([
    ['cross-spawn', '>=7.1.1'],
    ['semver', '>=7.8.6'],
  ])('打入 CLI 的 %s 声明范围和实际版本均排除已知受影响版本', (name, safeRange) => {
    const { devDependencies } = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
    expect(subset(devDependencies[name] ?? '*', safeRange)).toBe(true)
    expect(satisfies(requireFromCli(`${name}/package.json`).version, safeRange)).toBe(true)
  })

  it('将 Markdown 公式依赖限定在已修复的 KaTeX 范围', () => {
    const workspace = parse(fs.readFileSync(path.join(repoRoot, 'pnpm-workspace.yaml'), 'utf8'))
    const range = workspace.overrides?.['micromark-extension-math@3>katex']
    expect(subset(range ?? '*', '>=0.18.2')).toBe(true)
  })
})

describe('工作室品牌', () => {
  const repo = 'https://github.com/HuberyYang-Studio/create-todo-vue'
  it('npm 元数据与终端指向工作室', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
    expect(pkg.name).toBe('@huberyyang/create-todo-vue')
    expect(pkg.homepage).toBe(repo)
    expect(pkg.repository.url).toBe(`git+${repo}.git`)
    expect(pkg.bugs.url).toBe(`${repo}/issues`)
    expect(REPO_URL).toBe(repo)
  })
  it.each(['README.md', 'README.zh-CN.md'])('%s 的品牌、封面和演示地址正确', (filename) => {
    const doc = fs.readFileSync(path.join(repoRoot, filename), 'utf8')
    expect(doc).not.toContain('HuberyYang-Space')
    expect(doc).toContain(`${repo}/actions/workflows/ci.yml`)
    expect(doc).toContain('https://github.com/Hub-yang/my-vue-dev-template')
    for (const file of ['media/cover.png', 'media/cover-small.png', 'assets/demo.gif']) {
      expect(doc).toContain(`https://raw.githubusercontent.com/HuberyYang-Studio/create-todo-vue/main/.github/${file}`)
      expect(fs.statSync(path.join(repoRoot, '.github', file)).size).toBeGreaterThan(0)
    }
  })
})

it('vue-dev 焦点随主题变化，覆盖链接、按钮和 Prism 的键盘滚动区域', () => {
  const css = fs.readFileSync(path.join(repoRoot, 'template-vue-dev/src/styles/main.scss'), 'utf8')
  expect(css).toMatch(/html\s*\{[^{}]*--focus-ring-color:\s*#0f172a;/i)
  expect(css).toMatch(/&\.dark\s*\{[^{}]*--focus-ring-color:\s*#5eead4;/i)
  const focus = css.match(/:where\(a, button, pre\[tabindex\]\):focus-visible\s*\{([^}]+)\}/)?.[1]
  expect(focus).toContain('outline: 3px solid var(--focus-ring-color)')
  expect(focus).toContain('outline-offset: 4px')
})

it('页脚 GitHub 遮罩只应用于链接内的装饰图标', () => {
  const footer = fs.readFileSync(path.join(repoRoot, 'template-vue-dev/src/components/BaseFooter.vue'), 'utf8')
  const link = footer.match(/<a\s([^>]+)>\s*<span\s([^>]+)\/>\s*<\/a>/)
  expect(link?.[1]).not.toContain('i-carbon')
  expect(link?.[2]).toContain('i-carbon:logo-github')
  expect(link?.[2]).toContain('aria-hidden="true"')
})

it('强制颜色模式只让页脚图标按系统文字色绘制遮罩', () => {
  const css = fs.readFileSync(path.join(repoRoot, 'template-vue-dev/src/styles/main.scss'), 'utf8')
  const icons = css.match(/@media \(forced-colors: active\)\s*\{\s*\[icon-btn\] > span\s*\{([^}]+)\}/)?.[1]
  expect(icons).toContain('forced-color-adjust: none')
  expect(icons).toContain('color: CanvasText')
})
