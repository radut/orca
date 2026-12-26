import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { tokenizeStartupCommand } from '../../shared/agent-launch/startup/tui-agent-startup-shell'
import { withSharedInstructionsArgs } from './shared-instructions-terminal'

const TEXT = `Answer "briefly" — it's fine.\nNever push without asking.\n日本語 and émoji $(whoami) %PATH% \`x\``

let dir: string | null = null
afterEach(async () => {
  if (dir) {
    await rm(dir, { recursive: true, force: true })
  }
})

describe('withSharedInstructionsArgs', () => {
  it.each(['posix', 'powershell', 'cmd'] as const)(
    'passes the text only as a file the %s line names, beside the user’s own arguments',
    async (shell) => {
      dir = await mkdtemp(join(tmpdir(), 'orca shared ü '))
      const launched = await withSharedInstructionsArgs(
        { agent: 'claude', agentArgs: '--model opus', shell },
        {
          settings: { sharedInstructions: TEXT },
          unattended: false,
          readsHostFiles: true,
          dataDirectory: dir
        }
      )
      expect(launched.agentArgs).not.toContain('briefly')
      const tokens = tokenizeStartupCommand(launched.agentArgs ?? '', shell)
      expect(tokens.ok).toBe(true)
      if (!tokens.ok) {
        return
      }
      expect(tokens.tokens.slice(0, 3)).toEqual(['--model', 'opus', '--append-system-prompt-file'])
      const file = await readFile(tokens.tokens[3], 'utf8')
      expect(file.endsWith(`\n\n${TEXT}`)).toBe(true)
      expect(file).toContain("the project's rules win")
    }
  )

  it('leaves a launch alone when the user passes their own system prompt', async () => {
    dir = await mkdtemp(join(tmpdir(), 'orca-shared-'))
    const inputs = {
      agent: 'claude' as const,
      agentArgs: '--append-system-prompt "mine"',
      shell: 'posix' as const
    }
    const launched = await withSharedInstructionsArgs(inputs, {
      settings: { sharedInstructions: TEXT },
      unattended: false,
      readsHostFiles: true,
      dataDirectory: dir
    })
    expect(launched).toBe(inputs)
  })
})
