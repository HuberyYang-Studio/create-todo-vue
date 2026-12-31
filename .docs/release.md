# 发版

**每次发版必读，发版前后都要照着走。** 六步清单缺一不可，漏掉任何一步的后果都写在条目里。

> 本文件随仓库走（2026-09-21 起 `.docs/` 已纳入版本管理，`package.json` 的 `files` 不含它，不会发进 npm 包）。

---

## 发版流程

`pnpm release` = `pnpm release:check`（含 `build:prod`）→ `bumpp --no-verify` → `npm publish`。

`--no-verify` 是 CTV-54 加的，**不要拿掉**：`bumpp` 的版本号提交会触发 husky 的 `pre-commit`，
把 `build:prod` 十几秒前刚跑完的 typecheck + lint:fix + test 原样再跑一遍（本机实测 2.03 + 4.88 + 1.15
≈ **8.1s**），而那个 diff 只有一个版本号字段，不可能由绿转红。`lint-staged` 的 glob 是 `'*'`，
`package.json` 必然匹配，所以躲不掉。日常提交保留全量 typecheck、lint:fix 和单元测试。离线集成和 E2E 在 `build:prod`、CI 和新版 Release 执行。

`bumpp` 默认开启 `--commit --tag --push`，所以它会自动把发版提交和 `v*` tag 推到**当前分支**，那个 tag 又会触发 `release.yml`。只允许从干净且同步的 main 发版。

### 两个核验入口

`release:check` 在构建前单独检查模板，构建中的 E2E 通过真实 npm 包核对清单、解包文件和字节。CI 的兼容性任务上传同一次校验通过的 tgz。`scripts/pack.ts` 和候选构建都在独立临时仓库运行 npm 的打包钩子，避免改写开发仓库的 Hooks。直接运行 npm pack 和从仓库执行的 npm publish 还会触发 prepack 复查源目录，不能加 `--ignore-scripts` 绕过。遇到异常请核对具体路径及 Git 索引，检查脚本不清理文件。正式包按标签和本地候选记录检查。只有 v1.12.0 及以前的历史包保留原有版本、品牌与运行检查。

- `pnpm release:check` 需要 Git、能读取仓库及 Actions 的 GitHub CLI、npm 和 pnpm。检查当前分支及工作区、本地 HEAD 与远端 main 和 dev 一致、该 SHA 最近匹配的 CI 有完整成功记录（同一次尝试的 gate、pack、四个 runtime、两个 templates、四个 dev 和 full-verification）、当前版本的本地和远端标签一致且在 main 历史上、npm latest 与本地版本一致。随后执行 `pnpm build:prod`，重新打包并从该包运行七模板检查，再次检查分支、HEAD 和工作区。自动修复引入的差异会中止发版。若只有增量结果、部分重试或缺少证据，请在同步后的 dev 或 main 对当前 SHA 手动运行完整 CI。脚本不会自动切分支或同步。
- `pnpm release:verify` 分项核对当前版本的 Git 标签、已公开的 GitHub Release、npm latest 和线上指定版本实包。任一项失败都会返回非零，仍会继续核对其他项。保留本地标签及完整 main 历史，按输出确认缺的是发布步骤、读取权限还是产物内容。历史包可能不符合现行品牌和行为要求。不要因局部失败重复 bump。

发布后核验把远端 Git 标签和 GitHub Release 分开报告。Release 的 tag_name 必须等于当前版本标签，draft 必须严格等于 false。标签不匹配、草稿、缺少状态和 API 调用失败分别保留原因。npm latest 不一致时同时展示期望与实际版本。四项全部完成后汇总，全部成功返回 0，否则返回 1。离线回归见[验收记录](./plans/2026-12-30-r4-p2.md)。

### 保存与核对发布候选记录

- 发布前后都用 `npm view @huberyyang/create-todo-vue@latest version` 明确查询稳定标签，避免本机 `tag=next` 或 `tag=beta` 改变判断。通过 npm 读取 @huberyyang 专属 registry，未设置时才读取默认源。版本查询和精确版本下载共用该次解析的地址，保留子路径，不自动切源。只接受不带凭据、查询和片段的 HTTP(S) 地址，建议使用 HTTPS。每次请求使用独立空缓存并固定 npm prefix，防止读取工程安装缓存和上层项目的 `.npmrc`。请求环境不传递用户认证、私有证书或代理配置。配置异常时跳过下载，已确定来源但查询失败时仍单独检查实包。预检先核实模板索引，再以禁用可选锁的方式检查工作区。发布前后都要从项目根目录运行，取消 `GIT_DIR`、`GIT_INDEX_FILE` 等仓库来源覆盖。缺失或异常的本仓库索引会阻止 Git 核验。正式包只按精确版本下载，禁用下载包的生命周期脚本。
- `release:check` 全部通过后，在 `.cache/create-todo-vue/release/<发布前提交 SHA>.json` 原子写入本地记录。它包含来源、包名、版本及候选包每个文件的 SHA-256。普通构建不写记录。**请在清理缓存或迁移电脑前备份记录**，在可信工作副本的同一路径恢复。不得以线上包反推候选摘要。记录依赖可信的本机和 Git 历史，无法替代独立签名。
- `release:verify` 以本地 package.json 版本为目标。新版必须能确认对应的远端标签及 main 历史，标签只有一个父提交且只改 package.json 版本。按该父提交查候选记录，按标签的 Git 对象检查模板、入口、说明、许可证及新版 package.json 的原始字节。候选记录中的 package.json 对应父提交，dist/index.js 必须与已验收的构建摘要一致。文件清单、路径、类型和内容均通过后才运行 CLI。
- 缺失记录、来源不符或文件差异会使核验返回 1。请先找回原记录、核对对应提交与上传产物。不要重新 bump 或用当前工作树替代。Git 标签无法确认时仍核验 GitHub Release 和 npm latest，新版实包不执行。历史版本会明确提示未比对候选记录，既有品牌或运行检查失败仍需报告。

### 分工：`npm login` 与 `pnpm release` 由 Hubery 亲自执行

**Codex 不跑这两条命令，也不要试图绕开**——不要自己拆成 `bumpp` + `npm publish`，不要另找 registry 认证方式。两条都必须有人在场：

- `npm publish` 受 2FA 保护，由 Hubery 在本机输入验证器的一次性码（实测报 `npm error code EOTP`）。
- `bumpp` 默认交互式，会停在版本选择上，在非交互的工具调用里直接挂住。

**Codex 干的是它两侧的活**：发版前跑完门禁、同步 README、把 dev 合回 main，然后**停下来**，把「这批该发哪个版本号」（由改动性质定 semver，不由计划定）告诉 Hubery；发版后按清单收尾并验证真正发出去的产物。

⚠️ **`bumpp` 推 tag 与 `npm publish` 之间有一个不一致窗口**：tag 和 GitHub Release 已经生成，npm 上却还是旧版本。v1.3.0 实测踩到过（卡在 OTP），补一条 `npm publish --otp=<码>` 就收口。看到这个状态不要删 tag、不要重新 bump——补发就是正解。

### 发版清单

每次发版都要走完这几步，缺一不可：

1. **发版前：把 dev 合回 main**，在 main 上发。否则 tag 指向的不是默认分支，别人 clone 下来和 Release 的「Source code」都是旧代码。
2. **发版前核对双语说明**。对照 `README.md`、`README.zh-CN.md`、CLI 帮助和 npm 元数据，确认选项、模板分类、环境要求、Studio 仓库及图片地址均正确。模板上游仍指向个人仓库。
3. **发版：由 Hubery 执行**（必要时先 `npm login`，然后 `pnpm release`）。**Codex 到这里停手**，理由见上面那节。
4. **发版后：`bumpp` 的发版提交只在 main 上**，记得把 `dev` 快进到 `main`，否则下一轮开工时 dev 上的版本号是错的。
5. **发版后：在 [timeline.md](./timeline.md) 记一行**，写清版本号、npm 是否上线、tag 与 GitHub Release 是否生成，并更新 [roadmap.md](./roadmap.md) 的「📍 当前状态 · 已发布」。
6. **发版后核对真正的发布产物**。运行 `pnpm release:verify` 并逐项核对标签、Release、npm latest 及指定版本实包。另在独立临时目录将下方的 `VERSION` 换成已发布版本号，执行两个真实入口，核对生成的包名、模板内容和终端地址，完成后清理临时目录。

```sh
npm create @huberyyang/todo-vue@VERSION -- npm-app -t vue-ts --no-immediate
pnpm create @huberyyang/todo-vue@VERSION pnpm-app -t vue-ts --no-immediate
```

若上传已受理但公开源还查不到精确版本，或标签工作流仍在运行，先等待并复跑 `pnpm release:verify`。不要重新发版。核对 pnpm 入口时保留精确版本号。pnpm 11 的[默认新版本等待期](https://pnpm.io/settings/dependency-resolution#minimumreleaseage)为 24 小时，期间省略版本号或写 `@latest` 都可能运行旧版，见 [v2.0.0 实测](./plans/2026-12-31-v2-release.md)。

本地构建及实包测试检查当前工作区，CI 对应具体 SHA，线上验收对应发布版本。录制脚本使用本地构建演示交互，不能替代上述真实入口。

> `changelogithub.config.ts` 额外配置了 `refactor`、`docs` 和 `build`，对应 Refactors、Documentation 和 Build，v1.12.0 已包含 Documentation。发版后按实际提交核对分类及正文。

`npm publish` 刻意**留在本地**：CI 里没有 npm 凭据，所以产物没有 provenance 证明。迁到 npm Trusted Publishing **已由 Hubery 决定不做**（CTV-23，2026-09-09 放弃，理由见 [backlog.md](./backlog.md)），不是疏漏。

CI 和 Release 两个入口，基础门禁命令完全相同（`typecheck` / `lint` / `test` / `test:integration` / `build` / `test:e2e`）。两处独立执行。仅手动补发 v1.12.0 及以前的 v1 正式标签，且该标签没有集成配置时，沿用原基础门禁。版本推送和新版本缺少集成测试均须失败。

⚠️ **门禁在两个 workflow 里各写一遍是刻意的，但同一棵树不该被跑两遍。** 2026-09-21 实测过代价：
`cc4f8b0`（v1.10.0）在 Actions 上跑了**三轮**完整门禁——CI on `main`、Release on tag、事后快进 `dev`
再一轮，命令一字不差；日常提交也稳定跑两轮（`4fa4519` / `b719f22` / `b11996e` 三组 run 的 SHA 逐一相同）。
CTV-55 后降到日常一轮、发版一轮，**并已在 v1.11.0 那次发版上验证**：`99405a6`（`chore: release v1.11.0`）在 `ci.yml` 上 **skipped**，`main` 上没有产生任何 run，整棵树只剩 `release.yml` 的那一轮（run 35573225532 success）。**`concurrency` 救不了这个**：`refs/heads/main`、`refs/heads/dev`
和 tag 的 `github.ref` 互不相同，分不进同一个组。

- **`ci.yml`**：push 到 `dev`、所有 PR 和手动运行触发。完整检出历史，PR 与 base 比较，dev 从上次成功的 push 累计比较，避免连续推送取消前序任务时漏检。查不到基线或手动运行时执行全矩阵。
  - **只盯 `dev`、不盯 `main`**（CTV-55）：本仓库历史**零 merge commit**（`git log --merges` 为空），
    `dev` 与 `main` 之间一律快进，所以到达 `main` 的每一棵树都已经在**同一个 SHA** 下被这里检查过，
    两个都盯等于每个提交白跑两轮。唯一不经 `dev` 直接落在 `main` 的是 `bumpp` 的版本号提交，
    由 `release.yml` 的 tag 门禁接住。**代价**：绕过 `dev` 直推 `main` 的 hotfix 没有 CI，
    `main` 没有分支保护，需要先补手动 CI 并同步 dev，再通过发版检查。
  - **`concurrency` 按 ref 分组 + `cancel-in-progress`**：同一分支连推两次时第一轮不再跑到底。
  - **job 上的 `if` 跳过发版提交**（CTV-55）：`pnpm release` 把它连同 tag 一起推到 `main`，
    `release.yml` 已经在那里跑过门禁，事后快进 `dev` 会让同一个 SHA 再跑一遍。判据是 `bumpp`
    固定的提交信息 `chore: release vX.Y.Z`；模板哪天变了只会退化成多跑一轮，**不可能放过没检查的树**。
    `pull_request` 事件没有 `head_commit`，所以表达式先短路掉它。整个表达式**必须用双引号包起来**——
    `'chore: release v'` 里的 `: ` 会让 YAML 把那行当成嵌套映射，`pnpm lint` 会直接报 parsing error。
- **`release.yml`**：`v*` tag 推送触发，另有 `workflow_dispatch`（带 `tag` 输入）用于给漏掉 Release 的旧 tag 补发。几处载重设计，改动前先理解：
  - 工作流级的 `env.TAG` 是被发布 tag 的唯一真值来源，`run` 步骤里读 `$TAG` 而不是把表达式插值进 shell。
  - `checkout` 带 `ref: <tag>`，这样 dispatch 补发时门禁跑的是**当时真正发布的那棵树**，而不是默认分支当前的 head。
  - `fetch-depth: 0` 是必需的：`changelogithub` 靠完整历史找上一个 tag，浅克隆会得到空 changelog。
  - `pnpm/action-setup` 必须排在 `actions/setup-node` 前面，否则 `cache: pnpm` 找不到 pnpm。
  - tag↔version 校验先断言 `$TAG` 以 `v` 开头再比对版本号：一个不带前缀的 dispatch 输入会通过版本比对，却让后续所有 tag 查找指向不存在的 ref。
  - 门禁用 `lint` 而非 `lint:fix`——CI 里自动修复会把问题藏起来。`build` 保留成独立一步（`test:e2e` 的 globalSetup 也会构建），这样构建失败会自报家门，而不是伪装成一个费解的 E2E 启动错误。
  - `changelogithub` 锁在 `@15`：不锁的 `dlx` 会让上游的破坏性变更在最糟糕的时刻炸掉一次发版。

- **变更范围** 在显式 Bash 下启用 pipefail，即使脚本先输出合法 JSON 再失败也会回退完整矩阵。由 `scripts/ci-scope.mjs` 以 NUL 分隔解析 Git 文件名。单个模板变更仅选中对应工程，CLI、公共脚本、未识别的工程变更、异常基线、手动触发和发布均按全量验证。删除与跨模板移动按两端处理。
- **工程构建** 在 Linux Node 24.15.0 分为 npm、pnpm 两组，各自从同一份候选包依次生成六个镜像项目，实装依赖并验证构建入口资源。完整汇总仅在所有必要任务实际成功后成立。不要随意改动 Job 名称，`scripts/release.ts` 会按名称及 SHA 核对。版本变更和重新打包后由 tag 门禁复验。
- **`compatibility.yml`** 由两个入口复用，只读检出指定 SHA 或标签。CLI、构建、脚本或模板等改动跑 Linux Node 20.19.0、22.12.0、24.x 和 Windows 24.x 实包检查。开发模板、开发链脚本、依赖或工作流变动另跑 Linux Node 22.22.2 和 24.15.0 各自的 npm、pnpm 开发链。发布时完整执行，手动补发缺少检查脚本的 v1.12.0 及以前的 v1 标签保留原门禁。矩阵只验收，不创建 Release，也不发布 npm。
