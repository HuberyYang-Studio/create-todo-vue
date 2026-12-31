# CTV-104 · vue-dev 依赖专项验收

按[设计](../specs/2026-12-30-vue-dev-audit.md)执行。本次临时区 `/private/tmp/ctv-104.UBRRS59p` 用于独立 Git 副本、原始快照、运行时、缓存、解包工程、变异与日志。

## 执行清单

- [x] 用 scripts/pack.ts 解包生成旧项目，核对三条依赖链和官方源审计结果。
- [x] 用 tests/constants.test.ts 复现配置缺失，修改 template-vue-dev 的 package.json 与 pnpm-workspace.yaml，逐项回退验证。
- [x] 跑 pnpm build:prod 与 pnpm lint，实包验证两个包管理器和功能，核对审计及实际解析。
- [x] 只读评审通过。原工作区复跑模板清单、类型检查、lint、单元和集成测试，核对模板索引与原仓库 Git 文件摘要。

## 复现与修复

2026-12-30 在 macOS arm64 上用 `node scripts/pack.ts <新目录>` 分别打包，调用解包的 `bin/index.js sample -t vue-dev --no-immediate`。旧模板用 npm 11.21.3 和 pnpm 11.25.0 分别生成锁文件，向官方注册表审计。修改后的模板从空目录正常安装，审计命令及结果如下。

| 命令 | 旧版 | 新版 |
|---|---|---|
| `npm audit --json` | 12 个包，3 严重、2 高、3 中、4 低 | 0 |
| `npm audit --omit=dev --json` | 5 个包，2 高、3 中 | 0 |
| `pnpm audit --json` | 12 条公告，2 严重、2 高、7 中、1 低 | 0 |
| `pnpm audit --prod --json` | 9 条公告，2 高、7 中 | 0 |

npm 统计包括[受传递依赖影响的上游包](https://docs.npmjs.com/cli/v11/commands/npm-audit/#calculating-meta-vulnerabilities-and-remediations)。pnpm 本次报告逐条列出公告，数量不能相加。实际锁文件和 `npm ls`、`pnpm list --depth Infinity` 均核对了以下路径。

| 引入路径 | 旧版 | 新版 | 对应公告的修复下限 |
|---|---|---|---|
| vite-svg-loader → svgo → css-what，含 css-select 分支 | 6.2.2 | 8.1.0 | [8.1.0](https://github.com/advisories/GHSA-2xp8-p559-r942) |
| vite-svg-loader → svgo → css-select → domutils | 3.2.2 | 4.1.2 | [4.1.0](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) |
| @antfu/eslint-config → @eslint/markdown → micromark-extension-math → katex | 0.16.47 | npm 0.19.5，pnpm 11 为 0.19.4 | [0.18.2](https://github.com/advisories/GHSA-238p-pmpm-9mq7) |
| eslint-plugin-format → oxfmt → tinypool | 2.1.0 | 2.1.2 | [2.1.2](https://github.com/advisories/GHSA-85c8-ppgw-ccpr) |

css-select 从 5.2.2 升至 7.0.0。其声明的 `domutils ^4.0.2` 仍容许 4.0.2，本次所有新安装和旧锁样本均为 4.1.2。复验时须核对实际版本。仅写 npm overrides 时，pnpm 11 全量仍有 12 条。两份配置都要维护。上游放宽范围后，逐条撤销并从无锁项目重跑双端审计，确认实际解析与功能后再移除对应保护。

## 复测

- `pnpm vitest run tests/constants.test.ts -t 'vue-dev 的 npm'` 初次 4 项失败，修复后通过。4 个选择器各测 npm 缺失、pnpm 缺失、同步降至旧版和单边漂移，16/16 检出，逐次 cmp 验证改动及恢复。另在两种包管理器逐条撤销覆盖、重新解析并审计，8/8 复现对应告警。未出现等价变异。
- 独立副本 `pnpm build:prod`、`pnpm lint`、`git diff --check` 通过。395 项单元、105 项集成、260 项 E2E。Git 配置、索引和钩子摘要未变。
- 实包 SHA-256 为 `237af107d1648f29f2f5cabde27e1764d0a02d55f5ee11c1465edc5be62c6c2c`。121 个文件中仅 vue-dev 的两份配置有变化。用 scripts/check-package.mjs 在 Node 20.19.0、22.12.0、22.22.2、24.15.0、26.15.1 验证 35/35 次模板生成。scripts/check-template-build.mjs 在 Node 24.15.0 验证六个镜像，npm、pnpm 共 12/12 组安装及构建通过。
- Node 22.22.2、24.15.0、26.15.1 各自配套 npm 10.9.7、11.12.1、11.21.3，再分别用 pnpm 11.25.0。6 组无锁安装与前两个 Node 版本的 4 组旧锁重装，20 次审计均退出 0。Node 24.15.0 两端还实测 `-i`，移走依赖目录后分别用 `npm ci`、`pnpm install --frozen-lockfile` 重装，锁文件字节不变，前后审计均为 0，lint、tscheck、build 通过。
- 两个 Node 下限分别运行 `node scripts/check-vue-dev.mjs <npm 或 pnpm> <解包入口>`。4/4 组严格安装、lint、tscheck、build、三份类型声明对比、Husky 自动修复、消息与语法拦截、父仓库隔离通过。测试提交仅在临时夹具内完成。
- 在 6 组无锁工程中用 Vite 构建含 `g>path.fg` 的 SVG。Vue 服务端渲染确认默认导入与 component 一致、匹配样式保留、未使用样式移除，另验 skipsvgo、raw、url。用 micromark 实测行内和块级公式，ESLint 修复 CSS 与 HTML，另用 oxfmt 运行 write 和 check。默认应用最终 JS 分块中每组共 119 个去重模块，未检出审计报告中的 12 个包。此处按产物模块清单统计，Vite 构建过程转换了 1627 个模块。
- 额外用 Node 24.15.0 和 pnpm 12.31.0 原生客户端复核，两类审计、上述功能、构建和提交钩子通过。临时安装工具时禁用脚本导致包装入口 `ENOEXEC`，使用同包提供的 arm64 原生程序复测。pnpm 12 另提示 vue-router 的 skills 待批准，未放行。少量注册表慢请求均已完成。

## 适用范围

本地验收针对新建的独立工程和本次旧锁样本。已有项目不会自动更新。在外层工作区统一管理依赖时，需在生效的根配置核对实际依赖树。上游版本或公告变化后需重新审计。未改根项目依赖、版本或工作流。未在原仓库提交，未推送或发布。
