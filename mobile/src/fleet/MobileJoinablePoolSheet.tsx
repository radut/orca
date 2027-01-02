import { useState } from 'react'
import { ScrollView } from 'react-native'
import { BottomDrawer } from '../components/bottom-drawer/BottomDrawer'
import { SheetHeader } from '../components/nav-bar/SheetHeader'
import { TextField } from '../components/composer-input/TextField'
import { SettingsNote } from '../settings/settings-screen-frame'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { JoinablePoolInput } from '../../../src/shared/orchestration/worker-join/worker-join-contract'
import {
  EMPTY_JOINABLE_POOL_FORM,
  readJoinablePoolForm,
  type JoinablePoolForm
} from '../../../src/shared/orchestration/fleet-dashboard/joinable-pool-form'

type TextKey = Exclude<keyof JoinablePoolForm, 'accepts' | 'trust'>

/** Create joinable pool on the phone: the desktop's fields, light and heavy work, restricted trust. */
export function MobileJoinablePoolSheet({
  visible,
  onClose,
  onCreate
}: {
  visible: boolean
  onClose: () => void
  onCreate: (pool: JoinablePoolInput) => Promise<boolean>
}) {
  const t = useMobileTranslation()
  const [form, setForm] = useState<JoinablePoolForm>(EMPTY_JOINABLE_POOL_FORM)
  const [busy, setBusy] = useState(false)
  const read = readJoinablePoolForm(form)
  const setText = (key: TextKey, value: string) =>
    setForm((prev) => {
      const next = { ...prev }
      next[key] = value
      return next
    })
  const fields: [TextKey, string, boolean][] = [
    ['name', t('fleet.join.pool.name', 'Name'), false],
    ['maxMembers', t('fleet.join.pool.maxMembers', 'Max members (seats)'), true],
    ['memberMaxWorkers', t('fleet.join.pool.memberMaxWorkers', 'Workers per member'), true],
    ['cpu', t('fleet.join.pool.cpu', 'CPU per member'), true],
    ['memoryGib', t('fleet.join.pool.memory', 'RAM (GiB)'), true],
    ['ephemeralGib', t('fleet.join.pool.ephemeral', 'Scratch (GiB)'), true],
    ['image', t('fleet.join.pool.image', 'Image'), false],
    ['namespace', t('fleet.join.pool.namespace', 'Namespace'), false],
    ['storageClass', t('fleet.join.pool.storageClass', 'Storage class (optional)'), false],
    ['storageGib', t('fleet.join.pool.storage', 'Volume (GiB)'), true],
    ['labels', t('fleet.join.pool.labels', 'Labels'), false]
  ]
  return (
    <BottomDrawer visible={visible} onClose={onClose}>
      <SheetHeader
        title={t('fleet.join.pool.title', 'Create joinable pool')}
        leading={{ label: t('common.cancel', 'Cancel'), onPress: onClose }}
        trailing={{
          label: t('fleet.join.pool.confirm', 'Create pool'),
          disabled: !read.ok,
          busy,
          onPress: () => {
            if (!read.ok) {
              return
            }
            setBusy(true)
            void onCreate(read.pool).then((created) => {
              setBusy(false)
              if (created) {
                setForm(EMPTY_JOINABLE_POOL_FORM)
                onClose()
              }
            })
          }
        }}
      />
      <ScrollView keyboardShouldPersistTaps="handled">
        {fields.map(([key, label, numeric]) => (
          <TextField
            key={key}
            label={label}
            value={form[key]}
            onChangeText={(value) => setText(key, value)}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType={numeric ? 'decimal-pad' : 'default'}
          />
        ))}
        <SettingsNote>
          {t(
            'fleet.join.pool.mobileHint',
            'Image as repository@sha256:… (a digest). Labels as key=value, separated by commas. Download the chart archive from the desktop.'
          )}
        </SettingsNote>
      </ScrollView>
    </BottomDrawer>
  )
}
