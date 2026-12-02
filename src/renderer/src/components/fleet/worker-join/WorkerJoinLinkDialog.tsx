import { useState } from 'react'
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
  type HostTrustTier
} from '../../../../../shared/orchestration/hosts/host-registry-contract'
import type { WorkerJoinLinkCreateResult } from '../../../../../shared/orchestration/worker-join/worker-join-contract'
import {
  JOIN_LINK_TTL_CHOICES_SECONDS,
  joinLinkTtlLabel
} from '../../../../../shared/orchestration/fleet-dashboard/worker-join-display'
import { FleetDialogFrame } from '../FleetDialogFrame'
import { WorkerJoinLinkResult } from './WorkerJoinLinkResult'
import { trustTierLabel } from './worker-join-labels'
import type { WorkerJoin } from './use-worker-join'

/** Mints a single-use link for one machine; the result shows it once (masked, copy, QR). */
export function WorkerJoinLinkDialog({
  join,
  onClose
}: {
  join: WorkerJoin
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [label, setLabel] = useState('')
  const [trust, setTrust] = useState<HostTrustTier>('restricted')
  const [ttl, setTtl] = useState<number>(JOIN_LINK_TTL_CHOICES_SECONDS[0])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<WorkerJoinLinkCreateResult | null>(null)
  if (result) {
    return <WorkerJoinLinkResult result={result} onClose={onClose} />
  }
  return (
    <FleetDialogFrame
      title={t('fleet.join.dialog.title', 'Generate worker join link')}
      description={t(
        'fleet.join.dialog.description',
        'A machine that runs Orca joins this coordinator as a worker with this link. It works once and only until it expires.'
      )}
      confirmLabel={t('fleet.join.dialog.confirm', 'Generate')}
      busy={busy}
      onClose={onClose}
      onConfirm={() => {
        setBusy(true)
        void join
          .createLink({
            kind: 'host',
            label: label.trim() || undefined,
            trust,
            ttlSeconds: ttl
          })
          .then((created) => {
            setBusy(false)
            if (created) {
              setResult(created)
            }
          })
      }}
    >
      <div className="grid gap-3">
        <label className="grid gap-1 text-sm">
          <span>{t('fleet.join.dialog.label', 'Label (optional)')}</span>
          <Input
            value={label}
            maxLength={80}
            placeholder={t('fleet.join.dialog.labelPlaceholder', 'build box')}
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>
        <div className="grid gap-1 text-sm">
          <span>{t('fleet.join.dialog.trust', 'Starts at trust')}</span>
          <Select value={trust} onValueChange={(value) => setTrust(readTrust(value))}>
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
        <div className="grid gap-1 text-sm">
          <span>{t('fleet.join.dialog.ttl', 'Valid for')}</span>
          <Select value={String(ttl)} onValueChange={(value) => setTtl(Number(value))}>
            <SelectTrigger aria-label={t('fleet.join.dialog.ttl', 'Valid for')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {JOIN_LINK_TTL_CHOICES_SECONDS.map((seconds) => (
                <SelectItem key={seconds} value={String(seconds)}>
                  {joinLinkTtlLabel(t, seconds)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </FleetDialogFrame>
  )
}

function readTrust(value: string): HostTrustTier {
  return HOST_TRUST_TIERS.find((tier) => tier === value) ?? 'restricted'
}
