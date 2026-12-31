export interface PkgInfo {
  name: string
  version: string | undefined
}

export interface CustomCommand {
  kind: 'create' | 'exec'
  pkg: string
  args?: readonly string[]
  separator?: boolean
}

function prefix(spec: CustomCommand, info?: PkgInfo): string[] {
  const pm = info?.name || 'npm'
  const classic = pm === 'yarn' && info?.version?.startsWith('1.')
  const create = spec.kind === 'create'
  const pkg = create ? `create-${spec.pkg}` : spec.pkg
  if (pm === 'bun')
    return ['bun', 'x', pkg]
  if (pm === 'deno')
    return ['deno', 'run', '-A', `npm:${pkg}`]
  if (!create)
    return pm === 'pnpm' || (pm === 'yarn' && !classic) ? [pm, 'dlx', pkg] : ['npm', 'exec', pkg]

  // pnpm create 不接收分隔符，Yarn Classic 的 create 不接受 @latest。
  const separator = spec.separator && pm !== 'pnpm' ? ['--'] : []
  return [pm, 'create', ...separator, classic ? spec.pkg.replace(/@latest$/, '') : spec.pkg]
}

export function customCommandArgs(spec: CustomCommand, info?: PkgInfo, target?: string) {
  const argv = [...prefix(spec, info), ...spec.args ?? []]
  if (target !== undefined)
    argv.push(target.startsWith('-') ? `./${target}` : target)
  return argv
}

export function getInstallCommand(pm: string) {
  return pm === 'yarn' ? [pm] : [pm, 'install']
}

export function getRunCommand(pm: string, script: string) {
  return pm === 'yarn' ? [pm, script] : [pm, 'run', script]
}
