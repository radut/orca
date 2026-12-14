import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  HOST_TRUST_TIERS,
  type HostTrustTier
} from '../../../../shared/orchestration/hosts/host-registry-contract'
import type { FleetHost } from '../../../../shared/orchestration/fleet-dashboard/fleet-dashboard-contract'
import { fleetTrustChoice } from '../../../../shared/orchestration/fleet-dashboard/fleet-dashboard-text'
import { FleetDialogFrame } from './FleetDialogFrame'
import type { FleetActions } from './use-fleet-actions'

/** The owner's trust in a host; owner trust needs a second look before it is given. */
export function FleetTrustDialog({
  host,
  actions
}: {
  host: FleetHost
  actions: FleetActions
}): React.JSX.Element {
  const t = useTranslate()
  const [tier, setTier] = useState<HostTrustTier>(host.trust)
  const [busy, setBusy] = useState(false)
  const givesOwner = tier === 'owner' && host.trust !== 'owner'
  return (
    <FleetDialogFrame
      title={t('fleet.trustDialog.title', 'Trust in {{name}}', { name: host.name })}
      description={
        givesOwner
          ? t(
              'fleet.trustDialog.ownerConfirm',
              'Owner trust gives {{name}} full access, lent logins included. Give it only to a machine you control.',
              { name: host.name }
            )
          : undefined
      }
      confirmLabel={
        givesOwner
          ? t('fleet.trustDialog.giveOwner', 'Give full access')
          : t('fleet.dialog.save', 'Save')
      }
      busy={busy}
      disabled={tier === host.trust}
      onClose={actions.closeDialog}
      onConfirm={() => {
        setBusy(true)
        void actions
          .run('orchestration.hostSet', { host: host.environmentId, trust: tier })
          .then(() => actions.closeDialog())
      }}
    >
      <RadioGroup
        value={tier}
        onValueChange={(value) => {
          const next = HOST_TRUST_TIERS.find((tier) => tier === value)
          if (next) {
            setTier(next)
          }
        }}
        aria-label={t('fleet.trustDialog.label', 'Trust')}
      >
        {HOST_TRUST_TIERS.map((value) => {
          const choice = fleetTrustChoice(t, value)
          return (
            <label key={value} className="flex cursor-pointer items-start gap-2 text-sm">
              <RadioGroupItem value={value} className="mt-0.5" />
              <span className="grid gap-0.5">
                <span>{choice.label}</span>
                <span className="text-xs text-muted-foreground">{choice.help}</span>
              </span>
            </label>
          )
        })}
      </RadioGroup>
    </FleetDialogFrame>
  )
}
