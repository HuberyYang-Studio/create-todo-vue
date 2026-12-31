import { parseArgs } from 'node:util'
import { CLI_OPTIONS, parserOptions } from './options'

interface CliArgs {
  target?: string
  template?: string
  packageName?: string
  help?: boolean
  version?: boolean
  overwrite?: boolean
  immediate?: boolean
  error?: string
}

export function hasTargetName(value: string) {
  return value.trim().length > 0
}

export function parseCliArgs(args: string[]): CliArgs {
  const options = parserOptions()
  // 逐个检查 token，避免后值覆盖前值，也保留一次报告所有未知参数的行为。
  const { tokens } = parseArgs({ args, options, strict: false, allowPositionals: true, tokens: true })
  const result: CliArgs = {}
  const unknown = new Set<string>()
  const seen = new Set<string>()
  let afterBoolean = false
  for (const token of tokens) {
    if (token.kind === 'positional') {
      if (afterBoolean && ['true', 'false'].includes(token.value))
        result.error = '布尔参数请使用 =true 或 =false，传同名目录请加 --'
      if (!hasTargetName(token.value) || result.target !== undefined)
        result.error = '位置参数只能指定一个非空目标路径'
      result.target = token.value
    }
    afterBoolean = token.kind === 'option' && options[token.name]?.type === 'boolean' && token.value === undefined
    if (token.kind !== 'option')
      continue

    const { name, rawName, value } = token
    const option = CLI_OPTIONS.find(entry => entry.name === name)
    if (!option) {
      unknown.add(rawName)
      continue
    }
    const { key } = option
    if (seen.has(key))
      result.error = `重复或冲突的参数：${rawName}`
    seen.add(key)
    if (option.type === 'string') {
      if (!value || value.startsWith('-'))
        result.error = `参数缺少有效值：${rawName}`
      else
        result[option.key] = value
      continue
    }
    const negative = option.negative
    if (value !== undefined && (negative || !['true', 'false'].includes(value))) {
      result.error = `布尔参数值无效：${rawName}`
      continue
    }
    result[option.key] = !negative && value !== 'false'
  }
  if (unknown.size)
    result.error = `未知参数：${[...unknown].join(', ')}`
  return result
}
