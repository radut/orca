// Work done on the normal screen, between leaving the full-screen view and coming back.
import type { RuntimeClient } from '../../runtime/client'
import { dispatch } from '../../dispatch/dispatch'
import { reportCliError } from '../../output/cli-error'
import { quoteCliCommandArgument } from '../../arguments/shell-command-quote'

export function waitForEnter(prompt: string): Promise<void> {
  process.stdout.write(`${prompt}\n`)
  return new Promise((resolve) => {
    const input = process.stdin
    const onData = (chunk: Buffer | string) => {
      if (chunk.toString().includes('\n') || chunk.toString().includes('\r')) {
        input.off('data', onData)
        input.off('end', onEnd)
        input.pause()
        resolve()
      }
    }
    const onEnd = () => {
      input.off('data', onData)
      resolve()
    }
    input.on('data', onData)
    input.once('end', onEnd)
    input.resume()
  })
}

/** Runs an existing `orca` command handler as if typed, showing the command and its output. */
export async function runCliCommand(
  commandPath: string[],
  flags: [string, string | true][],
  ctx: { client: RuntimeClient; cwd: string }
): Promise<boolean> {
  const shown = flags
    .map(([name, value]) =>
      value === true ? `--${name}` : `--${name} ${quoteCliCommandArgument(value)}`
    )
    .join(' ')
  process.stdout.write(`\n$ orca ${commandPath.join(' ')} ${shown}\n\n`)
  let ok = true
  try {
    await dispatch(commandPath, {
      flags: new Map(flags),
      client: ctx.client,
      cwd: ctx.cwd,
      json: false
    })
  } catch (error) {
    ok = false
    reportCliError(error, false, { commandPath })
  }
  process.exitCode = undefined
  await waitForEnter('\nPress Enter to return to orca tui.')
  return ok
}
