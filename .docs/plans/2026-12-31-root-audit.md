# CTV-105 · 根项目依赖专项验收

2026-12-31，macOS arm64，Node 26.15.1、pnpm 11.25.0、npm 11.21.3。以本地提交 `d3acebf` 为基线。临时目录 `/private/tmp/ctv-105.SU3D6GJo` 用于独立 Git 副本、锁文件对照、运行时、缓存、变异、候选包和日志。

## 问题与取舍

- 基线 `pnpm audit --json` 退出 1，涉及 21 个包、59 条公告，其中严重 2 条、高危 31 条、中危 22 条、低危 4 条。`pnpm audit --prod --json` 没有检查到任何生产依赖。CLI 使用 tsdown 打包，必须另外核对打进产物的开发依赖。
- CLI 内的 [cross-spawn](https://github.com/advisories/GHSA-w3gc-668g-rf8f) 从 7.0.6 更新到 7.1.2，[semver](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) 从 7.8.5 更新到 7.8.6。它们涉及原有 4 条公告。仅更新这两项仍余 56 条，工具链还有另一份旧版 semver。
- 另将 ESLint、Vitest 的声明下限分别调到 10.17.0 和 5.1.2，按依赖链更新锁文件。通过上游依赖引入新版 minimatch，保留现有 Node 下限、包版本、模板、发布流程与 pnpm 安装策略。
- 仅保留一项定向覆盖。`micromark-extension-math@3.1.0` 仍要求 `katex@^0.16.0`，移除覆盖重新解析会装入 0.16.47，复现 [KaTeX 公告](https://github.com/advisories/GHSA-238p-pmpm-9mq7)。使用 `^0.19.4` 后锁定 0.19.5。沿 ESLint 的 Markdown 依赖链调用 micromark，行内与块级公式均生成预期的上标和展示结构。

## 本地复核

| 检查 | 实测 |
|:--|:--|
| 冻结安装与审计 | 全新副本与原工作区均通过 `pnpm install --frozen-lockfile --strict-peer-dependencies`。全量审计退出 0，五个等级均为 0。另逐条用基线公告的受影响范围比对新锁文件，59 条全部排除。 |
| 回退保护 | `pnpm vitest run tests/constants.test.ts -t 根项目依赖` 在旧配置上 3 项失败。独立复核发现只查声明会漏掉安装版本回退，实测旧包覆盖时原断言仍通过，补查 CLI 解析版本后失败。单独注入声明变异 5 个、实际旧包 2 个和公式覆盖变异 3 个，10 个均被对应断言拦截，无等价变异。恢复后逐字节比对并复测通过。 |
| 项目门禁 | `pnpm build:prod` 通过 403 项单元、105 项集成和 260 项 E2E。原工作区另跑 `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm test:integration` 及模板清单检查。在独立副本运行 Git 钩子，预提交检查通过且暂存内容未变，合规消息放行、无类型消息拦截。 |
| 实包 | `node scripts/pack.ts <新目录>` 得到 121 个文件，与基线相比仅 `dist/index.js`、`package.json` 不同。tsdown 重建结果与实包 JS 字节一致，模块清单中两个 CLI 依赖均为修复版。候选 tgz 的 SHA-256 为 `8c6a99185bdf2d57989626e9eff094bd9269e9c7347bef79310fe4b7796a5f70`。 |
| 运行时 | 在 Node 20.19.0、22.12.0、22.22.2、24.15.0、26.15.1 分别运行 `node scripts/check-package.mjs <解包目录> 1.12.0`，模板生成 35/35。伪终端逐版验窄屏、常规宽度、特殊分隔符、退格和取消，25/25。 |
| 工程验收 | 同一实包经 `check-template-build.mjs` 在 Node 24.15.0 上用 npm、pnpm 验证 6 个镜像模板，12/12。`check-vue-dev.mjs` 在 Node 22.22.2 和 24.15.0 分别用 npm、pnpm 验证开发链，4/4。另从该实包生成 vue-dev，npm 和 pnpm 全量及生产范围的 4 次审计均为 0。 |

重新解析锁文件时 pnpm 提示 28 个传递依赖已弃用，这些包和版本在基线中均已存在。审计结果限于本次锁文件与公告数据。托管 Linux、Windows 矩阵、线上品牌素材与正式发布核验仍按[排期表](../roadmap.md)跟踪。
