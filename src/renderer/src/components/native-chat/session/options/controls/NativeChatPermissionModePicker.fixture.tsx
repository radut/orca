import { defineFixture } from '../../../../../component-fixtures/component-fixture'
import { NativeChatPermissionModePicker } from './NativeChatPermissionModePicker'

export const managedFullAccess = defineFixture({
  width: 420,
  render: () => (
    <div className="flex h-72 items-end p-2">
      <NativeChatPermissionModePicker
        current="auto"
        modes={['ask', 'accept-edits', 'auto', 'full-access']}
        managedModes={['full-access']}
        agent="claude"
        onSelect={() => {}}
      />
    </div>
  ),
  interact: async (frame) => {
    const trigger = frame.querySelector<HTMLButtonElement>('button')
    trigger?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    trigger?.click()
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
})
