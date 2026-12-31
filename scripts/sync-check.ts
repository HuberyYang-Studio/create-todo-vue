// CTV-48：拉官方 create-vite 的模板 package.json，跟我们的逐项比对。
// 联网，所以只手动跑——E2E 铁律是不联网，CI 里也不该因为上游发版而变红。
import fs from 'node:fs/promises'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { MIRRORED_TEMPLATES } from './lib/mirrored-templates.mjs'

export { MIRRORED_TEMPLATES }

interface DepMap {
  [name: string]: string | undefined
}

interface DepDiff {
  name: string
  ours?: string
  theirs?: string
}

const UPSTREAM = 'https://raw.githubusercontent.com/vitejs/vite/main/packages/create-vite'

function major(range: string) {
  return /^[~^]?(\d+)\.\d+\.\d+$/.exec(range)?.[1]
}

export function classify({ ours, theirs }: DepDiff) {
  if (ours === undefined)
    return '上游新增'
  if (theirs === undefined)
    return '上游删除'
  if (!major(ours) || !major(theirs))
    return '需人工核对'
  return major(ours) === major(theirs) ? '版本变化' : '跨主版本'
}

export function parseManifest(body: string): DepMap {
  let pkg
  try {
    pkg = JSON.parse(body)
  }
  catch {
    throw new Error('上游清单不是有效 JSON')
  }
  for (const group of [pkg?.dependencies, pkg?.devDependencies]) {
    if (group !== undefined && (!group || typeof group !== 'object' || Array.isArray(group) || Object.values(group).some(v => typeof v !== 'string' || !v.trim())))
      throw new Error('上游清单中依赖格式不正确')
  }
  if (!pkg?.devDependencies?.vite)
    throw new Error('上游清单缺少 Vite，请核对模板结构')
  return flatten(pkg)
}

/**
 * 比对两份依赖表，返回不一致项（按名字升序）。
 * 纯函数，网络部分留在外面，测试才不需要联网。
 */
export function diffDeps(ours: DepMap, theirs: DepMap): DepDiff[] {
  const names = [...new Set([...Object.keys(ours), ...Object.keys(theirs)])].sort()
  return names
    .filter(name => ours[name] !== theirs[name])
    .map(name => ({ name, ours: ours[name], theirs: theirs[name] }))
}

/**
 * 合并 dependencies 与 devDependencies 成一张扁平表。
 * 同名依赖同时出现在两边时，devDependencies 的值覆盖 dependencies。
 */
export function flatten(pkg: { dependencies?: DepMap, devDependencies?: DepMap }): DepMap {
  return { ...pkg.dependencies, ...pkg.devDependencies }
}

/**
 * 从一份 diff 里摘除命中例外表的项。
 * 命中的项单独打警告、不计入漂移，避免例外表之外的信息被吞掉。
 */
export function applyExemptions(template: string, diff: DepDiff[]) {
  const drift: DepDiff[] = []
  const exempted: (DepDiff & { reason: string })[] = []
  for (const d of diff) {
    if (template === 'vue-ts' && d.name === '@types/node' && d.ours && d.theirs && major(d.ours) === '24' && major(d.theirs) === '26')
      exempted.push({ ...d, reason: 'vue-ts 保留 Node 24 类型基线，避免默认引入 Node 26 专用 API' })
    else
      drift.push(d)
  }
  return { drift, exempted }
}

async function main() {
  let drifted = 0
  let failed = 0
  for (const name of MIRRORED_TEMPLATES) {
    let res: Response
    try {
      res = await fetch(`${UPSTREAM}/template-${name}/package.json`, { signal: AbortSignal.timeout(15000) })
    }
    catch (err) {
      failed++
      console.error(`✗ template-${name}: 拉取上游失败（网络不可达）：${(err as Error).message}`)
      continue
    }
    if (!res.ok) {
      failed++
      console.error(`✗ template-${name}: 拉取上游失败 HTTP ${res.status}`)
      continue
    }
    let theirs: DepMap
    try {
      theirs = parseManifest(await res.text())
    }
    catch (err) {
      failed++
      console.error(`✗ template-${name}: ${(err as Error).message}`)
      continue
    }
    const ours = flatten(
      JSON.parse(await fs.readFile(
        new URL(`../template-${name}/package.json`, import.meta.url),
        'utf8',
      )),
    )
    const { drift, exempted } = applyExemptions(name, diffDeps(ours, theirs))
    console.log(drift.length === 0 ? `✓ template-${name}` : `✗ template-${name}`)
    for (const e of exempted)
      console.log(`    ⚠ 刻意偏离（${e.reason}）：${e.name} 我们 ${e.ours ?? '（无）'} / 官方 ${e.theirs ?? '（无）'}`)
    if (drift.length > 0) {
      drifted += drift.length
      for (const d of drift)
        console.log(`    [${classify(d)}] ${d.name}: 我们 ${d.ours ?? '（无）'} / 官方 ${d.theirs ?? '（无）'}`)
    }
  }
  if (failed > 0)
    console.error(`\n${failed} 个模板拉取失败，未参与比对，结果不完整。请检查网络与上游清单后重试。`)
  if (drifted > 0)
    console.log(`共 ${drifted} 处漂移。对照上游配置和兼容要求，确认范围后用 npm、pnpm 分别安装并构建。`)
  else if (failed === 0)
    console.log('与官方一致。')
  process.exitCode = (drifted === 0 && failed === 0) ? 0 : 1
}

// 被测试 import 时不执行 main，只有直接跑脚本才执行。
// import.meta.url 会做百分号编码（含空格/非 ASCII 路径时尤其明显），
// 手拼 `file://${process.argv[1]}` 不会，两者不等会导致这个判据静默失效。
if (import.meta.url === pathToFileURL(process.argv[1]).href)
  await main()
