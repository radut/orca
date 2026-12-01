import { describe, expect, it } from 'vitest'
import { cloneUrlShape } from './clone-url-shape'

describe('cloneUrlShape', () => {
  it('refuses a server with no repository path and keeps every repository form', () => {
    for (const url of [
      'https://github.com/',
      'https://github.com',
      'git@github.com:',
      'ssh://git@github.com/',
      'https://github.com/.git'
    ]) {
      expect(cloneUrlShape(url), url).toBe('host-only')
    }
    for (const url of [
      'https://github.com/owner/repo.git',
      'git@github.com:owner/repo.git',
      'ssh://git@host:2222/group/repo',
      '/srv/git/repo.git'
    ]) {
      expect(cloneUrlShape(url), url).toBe('repo')
    }
  })
})
