import { LayoutGrid } from 'lucide-react'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { useAgentBucketCounts } from '@/components/dashboard/bucket-counts/useAgentBucketCounts'
import { SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME } from '@/components/sidebar/chrome/sidebar-nav-controls'

/** The Agent wall's sidebar row, with how many agents are waiting on the user. */
export default function AgentWallSidebarEntry(): React.JSX.Element {
  const t = useTranslate()
  const active = useAppStoreKey('activeView', (activeView) => activeView === 'agents')
  const waiting = useAgentBucketCounts().attention
  const label = t('agentWall.title', 'Agent wall')
  return (
    <button
      type="button"
      onClick={appStoreActions.openAgentWallPage}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium tracking-tight transition-colors',
        active
          ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
          : 'text-worktree-sidebar-foreground/60 hover:bg-worktree-sidebar-foreground/8'
      )}
    >
      <LayoutGrid
        className={cn('size-4 shrink-0', !active && SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME)}
        strokeWidth={active ? 2.25 : 1.75}
      />
      <span className="flex-1">{label}</span>
      {waiting > 0 ? (
        <span
          aria-label={t('agentWall.sidebar.waiting', '{{count}} need you', {
            count: waiting,
            defaultValue_one: '{{count}} needs you'
          })}
          className="inline-flex items-center gap-1 text-[10px] tabular-nums text-worktree-sidebar-foreground/55"
        >
          <AgentQuestionIcon className="size-2.5" />
          {waiting}
        </span>
      ) : null}
    </button>
  )
}
