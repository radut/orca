import { useState, type ReactNode } from 'react'
import { ListRow } from '../components/list/ListGroup'
import { MobileSwitch } from '../components/controls/MobileSwitch'
import { PickerModal, type PickerOption } from '../components/sheets/PickerModal'
import { TextInputModal } from '../components/sheets/TextInputModal'
import { SettingsSection } from './settings-screen-frame'

/** One setting row of a computer's settings screen; a row without a value is one the computer doesn't accept. */
export type HostSettingRow =
  | {
      kind: 'switch'
      id: string
      title: string
      subtitle?: string
      value: boolean | undefined
      onChange: (next: boolean) => void
    }
  | {
      kind: 'choice'
      id: string
      title: string
      subtitle?: string
      value: string | undefined
      options: PickerOption<string>[]
      onChange: (next: string) => void
    }
  | {
      kind: 'text'
      id: string
      title: string
      subtitle?: string
      value: string | undefined
      /** What the row shows for an empty value, e.g. "Default". */
      emptyLabel: string
      message?: string
      placeholder?: string
      /** Spaces are part of the value, e.g. word separators. */
      keepWhitespace?: boolean
      onChange: (next: string) => void
    }

export type HostSettingGroup = {
  id: string
  title?: string
  footer?: string
  rows: HostSettingRow[]
}

type OpenRow = Extract<HostSettingRow, { kind: 'choice' | 'text' }>

function choiceLabel(row: Extract<HostSettingRow, { kind: 'choice' }>): string | undefined {
  return row.options.find((option) => option.value === row.value)?.label ?? row.value
}

function SettingRow({ row, onOpen }: { row: HostSettingRow; onOpen: (row: OpenRow) => void }) {
  if (row.kind === 'switch') {
    return (
      <ListRow
        title={row.title}
        subtitle={row.subtitle}
        wrapTitle
        accessory={
          <MobileSwitch
            accessibilityLabel={row.title}
            value={row.value === true}
            onValueChange={row.onChange}
            testID={`host-setting-${row.id}`}
          />
        }
      />
    )
  }
  return (
    <ListRow
      title={row.title}
      subtitle={row.subtitle}
      value={row.kind === 'choice' ? choiceLabel(row) : row.value || row.emptyLabel}
      picker={row.kind === 'choice'}
      navigates={row.kind === 'text'}
      onPress={() => onOpen(row)}
      testID={`host-setting-${row.id}`}
    />
  )
}

/** Renders groups of a computer's settings as sections, hiding rows and groups it doesn't report. */
export function useHostSettingSections({
  groups,
  hostName,
  first = false
}: {
  groups: readonly HostSettingGroup[]
  hostName?: string
  /** These are the screen's first sections. */
  first?: boolean
}): { sections: ReactNode; overlays: ReactNode; hasRows: boolean } {
  const [open, setOpen] = useState<OpenRow | null>(null)
  const visible = groups
    .map((group) => ({ ...group, rows: group.rows.filter((row) => row.value !== undefined) }))
    .filter((group) => group.rows.length > 0)
  // Read the open row's current copy, so a value the computer answered with shows as picked.
  const current = open
    ? visible.flatMap((group) => group.rows).find((row) => row.id === open.id)
    : undefined
  const choice = current?.kind === 'choice' ? current : null
  const text = current?.kind === 'text' ? current : null
  const sections = visible.map((group, index) => (
    <SettingsSection
      key={group.id}
      first={first && index === 0}
      title={group.title}
      footer={group.footer}
    >
      {group.rows.map((row) => (
        <SettingRow key={row.id} row={row} onOpen={setOpen} />
      ))}
    </SettingsSection>
  ))
  const overlays = (
    <>
      <PickerModal<string>
        visible={choice !== null}
        title={choice?.title ?? ''}
        subtitle={hostName}
        options={choice?.options ?? []}
        selected={choice?.value ?? ''}
        onSelect={(value) => choice?.onChange(value)}
        onClose={() => setOpen(null)}
      />
      <TextInputModal
        visible={text !== null}
        title={text?.title ?? ''}
        subtitle={hostName}
        message={text?.message}
        defaultValue={text?.value ?? ''}
        placeholder={text?.placeholder}
        allowEmpty
        onSubmit={(value) => {
          setOpen(null)
          text?.onChange(text.keepWhitespace ? value : value.trim())
        }}
        onCancel={() => setOpen(null)}
      />
    </>
  )
  return { sections, overlays, hasRows: visible.length > 0 }
}

/** Number choices for a picker, keeping a value set on the computer selectable. */
export function numberOptions(
  values: readonly number[],
  current: number | undefined,
  label: (value: number) => string
): PickerOption<string>[] {
  const all =
    current === undefined || values.includes(current)
      ? values
      : [...values, current].sort((a, b) => a - b)
  return all.map((value) => ({ value: String(value), label: label(value) }))
}
