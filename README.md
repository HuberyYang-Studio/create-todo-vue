<h1 align="center">
<picture>
  <source media="(max-width: 540px)" srcset="https://raw.githubusercontent.com/HuberyYang-Studio/create-todo-vue/main/.github/media/cover-small.png">
  <img width="100%" src="https://raw.githubusercontent.com/HuberyYang-Studio/create-todo-vue/main/.github/media/cover.png" alt="create-todo-vue · HuberyYang Studio">
</picture>
</h1>

<p align="center">Start with a lightweight Vue app or a project with routing, styling and commit checks already configured.</p>

<p align="center"><strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>　　<strong><a href="#templates">Templates</a></strong> · <a href="#terminal-demo">Demo</a> · <a href="#options">Options</a> · <a href="https://www.npmjs.com/package/@huberyyang/create-todo-vue">npm</a></p>

<p align="center"><a href="https://www.npmjs.com/package/@huberyyang/create-todo-vue"><img alt="npm version" src="https://img.shields.io/npm/v/@huberyyang/create-todo-vue"></a> <a href="./package.json"><img alt="Node range" src="https://img.shields.io/node/v/@huberyyang/create-todo-vue"></a> <a href="https://github.com/HuberyYang-Studio/create-todo-vue/actions/workflows/ci.yml"><img alt="CI · dev" src="https://github.com/HuberyYang-Studio/create-todo-vue/actions/workflows/ci.yml/badge.svg?branch=dev"></a> <a href="./LICENSE"><img alt="License · MIT" src="https://img.shields.io/badge/license-MIT-c89627?style=flat"></a></p>

## Start a Vue project

```sh
pnpm create @huberyyang/todo-vue
```

1. Give the project a new directory, such as `my-app`.
2. Choose **Vue** and **TypeScript** to use the `vue-ts` template.
3. If you installed dependencies at the prompt, follow the printed start command. If you skipped that step, run the following commands in the parent directory.

```sh
cd my-app
pnpm install
pnpm dev
```

> **Check the destination before using `--overwrite`.** It deletes a file at that path or clears a directory except for `.git`. Leave the flag off for a new project.

### Terminal demo

![Creating a Vue project with TypeScript](https://raw.githubusercontent.com/HuberyYang-Studio/create-todo-vue/main/.github/assets/demo.gif)

### Requirements

The CLI supports Node.js `^20.19.0 || >=22.12.0`. The `vue-dev` development tools require `^22.22.2 || >=24.15.0`. We recommend Node.js 24.15 or a newer 24.x release. On an older supported CLI runtime use `--no-immediate` and upgrade before installation. An explicit `-i` stops before writing files. npm and pnpm users can both run the Git hooks without installing another package manager.

The package is called `@huberyyang/create-todo-vue`. Package managers that provide a `create` command add the `create-` prefix for you. Pick one command below.

| Tool | Interactive command |
| --- | --- |
| pnpm | `pnpm create @huberyyang/todo-vue` |
| npm | `npm create @huberyyang/todo-vue` |
| Yarn | `yarn create @huberyyang/todo-vue` |
| Bun | `bun create @huberyyang/todo-vue` |
| Deno | `deno run -A npm:@huberyyang/create-todo-vue` |

The Deno example grants all permissions with `-A`. Use it only if you trust the package and the environment.

## Templates

Choose `vue` to try a component, `vue-ts` for a minimal TypeScript app, or [`vue-dev`](#develop-with-vue-dev) for a project with development tools and commit checks. Vanilla, Lit and the upstream starters are also available.

### Seven built-in templates

| Stack | Template | Use it for |
| --- | --- | --- |
| Vanilla | `vanilla`, `vanilla-ts` | A small project without a UI framework |
| Vue | `vue`, `vue-ts` | A minimal Vue app |
| Vue with tooling | `vue-dev` | File-based routing, auto-imports and commit checks |
| Lit | `lit`, `lit-ts` | Web Components |

`vue-dev` includes UnoCSS, VueUse, automatic routing with Vue Router, Element Plus icons, auto-imports, ESLint, Husky and commitlint. It comes from [Hub-yang/my-vue-dev-template](https://github.com/Hub-yang/my-vue-dev-template).

Built-in templates write your package name to `name` in `package.json` and `<title>` in `index.html`. The generated `README.md` contains just the template name, such as `# vue-ts`.

### External starters

These options appear under Vue. They require network access.

| Template | Runs |
| --- | --- |
| `custom-create-vue` | `create-vue`, the official Vue starter |
| `custom-nuxt` | `nuxi init` |
| `custom-vike-vue` | `create vike --vue` |

Only the directory is forwarded. The upstream tool controls installation even if you specify `--no-immediate`. The upstream tool generates the files. This CLI leaves its package name, page title and Git setup alone.

## Command-line examples

Each example assumes a fresh target directory. The separate `--` tells npm to pass the remaining arguments to the starter.

```sh
# Create a Vue project and install dependencies
npm create @huberyyang/todo-vue -- vue-starter -t vue-ts -i

# Generate files only
npm create @huberyyang/todo-vue -- vue-demo -t vue-ts --no-immediate

# Use a package name that differs from the directory name
npm create @huberyyang/todo-vue -- .demo -t vue-ts --package-name my-demo --no-immediate
```

For CI, supply the directory, template, installation choice and a package name if needed. If a path already exists, inspect it before choosing whether to overwrite it.

### Existing destinations

For a built-in template, the default is to cancel. You can add files to an existing directory if no paths conflict. Directories may share a name. A file collision, a file in place of a directory, or a symbolic link on a template path stops the whole addition. Choose a different directory or explicitly confirm a rebuild. Rebuilding removes **all** existing content except the top-level `.git`.

The CLI asks about installation before writing. It stages files in a private directory under the nearest existing parent, which must be writable. If a write fails, it tries to undo its changes and restore the original files. If recovery is incomplete, check the backup path printed in the terminal before retrying. Forced termination and power loss can interrupt recovery.

External tools (`custom-*`) require a missing or completely empty destination, even with `--overwrite`. They manage their own files after handoff.

### Target paths

Press Enter at the project prompt to use `vue-project`. Explicit empty arguments and whitespace-only names are invalid. Leading and trailing spaces are preserved. Use `--package-name` if the directory name is unsuitable as a package name. A trailing `/` or `/.` requires a directory, so even `--overwrite` will leave an existing file untouched.

Avoid symbolic links. On macOS you can use `/tmp` and `/var`, but you cannot cross back over either link with `..`. On Windows use local relative or drive-absolute paths. Avoid UNC paths, device names, drive-relative paths and names ending in a space or period.

### Options

| Option | Effect |
| --- | --- |
| `<directory>` | Relative or absolute path. Omit it to get a prompt |
| `-t, --template <name>` | Choose a template by name |
| `-i, --immediate` | Install dependencies and print the start command |
| `--no-immediate` | Skip installation and print the next steps. With neither install flag, the CLI prompts you |
| `--package-name <name>` | Use an npm name valid for a new package (up to 214 characters, including any scope). By default the CLI uses the directory name and prompts if it’s invalid |
| `--overwrite` | Rebuild without asking for a built-in template. Keep `.git` or replace a file at the target path |
| `--no-overwrite` | Ask before replacing existing content |
| `-h, --help` | Print help |
| `-v, --version` | Print the version |

Specify one destination. Use `--overwrite` or `--overwrite=true` to authorize replacement. Use `--overwrite=false` to keep the prompt. Unknown, repeated or conflicting options, missing values, invalid package names and numeric boolean values such as `--overwrite=0` cause an error.

## Develop with vue-dev

Check the Node.js requirements above. To start a new project with npm, run the following commands.

```sh
npm create @huberyyang/todo-vue -- my-team-app -t vue-dev --no-immediate
cd my-team-app
npm install
npm run dev
```

The server listens locally by default. Open the printed URL or run `npm run dev -- --open`. Use `npm run dev -- --host` to allow LAN access. To enable the optional proxy, add `DEV_PROXY_TARGET=http://localhost:3000` to `.env.local` in the project root and restart. Requests to `/api/users` then reach `/users` on the backend. Leave the variable empty to disable the proxy.

### Add a page

- Create a Vue component at `src/pages/about.vue` and open `/about`. See `src/pages/article/[id].vue` for dynamic routes. The router starts in `src/main.ts` and the layout lives in `src/App.vue`.
- Use auto-imported Vue and VueUse APIs and exports from `src/composables/`. Add components to `src/components/` and use them by name in templates.
- Use UnoCSS attributes in markup or SCSS in `<style scoped lang="scss">`. Variables and mixins come from `src/styles/variables.scss`. Global styles live in `src/styles/main.scss`.
- Replace `src/pages/index.vue` and remove the icon demo at `src/pages/test.vue`. Remove links to the article demo before deleting it. Remove the footer reference in the layout before deleting `BaseFooter.vue`. Keep `[...all].vue` for a fallback 404 page.
- Keep `typed-router.d.ts`, `auto-imports.d.ts` and `components.d.ts`. Run the dev server to regenerate them when pages or components change. Commit the generated files with your source.

### First commit

Run `npm run lint`, `npm run tscheck` and `npm run build`. When the CLI creates a standalone Git repository, the first install attempts to enable Husky. Review and stage your changes, then use a message such as `git commit -m "feat: add about page"`. The hooks check and fix staged files and validate the message with commitlint. Nested projects keep the parent repository’s hook settings.

In an existing standalone repository or a fresh clone, review the current hooks and run `npm run hooks:install` or `pnpm run hooks:install`. Setup preserves custom hooks and nonempty `.husky/_` directories. It skips nested projects, shared worktrees, submodules and `HUSKY=0`. If setup reports an incomplete Husky installation, inspect and back up `.husky/_`, move it aside, then run `hooks:install` again. Run checks manually while hooks are inactive.

For pnpm, use `pnpm install` and the corresponding `pnpm run <script>` commands, such as `pnpm run dev`.

## After generation

**Git.** Built-in templates run `git init` without staging or committing files. Inside an existing repository, the CLI skips this step to avoid nesting repositories. A missing Git executable or a failed initialization produces a warning.

**Dependencies.** If installation fails with `-i`, your files remain in place. Open the generated directory and retry the install using the command in the error message.

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success, help or version output. A Git warning alone doesn’t change this code |
| `1` | Cancellation, invalid arguments, missing input in a noninteractive shell or a generation error |
| Child process exit code | Immediate installs and external starters pass through their exit code. If the command fails to start, receives a terminating signal or exits without a code, the CLI returns `1` |

Since v1.2.0, Ctrl+C and unanswered prompts in a noninteractive shell both return `1`. When input is missing, the CLI names the step and the flag to supply.

## Contributing

Packaging requires a Git checkout with a complete template index. Generate test projects outside the repository. Extra files or directories inside templates block packaging even if ignored by Git. The check reports paths and leaves the files in place.

Use pnpm 11.25.0 for repository development. The build tools may require a newer Node.js release than the published CLI.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm test:integration
pnpm build
pnpm test:e2e
```

Unit tests run without starting external tools. Offline integration tests use Git, npm, Bash and jq. E2E tests run the built CLI and inspect the npm tarball.

Start with the [CLI entry point](src/index.ts) or the [template definitions](src/constants/index.ts). After a change, check the generated project as well as the unit tests.

---

[**HuberyYang Studio**](https://github.com/HuberyYang-Studio) · [MIT](./LICENSE) © 2026 [Hubery Yang](https://github.com/Hub-yang)
