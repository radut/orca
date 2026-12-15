import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'
import { parseCliAgent } from '../agents/agent-launch-request'
import { RuntimeClientError } from '../runtime/connection/types'
import { getPresentStringFlag } from '../arguments/flags'

/** `worktree create --agent`; the launch flags that need an agent refuse without one. */
export function getOptionalStartupAgent(
  flags: Map<string, string | boolean>
): TuiAgent | undefined {
  const agent = getPresentStringFlag(flags, 'agent')
  if (agent === undefined) {
    const needsAgent = ['prompt', 'model', 'effort', 'surface', 'retry-launch'].find((name) =>
      flags.has(name)
    )
    if (needsAgent) {
      throw new RuntimeClientError('invalid_argument', `--${needsAgent} requires --agent`)
    }
    return undefined
  }
  return parseCliAgent(agent)
}
