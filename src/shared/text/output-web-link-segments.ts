import { extractTerminalHttpLinks } from '../terminal/links/terminal-http-url-extraction'

/** Command output split into plain text and web links; `url` is what opens, `text` what shows,
 *  `start` its offset in the shown text (a stable key). */
export type OutputWebLinkSegment = { text: string; start: number; url?: string }

/** Only http(s) links are found, the same way the terminal finds them; the texts rejoin to `shown`.
 *  `shown` may be `full` clipped with an ellipsis: links are read in `full`, and one the clip cuts stays text,
 *  so a part of a URL never opens. `cutAtEnd`: the text itself is a prefix of a longer output, so a link that runs
 *  into its end stays text too. */
export function outputWebLinkSegments(
  shown: string,
  full = shown,
  { cutAtEnd = false }: { cutAtEnd?: boolean } = {}
): OutputWebLinkSegment[] {
  let kept = 0
  while (kept < shown.length && kept < full.length && shown[kept] === full[kept]) {
    kept += 1
  }
  const segments: OutputWebLinkSegment[] = []
  let at = 0
  for (const link of extractTerminalHttpLinks(full)) {
    // The finder trims trailing prose punctuation, so a cut right after a '.' inside a URL leaves only that after it.
    if (link.endIndex > kept || (cutAtEnd && /^[.,;:!?)\]]*$/.test(full.slice(link.endIndex)))) {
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
