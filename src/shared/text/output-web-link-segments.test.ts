import { describe, expect, it } from 'vitest'
import { outputWebLinkSegments } from './output-web-link-segments'

const links = (shown: string, full?: string): (string | undefined)[] =>
  outputWebLinkSegments(shown, full)
    .filter((s) => s.url)
    .map((s) => s.url)

describe('outputWebLinkSegments', () => {
  it('links only http(s) URLs, whole, and rejoins to the output', () => {
    const url = `https://accounts.example.com/o/oauth2/auth?response_type=code&client_id=${'a'.repeat(300)}&scope=openid`
    const output = `Please visit the following URL:\n${url}\nfile:///etc/passwd javascript:alert(1) x-app://open\nhttp://localhost:8080/cb).`
    const segments = outputWebLinkSegments(output)
    expect(segments.map((s) => s.text).join('')).toBe(output)
    expect(links(output)).toEqual([url, 'http://localhost:8080/cb'])
  })

  it('never links a URL that a clip cuts', () => {
    const full = 'go to: https://example.com/device?code=1234 then https://example.com/next?step=2'
    const shown = `${full.slice(0, full.indexOf('next'))}…`
    expect(
      outputWebLinkSegments(shown, full)
        .map((s) => s.text)
        .join('')
    ).toBe(shown)
    expect(links(shown, full)).toEqual(['https://example.com/device?code=1234'])
  })
})
