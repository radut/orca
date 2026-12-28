import type { OrcaRuntimeService } from '../../../orca-runtime'
import { writeUnverifiable } from '../../../../../shared/terminal/pty/lifecycle/pty-write-settlement'

/** A chat send's check again at each write: the agent can leave while the send waits for focus or between chunks. */
export function chatAgentPresenceGuard(
  runtime: Pick<OrcaRuntimeService, 'parts'>,
  params: { terminal: string; chatInput?: true }
): (() => Promise<void>) | undefined {
  if (params.chatInput !== true) {
    return undefined
  }
  return async () => {
    if (await runtime.parts.chatAgentWatchdog.chatSendRefusal(params.terminal, true)) {
      throw new Error('terminal_guard_agent_exited')
    }
  }
}

/** Checked right before the bytes go out: the card's keys are aimed from the screen it was read off. */
export function startupDialogGuard(
  runtime: Pick<OrcaRuntimeService, 'claimStartupDialogChoice'>,
  { requireStartupDialog }: { requireStartupDialog?: string }
): ((ptyId?: string) => void) | undefined {
  if (requireStartupDialog === undefined) {
    return undefined
  }
  return (ptyId) => {
    if (!ptyId || !runtime.claimStartupDialogChoice(ptyId, requireStartupDialog)) {
      throw new Error('terminal_guard_not_writable')
    }
  }
}

/** A send that failed after some of its bytes went out: what arrived is unknown, so it is never reported as refused. */
export function partiallyWrittenSend(handle: string) {
  return {
    send: {
      handle,
      accepted: false,
      bytesWritten: 0,
      writeSettlement: writeUnverifiable('partial_write', true)
    }
  }
}

/** A send's afterWrite that also notes that bytes went out. */
export function trackSendWrites(afterWrite: (() => Promise<void>) | undefined) {
  const writes = {
    any: false,
    afterWrite: async (): Promise<void> => {
      writes.any = true
      await afterWrite?.()
    }
  }
  return writes
}
