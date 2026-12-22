import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { getDefaultSettings } from '../../../../../../shared/orca-profiles/constants'
import type { NativeChatFollowUpBehavior } from '../../../../../../shared/native-chat/input/composer/native-chat-follow-up-behavior'
import type { SessionOptionsSurface } from '../../../../../../shared/native-chat/input/native-chat-session-options'
import { NativeChatComposerActions } from './NativeChatComposerActions'

const noop = (): void => {}
const noOptions: SessionOptionsSurface = {
  getSnapshot: () => [],
  subscribe: () => noop,
  setOption: async () => ({ snapshot: [] }),
  invokeAction: async () => ({ snapshot: [] })
}
const paint = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

function sendTooltipFixture(enterToSend: boolean, alternateSend?: NativeChatFollowUpBehavior) {
  return defineFixture({
    width: 520,
    store: {
      settings: { ...getDefaultSettings('/home/fixture'), nativeChatEnterToSend: enterToSend }
    },
    render: () => (
      <div className="pt-16">
        <div
          data-composer-field
          className="native-chat-appearance rounded-xl border border-chat-composer-border bg-chat-composer-surface p-1.5"
        >
          <NativeChatComposerActions
            attachDisabled={false}
            dictationDisabled
            sendDisabled={false}
            hasDraft
            isWorking={alternateSend !== undefined}
            isDictating={false}
            isDictationHoldMode={false}
            alternateSend={alternateSend}
            onAttach={noop}
            onDictationToggle={noop}
            onDictationHoldStart={noop}
            onDictationHoldEnd={noop}
            onSend={noop}
            sessionOptionsSurface={noOptions}
            sessionOptionsSnapshot={[]}
            agent="claude"
          />
        </div>
      </div>
    ),
    interact: async (frame) => {
      const send = Array.from(frame.querySelectorAll<HTMLButtonElement>('button')).at(-1)!
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
      send.focus()
      let content: HTMLElement | null = null
      for (let attempt = 0; attempt < 60 && !content; attempt += 1) {
        await paint()
        content = document.querySelector<HTMLElement>('[data-slot="tooltip-content"]')
      }
      if (!content) {
        throw new Error('Send must show its shortcut on focus')
      }
      await Promise.allSettled(content.getAnimations().map((animation) => animation.finished))
    }
  })
}

export const enterSends = sendTooltipFixture(true)
export const enterSendsWithQueue = sendTooltipFixture(true, 'queue')
export const modEnterSends = sendTooltipFixture(false)
