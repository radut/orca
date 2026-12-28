import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SHARED_INSTRUCTIONS_CHAT_FOLDER_ONLY_AGENTS } from '#shared/agent-instructions/shared-instructions'
import { ACP_LAUNCH_SPECS, acpLaunchSpecFor } from '../../agent-acp/acp-launch-registry'
import {
  acpInstructionsWithOwner,
  acpTakesSharedInstructions
} from './acp-shared-instructions-launch'

describe('acpTakesSharedInstructions', () => {
  // Settings names these agents as the ones whose chats never get the owner's instructions.
  it('refuses exactly the agents Settings lists as reading only project files', () => {
    const refused = ACP_LAUNCH_SPECS.filter((spec) => !acpTakesSharedInstructions(spec))
      .map((spec) => spec.agent)
      .sort()
    // Muse chats run over MSP (#87514), which takes no owner instructions either.
    const listed = SHARED_INSTRUCTIONS_CHAT_FOLDER_ONLY_AGENTS.filter((agent) => agent !== 'muse')
    expect(refused).toEqual([...listed].sort())
  })
})

describe('acpInstructionsWithOwner', () => {
  it("starts a chat without the owner's text when the agent cannot take it", async () => {
    const copilot = acpLaunchSpecFor('copilot')
    if (!copilot) {
      throw new Error('copilot launch spec missing')
    }
    const root = await mkdtemp(join(tmpdir(), 'orca-owner,comma-'))
    try {
      // Copilot's instructions folder list is comma-separated, so a data folder with a comma is refused.
      const delivered = await acpInstructionsWithOwner(
        copilot,
        { dataDirectory: root },
        { sessionId: 'chat-1', text: null, env: {}, cwd: root },
        null,
        'Answer briefly.'
      )
      expect(delivered.launch).toBeNull()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
