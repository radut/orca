import { describe, expect, it } from 'vitest'
import { cloneSourceFromPastedCommand, cloneUrlFromPaste } from './repo-clone-path'

// Pasted text reaches git's argv, so anything that would change what is cloned must refuse.
describe('cloneSourceFromPastedCommand', () => {
  it.each([
    ['git clone https://github.com/o/r.git', 'https://github.com/o/r.git'],
    ['$ git clone git@github.com:o/r.git my-dir', 'git@github.com:o/r.git'],
    ['  git clone "https://example.com/a b/r.git"  ', 'https://example.com/a b/r.git'],
    ["git clone --depth 1 --filter=blob:none -q 'ssh://h/r.git'", 'ssh://h/r.git'],
    ['git clone --recurse-submodules=lib --single-branch --jobs=4 https://h/r', 'https://h/r'],
    ['git clone -- https://h/r dir', 'https://h/r'],
    ['git clone C:\\repos\\app D:\\work\\app', 'C:\\repos\\app'],
    ['git clone "C:\\My Repos\\app"', 'C:\\My Repos\\app'],
    ['gh repo clone o/r', 'https://github.com/o/r.git'],
    ['$ gh repo clone o/r.git dir -- --depth=1', 'https://github.com/o/r.git'],
    ['gh repo clone git.example.com/o/r', 'https://git.example.com/o/r.git'],
    ['gh repo clone https://github.com/o/r', 'https://github.com/o/r'],
    ['gh repo clone git@github.com:o/r.git', 'git@github.com:o/r.git']
  ])('takes the source from %j', (text, source) => {
    expect(cloneSourceFromPastedCommand(text)).toBe(source)
  })

  it.each([
    'https://github.com/o/r.git',
    'git@github.com:o/r.git',
    'C:\\repos\\app',
    '-upload-pack=touch x',
    'gitclone https://h/r',
    'git fetch https://h/r'
  ])('leaves %j unchanged', (text) => {
    expect(cloneSourceFromPastedCommand(text)).toBe(text)
  })

  it.each([
    ['git clone -b main https://h/r', '"-b"'],
    ['git clone --branch=main https://h/r', '"--branch"'],
    ['git clone -c core.sshCommand=x https://h/r', '"-c"'],
    ['git clone -u /tmp/evil https://h/r', '"-u"'],
    ['git clone --upload-pack=touch https://h/r', '"--upload-pack"'],
    ['git clone --template=/t https://h/r', '"--template"'],
    ['git clone --origin up https://h/r', '"--origin"'],
    ['git clone --mirror https://h/r', '"--mirror"'],
    ['git clone --bare https://h/r', '"--bare"'],
    ['git clone --quiet=yes https://h/r', '"--quiet"'],
    ['git clone --depth', '"--depth" no value'],
    ['git clone -- --upload-pack=x', 'looks like an option'],
    ['gh repo clone o/r -u up', '"-u"'],
    ['gh repo clone o/r -- --branch main', '"--branch"'],
    ['gh repo clone o/r -- extra', 'extra arguments'],
    ['gh repo clone r', 'without an owner'],
    ['gh repo clone o/r$x', '"$"'],
    ['git clone https://h/r && rm -rf ~', '"&&"'],
    ['git clone https://h/r; echo', '";"'],
    ['git clone https://h/r | sh', '"|"'],
    ['git clone `whoami`', '"`"'],
    ['git clone $(whoami)', '"$"'],
    ['git clone https://h/r\nrm x', 'shell operator'],
    ['git clone https://h/a https://h/b dir', 'more than one repository'],
    ['git clone --depth 1', 'names no repository'],
    ['git clone "https://h/r', 'unbalanced quotes']
  ])('refuses %j', (text, message) => {
    expect(() => cloneSourceFromPastedCommand(text)).toThrow(message)
  })
})

describe('cloneUrlFromPaste', () => {
  it('reduces a forge page named in a pasted command', async () => {
    expect(await cloneUrlFromPaste('git clone https://github.com/o/r/tree/main', '.')).toBe(
      'https://github.com/o/r'
    )
  })
})
