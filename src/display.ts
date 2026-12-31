import path from 'node:path'
import process from 'node:process'

export function hasUnsafeCharacters(value: string) {
  return /[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(value)
}

export function unicodeEscape(char: string) {
  return `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
}

export function displayPath(value: string) {
  const parts = value.split(process.platform === 'win32' ? /[\\/]/ : path.sep)
  if (!hasUnsafeCharacters(value) && parts.every(part => part === part.trim()))
    return value
  // JSON 只保证转义 C0，终端仍会解释其余控制符。
  return JSON.stringify(value).replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu, unicodeEscape)
}
