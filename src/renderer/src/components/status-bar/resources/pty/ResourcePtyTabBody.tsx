import type { ComponentProps } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { ResourcePtyPanel } from './ResourcePtyPanel'

/** The PTYs tab: this computer's terminals, or a note that another host's are not listed yet. */
export function ResourcePtyTabBody({
  remoteHostLabel,
  ...panel
}: ComponentProps<typeof ResourcePtyPanel> & { remoteHostLabel: string | null }) {
  const t = useTranslate()
  if (remoteHostLabel === null) {
    return <ResourcePtyPanel {...panel} />
  }
  return (
    <p className="px-3 py-3 text-xs text-muted-foreground">
      {t(
        'resourceManager.pty.localOnly',
        'PTYs on {{host}} are not listed here yet; this tab covers this computer only.',
        { host: remoteHostLabel }
      )}
    </p>
  )
}
