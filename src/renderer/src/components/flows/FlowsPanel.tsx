import { useEffect, useState } from 'react'
import { ChevronLeft, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { formatUiRelativeTime } from '@/i18n/relative-time-format'
import { useWorktreeMap } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { flowTargetForWorkspace, flowTargetKey } from '@/lib/flows/flow-rpc'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { FlowDetail } from './FlowDetail'
import { FlowEditorDialog, type FlowEditorSubject } from './FlowEditorDialog'
import { useFlowRunStateLabel } from './FlowRunHistory'
import { useFlowRows } from './use-flow-hosts'

type Opened = { target: RuntimeClientTarget; flowId: string; version: number }

/** The Flows tab of the Automations page: saved chains of agent steps. */
export function FlowsPanel({
  createRequested,
  onCreateHandled
}: {
  /** The palette asked for a new flow. */
  createRequested?: boolean
  onCreateHandled?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const worktrees = useWorktreeMap()
  const { rows, unsupportedHosts, loading, reload } = useFlowRows()
  const runLabel = useFlowRunStateLabel()
  const [opened, setOpened] = useState<Opened | null>(null)
  const [editor, setEditor] = useState<{ key: number; subject: FlowEditorSubject } | null>(null)
  const openEditor = (subject: FlowEditorSubject): void => setEditor({ key: Date.now(), subject })
  useEffect(() => {
    if (createRequested) {
      onCreateHandled?.()
      setEditor({ key: Date.now(), subject: { flow: null } })
    }
  }, [createRequested, onCreateHandled])
  const [now] = useState(Date.now)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        {opened ? (
          <Button variant="ghost" size="sm" onClick={() => setOpened(null)}>
            <ChevronLeft />
            {t('flows.list.back', 'All flows')}
          </Button>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            {t(
              'flows.list.intro',
              'A flow is a saved chain of agent steps. Describe it once, then run it with one button.'
            )}
          </p>
        )}
        <span className="flex-1" />
        <Button size="sm" onClick={() => openEditor({ flow: null })}>
          <Plus />
          {t('flows.list.new', 'New flow')}
        </Button>
      </div>
      {opened ? (
        <FlowDetail
          key={`${flowTargetKey(opened.target)}:${opened.flowId}:${opened.version}`}
          target={opened.target}
          flowId={opened.flowId}
          onEdit={(flow) => openEditor({ flow })}
          onDeleted={() => {
            setOpened(null)
            reload()
          }}
        />
      ) : loading ? (
        <p className="py-6 text-sm text-muted-foreground">
          {t('flows.list.loading', 'Loading flows…')}
        </p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          {t('flows.list.empty', 'No flows yet. Press New flow to describe your first one.')}
        </p>
      ) : (
        <ul className="flex flex-col">
          {rows.map((row) => (
            <li key={`${flowTargetKey(row.target)}:${row.id}`}>
              <button
                type="button"
                className="flex w-full items-center gap-4 rounded-md px-2 py-2 text-left text-sm hover:bg-accent"
                onClick={() => setOpened({ target: row.target, flowId: row.id, version: 0 })}
              >
                <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                <span className="w-48 shrink-0 truncate text-xs text-muted-foreground">
                  {worktrees.get(row.workspaceId)?.displayName ?? row.workspaceId}
                </span>
                <span className="w-20 shrink-0 text-xs text-muted-foreground">
                  {t('flows.list.steps', '{{count}} steps', {
                    count: row.stepCount,
                    defaultValue_one: '{{count}} step'
                  })}
                </span>
                <span className="w-40 shrink-0 text-xs text-muted-foreground">
                  {row.lastRun
                    ? `${runLabel(row.lastRun.state)} · ${formatUiRelativeTime(row.lastRun.createdAt - now)}`
                    : t('flows.list.neverRan', 'Never ran')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {unsupportedHosts > 0 && !opened ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'flows.list.unsupportedHosts',
            'Some connected servers didn’t answer; flows there need a newer Orca server.'
          )}
        </p>
      ) : null}
      {editor ? (
        <FlowEditorDialog
          key={editor.key}
          subject={editor.subject}
          onClose={() => setEditor(null)}
          onSaved={(flow, workspaceId) => {
            setEditor(null)
            reload()
            const target = flowTargetForWorkspace(workspaceId)
            if (target) {
              setOpened((current) => ({
                target,
                flowId: flow.id,
                version: (current?.version ?? 0) + 1
              }))
            }
          }}
        />
      ) : null}
    </div>
  )
}
