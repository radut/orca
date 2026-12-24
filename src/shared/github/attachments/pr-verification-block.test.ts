import { describe, expect, it } from 'vitest'
import { upsertVerificationBlock, type VerificationMedia } from './pr-verification-block'

const shot: VerificationMedia = {
  name: 'a [1].png',
  url: 'https://github.com/user-attachments/assets/a',
  kind: 'image'
}
const clip: VerificationMedia = {
  name: 'run.mp4',
  url: 'https://github.com/user-attachments/assets/b',
  kind: 'video'
}
const link: VerificationMedia = { name: 'log', url: 'https://ci.example/run(1)', kind: 'link' }

describe('upsertVerificationBlock', () => {
  it('adds one block, then appends only new media inside it', () => {
    const first = upsertVerificationBlock('Summary\n\n## Notes\nkeep me\n', [shot])
    expect(first).toBe(
      'Summary\n\n## Notes\nkeep me\n\n<!-- orca:verification -->\n### Verification\n\n![a \\[1\\].png](https://github.com/user-attachments/assets/a)\n<!-- /orca:verification -->\n'
    )
    const edited = `${first}\nTrailing text\n`
    const second = upsertVerificationBlock(edited, [shot, clip, link])
    expect(second).toBe(
      'Summary\n\n## Notes\nkeep me\n\n<!-- orca:verification -->\n### Verification\n\n![a \\[1\\].png](https://github.com/user-attachments/assets/a)\n\nhttps://github.com/user-attachments/assets/b\n\n[log](https://ci.example/run%281%29)\n<!-- /orca:verification -->\n\nTrailing text\n'
    )
    expect(upsertVerificationBlock(second, [clip, link])).toBe(second)
  })

  it('rejects non-http URLs', () => {
    expect(() =>
      upsertVerificationBlock('', [{ name: 'x', url: 'javascript:alert(1)', kind: 'link' }])
    ).toThrow()
  })
})
