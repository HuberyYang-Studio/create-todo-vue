import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

// 只查找本次需要的工具，避免传递整个用户 PATH 或外层工程的 node_modules/.bin。
function toolDir(name, source) {
  return source.PATH?.split(path.delimiter).find(dir =>
    path.isAbsolute(dir) && !dir.split(path.sep).includes('node_modules')
    && fs.statSync(path.join(dir, name), { throwIfNoEntry: false })?.isFile())
}

export function verificationEnv(home, pm, source = process.env) {
  const windows = process.platform === 'win32'
  const dirs = [
    path.dirname(process.execPath),
    pm && toolDir(windows ? `${pm}.cmd` : pm, source),
    toolDir(windows ? 'git.exe' : 'git', source),
    ...(windows ? [source.SystemRoot && path.join(source.SystemRoot, 'System32')] : ['/usr/bin', '/bin', '/usr/sbin', '/sbin']),
  ]
  const env = {
    PATH: [...new Set(dirs.filter(Boolean))].join(path.delimiter),
    SystemRoot: source.SystemRoot,
    ComSpec: source.ComSpec,
    PATHEXT: source.PATHEXT,
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: home,
    TMP: home,
    TEMP: home,
    TMPDIR: home,
    LANG: 'en_US.UTF-8',
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    TERM: 'dumb',
    GIT_CONFIG_GLOBAL: os.devNull,
    GIT_CONFIG_NOSYSTEM: '1',
  }
  if (pm) {
    const cache = source.CTV_VERIFY_CACHE
    Object.assign(env, {
      GIT_AUTHOR_NAME: 'Fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
      HUSKY: '1',
      npm_config_engine_strict: 'true',
      pnpm_config_engine_strict: 'true',
      npm_config_user_agent: `${pm}/test`,
    })
    if (cache && path.isAbsolute(cache)) {
      env.npm_config_cache = path.join(cache, 'npm')
      env.pnpm_config_store_dir = path.join(cache, 'store')
    }
  }
  return env
}
