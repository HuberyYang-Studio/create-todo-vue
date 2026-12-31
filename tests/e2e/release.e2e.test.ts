import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { checkSource } from '../../scripts/check-template-files.ts'
import { verifyPublishedFiles } from '../../scripts/lib/release-manifest.ts'

import { createTestRepository } from '../helpers/git-repository'

let repo: ReturnType<typeof createTestRepository>
let base: string
let root: string
let env: NodeJS.ProcessEnv
let git: typeof repo.git
let opts: { cwd: string, env: NodeJS.ProcessEnv, encoding: 'utf8' }
let pkg: string
let unpacked: string
let packed: string
const version = '2.0.0'
let sha: string
let archive: string
let record: string
let tag: string
let files: string[]
let sourceVersion: string

function localPack() {
  const out = fs.mkdtempSync(path.join(base, 'tgz-'))
  const result = execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', out], opts)
  return path.join(out, JSON.parse(result)[0].filename)
}

// 远端元数据用本地标签代替，npm 仅从指定的本地归档取包。其余解包和校验走真实入口。
function verify(file = archive) {
  const source = `
    import spawn from 'cross-spawn'
    import { execFileSync } from 'node:child_process'
    import { reportRelease, verifyRelease } from './scripts/release.ts'
    const sync = spawn.sync
    spawn.sync = (cmd, args, opts) => {
      if (cmd === 'npm') {
        if (args[0] !== 'pack' || args[1] !== '@huberyyang/create-todo-vue@2.0.0' || !args.includes('--ignore-scripts'))
          throw new Error('意外的 npm 参数')
        args[1] = process.argv[1]
      }
      return sync(cmd, args, opts)
    }
    function run(cmd, ...args) {
      if (cmd === 'gh') return JSON.stringify({tag_name:'v2.0.0',draft:false})
      if (cmd === 'npm') return args[0] === 'config' ? 'https://example.invalid/' : '2.0.0'
      if (cmd === 'node') return execFileSync(process.execPath, args, { encoding: 'utf8' })
      if (cmd !== 'git') throw new Error(cmd)
      if (args[0] === 'ls-remote') args[1] = '.'
      return execFileSync(cmd, args, {encoding:'utf8'}).trim()
    }
    process.exitCode = reportRelease(verifyRelease(run, '2.0.0'))
  `
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', source, file], opts)
  expect(result.stdout, result.stderr).toContain('Git tag 通过')
  return result
}

beforeAll(() => {
  repo = createTestRepository()
  ;({ base, cwd: root, env, git } = repo)
  opts = { cwd: root, env, encoding: 'utf8' }
  pkg = path.join(root, 'package.json')
  unpacked = path.join(base, 'published')
  packed = path.join(unpacked, 'package')
  files = [...checkSource(process.cwd())]
  for (const file of files) {
    const target = path.join(root, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(file, target)
  }
  fs.cpSync('scripts', path.join(root, 'scripts'), { recursive: true })
  fs.symlinkSync(path.resolve('node_modules'), path.join(root, 'node_modules'), 'junction')
  const data = JSON.parse(fs.readFileSync(pkg, 'utf8'))
  sourceVersion = '1.99.0'
  fs.writeFileSync(pkg, `${JSON.stringify({ ...data, version: sourceVersion }, null, 2)}\n`)
  git('add', '-f', '--', ...files.filter(file => file !== 'dist/index.js'))
  git('commit', '-qm', 'source')
  sha = git('rev-parse', 'HEAD')
  record = path.join(root, '.cache/create-todo-vue/release', `${sha}.json`)
  git('config', 'core.hooksPath', 'custom-hooks')
  repo.check()
  execFileSync(process.execPath, ['--input-type=module', '-e', 'import { prepareCandidate } from \'./scripts/release.ts\'; prepareCandidate(process.argv[1], process.argv[2])()', sha, sourceVersion], opts)
  expect(git('config', '--local', 'core.hooksPath')).toBe('custom-hooks')
  expect(fs.existsSync(path.join(root, '.husky/_'))).toBe(false)
  fs.writeFileSync(pkg, `${JSON.stringify({ ...data, version }, null, 2)}\n`)
  git('add', 'package.json')
  git('commit', '-qm', 'version')
  git('tag', '-a', '-m', 'release', `v${version}`)
  tag = git('rev-parse', 'HEAD')
  archive = localPack()
  fs.mkdirSync(unpacked)
  execFileSync('tar', ['-xzf', archive, '-C', unpacked], opts)
})
afterAll(() => repo?.cleanup())

it('缺少候选证据时禁止执行新版 CLI', () => {
  fs.renameSync(record, `${record}.saved`)
  try {
    const result = verify()
    expect(result.stdout).toContain('候选记录')
    expect(result.stdout).not.toContain('7/7')
    expect(result.status).toBe(1)
  }
  finally {
    fs.renameSync(`${record}.saved`, record)
  }
})

it.each([
  'template-vue/src/components/HelloWorld.vue',
  'template-vue-ts/src/components/HelloWorld.vue',
  'template-vue-dev/scripts/prepare-husky.mjs',
])('真实归档缺少 %s 时指出路径并停止', (file) => {
  const target = path.join(root, file)
  const saved = path.join(base, 'saved')
  fs.renameSync(target, saved)
  try {
    const result = verify(localPack())
    expect(result.stdout).toContain(file)
    expect(result.stdout).not.toContain('7/7')
    expect(result.status).toBe(1)
  }
  finally {
    fs.renameSync(saved, target)
  }
})

it('发布前实际打包留证，工作树继续开发不影响正式包验证', () => {
  const saved = JSON.parse(fs.readFileSync(record, 'utf8'))
  expect(saved).toMatchObject({ schemaVersion: 1, sourceVersion, sourceCommit: sha, packageName: '@huberyyang/create-todo-vue' })
  expect(saved.files['dist/index.js']).toMatch(/^[0-9a-f]{64}$/)
  const current = path.join(root, 'template-vue/next.txt')
  fs.writeFileSync(current, 'next')
  git('add', 'template-vue/next.txt')
  git('commit', '-qm', 'next')
  try {
    expect(git('rev-parse', 'HEAD')).not.toBe(tag)
    const result = verify()
    expect(result.stdout).toContain('标签与候选包完整性通过')
    expect(result.stdout).toContain('7/7')
    expect(result.status).toBe(0)
  }
  finally {
    git('rm', '-q', 'template-vue/next.txt')
    git('commit', '-qm', 'restore')
  }
})

it.each(['bin/index.js', 'dist/index.js', 'template-vue/src/App.vue', 'package.json'])('同名文件内容被替换 %s', (file) => {
  const dest = path.join(root, file)
  const original = fs.readFileSync(dest)
  try {
    fs.appendFileSync(dest, ' ')
    const result = verify(localPack())
    expect(result.stdout).toContain(`内容不同：${file}`)
    expect(result.stdout).not.toContain('7/7')
    expect(result.status).toBe(1)
  }
  finally {
    fs.writeFileSync(dest, original)
  }
})

it.each(['sourceCommit', 'sourceVersion', 'schemaVersion', 'packageName', 'files'])('候选记录字段损坏 %s', (key) => {
  const original = fs.readFileSync(record, 'utf8')
  const saved = JSON.parse(original)
  if (key === 'files')
    saved.files['package.json'] = '0'.repeat(64)
  else
    saved[key] = 'unknown'
  try {
    fs.writeFileSync(record, JSON.stringify(saved))
    expect(() => verifyPublishedFiles(root, tag, version, packed, files)).toThrow(/候选记录/)
  }
  finally {
    fs.writeFileSync(record, original)
  }
})

it('拒绝缓存目录链接和候选记录硬链接', () => {
  const cache = path.join(root, '.cache')
  const moved = path.join(base, 'moved')
  fs.renameSync(cache, moved)
  fs.symlinkSync(moved, cache, 'junction')
  try {
    expect(() => verifyPublishedFiles(root, tag, version, packed, files)).toThrow(/候选记录目录/)
  }
  finally {
    fs.unlinkSync(cache)
    fs.renameSync(moved, cache)
  }
  fs.linkSync(record, moved)
  try {
    expect(() => verifyPublishedFiles(root, tag, version, packed, files)).toThrow(/候选记录缺失或异常/)
  }
  finally {
    fs.unlinkSync(moved)
  }
})

it.each(['id_dsa', 'id_ed25519_sk', 'id_ecdsa_sk'])('真实 prepack 阻止已登记凭据 %s', (name) => {
  const file = `template-vue-dev/${name}`
  fs.writeFileSync(path.join(root, file), 'PRIVATE_FIXTURE')
  git('add', '-f', '--', file)
  const out = fs.mkdtempSync(path.join(base, 'rejected-'))
  try {
    const result = spawnSync('npm', ['pack', '--json', '--pack-destination', out], opts)
    expect(result.status).not.toBe(0)
    expect(result.stdout + result.stderr).toContain(file)
    expect(result.stdout + result.stderr).not.toContain('PRIVATE_FIXTURE')
    expect(fs.readdirSync(out)).toEqual([])
  }
  finally {
    git('rm', '-q', '-f', '--', file)
  }
})

it('拒绝标签移动、多出文件、夹带其他修改的发布提交', () => {
  expect(() => verifyPublishedFiles(root, sha, version, packed, files)).toThrow(/标签已改变/)
  expect(() => verifyPublishedFiles(root, tag, version, packed, [...files, 'extra'])).toThrow(/多出文件/)
  const extra = 'extra.txt'
  fs.writeFileSync(path.join(root, extra), 'fixture')
  git('add', extra)
  git('commit', '-qm', 'other')
  git('tag', 'v2.0.1')
  const other = git('rev-parse', 'HEAD')
  expect(() => verifyPublishedFiles(root, other, '2.0.1', packed, files)).toThrow(/只能更新/)
})

it('文件树完全相同且第一父已留证，双父版本提交仍不能发布', () => {
  const original = git('rev-parse', 'v2.0.0')
  const peer = git('commit-tree', git('rev-parse', `${sha}^{tree}`), '-m', 'peer')
  const merge = git('commit-tree', git('rev-parse', `${tag}^{tree}`), '-p', sha, '-p', peer, '-m', 'merge')
  git('tag', '-f', 'v2.0.0', merge)
  try {
    expect(() => verifyPublishedFiles(root, merge, version, packed, files)).toThrow(/唯一父提交/)
  }
  finally {
    git('tag', '-f', 'v2.0.0', original)
  }
})

it('同一版本差异夹带 package.json 权限变化也必须拦截', () => {
  const original = git('rev-parse', 'v2.0.0')
  const mode = git('ls-tree', tag, 'package.json').slice(0, 6)
  git('read-tree', tag)
  git('update-index', mode === '100755' ? '--chmod=-x' : '--chmod=+x', 'package.json')
  const changed = git('commit-tree', git('write-tree'), '-p', sha, '-m', 'mode')
  git('tag', '-f', 'v2.0.0', changed)
  try {
    expect(() => verifyPublishedFiles(root, changed, version, packed, files)).toThrow(/权限/)
  }
  finally {
    git('tag', '-f', 'v2.0.0', original)
    git('read-tree', 'HEAD')
  }
})

it('真实索引暂存变更不能被外部干净索引掩盖', () => {
  const index = path.join(base, 'outside-index')
  fs.copyFileSync(path.join(root, '.git/index'), index)
  const original = fs.readFileSync(pkg)
  fs.appendFileSync(pkg, ' ')
  git('add', 'package.json')
  fs.writeFileSync(pkg, original)
  const outside = { ...opts, env: { ...env, GIT_INDEX_FILE: index } }
  try {
    expect(git('diff', '--cached', '--name-only')).toBe('package.json')
    expect(execFileSync('git', ['diff', '--cached', '--name-only'], outside)).toBe('')
    const result = spawnSync(process.execPath, ['scripts/release.ts', 'check'], outside)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('GIT_INDEX_FILE')
    expect(git('diff', '--cached', '--name-only')).toBe('package.json')
  }
  finally {
    git('read-tree', 'HEAD')
  }
})

it('版本提交不能修改包名或其他发布配置', () => {
  const original = fs.readFileSync(pkg, 'utf8')
  const previousTag = git('rev-parse', 'v2.0.0')
  git('read-tree', tag)
  try {
    fs.writeFileSync(pkg, JSON.stringify({ ...JSON.parse(original), name: 'other' }))
    git('add', 'package.json')
    const changed = git('commit-tree', git('write-tree'), '-p', sha, '-m', 'metadata')
    git('tag', '-f', 'v2.0.0', changed)
    expect(() => verifyPublishedFiles(root, changed, version, packed, files)).toThrow(/版本以外的配置/)
  }
  finally {
    fs.writeFileSync(pkg, original)
    git('tag', '-f', 'v2.0.0', previousTag)
    git('read-tree', 'HEAD')
  }
})

async function registry(status: number) {
  let url: string
  const requests: string[] = []
  const server = createServer((req, res) => {
    requests.push(req.headers.authorization ? 'unexpected auth' : decodeURIComponent(req.url!))
    if (status === 404 || (status === 403 && req.headers['npm-command'] === 'view')) {
      res.writeHead(status).end('{"error":"fixture-only"}')
      return
    }
    if (req.url === '/studio/package.tgz') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(fs.readFileSync(archive))
      return
    }
    const name = '@huberyyang/create-todo-vue'
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({
      name,
      'dist-tags': { latest: version },
      'versions': { [version]: { name, version, dist: { tarball: `${url}package.tgz` } } },
    }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('无法获取回环端口')
  url = `http://127.0.0.1:${address.port}/studio/`
  return { url, requests, close: () => server.close() }
}

it.each([
  [false, 200],
  [true, 200],
  [true, 403],
  [true, 404],
] as const)('真实 npm 同源核验，scope=%s，首次查询=%s', async (scoped, status) => {
  const primary = await registry(status)
  const unused = await registry(404)
  const installCache = path.join(base, `install-cache-${scoped}-${status}`)
  const config = path.join(root, '.npmrc')
  try {
    const auth = `${primary.url.slice(5)}:_authToken=fixture-only\n`
    fs.writeFileSync(config, (scoped ? `@huberyyang:registry=${primary.url}\n` : '') + auth)
    // 只替换托管服务。无回环地址就中断，避免错误回退访问公网。
    const source = `
      import spawn from 'cross-spawn'
      import path from 'node:path'
      const sync = spawn.sync
      spawn.sync = (cmd, args, opts) => {
        if (cmd === 'gh') return { status: 0, stdout: '{"tag_name":"v2.0.0","draft":false}' }
        if (cmd === 'git' && args[0] === 'ls-remote') args[1] = '.'
        if (cmd === 'npm' && args[0] !== 'config' && !args.some(a => a.startsWith('--registry=http://127.0.0.1:')))
          throw new Error('只允许本地测试源')
        return sync(cmd, args, opts)
      }
      process.argv = [process.execPath, path.resolve('scripts/release.ts'), 'verify']
      await import('./scripts/release.ts')
    `
    repo.check()
    const child = promisify(execFile)(process.execPath, ['--input-type=module', '-e', source], {
      ...opts,
      env: {
        ...env,
        TMPDIR: root,
        TEMP: root,
        TMP: root,
        CTV_VERIFY_CACHE: installCache,
        npm_config_registry: scoped ? unused.url : primary.url,
        npm_config_tag: 'beta',
      },
      timeout: 40000,
    })
    const result = await child.then(r => ({ ...r, code: 0 }), e => e)
    expect(result.code, result.stdout + result.stderr).toBe(status === 200 ? 0 : 1)
    expect(result.stdout).toContain('Git tag 通过')
    expect(result.stdout).not.toContain('fixture-only')
    if (status !== 200)
      expect(result.stdout).toContain(`E${status}`)
    expect(fs.existsSync(installCache)).toBe(false)
    expect(primary.requests).not.toContain('unexpected auth')
    expect(primary.requests).not.toContain('/studio/npm')
    expect(unused.requests).toEqual([])
    expect(primary.requests.filter(r => r === '/studio/@huberyyang/create-todo-vue').length).toBeGreaterThanOrEqual(2)
    if (status === 404) {
      expect(primary.requests).not.toContain('/studio/package.tgz')
      expect(result.stdout).not.toContain('7/7')
    }
    else {
      expect(primary.requests.at(-1)).toBe('/studio/package.tgz')
      expect(result.stdout).toContain('7/7')
    }
  }
  finally {
    fs.rmSync(config, { force: true })
    primary.close()
    unused.close()
  }
})

it('预检在刷新前拒绝硬链接索引，保留原始索引身份与内容', () => {
  repo.check()
  const index = path.join(root, '.git/index')
  const alias = path.join(base, 'alias')
  fs.utimesSync(pkg, 1000000000, 1000000000)
  fs.linkSync(index, alias)
  try {
    const result = spawnSync(process.execPath, ['scripts/release.ts', 'check'], opts)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Git 索引不是独立文件')
    expect(fs.lstatSync(index).ino).toBe(fs.lstatSync(alias).ino)
    expect(fs.readFileSync(index)).toEqual(fs.readFileSync(alias))
  }
  finally {
    fs.unlinkSync(alias)
  }
})

it('核验不能借另一仓库的有效 origin 与同名标签通过 Git 分项', () => {
  const other = createTestRepository()
  try {
    fs.copyFileSync(pkg, path.join(other.cwd, 'package.json'))
    other.git('add', 'package.json')
    other.git('commit', '-qm', 'other')
    other.git('tag', 'v2.0.0')
    other.git('config', 'remote.origin.url', other.cwd)
    const redirect = { ...opts, env: { ...env, GIT_DIR: path.join(other.cwd, '.git') } }
    expect(execFileSync('git', ['ls-remote', 'origin', 'refs/tags/v2.0.0'], redirect)).toContain(other.git('rev-parse', 'HEAD'))
    const result = execFileSync(process.execPath, ['--input-type=module', '-e', `
      import { execFileSync } from 'node:child_process'
      import { verifyRelease } from './scripts/release.ts'
      const rows = verifyRelease((cmd, ...args) => {
        if (cmd === 'git') return execFileSync(cmd, args, { encoding: 'utf8' }).trim()
        if (cmd === 'gh') return '{"tag_name":"v2.0.0","draft":false}'
        return args[0] === 'config' ? 'https://example.invalid/' : '2.0.0'
      }, '2.0.0', () => {})
      console.log(JSON.stringify(rows))
    `], redirect)
    const rows = JSON.parse(result)
    expect(rows[0]).toMatchObject({ ok: false, error: expect.stringContaining('GIT_DIR') })
    expect(rows[1].ok && rows[2].ok).toBe(true)
  }
  finally {
    other.cleanup()
  }
})

it('发布后 Git 分项不能借用上级仓库，即使当前版本允许历史核验', () => {
  const parent = createTestRepository()
  try {
    const nested = path.join(parent.cwd, 'nested')
    fs.mkdirSync(nested)
    fs.cpSync('scripts', path.join(nested, 'scripts'), { recursive: true })
    fs.symlinkSync(fs.realpathSync('node_modules'), path.join(nested, 'node_modules'), 'junction')
    fs.writeFileSync(path.join(parent.cwd, 'package.json'), '{"type":"module","version":"1.12.0"}')
    parent.git('add', 'package.json')
    parent.git('commit', '-qm', 'parent')
    parent.git('tag', 'v1.12.0')
    parent.git('config', 'remote.origin.url', parent.cwd)
    const code = `
      import { execFileSync } from 'node:child_process'
      import { verifyRelease } from './scripts/release.ts'
      const rows = verifyRelease((cmd, ...args) => {
        if (cmd === 'npm') return args[0] === 'config' ? 'https://example.invalid/' : '1.12.0'
        if (cmd === 'gh') return '{"tag_name":"v1.12.0","draft":false}'
        return execFileSync(cmd, args, { encoding: 'utf8', stdio: 'pipe' }).trim()
      }, '1.12.0', () => {})
      console.log(JSON.stringify(rows))
    `
    const result = execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: nested, env: parent.env, encoding: 'utf8' })
    const rows = JSON.parse(result)
    expect(rows.map((row: { ok: boolean }) => row.ok)).toEqual([false, true, true, true])
    expect(rows[0].error).toContain('缺少有效 Git 仓库')
  }
  finally {
    parent.cleanup()
  }
})
