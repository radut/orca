import React from 'react'
import { Link2, Link2Off } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { formatPortShareExpiry } from '@/lib/workspace-ports/port-share-actions'
import type { PortShare } from '../../../../../shared/workspace/ports/port-share-link'

/** A shared port's line: until when its link works, and Stop Sharing. */
export function PortShareStatus({
  share,
  onRevoke
}: {
  share: PortShare
  onRevoke: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const revokeLabel = t('workspacePorts.share.revoke', 'Stop Sharing')
  return (
    <div className="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground">
      <Link2 size={11} className="shrink-0" />
      <span className="truncate">
        {t('workspacePorts.share.until', 'Shared until {{time}}', {
          time: formatPortShareExpiry(share.expiresAt)
        })}
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost-muted-destructive"
            size="icon-xs"
            className="size-4"
            onClick={(event) => {
              event.stopPropagation()
              onRevoke()
            }}
            aria-label={revokeLabel}
          >
            <Link2Off size={11} />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {revokeLabel}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

export function PortShareMenuItem({
  className,
  shared,
  onShare,
  onRevoke
}: {
  className: string
  shared: boolean
  onShare: () => void
  onRevoke: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      <ContextMenuItem className={className} onSelect={onShare}>
        <Link2 size={13} />
        {shared
          ? t('workspacePorts.share.copyAgain', 'Copy Share Link')
          : t('workspacePorts.share.create', 'Share Link')}
      </ContextMenuItem>
      {shared && (
        <ContextMenuItem className={className} onSelect={onRevoke}>
          <Link2Off size={13} />
          {t('workspacePorts.share.revoke', 'Stop Sharing')}
        </ContextMenuItem>
      )}
    </>
  )
}
