import type { CustomCommand } from '../commands'
import colors from 'picocolors'
import devTemplate from '../../template-vue-dev/package.json'
import { renderTemplateGroups } from '../help'
import { renderOptions } from '../options'

type ColorFunc = (st: string | number) => string

export interface FrameworkVariant {
  name: string
  display: string
  link?: `https://${string}`
  color: ColorFunc
  customCommand?: CustomCommand
  hint?: string
}
interface Framework {
  name: string
  display: string
  color: ColorFunc
  variants?: FrameworkVariant[]
}

const { green, yellow, blue, cyan, redBright, greenBright } = colors

export const DEV_NODE_RANGE = devTemplate.engines.node
export const DEFAULT_TARGET_DIR = 'vue-project'

/** 本 CLI 在 npm 上的包名，头部字标的版本号链到它的包页 */
export const PKG_NAME = '@huberyyang/create-todo-vue'
export const REPO_URL = 'https://github.com/HuberyYang-Studio/create-todo-vue'

export const FRAMEWORKS: Framework[] = [
  {
    name: 'vanilla',
    display: 'Vanilla',
    color: yellow,
    variants: [
      {
        name: 'vanilla-ts',
        display: 'TypeScript',
        color: blue,
      },
      {
        name: 'vanilla',
        display: 'JavaScript',
        color: yellow,
      },
    ],
  },
  {
    name: 'vue',
    display: 'Vue',
    color: green,
    variants: [
      {
        name: 'vue-ts',
        hint: '轻量 Vue 项目，使用 TypeScript',
        display: 'TypeScript',
        color: blue,
      },
      {
        name: 'vue',
        hint: '轻量 Vue 项目，使用 JavaScript',
        display: 'JavaScript',
        color: yellow,
      },
      // CTV-41：Hubery 自己维护的 vue3 开发模板（上游 Hub-yang/my-vue-dev-template）。
      // 比 vue-ts 重一档：预装 unocss / vueuse / vue-router 自动路由 / element-plus 图标 /
      // 自动导入 / eslint + husky + commitlint 一整套工具链。
      // 上游更新后本目录不会自动跟上，需要手动同步。
      //
      // CTV-58：唯一带 link 的内置模板，标签里亮出上游仓库供人自取。
      // 刻意不跟 custom-* 那样加 `↗`——那个箭头在这份列表里专表「转交给上游脚手架」，
      // 本项是内置模板，加了会误导。
      {
        name: 'vue-dev',
        hint: `路由、自动导入与提交检查，Node.js ${DEV_NODE_RANGE}`,
        display: 'Vue Dev Template',
        link: 'https://github.com/Hub-yang/my-vue-dev-template',
        color: cyan,
      },
      {
        name: 'custom-create-vue',
        display: 'Official Vue Starter ↗',
        color: green,
        customCommand: { kind: 'create', pkg: 'vue@latest' },
      },
      {
        name: 'custom-nuxt',
        display: 'Nuxt ↗',
        link: 'https://nuxt.com',
        color: greenBright,
        customCommand: { kind: 'exec', pkg: 'nuxi', args: ['init'] },
      },
      {
        name: 'custom-vike-vue',
        display: 'Vike ↗',
        link: 'https://vike.dev',
        color: greenBright,
        customCommand: { kind: 'create', pkg: 'vike@latest', separator: true, args: ['--vue'] },
      },
    ],
  },
  {
    name: 'lit',
    display: 'Lit',
    color: redBright,
    variants: [
      {
        name: 'lit-ts',
        display: 'TypeScript',
        color: blue,
      },
      {
        name: 'lit',
        display: 'JavaScript',
        color: yellow,
      },
    ],
  },
]

/**
 * 帮助信息。
 *
 * 「可用模板」那一块**由 `FRAMEWORKS` 派生**（CTV-16），不再手写——加删模板时
 * 它自动跟上，CTV-05 那类漂移在结构上不可能再发生。
 */
export const HELP_MESSAGE = `\
用法: create-todo-vue [目录] [参数]

快速创建轻量 Vue 项目或预配置开发工具的 Vue 工程，也支持 Vanilla 和 Lit。

示例:
  create-todo-vue
  create-todo-vue my-app -t vue-ts
  create-todo-vue my-app -t vue-ts --no-immediate
  create-todo-vue my-app -t vue-dev -i

新项目无需 --overwrite。重建会删除除顶层 .git 以外的所有原文件。
外部脚手架只接受不存在的路径或完全空的目录，包名和安装由上游管理。
vue-dev 包含路由、自动导入和提交检查，需要 Node.js ${DEV_NODE_RANGE}。

参数:
${renderOptions()}

可用模板:
${renderTemplateGroups(FRAMEWORKS)}`

export const TEMPLATES = FRAMEWORKS.flatMap((f) => {
  if (f.variants?.length)
    return f.variants.map(v => v.name)
  else
    return f.name
})

export const RENAME_FILES: Record<string, string | undefined> = {
  _gitignore: '.gitignore',
}
