# create-todo-vue · Codex 接续入口

## 开工

1. 读根目录 [AGENTS.md](../../AGENTS.md) 和目标路径上的子目录规则，确认本轮授权。
2. 查 [排期表](../roadmap.md) 和 [最近记录](../timeline.md)。候选池里的条目须由 Hubery 选定。
3. 按 [核实清单](../kickoff.md) 检查分支、npm 版本、标签、本地版本、工作区和门禁。先识别已有改动，`pnpm build:prod` 包含自动修复，必要时用当前工作区的副本验证。

## 维护入口

- 核对 CLI 行为时看 [架构](../architecture.md) 和 [用户说明](../../README.md)，从 `bin/index.js` 追到 `src/index.ts`。
- 涉及模板、工具链或测试时，查 [模板约定](../templates.md)、[工具链](../toolchain.md) 和 [测试约定](../testing.md)。
- 追溯决定时按编号查 [归档](../archive.md)，按日期查 [时间轴](../timeline.md)。历史记录不授予新的合并、推送、发布或浏览器权限。
- 提交时使用 `commit` 技能。发版前读 [发布清单](../release.md)，`npm login` 与 `pnpm release` 由 Hubery 亲自执行。
