<h1 align="center">
<picture>
  <source media="(max-width: 540px)" srcset="./.github/media/cover-small.png">
  <img width="100%" src="./.github/media/cover.png" alt="create-todo-vue · HuberyYang Studio">
</picture>
</h1>

<p align="center">创建 Vue、Lit 或原生 JavaScript 项目，可选 TypeScript。</p>

<p align="center"><a href="./README.md">English</a> · <strong>简体中文</strong>　　<strong><a href="#选择模板">模板</a></strong> · <a href="#终端演示">演示</a> · <a href="#参数速查">参数</a> · <a href="https://www.npmjs.com/package/@huberyyang/create-todo-vue">npm</a></p>

<p align="center"><a href="https://www.npmjs.com/package/@huberyyang/create-todo-vue"><img alt="npm version" src="https://img.shields.io/npm/v/@huberyyang/create-todo-vue"></a> <a href="./package.json"><img alt="Node range" src="https://img.shields.io/node/v/@huberyyang/create-todo-vue"></a> <a href="https://github.com/HuberyYang-Studio/create-todo-vue/actions/workflows/ci.yml"><img alt="CI · dev" src="https://github.com/HuberyYang-Studio/create-todo-vue/actions/workflows/ci.yml/badge.svg?branch=dev"></a> <a href="./LICENSE"><img alt="License · MIT" src="https://img.shields.io/badge/license-MIT-c89627?style=flat"></a></p>

## 创建第一个 Vue 项目

```sh
pnpm create @huberyyang/todo-vue
```

1. 取一个未使用的目录名，例如 `my-app`。
2. 依次选择 **Vue** 和 **TypeScript**，对应模板为 `vue-ts`。
3. 如果已选择安装依赖，按终端提示启动项目。如果跳过了安装，在刚才的父目录运行下面的命令。

```sh
cd my-app
pnpm install
pnpm dev
```

> **使用 `--overwrite` 前请核对路径。** 它会删除同名文件，或清空目录中除 `.git` 以外的内容。新项目无需这个参数。

### 终端演示

下面演示从命名到生成 `vue-ts` 项目的交互过程。

![交互式创建 Vue 和 TypeScript 项目的终端录屏](https://raw.githubusercontent.com/HuberyYang-Studio/create-todo-vue/main/.github/assets/demo.gif)

### 运行环境

CLI 的 Node.js 版本范围为 `^20.19.0 || >=22.12.0`。不同模板及上游工具可能有各自的环境要求。

npm 包名是 `@huberyyang/create-todo-vue`。使用包管理器的 `create` 命令时，省略包名中的 `create-` 前缀。以下命令选择一条即可。

| 包管理器 | 交互式命令 |
| --- | --- |
| pnpm | `pnpm create @huberyyang/todo-vue` |
| npm | `npm create @huberyyang/todo-vue` |
| Yarn | `yarn create @huberyyang/todo-vue` |
| Bun | `bun create @huberyyang/todo-vue` |
| Deno | `deno run -A npm:@huberyyang/create-todo-vue` |

Deno 示例中的 `-A` 会授予完整权限，请只在信任该包和运行环境时使用。

## 选择模板

### 七个内置模板

| 需求 | 模板名 | 适合的场景 |
| --- | --- | --- |
| 原生 Web | `vanilla`、`vanilla-ts` | 不引入组件框架的小项目 |
| Vue | `vue`、`vue-ts` | 从精简的 Vue 应用开始 |
| Vue 工程 | `vue-dev` | 需要自动路由、自动导入和提交检查 |
| Lit | `lit`、`lit-ts` | 编写 Web Components |

`vue-dev` 集成 UnoCSS、VueUse、基于 Vue Router 的自动路由、Element Plus 图标、自动导入、ESLint、Husky 和 commitlint。上游模板是 [Hub-yang/my-vue-dev-template](https://github.com/Hub-yang/my-vue-dev-template)。

内置模板会将包名写入 `package.json` 的 `name` 和 `index.html` 的 `<title>`。每份模板的 `README.md` 只保留模板名，例如 `# vue-ts`，方便你直接改写。

### 三个上游脚手架

以下选项也能在交互菜单的 Vue 分类中找到，调用时需要联网。

| 模板名 | 实际调用 |
| --- | --- |
| `custom-create-vue` | `create-vue`，Vue 官方脚手架 |
| `custom-nuxt` | `nuxi init` |
| `custom-vike-vue` | `create vike --vue` |

项目由上游工具生成。create-todo-vue 不会再替它改写包名和页面标题，也不会额外执行 `git init`。请按对应工具的提示完成后续操作。

## 用命令直接创建

以下示例均假设目标目录尚不存在，每个示例使用不同的目录名。`npm create` 后的独立 `--` 把选项传给脚手架。

```sh
# 创建 Vue + TypeScript 项目，并安装依赖
npm create @huberyyang/todo-vue -- vue-starter -t vue-ts -i

# 只生成文件，稍后安装依赖
npm create @huberyyang/todo-vue -- vue-demo -t vue-ts --no-immediate

# 目录名不能直接用作包名时，单独提供合法包名
npm create @huberyyang/todo-vue -- .demo -t vue-ts --package-name my-demo --no-immediate
```

在自动化环境中，预先指定项目目录、模板、需要的包名和安装方式。目标已存在且需要询问时，先检查目录内容，避免把强制覆盖设成默认行为。

### 参数速查

| 参数 | 行为 |
| --- | --- |
| `<项目目录>` | 接受相对路径或绝对路径。省略时询问目录名 |
| `-t, --template` | 按上表中的名称选择模板 |
| `-i, --immediate` | 创建后立即安装依赖，成功后打印启动命令 |
| `--no-immediate` | 只生成项目，打印后续步骤。两种安装选项都没指定时会询问 |
| `--package-name` | 指定合法包名。省略时从目录名推导，无效时询问 |
| `--overwrite` | 跳过确认并清空已有目录或删除同名文件，保留目录中的 `.git` |
| `-h, --help` | 查看帮助 |
| `-v, --version` | 查看版本 |

遇到未知参数或无效包名，命令会报错退出。修改参数后再试。

## 生成后发生了什么

**Git 初始化。** 内置模板生成完成后会尝试执行 `git init`，不暂存、不提交。目标已经位于 Git 仓库中时会跳过初始化并给出提示，避免嵌套仓库。Git 不可用或初始化失败只产生警告。

**依赖安装。** 如果选择了 `-i`，安装失败时已生成的文件会保留。按终端提示进入项目目录，解决依赖问题后重新安装即可，无需覆盖项目重建。

### 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | 创建成功，或正常显示帮助、版本。单独的 Git 初始化警告不改变成功状态 |
| `1` | 用户取消、参数错误、无法在非交互环境中取得必要输入，或创建失败 |
| 包管理器的退出码 | 请求立即安装但失败时，透传安装进程的退出码，可能也是 `1` |

从 v1.2.0 起，按 Ctrl+C 取消或在非交互环境中遇到未回答的提示都会返回 `1`。缺少输入时，终端会说明停在哪一步以及应补充的参数。脚本可结合退出码和提示判断是否需要补装依赖。

## 参与开发

维护本仓库时使用 pnpm 11.25.0。工具链的环境要求可能高于已发布 CLI 的运行要求。

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm test:e2e
```

[命令入口](src/index.ts)负责交互和生成流程，[模板配置](src/constants/index.ts)列出可选模板。修改 CLI 后，除了单元测试，还要验证实际生成的项目。

---

[**HuberyYang Studio**](https://github.com/HuberyYang-Studio) · [MIT](./LICENSE) © 2026 [Hubery Yang](https://github.com/Hub-yang)
