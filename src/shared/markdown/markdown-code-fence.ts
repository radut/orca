/** A backtick fence longer than any backtick run in `text`, so the text cannot close it early. */
export function markdownCodeFenceFor(text: string): string {
  let longest = 0
  let run = 0
  for (let index = 0; index < text.length; index++) {
    run = text.charCodeAt(index) === 96 ? run + 1 : 0
    longest = Math.max(longest, run)
  }
  return '`'.repeat(Math.max(3, longest + 1))
}

const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/

/** Closes a fenced block `text` leaves open, so it cannot swallow whatever follows it. */
export function closeOpenMarkdownCodeFence(text: string): string {
  let open: string | null = null
  for (const line of text.split('\n')) {
    const match = FENCE_LINE.exec(line)
    if (!match) {
      continue
    }
    const [, fence, rest] = match
    if (open === null) {
      if (!(fence[0] === '`' && rest.includes('`'))) {
        open = fence
      }
    } else if (fence[0] === open[0] && fence.length >= open.length && rest.trim() === '') {
      open = null
    }
  }
  return open === null ? text : `${text}\n${open}`
}
