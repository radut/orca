import { extractTerminalHttpLinks } from '../terminal/links/terminal-http-url-extraction'

/** Command output split into plain text and web links; `url` is what opens, `text` what shows,
 *  `start` its offset in the shown text (a stable key). */
export type OutputWebLinkSegment = { text: string; start: number; url?: string }

/** Only http(s) links are found, the same way the terminal finds them; the texts rejoin to `shown`.
 *  `shown` may be `full` clipped with an ellipsis: links are read in `full`, and one the clip cuts stays text,
 *  so a part of a URL never opens. */
export function outputWebLinkSegments(shown: string, full = shown): OutputWebLinkSegment[] {
  let kept = 0
  while (kept < shown.length && kept < full.length && shown[kept] === full[kept]) {
    kept += 1
  }
  const segments: OutputWebLinkSegment[] = []
  let at = 0
  for (const link of extractTerminalHttpLinks(full)) {
    if (link.endIndex > kept) {
      break
    }
    if (link.startIndex > at) {
      segments.push({ text: shown.slice(at, link.startIndex), start: at })
    }
    segments.push({
      text: shown.slice(link.startIndex, link.endIndex),
      start: link.startIndex,
      url: link.url
    })
    at = link.endIndex
  }
  if (at < shown.length) {
    segments.push({ text: shown.slice(at), start: at })
  }
  return segments
}
