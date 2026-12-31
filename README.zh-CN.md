<h1 align="center">
<picture>
  <source media="(max-width: 540px)" srcset="https://raw.githubusercontent.com/HuberyYang-Studio/create-todo-vue/main/.github/media/cover-small.png">
  <img width="100%" src="https://raw.githubusercontent.com/HuberyYang-Studio/create-todo-vue/main/.github/media/cover.png" alt="create-todo-vue · HuberyYang Studio">
</picture>
</h1>

<p align="center">从精简的 Vue 应用到配置好路由、样式和提交检查的工程项目，一条命令即可开始。</p>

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

CLI 的 Node.js 版本范围为 `^20.19.0 || >=22.12.0`。`vue-dev` 开发工具链要求 `^22.22.2 || >=24.15.0`，推荐 Node.js 24.15 及以上的 24.x 版本。低于模板要求时可用 `--no-immediate` 仅生成文件，升级后再安装。显式指定 `-i` 会在写入前停止。使用 npm 或 pnpm 均可运行提交钩子，无需另装其他包管理器。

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

只想试写 Vue 组件，选 `vue`。需要 TypeScript，选 `vue-ts`。希望创建后直接按团队规范开发和提交，选 [`vue-dev`](#使用-vue-dev-开发)。也可以选择原生 Web、Lit，或转交上游脚手架。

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

只传递目录。即使使用 `--no-immediate`，上游工具仍可能自行安装依赖。create-todo-vue 不会再替它改写包名和页面标题，也不会额外执行 `git init`。请按对应工具的提示完成后续操作。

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

### 已有目录怎么处理

内置模板默认取消。选择追加时，可以在同名目录里新增文件。只要有一个文件重名、文件和目录类型不一致，或模板路径上存在符号链接，整批追加就会停止。可以换目录，或明确选择清空重建。**重建会删除目标目录顶层 `.git` 以外的所有内容**，包括与模板无关的文件。

CLI 先问是否安装，再在最近的已有父目录中暂存模板，因此父目录需要可写。写入失败时会尝试撤销本次新增并恢复原件。若恢复未完成，请先检查终端打印的备份路径再重试。强制终止进程或断电可能中断恢复。

`custom-*` 只接受不存在的路径或完全空的目录。即使使用 `--overwrite` 也不会清理后转交。转交后由上游工具负责写入。

### 目标路径

交互时直接回车使用 `vue-project`。显式空字符串和纯空白无效。路径中的首尾空格会保留，需要时用 `--package-name` 单独指定包名。路径以 `/` 或 `/.` 结尾时要求目标为目录，即使传入 `--overwrite` 也不会替换同名文件。

不要沿符号链接创建项目。macOS 可正常使用 `/tmp` 和 `/var`，但不能通过 `..` 退到这些链接的上一层。Windows 请使用普通本地相对路径或盘符绝对路径，避免 UNC、设备名、盘符相对路径及末尾带空格或句点的名称。

### 参数速查

| 参数 | 行为 |
| --- | --- |
| `<项目目录>` | 接受相对路径或绝对路径。省略时询问目录名 |
| `-t, --template <name>` | 按上表中的名称选择模板 |
| `-i, --immediate` | 创建后立即安装依赖，成功后打印启动命令 |
| `--no-immediate` | 只生成项目，打印后续步骤。两种安装选项都没指定时会询问 |
| `--package-name <name>` | 按 npm 新包规则指定名称，含作用域最多 214 个字符。省略时从目录名推导，无效时询问 |
| `--overwrite` | 内置模板跳过覆盖确认，清空已有目录或替换同名文件，保留目录中的 `.git` |
| `--no-overwrite` | 遇到已有内容时仍需选择如何处理 |
| `-h, --help` | 查看帮助 |
| `-v, --version` | 查看版本 |

只接受一个目标路径。`--overwrite` 和 `--overwrite=true` 表示授权替换，`--overwrite=false` 保留询问。未知、重复、互相冲突的参数，缺少参数值、无效包名或 `--overwrite=0` 这样的数字布尔值都会报错退出。

## 使用 vue-dev 开发

按[运行环境](#运行环境)准备 Node.js。在新目录创建项目并启动开发服务器，以下以 npm 为例。

```sh
npm create @huberyyang/todo-vue -- my-team-app -t vue-dev --no-immediate
cd my-team-app
npm install
npm run dev
```

开发服务器默认仅监听本机，手动打开终端打印的地址。需要自动打开时用 `npm run dev -- --open`，需要局域网访问时用 `npm run dev -- --host`。可在项目根目录的 `.env.local` 写入 `DEV_PROXY_TARGET=http://localhost:3000`，重启后 `/api/users` 会转发到后端的 `/users`。留空时不开启代理。

### 添加页面

- 在 `src/pages/about.vue` 创建一个 Vue 组件，访问 `/about`。需要动态路径时参考 `src/pages/article/[id].vue`。入口 `src/main.ts` 安装路由，`src/App.vue` 提供页面布局。
- Vue、VueUse 和 `src/composables/` 中的导出可以直接使用。在 `src/components/` 中创建组件后，可在模板中按名称使用。
- 在模板中使用 UnoCSS 属性，或在 `<style scoped lang="scss">` 中使用 `src/styles/variables.scss` 提供的变量和 mixin。全局样式在 `src/styles/main.scss`。
- 可以替换首页 `src/pages/index.vue`，删除图标示例 `src/pages/test.vue` 和文章示例。删除文章前先移除首页跳转。删除 `BaseFooter.vue` 前移除布局中的引用。保留 `[...all].vue` 可继续展示 404。
- 保留自动生成的 `typed-router.d.ts`、`auto-imports.d.ts` 和 `components.d.ts`。页面和组件变化时运行开发服务器更新声明，随源码提交，避免手写修改。

### 第一次提交

运行 `npm run lint`、`npm run tscheck` 和 `npm run build`。脚手架新建独立 Git 仓库后，首次安装依赖时会尝试启用 Husky。检查改动后暂存要提交的文件，使用类似 `git commit -m "feat: add about page"` 的提交说明。提交前会检查并修复暂存文件，commitlint 会校验提交说明。已有父仓库的项目沿用父仓库的提交规则。

已有独立仓库和新克隆的工程可以在检查现有 Hooks 后运行 `npm run hooks:install` 或 `pnpm run hooks:install`。安装会保留自定义钩子和非空的 `.husky/_`，遇到父仓库、关联工作树、子模块或 `HUSKY=0` 时跳过接入。若提示 Husky 运行目录不完整，请先检查、备份并移走 `.husky/_`，再重新运行 `hooks:install`。未启用时请手动运行检查。

使用 pnpm 时可用 `pnpm install` 和对应的 `pnpm run <脚本名>`，例如 `pnpm run dev`。

## 生成后发生了什么

**Git 初始化。** 内置模板生成完成后会尝试执行 `git init`，不暂存、不提交。目标已经位于 Git 仓库中时会跳过初始化并给出提示，避免嵌套仓库。Git 不可用或初始化失败只产生警告。

**依赖安装。** 如果选择了 `-i`，安装失败时已生成的文件会保留。按终端提示进入项目目录，解决依赖问题后重新安装即可，无需覆盖项目重建。

### 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | 创建成功，或正常显示帮助、版本。单独的 Git 初始化警告不改变成功状态 |
| `1` | 用户取消、参数错误、无法在非交互环境中取得必要输入，或创建失败 |
| 子进程的退出码 | 立即安装依赖或转交上游脚手架时，原样返回子进程的退出码。命令无法启动、被信号终止或未返回退出码时，CLI 返回 `1` |

从 v1.2.0 起，按 Ctrl+C 取消或在非交互环境中遇到未回答的提示都会返回 `1`。缺少输入时，终端会说明停在哪一步以及应补充的参数。脚本可结合退出码和提示判断是否需要补装依赖。

## 参与开发

打包需要完整的 Git 模板索引。请在仓库外生成测试项目。模板内的额外文件或目录即使被 Git 忽略也会阻止打包。请核对提示的路径，检查程序不会删除文件。

维护本仓库时使用 pnpm 11.25.0。工具链的环境要求可能高于已发布 CLI 的运行要求。

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm test:integration
pnpm build
pnpm test:e2e
```

单元测试不启动外部工具。离线集成测试需要 Git、npm、Bash 和 jq。E2E 会实际运行构建后的 CLI，并检查 npm 实包。

[命令入口](src/index.ts)负责交互和生成流程，[模板配置](src/constants/index.ts)列出可选模板。修改 CLI 后，除了单元测试，还要验证实际生成的项目。

---

[**HuberyYang Studio**](https://github.com/HuberyYang-Studio) · [MIT](./LICENSE) © 2026 [Hubery Yang](https://github.com/Hub-yang)
