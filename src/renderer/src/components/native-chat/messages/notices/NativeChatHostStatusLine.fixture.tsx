import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { NativeChatHostStatusLine } from './NativeChatHostStatusLine'
import { NativeChatTurnStopContext } from './native-chat-turn-stop-context'

function noStop(): void {}

export const repeatedToolCall = defineFixture({
  width: 600,
  render: () => (
    <NativeChatTurnStopContext.Provider value={noStop}>
      <div className="native-chat-appearance bg-chat-pane p-4">
        <NativeChatHostStatusLine presentation="repeated-tool-call" tone="warning" />
      </div>
    </NativeChatTurnStopContext.Provider>
  )
})

export const repeatedToolCallStopped = defineFixture({
  width: 600,
  render: () => (
    <div className="native-chat-appearance bg-chat-pane p-4">
      <NativeChatHostStatusLine presentation="repeated-tool-call" tone="warning" />
    </div>
  )
})
