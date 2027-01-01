import { defineMethod } from '../../core'
import type { NeedsYouListResult } from '../../../../../shared/needs-you/needs-you-queue'
import { listNeedsYouOnHost } from '../../../needs-you/needs-you-host-list'

export const NEEDS_YOU_METHODS = [
  defineMethod({
    name: 'needsYou.list',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { runtime }): Promise<NeedsYouListResult> => {
      const { host, agents, bots } = runtime.parts
      return {
        entries: await listNeedsYouOnHost({
          getAgentStatusSnapshotFn: host.getAgentStatusSnapshotFn,
          agentTransitions: agents.agentTransitions,
          bots: bots.records,
          botItems: bots.botItems,
          botAccessWatch: bots.botAccessWatch
        })
      }
    }
  })
]
