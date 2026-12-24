// The host owner's standing instructions ride with a chat's own, but never stop it from starting.
import type { StructuredAgentSessionLogger } from '../../native-chat/agent-session-wire/host/structured-agent-session-logger'
import type { NativeChatVisualsLaunch } from '../../native-chat/conversation-files/native-chat-visuals-delivery'
import { withSharedInstructions } from '../../../shared/agent-instructions/shared-instructions'
import type { AcpLaunchSpec } from './acp-launch-contract'
import type { acpLaunchInstructions } from './acp-instructions'
import { acpInstructionsWithVisuals } from './acp-visuals-instructions'

/** Whether the owner's instructions reach the agent without a file in its folder. */
export function acpTakesSharedInstructions(spec: AcpLaunchSpec): boolean {
  return Boolean(
    spec.instructions && !spec.instructions.placedInFolder && !spec.instructionsInWorkspace
  )
}

/** As `acpInstructionsWithVisuals`, with `owner` after the chat's own text where the agent takes
 *  it. An agent that refuses the combined text starts with its own alone. */
export async function acpInstructionsWithOwner(
  spec: AcpLaunchSpec,
  deps: { dataDirectory: string; logger?: StructuredAgentSessionLogger },
  input: Parameters<typeof acpLaunchInstructions>[2],
  unloadedVisuals: NativeChatVisualsLaunch | null,
  owner: string | null
): ReturnType<typeof acpInstructionsWithVisuals> {
  if (!owner || !acpTakesSharedInstructions(spec)) {
    return acpInstructionsWithVisuals(spec, deps, input, unloadedVisuals)
  }
  try {
    const delivered = await acpInstructionsWithVisuals(
      spec,
      deps,
      { ...input, text: withSharedInstructions(input.text, owner) },
      unloadedVisuals
    )
    // With no text of its own, a chat whose agent turns the session meta down starts without it.
    return !input.text && delivered.launch
      ? { ...delivered, launch: { ...delivered.launch, sessionMetaOptional: true } }
      : delivered
  } catch (error) {
    // Never the text itself: it is the owner's, and logs travel.
    deps.logger?.warn(
      `${spec.agent} cannot take the standing instructions; the chat starts without them`,
      {
        scope: 'sharedInstructions.acp',
        sessionId: input.sessionId,
        error
      }
    )
    return acpInstructionsWithVisuals(spec, deps, input, unloadedVisuals)
  }
}
