# CTV-104 · vue-dev 三条依赖链

范围限于新生成的独立 vue-dev 工程。保持直接依赖、Node 下限、SVG 组件、格式化和提交检查。根项目与六个镜像模板不变。

## 方案

当前三个直接依赖的最新版仍会引入受影响版本。npm 建议的降级会改变使用的工具版本。按上游包限定 [npm overrides](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#overrides) 和 [pnpm overrides](https://pnpm.io/settings/dependency-resolution#overrides)，保留原有安装命令。

- SVGO 3 同时使用 css-select 和 css-what。选用接受新版 domutils 与 css-what 的 css-select 7，并更新 SVGO 自身的 css-what。跨主版本，用包含样式选择器的 SVG 实测。
- micromark-extension-math 3 使用 KaTeX 0.19，验证公式转换。保留模板默认禁用 Markdown 的行为。
- oxfmt 0.35 固定依赖 tinypool 2.1.0，仅更新至修复后的 2.1.2，实测格式化。

## 验收

离线检查两份配置的一致性和版本范围。用同一真实 tarball 新建项目，在模板支持的两个 Node 下限分别执行 npm、pnpm 安装、全量与生产审计、开发链及功能检查。审计必须成功且各级为零。不禁用审计，不修改依赖分组，不随模板分发锁文件。
