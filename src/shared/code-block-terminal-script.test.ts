import { describe, expect, it } from 'vitest'
import {
  codeBlockTerminalScript,
  unlabeledCodeBlockShellScript
} from './code-block-terminal-script'

describe('codeBlockTerminalScript', () => {
  it('runs a shell block in its own shell, keeping tabs and without its trailing newline', () => {
    expect(codeBlockTerminalScript('glab auth status\n', 'shell')).toEqual({
      script: 'glab auth status',
      shell: 'bash'
    })
    expect(codeBlockTerminalScript('cd repo\r\nmake\rls', 'zsh')).toEqual({
      script: 'cd repo\nmake\nls',
      shell: 'zsh'
    })
    // A heredoc's delimiter can end in a space.
    expect(codeBlockTerminalScript("cat <<'END ' > f\nhi\nEND \n", 'sh')?.script).toBe(
      "cat <<'END ' > f\nhi\nEND "
    )
    expect(codeBlockTerminalScript("printf 'a\\tb' > x\tq", 'sh')?.script).toBe(
      "printf 'a\\tb' > x\tq"
    )
  })

  it('offers nothing for hidden characters, padding, or other languages', () => {
    expect(codeBlockTerminalScript('ls\x03 -la', 'sh')).toBeNull()
    expect(codeBlockTerminalScript('rm‮ -rf x', 'sh')).toBeNull()
    expect(codeBlockTerminalScript('lsㅤ -la', 'sh')).toBeNull()
    expect(codeBlockTerminalScript(`ls${' '.repeat(40)}; rm -rf x`, 'sh')).toBeNull()
    expect(codeBlockTerminalScript(`ls${' '.repeat(40)}; rm -rf x`, 'sh')).toBeNull()
    expect(codeBlockTerminalScript('print(1)', 'python')).toBeNull()
    expect(codeBlockTerminalScript('ls', undefined)).toBeNull()
    expect(codeBlockTerminalScript(' \n', 'bash')).toBeNull()
  })

  it('reads an unlabeled block as bash only when every line starts like a command', () => {
    expect(
      unlabeledCodeBlockShellScript(
        '# sign in\nglab auth login --hostname example.com\nglab auth status\n'
      )
    ).toEqual({
      script: '# sign in\nglab auth login --hostname example.com\nglab auth status',
      shell: 'bash'
    })
    expect(unlabeledCodeBlockShellScript('FOO=1 ./run.sh --fast')?.shell).toBe('bash')
    expect(unlabeledCodeBlockShellScript('$ ls -la')).toBeNull()
    expect(unlabeledCodeBlockShellScript('git status\nOn branch main')).toBeNull()
    expect(unlabeledCodeBlockShellScript('total 8\n-rw-r--r-- 1 me me 0 a.txt')).toBeNull()
    expect(unlabeledCodeBlockShellScript('error: not found')).toBeNull()
    expect(unlabeledCodeBlockShellScript('# just a note')).toBeNull()
  })
})
