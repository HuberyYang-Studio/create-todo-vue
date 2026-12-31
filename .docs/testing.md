# 测试

**写测试之前读这份。** 不读的后果：E2E 会在别人的机器上红（包管理器环境泄漏）、
会真的联网装依赖，或者写出一条永远不会变红的恒等式断言。

> 本文件随仓库走（2026-09-21 起 `.docs/` 已纳入版本管理，`package.json` 的 `files` 不含它，不会发进 npm 包）。现役禁令在 [AGENTS.md](../AGENTS.md)，本文件记录三层测试约定与变异验证结果。

---

## 三层测试

| 入口 | 收录范围 | 运行边界 |
|---|---|---|
| `pnpm test` | `vitest.config.ts` 显式排除集成与 E2E | 单元测试可使用临时文件和模拟调用，不启动外部工具 |
| `pnpm test:integration` | `tests/integration/**/*.integration.test.ts` | 真实 Git、npm 脚本、Husky、Bash、jq，在本地离线执行 |
| `pnpm test:e2e` | `tests/e2e/**/*.e2e.test.ts` | 构建 CLI、真实生成和本地 npm 实包检查 |

分别以 `:watch` 后缀监听。单跑集成文件可用 `pnpm vitest run --config vitest.integration.config.ts tests/integration/hooks.integration.test.ts`。集成和 E2E 都不联网安装依赖。缺少必要工具时应失败，不能跳过。提交执行全部单元测试，生产构建、CI 和新版 Release 执行三层。

`tests/integration/gates.integration.test.ts` 调用 Vitest 实际列举文件，与磁盘清单独立比对。测试和打包副本通过 `scripts/lib/temporary-repository.ts` 共用 Git 准备命令，初始化前拒绝上层仓库，写入前检查工作树、元数据和索引。故意重定向的变量仅传给被测进程，构造共享工作树后仅做只读观测。

写 E2E 用例前必须知道的几件事：

- **CTV-31 之后，非交互路径会打印一句人话**。此前它一个字都不打（clack 的 promise 永不 settle），所以那时候的注释写着「不要断言任何提示文案」——那句话现在**已经失效**，`cli-basics` 与 `target-path` 里的相关注释都已改写。提示文案本身由 `non-interactive.e2e.test.ts` 专门钉住，其余文件只管退出码与副作用，两边刻意不重叠。
- **断言提示文案时全部硬编码，不从 `src/` import 常量派生**。期望值一旦和实际值同源，断言就退化成恒等式（CTV-30 已用变异实测证实过一次）。
- **非交互三件套是 `-t <模板> --overwrite --no-immediate`。** `--no-immediate` 不可省：不给它 CLI 会停在「是否立即安装依赖」的确认框上；而 `-i` 会**真的联网跑 npm install**。`parseCliArgs` 把 `--no-immediate` 解析成 `immediate: false`，于是走打印后续步骤的分支，既不提问也不联网。**任何 E2E 用例都不该触发真实安装。**
- **子进程的环境是白名单，不是当前进程的环境**（`helpers/cli.ts`）。最要紧的是 `npm_config_user_agent`——它决定 `pkgFromUserAgent()` 认出哪个包管理器，进而影响收尾提示里的安装命令。跑测试的人用 pnpm 还是 npm，不该改变断言结果。
- **给共享状态写断言时用绝对值，别用「操作前后相等」**——状态已被同文件其它用例弄脏时，后者会一路绿着骗人（第三方库就地改写模块级常量的那类污染，就是这么被瞒过去的）。
- **永远不要在测试里调 `process.chdir()`**，vitest 的 worker 共享进程。cwd 是传给子进程的。
- **`globalSetup` 会先构建 `dist/`**，所以用例不可能对着过期产物断言。这一步放在 globalSetup 而非 `pnpm build && vitest run` 的脚本串里，是因为前者同样覆盖「从 IDE 单跑一个文件」和 `--watch`。`E2E_SKIP_BUILD=1` 可跳过（要求 dist 已存在）。
- **失败的 fixture 会被保留并打印路径**，`E2E_KEEP=1` 则一律保留。
- **`fixture.tree()` 刻意不列 `.git`**（CTV-22）。它是 git 的内部状态而不是项目文件树，列进来会让每条 `toEqual` 多出几十行，且那些内容随 git 版本变化（hooks 样例数量、objects 布局），换台机器就可能红。仓库是否被初始化改由 `git-init.e2e.test.ts` 用 `exists('<项目>/.git')` 专门钉住，两边刻意不重叠。**加这条排除时既有 91 条一条都没变**，因为那之前 fixture 里根本不会出现 `.git`。
- 子进程的 `exitCode` 可为空，同时记录 `signal`、`timedOut` 和 `durationMs`。只有退出码 0、未收到信号且未超时才算成功。
- **`runCli()` 返回两份 stdout**：`stdout` 剥掉了 ANSI（断言文本用它），`stdoutRaw` 没剥（断言转义序列用它，比如光标）。拿 `stdout` 去断言光标永远是空。
- **断言框线时看「最后一行非空输出」，别去数 `└` 的个数**——画到一半的 select 菜单自己会渲染一行光秃秃的 `└`，正常输出就能数出 2 个。有收尾语的路径要**整行相等**：`outro('')` 渲染成 `└  `，只判 `/^└/` 的话「收尾语丢了」照样全绿（变异实测过）。

**曾经的留白已经补上一半**（CTV-34，2026-09-08）。helper 的 `stubPackageManager: true` 会在 PATH 最前面放一个立刻成功返回的假包管理器——`install()` 和 `customCommand` 都靠 `cross-spawn` 按 PATH 解析命令名，所以这两条路径现在能离线跑完。

边界要说清楚：**它测的不是包管理器能不能干活**（那是 npm 的事），而是「我们把命令发出去之后，自己这边的收尾渲染对不对」。真实联网安装、以及上游脚手架真的生成了什么，仍然不在 E2E 覆盖内。

假包管理器随本次 CLI 的临时 HOME 清理，避免依赖 Vitest worker 结束时的进程退出事件。打包目录仅在对应测试组的 `beforeAll` 中创建，筛选其他用例时不创建。

`stubPackageManager` 传对象可以指定退出码（`{ exitCode: 7 }`），用来覆盖**安装失败**那一支（CTV-39）。**挑退出码时避开 1**：那个值和「取消」「参数有误」撞车，透传测试会分不清退出码到底是包管理器给的还是我们自己兜出来的。

**仍然没有被覆盖的**：真实联网安装本身、以及上游脚手架真的生成了什么。


---

## 四条验证标准 · 证据留档

下面是这四条标准在 [AGENTS.md](../AGENTS.md) 被压缩成禁令之前的原文，实测数字与来龙去脉都在这里。
模板那一条的展开见 [templates.md](./templates.md)，发布产物那一条见 [release.md](./release.md)。

- **表征测试必须用变异证明断言有牙齿。** 给存量代码补的测试天然一次就绿，那说明不了任何事。做法是往源码里逐个注入真实缺陷，确认每个都能让某条断言转红，然后**还原源码并 diff 校验**。这个仓库做过两轮：`src/utils.ts` 13 个变异 13 个被捕获；E2E 9 个变异 8 个被捕获，第 9 个经核实是等价变异（不是盲区）。**报告时要说清哪些被捕获、漏掉的那个是不是等价变异**，不要凑数字。
- **断言的期望值不要从被测数据派生。** 2026-09-08（CTV-30）实测：给「第一层选择器只列框架」写的 E2E 断言，期望值写成 `FRAMEWORKS.map(f => f.display)`，看着很「防漂移」，实际是**弱断言**——改掉某个框架的 `display`，输出和期望会一起变，变异（`Vue` → `Vue.js`）全绿存活。派生只在「校验清单」类断言里对（如 `collectKnownFlags()` 从 `ARGV_OPTIONS` 派生，那里两边是不同的东西）；**当期望值和实际值来自同一个源，断言就退化成恒等式**。注册表的内容该由显式清单钉住——`constants.test.ts` 硬编码 `TEMPLATES` 数组就是对的做法。判据很简单：**问一句「改被测源码的哪一处能让这条断言变红」，答不上来就是恒等式。**

- **模板改动必须真装一次、真构建一次，而且 npm 与 pnpm 都要跑。** 2026-09-10 的全量验收
  一次性查出三个缺陷，**没有一个能靠读代码或跑现有 342 条自动化测试发现**：`pnpm install`
  退 1（只在 pnpm 下暴露）、`vue-tsc` 报 TS7016（两个包管理器都暴露，但要真构建）、开箱
  `pnpm lint` 退 1（要在**生成出来的项目里**用**模板自己的** eslint 跑，本仓库的 eslint
  忽略了 `template-*`，而且拿本仓库的 eslint 去 lint 模板会挂死）。单测里的静态断言只是
  这些不变量的**代理**，代理绿不等于事情对。

### 2026-09-21 · CTV-49：17 个变异 0 存活，外加两条「测试环境够不着」的留白

banner 这一批新写了 22 条断言（单测 14 + E2E 8），全部逐条变异验证过，**17 个变异 0 存活**：
`resolveBannerMode` 的两条判据各删一次、字标改宽不改阈值、纯文本模式也画字标、超链接分支
反转、版本行漏作者、版本号不链 npm、收尾不留空行、字标挪到开框之后 / 挪到 `--version` 之前 /
挪到参数校验之前 / 压根不打、版本号写死、作者写死、`getPkgMeta` 的三条回退路径各改一次、
子集字体裁掉 V、品牌名改成子集没覆盖的字母。每次改完还原源码并 `git diff --stat` 校验无残留。

**值得单独记的两条留白**——按第四条标准「判据超出测试环境能力时，不要假装测试覆盖了它」：

- **渐变着色量不出来。** gradient-string 底下是 chalk，chalk 在非 TTY 下 level 为 0，
  `gradient(...).multiline(x)` 原样返回 `x`。写过一条「字标上了渐变色」的断言，**它在
  vitest 里永远红、在 CI 里永远假绿**，删掉并在测试文件里写明理由。拿 `FORCE_COLOR`
  硬撑等于在测 chalk 而不是测自己的代码。
- **OSC 8 超链接在 E2E 里不可达。** `runCli` 的环境是 `TERM=dumb` + 管道，
  `terminalLink.isSupported` 必然为 false，只能覆盖「补明文 URL」那一支。
  另一支用 `FORCE_HYPERLINK=1` 在真实 pty 里手动验过（那是 supports-hyperlinks
  自己的环境开关，不是伪造），**没有自动化守卫**。

两条都在真实 pty 里补验过：120 列 → 渐变字标 `rgb(0,198,255)` → `rgb(163,77,255)`；
60 列 → 退化成加粗纯文本；`FORCE_HYPERLINK=1` → 版本号与作者挂上 OSC 8 且明文 URL 行消失。

**还暴露了一个流程缺陷**：变异脚本改的是 `src/`，而 E2E 跑的是 `dist/`。
跑完 pty 复验时字标下面赫然写着 `v1.10.0 - someone`——源码早还原了，**`dist/` 还留着
上一轮变异的产物**。以后变异验证之后、真跑之前必须重新 `pnpm build`。

- **发布产物必须实测，不能拿本地构建代替。** 见下面「Release · 发版清单」第 5 条。`files` 字段配错、npm 剔除 `.npmrc`/`.gitignore` 这类问题只在真实 tarball 里暴露。

## 第六轮回归

用 `pnpm test:e2e pack.e2e release.e2e safety.e2e` 检查实包副本、Git 来源、双父提交、双 registry 请求及两处文本提问。回环服务仅监听 `127.0.0.1` 的临时端口，模拟父项目凭据，检查实际请求。分隔符用例显式设置 `TERM=xterm-256color`，只测默认的 `dumb` 会漏掉 readline 丢弃路径前缀的问题。用 `pnpm test:integration npm-registry hooks` 验证 npm 配置与 Husky 失败后的重试。门禁断言覆盖步骤本身、跳过条件和失败传播，历史补发条件仍由 Bash 实测。

## 实包与开发链

打包 E2E 用独立仓库执行 prepack 和 prepare，不在开发仓库启动 npm 生命周期。先核对原始模板索引，再复制工作区实际文件，保留未提交修改与误发检查。成功和失败均检查外层配置、索引及钩子。测试内模拟发布只访问本机回环地址，受限环境需允许监听 127.0.0.1，不向外网安装依赖。

`pnpm test:e2e` 在临时目录生成真实 npm 包，解包后调用 `node scripts/check-package.mjs <解包后的 package 目录> [版本]`。脚本只用 Node 内置模块，覆盖七个模板落盘、元数据、关键文件、数字路径、错误参数和 EOF 保护。无需在线安装。

联网验收单独运行 `node scripts/check-vue-dev.mjs npm <解包后的 bin/index.js>` 和对应的 pnpm 命令。使用独立临时项目和 Git 身份，验证严格安装、lint、tscheck、build、首次提交自动修复、非法消息及语法错误拦截，最后检查父仓库的 hooksPath。npm 这组要从 PATH 中移除 pnpm。CI 用同一份 tgz 跑运行时和开发链矩阵，详见[发布清单](./release.md)。

### CTV-78 至 82 · 隔离与工程验证

- `scripts/lib/verification-env.mjs` 为离线 CLI、解包运行和工程验收提供环境白名单。分别使用独立 HOME、临时目录、固定身份和限定工具路径。联网工程可以指定独立缓存根目录 `CTV_VERIFY_CACHE`，不要传入个人配置或令牌。发布查询和下载均单独使用空缓存。
- `scripts/lib/git-sandbox.mjs` 检查临时区、Git 根目录、公共目录、索引及仓库身份。初始状态和安装后不允许意外提交或暂存。真实提交仅发生在本次生成的独立工程内。父仓库测试使用另建的模拟仓库。
- `node scripts/check-template-build.mjs npm <解包入口> '["vue","lit"]' --selected` 验证指定镜像。完整验收使用 `--full` 和 workflow 中的六模板有序列表，npm、pnpm 各跑一次。失败继续检查其他模板并以非零退出。开发链单独运行，依赖安装不会加入离线 E2E。
- CI 范围的集成测试使用 Bash、Git 与 jq 执行实际工作流片段。发布前检查还要验证当前 SHA 同一轮次的完整记录，见[发布说明](./release.md)。

### CTV-83 至 85 · 错误、焦点和发布核验

- 真实 CLI 验证超长名称和父路径类型。其他文件系统错误只在隔离子进程预加载测试替身，带上 syscall、code 和路径。事务测试既要核对恢复提示中的完整路径，也要读取实际备份。仅搜索临时目录可能命中错误中的复制源。
- vue-dev 从本地 tarball 生成并生产构建，在 320、375、1280px 下验证两种主题。用 Tab 和 Shift+Tab 经过首页、Prism 代码块与页脚，用回车验证文章导航、空格验证示例和主题。检查轮廓四边实际像素、连续主题切换和强制配色图标。静态测试只能防止约定的样式和 DOM 结构回退。
- 发布测试独立构造每种错误。草稿样本必须有正确标签。逐项检查名称、失败原因和汇总状态，移除 draft 检查时草稿用例必须失败。只模拟远端输入，不能在单测访问真实发布服务。

### CTV-86 至 90 · 来源和发布证据

- `tests/integration/template-files.integration.test.ts` 在临时 Git 仓库验证父仓库误用、意向添加、工作树反向关联和敏感路径。CI 回归读取真实 YAML 的 shell 和脚本，验证范围计算失败时四项输出全部回退。
- `tests/release.test.ts` 严格核对 npm 参数、记录保存时机、标签失效及四项结果。运行 `pnpm vitest run --config vitest.e2e.config.ts tests/e2e/release.e2e.test.ts`，在独立仓库生成候选记录、模拟版本提交和带注释标签，使用本地 npm 归档核验缺件、同名替换及记录损坏。远端查询用本地输入代替，不访问线上发布服务。
- 真实发布后仍需按[发布清单](./release.md)核对线上包，离线演练不能证明 GitHub 或 npm 已经发布。变异及矩阵见[专项记录](./plans/2026-12-30-r5-p1.md)。

### 打包诊断与演示录制

`scripts/pack.ts` 统一检查命令状态、JSON 输出、文件清单、归档存在性和 tar 解包结果。本地打包在独立临时仓库运行 prepack 和 prepare，以原工作区内容及其模板索引复查解包文件。使用[可信索引副本](./kickoff.md)，先运行 `node scripts/check-template-files.ts --templates`，构建后用 `node scripts/pack.ts <尚不存在的输出目录>` 生成并解包同一份 tarball。核对模板索引路径、源目录、npm 清单和解包目录，比较所有分发文件的内容。临时输出目录放在仓库外。缺 Git 上下文时，建议在包含未提交内容的独立 Git 副本中验证，检测 npm 缓存及目标目录的写权限。线上核对指定版本时只下载实包。

在独立工作环境运行 `bash .github/assets/record-demo.sh`。脚本把 cast 和示例项目放在同一个临时目录，渲染到目标目录的临时文件，成功后替换 GIF。失败与可捕获中断会触发清理。真实分发命令见[发布清单](./release.md)。
