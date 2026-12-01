import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import {
  HOST_TRUST_TIERS,
  WORK_WEIGHTS
} from '../../../../../shared/orchestration/hosts/host-registry-contract'
import { FleetDialogFrame } from '../FleetDialogFrame'
import {
  EMPTY_JOINABLE_POOL_FORM,
  readJoinablePoolForm,
  type JoinablePoolForm
} from '../../../../../shared/orchestration/fleet-dashboard/joinable-pool-form'
import { trustTierLabel, workWeightLabel } from './worker-join-labels'
import type { WorkerJoin } from './use-worker-join'

type TextField = Exclude<keyof JoinablePoolForm, 'accepts' | 'trust'>

/** A pool whose members deploy themselves (the downloaded chart) and join with its link. */
export function JoinablePoolDialog({
  join,
  onClose
}: {
  join: WorkerJoin
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [form, setForm] = useState<JoinablePoolForm>(EMPTY_JOINABLE_POOL_FORM)
  const [busy, setBusy] = useState(false)
  const read = readJoinablePoolForm(form)
  const set = (patch: Partial<JoinablePoolForm>): void => setForm((prev) => ({ ...prev, ...patch }))
  const setText = (key: TextField, value: string): void =>
    setForm((prev) => {
      const next = { ...prev }
      next[key] = value
      return next
    })
  const field = (key: TextField, label: string, hint?: string): React.JSX.Element => (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      <Input
        value={form[key]}
        aria-invalid={!read.ok && read.field === fieldOfSchema(key) ? true : undefined}
        onChange={(event) => setText(key, event.target.value)}
      />
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  )
  return (
    <FleetDialogFrame
      title={t('fleet.join.pool.title', 'Create joinable pool')}
      description={t(
        'fleet.join.pool.description',
        'Members run where you deploy them (for example the downloaded Helm chart) and join this coordinator with the pool link. Each member takes one seat.'
      )}
      confirmLabel={t('fleet.join.pool.confirm', 'Create pool')}
      busy={busy}
      disabled={!read.ok}
      onClose={onClose}
      onConfirm={() => {
        if (!read.ok) {
          return
        }
        setBusy(true)
        void join.createPool(read.pool).then((created) => {
          setBusy(false)
          if (created) {
            onClose()
          }
        })
      }}
    >
      <div className="scrollbar-sleek grid max-h-[60vh] gap-3 overflow-y-auto pr-1">
        {field(
          'name',
          t('fleet.join.pool.name', 'Name'),
          t('fleet.join.pool.nameHint', 'Lowercase letters, digits and dashes.')
        )}
        <div className="grid grid-cols-2 gap-3">
          {field('maxMembers', t('fleet.join.pool.maxMembers', 'Max members (seats)'))}
          {field('memberMaxWorkers', t('fleet.join.pool.memberMaxWorkers', 'Workers per member'))}
        </div>
        <div className="grid gap-1 text-sm">
          <span>{t('fleet.join.pool.accepts', 'Accepts')}</span>
          <div className="flex gap-4">
            {WORK_WEIGHTS.map((weight) => (
              <label key={weight} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={form.accepts.includes(weight)}
                  onCheckedChange={(checked) =>
                    set({
                      accepts:
                        checked === true
                          ? [...form.accepts.filter((w) => w !== weight), weight]
                          : form.accepts.filter((w) => w !== weight)
                    })
                  }
                />
                {workWeightLabel(t, weight)}
              </label>
            ))}
          </div>
        </div>
        <div className="grid gap-1 text-sm">
          <span>{t('fleet.join.dialog.trust', 'Starts at trust')}</span>
          <Select
            value={form.trust}
            onValueChange={(value) =>
              set({ trust: HOST_TRUST_TIERS.find((tier) => tier === value) ?? 'restricted' })
            }
          >
            <SelectTrigger aria-label={t('fleet.join.dialog.trust', 'Starts at trust')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HOST_TRUST_TIERS.map((tier) => (
                <SelectItem key={tier} value={tier}>
                  {trustTierLabel(t, tier)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {field(
          'labels',
          t('fleet.join.pool.labels', 'Labels'),
          t('fleet.join.pool.labelsHint', 'key=value, separated by commas.')
        )}
        <div className="grid grid-cols-3 gap-3">
          {field('cpu', t('fleet.join.pool.cpu', 'CPU per member'))}
          {field('memoryGib', t('fleet.join.pool.memory', 'RAM (GiB)'))}
          {field('ephemeralGib', t('fleet.join.pool.ephemeral', 'Scratch (GiB)'))}
        </div>
        {field(
          'image',
          t('fleet.join.pool.image', 'Image'),
          t('fleet.join.pool.imageHint', 'repository@sha256:… (a digest, not a tag).')
        )}
        {field('namespace', t('fleet.join.pool.namespace', 'Namespace'))}
        <div className="grid grid-cols-2 gap-3">
          {field('storageClass', t('fleet.join.pool.storageClass', 'Storage class (optional)'))}
          {field('storageGib', t('fleet.join.pool.storage', 'Volume (GiB)'))}
        </div>
      </div>
    </FleetDialogFrame>
  )
}

/** The schema's field a form field feeds, for marking it invalid. */
function fieldOfSchema(key: TextField): string {
  switch (key) {
    case 'cpu':
    case 'memoryGib':
    case 'ephemeralGib':
      return 'size'
    default:
      return key
  }
}
