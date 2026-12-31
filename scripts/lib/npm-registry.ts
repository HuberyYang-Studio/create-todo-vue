import path from 'node:path'
import spawn from 'cross-spawn'
import { verificationEnv } from './verification-env.mjs'

const scopeKey = '@huberyyang:registry'

// 只有 npm 明确返回未设置时才查默认源。配置错误可能包含凭据，不能原样输出。
export function resolveRegistry(run: (...args: string[]) => string) {
  let value: string
  try {
    const scoped = run('npm', 'config', 'get', scopeKey, '--no-update-notifier')
    value = scoped === 'undefined' ? run('npm', 'config', 'get', 'registry', '--no-update-notifier') : scoped
  }
  catch {
    throw new Error('无法读取 npm registry，请检查 npm 配置')
  }
  if (!/^https?:\/\/[^/]/i.test(value) || /[\\\s?#]/.test(value) || !URL.canParse(value))
    throw new Error('npm registry 必须是有效的 HTTP(S) 地址，不含查询参数或片段')
  const url = new URL(value)
  if (url.username || url.password)
    throw new Error('npm registry 地址不能包含凭据')
  if (!url.pathname.endsWith('/'))
    url.pathname += '/'
  return url.href
}

export function registryArgs(registry: string) {
  return [`--registry=${registry}`, `--${scopeKey}=${registry}`]
}

// 临时目录可能嵌套在别的 npm 项目中。显式指定 prefix，避免向上加载其 .npmrc。
export function runRegistryCommand(home: string, args: string[]) {
  return spawn.sync('npm', [...args, '--prefix', home], {
    encoding: 'utf8',
    cwd: home,
    env: {
      ...verificationEnv(home, 'npm'),
      // 断网时 npm 会尝试读取旧缓存，发布核验不能借用工程安装缓存。
      npm_config_cache: path.join(home, 'npm-cache'),
      npm_config_update_notifier: 'false',
      npm_config_globalconfig: path.join(home, 'global.npmrc'),
      npm_config_userconfig: path.join(home, 'user.npmrc'),
    },
  })
}

// npm 的正文和 JSON 可能回显服务端自定义消息、签名 URL 等敏感信息，只报告错误码。
export function registryFailure(action: string, result: { stderr: string, status: number | null, signal?: string | null }) {
  const code = /^npm (?:error|ERR!) code (\w+)$/im.exec(result.stderr)?.[1]
  const hint = code === 'E401' || code === 'E403' ? '，请检查访问权限，本核验不传递用户凭据' : ''
  return new Error(`${action} 失败（${code ?? result.signal ?? result.status}）${hint}`)
}
