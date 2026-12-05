import { ConfirmModal } from '../components/sheets/ConfirmModal'
import { PickerModal } from '../components/sheets/PickerModal'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { HostTrustTier } from '../../../src/shared/orchestration/hosts/host-registry-contract'
import {
  FLEET_TRUST_CHOICES,
  fleetTrustChoice
} from '../../../src/shared/orchestration/fleet-dashboard/fleet-dashboard-text'
import type { MobileFleetActions } from './use-mobile-fleet-actions'

/** The owner's trust in a host; giving owner trust is confirmed first. */
export function MobileFleetTrustSheets({ actions }: { actions: MobileFleetActions }) {
  const t = useMobileTranslation()
  const { sheet, close, setSheet } = actions
  const host = sheet?.kind === 'trust' || sheet?.kind === 'trustOwner' ? sheet.host : null
  return (
    <>
      <PickerModal<HostTrustTier>
        visible={sheet?.kind === 'trust'}
        title={
          host
            ? t('fleet.trustDialog.signInTitle', 'How agents sign in on {{name}}', {
                name: host.name
              })
            : ''
        }
        options={FLEET_TRUST_CHOICES.map((tier) => {
          const choice = fleetTrustChoice(t, tier)
          return { value: tier, label: choice.label, subtitle: choice.help }
        })}
        selected={host?.trust ?? 'none'}
        subtitle={host?.trust === 'none' ? fleetTrustChoice(t, 'none').help : undefined}
        onClose={close}
        onSelect={(tier) => {
          if (sheet?.kind !== 'trust' || tier === sheet.host.trust) {
            close()
          } else if (tier === 'owner') {
            setSheet({ kind: 'trustOwner', host: sheet.host })
          } else {
            void actions.setTrust(sheet.host, tier)
            close()
          }
        }}
      />
      <ConfirmModal
        visible={sheet?.kind === 'trustOwner'}
        title={
          host
            ? t('fleet.trustDialog.lendTitle', 'Lend this coordinator’s logins to {{name}}?', {
                name: host.name
              })
            : ''
        }
        message={
          host
            ? t(
                'fleet.trustDialog.lendConfirm',
                'Logins from coordinator gives {{name}} full access, this coordinator’s logins included. Choose it only for a machine you control.',
                { name: host.name }
              )
            : undefined
        }
        confirmLabel={t('fleet.trustDialog.lendLogins', 'Lend logins')}
        onCancel={close}
        onConfirm={() => {
          if (sheet?.kind === 'trustOwner') {
            void actions.setTrust(sheet.host, 'owner')
          }
          close()
        }}
      />
    </>
  )
}
