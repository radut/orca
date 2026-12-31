import { getDefaultSettings } from '../../../../../../shared/orca-profiles/constants'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { SharedInstructionsSetting } from './SharedInstructionsSetting'

const settings = getDefaultSettings('/Users/test')

function Setting(): React.JSX.Element {
  const current = useAppStoreKey('settings') ?? settings
  return (
    <SharedInstructionsSetting
      hostScope={{ target: { kind: 'local' }, available: true }}
      settings={current}
      updateSettings={() => undefined}
    />
  )
}

export const empty = defineFixture({ width: 720, store: { settings }, render: () => <Setting /> })

export const saved = defineFixture({
  width: 720,
  store: {
    settings: {
      ...settings,
      sharedInstructions: 'Answer briefly.\nNever push without asking.\n回答は簡潔に。'
    }
  },
  render: () => <Setting />
})
