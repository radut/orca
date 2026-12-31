import { useEffect, useRef, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentCatalogEntry } from '@/lib/agent-catalog/agent-catalog'
import { flowRpc } from '@/lib/flows/flow-rpc'
import { openOrchestrationWorker } from '@/lib/open-orchestration-worker'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { FlowStep } from '../../../../shared/flows/flow-definition'
import { errorMessage } from '../../../../shared/errors/error-message'

const POLL_MS = 2_500

type DraftState =
  | { kind: 'idle' }
  | { kind: 'working'; draftId: string; dispatchId: string | null; chatSessionId: string | null }
  | { kind: 'failed'; error: string }

/** "Describe it": an agent drafts the steps; they land in the list below for the person to check. */
export function FlowDraftSection({
  workspaceId,
  target,
  agents,
  defaultAgent,
  onDrafted
}: {
  workspaceId: string
  target: RuntimeClientTarget | null
  agents: AgentCatalogEntry[]
  defaultAgent: string
  onDrafted: (draft: { steps: FlowStep[]; name: string | null }) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [description, setDescription] = useState('')
  const [agent, setAgent] = useState(defaultAgent)
  const [state, setState] = useState<DraftState>({ kind: 'idle' })
  const drafted = useRef(onDrafted)
  useEffect(() => {
    drafted.current = onDrafted
  }, [onDrafted])

  const draftId = state.kind === 'working' ? state.draftId : null
  useEffect(() => {
    if (!draftId || !target) {
      return
    }
    let cancelled = false
    const stop = installWindowVisibilityInterval({
      intervalMs: POLL_MS,
      run: () => {
        void flowRpc
          .draftShow(target, draftId)
          .then((view) => {
            if (cancelled) {
              return
            }
            if (view.state === 'done') {
              setState({ kind: 'idle' })
              drafted.current({ steps: view.steps, name: view.name })
            } else if (view.state === 'failed') {
              setState({ kind: 'failed', error: view.error })
            } else {
              setState({
                kind: 'working',
                draftId,
                dispatchId: view.dispatchId,
                chatSessionId: view.chatSessionId
              })
            }
          })
          .catch(() => {})
      }
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [draftId, target])

  const start = async (): Promise<void> => {
    if (!target) {
      return
    }
    try {
      const id = await flowRpc.draft(target, {
        workspaceId,
        agent,
        agents: agents.map((entry) => entry.id),
        description
      })
      setState({ kind: 'working', draftId: id, dispatchId: null, chatSessionId: null })
    } catch (caught) {
      setState({ kind: 'failed', error: errorMessage(caught) })
    }
  }

  const openable =
    state.kind === 'working' && state.dispatchId
      ? { dispatchId: state.dispatchId, chatSessionId: state.chatSessionId }
      : null
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <span className="text-sm font-medium">{t('flows.draft.title', 'Describe it')}</span>
      <Textarea
        aria-label={t('flows.draft.title', 'Describe it')}
        rows={2}
        maxLength={4_000}
        value={description}
        placeholder={t(
          'flows.draft.placeholder',
          'Write it, two reviewers, I approve, then fix the findings'
        )}
        onChange={(event) => setDescription(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Select value={agent} onValueChange={setAgent}>
          <SelectTrigger
            size="sm"
            className="w-40"
            aria-label={t('flows.draft.agent', 'Drafting agent')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {agents.map((entry) => (
              <SelectItem key={entry.id} value={entry.id}>
                {entry.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          disabled={!description.trim() || !workspaceId || !target || state.kind === 'working'}
          onClick={() => void start()}
        >
          {state.kind === 'working' ? <Loader2 className="size-4 animate-spin" /> : <Sparkles />}
          {state.kind === 'working'
            ? t('flows.draft.working', 'Drafting steps…')
            : t('flows.draft.start', 'Draft steps')}
        </Button>
        {openable && target ? (
          <Button
            variant="link"
            size="inline"
            onClick={() =>
              openOrchestrationWorker(
                {
                  dispatchId: openable.dispatchId,
                  title: t('flows.draft.title', 'Describe it'),
                  worktreeId: workspaceId,
                  chatSessionId: openable.chatSessionId,
                  host: 'local'
                },
                target
              )
            }
          >
            {t('flows.draft.openAgent', 'Open the agent')}
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {!workspaceId
          ? t(
              'flows.draft.needsWorkspace',
              'Pick where the flow runs first; the agent drafts there.'
            )
          : t(
              'flows.draft.hint',
              'The agent only drafts. Its steps replace the list below; nothing runs until you save and press Run.'
            )}
      </p>
      {state.kind === 'failed' ? (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      ) : null}
    </div>
  )
}
