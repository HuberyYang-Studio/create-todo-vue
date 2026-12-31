import { displayPath } from './display'

const errors = new Map([
  ['ENAMETOOLONG', ['目录名或路径过长', '请缩短项目名称，或选择层级更浅的目录。']],
  ['ENOTDIR', ['路径中的某一级不是目录', '请检查父路径或更换目标目录。']],
  ['EROFS', ['文件系统只读', '请更换为可写目录。']],
  ['ENOSPC', ['存储空间不足', '请释放存储空间后重试。']],
  ['EACCES', ['没有访问权限', '请检查相关文件和父目录的读写权限。']],
  ['EPERM', ['系统拒绝了操作', '请检查权限、文件占用或系统限制。']],
  ['EXDEV', ['无法跨文件系统移动文件', '请将目标与临时目录放在同一文件系统内。']],
])

function shortPath(value: string) {
  const chars = Array.from(value)
  return displayPath(chars.length > 160 ? `${chars.slice(0, 80).join('')}…${chars.slice(-60).join('')}` : value)
}

// 未分类的系统异常会把源路径和目标路径嵌入消息与栈。只替换路径，保留栈的分行。
export function displayErrorText(error: unknown, text = String(error)) {
  if (!(error instanceof Error))
    return text
  const { syscall, path, dest } = error as NodeJS.ErrnoException & { dest?: string }
  if (!syscall)
    return text
  let message = error.message
  const paths = [path, dest].filter((item): item is string => typeof item === 'string' && item.length > 0)
  for (const value of new Set(paths.sort((a, b) => b.length - a.length))) {
    const shown = displayPath(value)
    if (shown === value)
      continue
    const quoted = `'${value}'`
    message = message.includes(quoted)
      ? message.replaceAll(quoted, () => shown)
      : message.replaceAll(value, () => shown)
  }
  return text.replace(error.message, () => message)
}

export function formatFsError(error: unknown) {
  if (!(error instanceof Error))
    return
  const { code, syscall, path, dest } = error as NodeJS.ErrnoException & { dest?: string }
  // 其他依赖也可能使用同名 code，不能只凭消息或错误码隐藏内部异常。
  if (!code || !syscall)
    return
  const info = errors.get(code)
  if (!info)
    return
  const [reason, hint] = info
  const lines = [`${reason}（${code}）`]
  if (typeof path === 'string')
    lines.push(`相关路径：${shortPath(path)}`)
  if (typeof dest === 'string')
    lines.push(`目标路径：${shortPath(dest)}`)
  lines.push(hint)
  return lines.join('\n')
}
