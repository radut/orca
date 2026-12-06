import { expect, it } from 'vitest'
import Database from '../../sqlite/sync-database'
import type { AgentJournalMessageItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { codexProviderHandle } from '../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle-encoding'
import { agentSessionSendBodyFingerprint } from '../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { ensureAgentSessionAttachmentClaimTables } from '../agent-session-attachments/agent-session-attachment-claims'
import { applyJournalDomainItem } from './journal-domain-item'
import { migrateJournalDomainSchema } from './journal-domain-schema'
import { applyJournalDomainSubmission } from './journal-domain-submission-admission'

const target = { sessionId: 'chat', epoch: 'epoch' }
const now = 1_800_000_000_000
const message = (text: string): AgentJournalMessageItem => ({
  kind: 'message',
  role: 'user',
  blocks: [{ type: 'text', text }]
})

// Claude Code delivers prompts queued during a turn as one user record joined by newlines.
it.each(['\n', '\n\n'])('one merged provider record accepts each queued send (%j)', (joiner) => {
  const db = new Database(':memory:')
  migrateJournalDomainSchema(db)
  ensureAgentSessionAttachmentClaimTables(db)
  db.prepare(`INSERT INTO journal_chat_state(session_id,workspace_id,epoch,last_sequence,highest_fence)
    VALUES('chat','workspace','epoch',0,1)`).run()
  const facts = {
    identity: {
      sessionId: 'chat',
      workspaceId: 'workspace',
      hostId: 'host',
      agent: 'claude' as const,
      providerHandle: codexProviderHandle('thread')
    }
  }
  const texts = ['first ask', 'second ask\nwith a second line', 'third ask', 'never sent']
  db.exec('BEGIN IMMEDIATE')
  texts.forEach((text, index) => {
    const body = message(text)
    applyJournalDomainSubmission(
      db,
      ':memory:',
      target,
      {
        kind: 'submission',
        input: {
          clientMessageId: `send-${index}`,
          body,
          payloadFingerprint: agentSessionSendBodyFingerprint('chat', body),
          fence: 1,
          origin: 'client',
          source: { kind: 'user' }
        }
      },
      facts,
      now + index
    )
  })
  const commit = applyJournalDomainItem(
    db,
    target,
    {
      kind: 'item',
      identity: { provider: 'claude', sessionId: 'provider-session', uuid: 'merged' },
      body: message(texts.slice(0, 3).join(joiner)),
      options: { fence: 1, turnScope: { kind: 'thread' } }
    },
    now + 10
  )
  db.exec('COMMIT')
  expect(commit.receipts.map((receipt) => receipt.clientMessageId)).toEqual([
    'send-0',
    'send-1',
    'send-2'
  ])
})
