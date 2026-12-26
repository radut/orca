import { useRef } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { RailPageSearch } from '@/components/rail-page/RailPageSearch'
import {
  RailPageFilterButton,
  RailPageToolbar,
  RailPageViews
} from '@/components/rail-page/RailPageToolbar'
import { FilterOptionCount } from '@/components/dashboard/board/FilterOptionCount'
import type { FilterOption } from '@/components/dashboard/board/agent-dashboard-filter-options'
import { useTranslate } from '@/i18n/use-translate'
import type { DashboardBucket } from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import { useAgentWallStateLabel } from './AgentWallTile'

export type AgentWallStateFilter = 'all' | DashboardBucket

const STATE_VIEWS: readonly DashboardBucket[] = ['attention', 'done', 'working', 'idle']

export function AgentWallToolbar({
  stateFilter,
  onStateFilterChange,
  counts,
  total,
  projects,
  selectedProjects,
  onToggleProject,
  onClearProjects,
  query,
  onQueryChange
}: {
  stateFilter: AgentWallStateFilter
  onStateFilterChange: (next: AgentWallStateFilter) => void
  counts: Record<DashboardBucket, number>
  total: number
  projects: readonly FilterOption[]
  selectedProjects: readonly string[]
  onToggleProject: (id: string) => void
  onClearProjects: () => void
  query: string
  onQueryChange: (query: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const stateLabel = useAgentWallStateLabel()
  const inputRef = useRef<HTMLInputElement>(null)
  const searchLabel = t('agentWall.search', 'Search agents')
  return (
    <RailPageToolbar
      fadeOverflow
      start={
        <RailPageViews<AgentWallStateFilter>
          label={t('agentWall.stateFilter', 'Show')}
          hideCountsWhenNarrow
          value={stateFilter}
          onValueChange={onStateFilterChange}
          items={[
            { value: 'all', label: t('agentWall.state.all', 'All'), count: total },
            ...STATE_VIEWS.map((bucket) => ({
              value: bucket,
              label: stateLabel(bucket),
              count: counts[bucket]
            }))
          ]}
        />
      }
      end={
        <>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <RailPageFilterButton activeCount={selectedProjects.length} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel>{t('agentWall.filter.project', 'Project')}</DropdownMenuLabel>
              {projects.map((option) => (
                <DropdownMenuCheckboxItem
                  key={option.id}
                  checked={selectedProjects.includes(option.id)}
                  onCheckedChange={() => onToggleProject(option.id)}
                  onSelect={(event) => event.preventDefault()}
                >
                  <span className="truncate">{option.label}</span>
                  <FilterOptionCount count={option.count} />
                </DropdownMenuCheckboxItem>
              ))}
              {selectedProjects.length > 0 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={onClearProjects}>
                    {t('agentWall.filter.clear', 'Clear filters')}
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          <RailPageSearch inputRef={inputRef} hasValue={query !== ''}>
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={inputRef}
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder={searchLabel}
                aria-label={searchLabel}
                density="compact"
                surface="background"
                inset="leadingIcon"
                adornment={query === '' ? 'shortcut' : 'none'}
              />
            </div>
          </RailPageSearch>
        </>
      }
    />
  )
}
