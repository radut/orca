import { posix, win32 } from 'node:path'

export type ClaudeTrustPathStyle = 'posix' | 'win32'

/** Claude looks up NFC `path.normalize` output, with `/` separators on Windows. */
export function toClaudeTrustKey(folderPath: string, style: ClaudeTrustPathStyle): string {
  const normalized = (style === 'win32' ? win32 : posix).normalize(folderPath.normalize('NFC'))
  return style === 'win32' ? normalized.replaceAll('\\', '/') : normalized
}
