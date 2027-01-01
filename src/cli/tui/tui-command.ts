// `orca tui`: a full-screen, keyboard-driven view of Orca for a terminal or an SSH session.
import type { CommandHandler } from '../dispatch/dispatch'
import { RuntimeClientError } from '../runtime/connection/types'
import { reportCliError } from '../output/cli-error'
import { readTuiSnapshot } from './data/tui-snapshot'
import { hostLabelFor } from './actions/tui-host-picker'
import { TuiApp } from './tui-app'

const NO_TERMINAL =
  '`orca tui` needs an interactive terminal. For scripts, use `orca worktree ps` or `orca agent list`.'

export const TUI_HANDLERS: Record<string, CommandHandler> = {
  tui: async ({ flags, client, cwd, json }) => {
    if (json) {
      throw new RuntimeClientError(
        'invalid_argument',
        '`orca tui` is interactive and has no --json output. Use `orca worktree ps --json` or `orca agent list --json`.'
      )
    }
    if (!process.stdout.isTTY) {
      throw new RuntimeClientError('invalid_argument', NO_TERMINAL)
    }
    // Fail on the normal screen when Orca is not there at all; later losses reconnect in place.
    await readTuiSnapshot(client)
    const app = new TuiApp({
      client,
      cwd,
      hostLabel: await hostLabelFor(client.isRemote ? client.environmentSelector : null),
      ascii: flags.get('ascii') === true
    })
    // A bug must not leave the user's terminal raw and on the alternate screen.
    let crashed: unknown = null
    const onCrash = (error: unknown) => {
      crashed = error
      app.quit(1)
    }
    process.on('uncaughtException', onCrash)
    process.on('unhandledRejection', onCrash)
    try {
      const done = app.run()
      if (!done) {
        throw new RuntimeClientError('invalid_argument', NO_TERMINAL)
      }
      process.exitCode = await done
    } finally {
      process.off('uncaughtException', onCrash)
      process.off('unhandledRejection', onCrash)
    }
    if (crashed) {
      reportCliError(crashed, false, { commandPath: ['tui'] })
      process.exitCode = 1
    }
  }
}
