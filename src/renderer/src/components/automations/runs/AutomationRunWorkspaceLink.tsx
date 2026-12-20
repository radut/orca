import { ArrowUpRight } from 'lucide-react'
import { isRowActivationKey } from '@/lib/list-interaction/list-row-interaction'

/** The run's workspace name in the identity line; it opens the workspace when it has an action. */
export function AutomationRunWorkspaceLink({
  workspaceName,
  actionLabel,
  onOpen
}: {
  workspaceName: string
  actionLabel: string | null | undefined
  onOpen: () => void
}): React.JSX.Element {
  if (!actionLabel) {
    return <span className="wrap-anywhere">{workspaceName}</span>
  }
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={workspaceName === actionLabel ? actionLabel : `${workspaceName}, ${actionLabel}`}
      className="cursor-pointer rounded-sm box-decoration-clone wrap-anywhere text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (isRowActivationKey(event)) {
          event.preventDefault()
          if (!event.repeat) {
            onOpen()
          }
        }
      }}
    >
      {workspaceName}
      {'\u2060'}
      <ArrowUpRight
        aria-hidden="true"
        className="ml-0.5 inline size-3 align-[-0.125em] text-muted-foreground"
      />
      {'\u2060'}
    </span>
  )
}
