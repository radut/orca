import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Pencil, Play, Square, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { flowRpc } from '@/lib/flows/flow-rpc'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { Flow } from '../../../../shared/flows/flow-definition'
import type { FlowRunView } from '../../../../shared/flows/flow-run-types'
import { FlowRunBoard } from './FlowRunBoard'
import { FlowRunHistory } from './FlowRunHistory'
import { flowRunIsLive } from './flow-step-tile'
import { errorMessage } from '../../../../shared/errors/error-message'

const POLL_MS = 3_000

function errorText(error: unknown): string {
  return errorMessage(error)
}

/** Runs one action; failures become a toast and resolve to null. */
async function settle<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work()
  } catch (error) {
    toast.error(errorText(error))
    return null
  }
}

/** One flow: run it, watch the selected run, and see past runs. */
export function FlowDetail({
  target,
  flowId,
  onEdit,
  onDeleted
}: {
  target: RuntimeClientTarget
  flowId: string
  onEdit: (flow: Flow) => void
  onDeleted: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [flow, setFlow] = useState<Flow | null>(null)
  const [runs, setRuns] = useState<FlowRunView[]>([])
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null)
  const [startText, setStartText] = useState('')
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const result = await flowRpc.get(target, flowId)
      setFlow(result.flow)
      setRuns(result.runs)
      setLoadError(null)
    } catch (error) {
      setLoadError(errorText(error))
    }
  }, [flowId, target])
  useEffect(() => {
    void load()
  }, [load])

  const selected = runs.find((run) => run.id === selectedRunId) ?? runs[0] ?? null
  const replaceRun = (run: FlowRunView): void =>
    setRuns((current) =>
      [run, ...current.filter((entry) => entry.id !== run.id)].sort(
        (a, b) => b.createdAt - a.createdAt
      )
    )

  const liveRunId = selected && flowRunIsLive(selected.state) ? selected.id : null
  useEffect(() => {
    if (!liveRunId) {
      return
    }
    return installWindowVisibilityInterval({
      intervalMs: POLL_MS,
      slowWhileUnfocused: true,
      run: () => {
        void flowRpc
          .show(target, liveRunId)
          .then(replaceRun)
          .catch(() => {})
      }
    })
  }, [liveRunId, target])

  const act = async (work: () => Promise<FlowRunView>): Promise<void> => {
    setBusy(true)
    const run = await settle(work)
    setBusy(false)
    if (run) {
      replaceRun(run)
      setSelectedRunId(run.id)
    }
  }

  if (!flow) {
    return (
      <p className="py-6 text-sm text-muted-foreground">
        {loadError ?? t('flows.detail.loading', 'Loading flow…')}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-5 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate text-lg font-semibold">{flow.name}</h3>
        <Button variant="outline" size="sm" onClick={() => onEdit(flow)}>
          <Pencil />
          {t('flows.detail.edit', 'Edit')}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('flows.detail.delete', 'Delete flow')}
          onClick={() =>
            void flowRpc
              .remove(target, flow.id)
              .then(onDeleted)
              .catch((error: unknown) => toast.error(errorText(error)))
          }
        >
          <Trash2 />
        </Button>
      </div>
      <div className="flex flex-col gap-2">
        <Textarea
          aria-label={t('flows.detail.startText', 'Starting text')}
          rows={2}
          maxLength={8_000}
          value={startText}
          placeholder={t('flows.detail.startTextPlaceholder', 'Optional: what this run is about')}
          onChange={(event) => setStartText(event.target.value)}
        />
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const run = await flowRpc.run(target, flow.id, startText)
                setStartText('')
                return run
              })
            }
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Play />}
            {t('flows.detail.run', 'Run')}
          </Button>
          {selected && flowRunIsLive(selected.state) ? (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void act(() => flowRpc.stop(target, selected.id))}
            >
              <Square />
              {t('flows.detail.stop', 'Stop')}
            </Button>
          ) : null}
        </div>
      </div>
      {selected ? (
        <FlowRunBoard
          run={selected}
          target={target}
          busy={busy}
          onContinue={(stepId) => void act(() => flowRpc.continueStep(target, selected.id, stepId))}
          onRetry={(stepId) => void act(() => flowRpc.retry(target, selected.id, stepId))}
          onStop={() => void act(() => flowRpc.stop(target, selected.id))}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          {t('flows.detail.noRuns', 'No runs yet. Press Run to start the first one.')}
        </p>
      )}
      <FlowRunHistory runs={runs} selectedId={selected?.id ?? null} onSelect={setSelectedRunId} />
    </div>
  )
}
