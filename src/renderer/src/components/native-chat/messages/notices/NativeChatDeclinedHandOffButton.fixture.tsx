import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { agentSessionFailureFact } from '../../../../../../shared/agent-session/failures/agent-session-failure'
import { agentSessionFailureWords } from '../../../../../../shared/agent-session/failures/agent-session-failure-words'
import { NativeChatNoticeRow } from './NativeChatNoticeRow'
import { NativeChatHandOffContext } from './native-chat-hand-off-context'

const HAND_OFF = { open: () => {}, busy: false }

export const declinedTurn = defineFixture({
  width: 520,
  render: () => (
    <NativeChatHandOffContext.Provider value={HAND_OFF}>
      <div className="native-chat-appearance p-4">
        <NativeChatNoticeRow
          agentName="Claude"
          block={{
            type: 'text',
            tone: 'error',
            ...agentSessionFailureWords(agentSessionFailureFact('providerSafetyStopped'), {
              agentName: 'Claude',
              surface: 'row'
            })
          }}
        />
      </div>
    </NativeChatHandOffContext.Provider>
  )
})
