export const VERIFICATION_BLOCK_START = '<!-- orca:verification -->'
export const VERIFICATION_BLOCK_END = '<!-- /orca:verification -->'

/** `video` is for GitHub-hosted attachments, which GitHub plays inline from a bare URL. */
export type VerificationMedia = { name: string; url: string; kind: 'image' | 'video' | 'link' }

const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm'
}

export function githubMediaContentType(name: string): string | null {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase()
  return (extension && CONTENT_TYPES[extension]) || null
}

export function verificationMediaKind(contentType: string): VerificationMedia['kind'] {
  return contentType.startsWith('video/') ? 'video' : 'image'
}

/** Accepts only http(s) URLs; returns the form safe inside a Markdown link target. */
export function verificationMediaUrl(raw: string): string | null {
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.href.replace(/\(/g, '%28').replace(/\)/g, '%29')
      : null
  } catch {
    return null
  }
}

function escapeLabel(name: string): string {
  return name.replace(/\s+/g, ' ').replace(/[\\[\]]/g, '\\$&')
}

function mediaLine(media: VerificationMedia): { url: string; line: string } {
  const url = verificationMediaUrl(media.url)
  if (!url) {
    throw new Error(`Not an http(s) URL: ${media.url}`)
  }
  const label = escapeLabel(media.name)
  const line =
    media.kind === 'image'
      ? `![${label}](${url})`
      : media.kind === 'video'
        ? url
        : `[${label}](${url})`
  return { url, line }
}

/** Appends media to the body's Orca Verification block, creating it at the end when absent. */
export function upsertVerificationBlock(body: string, media: VerificationMedia[]): string {
  const eol = body.includes('\r\n') ? '\r\n' : '\n'
  const start = body.indexOf(VERIFICATION_BLOCK_START)
  const end = start === -1 ? -1 : body.indexOf(VERIFICATION_BLOCK_END, start)
  const existing = end === -1 ? '' : body.slice(start + VERIFICATION_BLOCK_START.length, end)
  const seen = new Set<string>()
  const lines: string[] = []
  for (const item of media) {
    const { url, line } = mediaLine(item)
    if (!seen.has(url) && !existing.includes(url)) {
      seen.add(url)
      lines.push(line)
    }
  }
  if (!lines.length) {
    return body
  }
  const added = lines.join(eol + eol)
  if (end === -1) {
    const block = [VERIFICATION_BLOCK_START, '### Verification', '', added, VERIFICATION_BLOCK_END]
    const kept = body.trimEnd()
    return (kept ? kept + eol + eol : '') + block.join(eol) + eol
  }
  return (
    body.slice(0, start + VERIFICATION_BLOCK_START.length) +
    existing.trimEnd() +
    eol +
    eol +
    added +
    eol +
    body.slice(end)
  )
}
