import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NativeChatSendLaterButton } from './NativeChatSendLaterButton'

export const menuOpen = defineFixture({
  width: 360,
  render: () => (
    <div className="flex h-72 items-end justify-end p-4">
      <NativeChatSendLaterButton onSendLater={() => {}} />
    </div>
  ),
  interact: async (frame) => {
    frame
      .querySelector('[data-native-chat-send-later]')
      ?.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })
      )
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
})
