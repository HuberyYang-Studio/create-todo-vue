import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { MIRRORED_TEMPLATES as mirrors } from './lib/mirrored-templates.mjs'

const full = { runtime: true, dev: true, templates: mirrors, full: true }

function scope(base) {
  if (!/^[a-f0-9]{40}$/.test(base))
    return full
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: 'pipe' })
  git('merge-base', '--is-ancestor', base, 'HEAD')
  const files = git('diff', '--no-renames', '--name-only', '-z', base, 'HEAD', '--')
  const changed = new Set()
  for (const file of files.split('\0')) {
    if (!file || /^(?:\.docs\/|\.github\/(?:media|assets)\/|README(?:\.zh-CN)?\.md$|AGENTS\.md$|LICENSE$)/.test(file))
      continue
    const name = /^template-([^/]+)\//.exec(file)?.[1]
    if (!mirrors.includes(name) && name !== 'vue-dev')
      return full
    changed.add(name)
  }
  return {
    runtime: changed.size > 0,
    dev: changed.has('vue-dev'),
    templates: mirrors.filter(name => changed.has(name)),
    full: changed.size === mirrors.length + 1,
  }
}

try {
  console.log(JSON.stringify(scope(process.argv[2])))
}
catch {
  console.error('无法确定 Git 比较范围，执行完整矩阵')
  console.log(JSON.stringify(full))
}
