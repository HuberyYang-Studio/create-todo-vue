<h1 align="center">
<picture>
  <source media="(max-width: 540px)" srcset="./.github/media/cover-small.png">
  <img width="100%" src="./.github/media/cover.png" alt="create-todo-vue · HuberyYang Studio">
</picture>
</h1>

<p align="center">Create a Vue, Lit or vanilla JavaScript project, with or without TypeScript.</p>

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

The CLI supports Node.js `^20.19.0 || >=22.12.0`. Check the requirements of the template you choose as well.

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

The upstream tool generates the files. This CLI leaves its package name, page title and Git setup alone.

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

### Options

| Option | Effect |
| --- | --- |
| `<directory>` | Relative or absolute path. Omit it to get a prompt |
| `-t, --template` | Choose a template by name |
| `-i, --immediate` | Install dependencies and print the start command |
| `--no-immediate` | Skip installation and print the next steps. With neither install flag, the CLI prompts you |
| `--package-name` | Supply a valid name. By default the CLI uses the directory name and prompts if it’s invalid |
| `--overwrite` | Clear the destination without asking. Keeps `.git` but deletes a file at the target path |
| `-h, --help` | Print help |
| `-v, --version` | Print the version |

The CLI exits with an error if you use an unknown flag or supply an invalid package name.

## After generation

**Git.** Built-in templates run `git init` without staging or committing files. Inside an existing repository, the CLI skips this step to avoid nesting repositories. A missing Git executable or a failed initialization produces a warning.

**Dependencies.** If installation fails with `-i`, your files remain in place. Open the generated directory and retry the install using the command in the error message.

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success, help or version output. A Git warning alone doesn’t change this code |
| `1` | Cancellation, invalid arguments, missing input in a noninteractive shell or a generation error |
| Package manager’s code | A requested install failed. This code may also be `1` |

Since v1.2.0, Ctrl+C and unanswered prompts in a noninteractive shell both return `1`. When input is missing, the CLI names the step and the flag to supply.

## Contributing

Use pnpm 11.25.0 for repository development. The build tools may require a newer Node.js release than the published CLI.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm test:e2e
```

Start with the [CLI entry point](src/index.ts) or the [template definitions](src/constants/index.ts). After a change, check the generated project as well as the unit tests.

---

[**HuberyYang Studio**](https://github.com/HuberyYang-Studio) · [MIT](./LICENSE) © 2026 [Hubery Yang](https://github.com/Hub-yang)
