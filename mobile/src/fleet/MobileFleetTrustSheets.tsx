import { ConfirmModal } from '../components/sheets/ConfirmModal'
import { PickerModal } from '../components/sheets/PickerModal'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import {
  HOST_TRUST_TIERS,
  type HostTrustTier
} from '../../../src/shared/orchestration/hosts/host-registry-contract'
import { fleetTrustChoice } from '../../../src/shared/orchestration/fleet-dashboard/fleet-dashboard-text'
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
        title={host ? t('fleet.trustDialog.title', 'Trust in {{name}}', { name: host.name }) : ''}
        options={HOST_TRUST_TIERS.map((tier) => {
          const choice = fleetTrustChoice(t, tier)
          return { value: tier, label: choice.label, subtitle: choice.help }
        })}
        selected={host?.trust ?? 'none'}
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
            ? t('fleet.trustDialog.ownerTitle', 'Give {{name}} owner trust?', { name: host.name })
            : ''
        }
        message={
          host
            ? t(
                'fleet.trustDialog.ownerConfirm',
                'Owner trust gives {{name}} full access, lent logins included. Give it only to a machine you control.',
                { name: host.name }
              )
            : undefined
        }
        confirmLabel={t('fleet.trustDialog.giveOwner', 'Give full access')}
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
