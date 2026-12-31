import type { ParseArgsOptionsConfig } from 'node:util'

type Option = { name: string, short?: string, description: string } & (
  | { type: 'boolean', key: 'help' | 'version' | 'immediate' | 'overwrite', negative?: boolean }
  | { type: 'string', key: 'template' | 'packageName', value: string }
)

export const CLI_OPTIONS: readonly Option[] = [
  { name: 'help', key: 'help', short: 'h', type: 'boolean', description: '查看帮助' },
  { name: 'version', key: 'version', short: 'v', type: 'boolean', description: '查看版本号' },
  { name: 'template', key: 'template', short: 't', type: 'string', value: 'name', description: '指定模板' },
  { name: 'immediate', key: 'immediate', short: 'i', type: 'boolean', description: '创建后立即安装依赖' },
  { name: 'no-immediate', key: 'immediate', type: 'boolean', negative: true, description: '创建后跳过安装' },
  { name: 'overwrite', key: 'overwrite', type: 'boolean', description: '内置模板清空目录（保留 .git）或删除同名文件' },
  { name: 'no-overwrite', key: 'overwrite', type: 'boolean', negative: true, description: '不自动清空，遇到已有内容仍需选择' },
  { name: 'package-name', key: 'packageName', type: 'string', value: 'name', description: '指定内置模板的 package.json 包名' },
]

export function parserOptions(): ParseArgsOptionsConfig {
  return Object.fromEntries(CLI_OPTIONS.map(({ name, type, short }) => [name, short ? { type, short } : { type }]))
}

export function optionLabel(option: Option) {
  const alias = option.short ? `-${option.short}, ` : ''
  const value = option.type === 'string' ? ` <${option.value}>` : ''
  return `${alias}--${option.name}${value}`
}

export function renderOptions() {
  return CLI_OPTIONS.map(option => `  ${optionLabel(option).padEnd(27)}${option.description}`).join('\n')
}
