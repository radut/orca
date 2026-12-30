import { useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { WorkspaceCombobox } from '@/components/automations/authoring/WorkspaceCombobox'
import { useWorktreeMap } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { useTranslate } from '@/i18n/use-translate'
import { flowRpc, flowTargetForWorkspace } from '@/lib/flows/flow-rpc'
import {
  FlowInputSchema,
  flowValidationMessage,
  type Flow,
  type FlowStep
} from '../../../../shared/flows/flow-definition'
import { FlowStepsEditor, newFlowStep } from './FlowStepsEditor'
import { useFlowAgents } from './use-flow-agents'
import { FlowDraftSection } from './FlowDraftSection'
import { errorMessage } from '../../../../shared/errors/error-message'

async function saveFlow(work: () => Promise<Flow>): Promise<{ flow: Flow } | { error: string }> {
  try {
    return { flow: await work() }
  } catch (caught) {
    return { error: errorMessage(caught) }
  }
}

export type FlowEditorSubject = { flow: Flow | null; workspaceId?: string }

export function FlowEditorDialog({
  subject,
  onClose,
  onSaved
}: {
  subject: FlowEditorSubject | null
  onClose: () => void
  onSaved: (flow: Flow, workspaceId: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const worktreeMap = useWorktreeMap()
  const worktrees = useMemo(() => [...worktreeMap.values()], [worktreeMap])
  const { agents, defaultAgent } = useFlowAgents()
  // The parent keys this dialog by its subject, so each opening starts from the subject.
  const [name, setName] = useState(subject?.flow?.name ?? '')
  const [workspaceId, setWorkspaceId] = useState(
    subject?.flow?.workspaceId ?? subject?.workspaceId ?? ''
  )
  const [steps, setSteps] = useState<FlowStep[]>(
    () =>
      subject?.flow?.steps ?? [newFlowStep([], defaultAgent, t('flows.editor.firstStep', 'Write'))]
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const target = useMemo(
    () => (workspaceId ? flowTargetForWorkspace(workspaceId) : null),
    [workspaceId]
  )
  const editingElsewhere =
    subject?.flow && workspaceId !== subject.flow.workspaceId
      ? t(
          'flows.editor.workspaceFixed',
          'A saved flow keeps its workspace. Make a new flow for another one.'
        )
      : null

  const save = async (): Promise<void> => {
    const parsed = FlowInputSchema.safeParse({ name, workspaceId, steps })
    if (!parsed.success) {
      setError(flowValidationMessage(parsed.error))
      return
    }
    if (!target) {
      setError(t('flows.editor.noHost', 'Orca couldn’t tell which computer runs this workspace.'))
      return
    }
    setSaving(true)
    const result = await saveFlow(() => flowRpc.save(target, subject?.flow?.id, parsed.data))
    setSaving(false)
    if ('flow' in result) {
      onSaved(result.flow, workspaceId)
    } else {
      setError(result.error)
    }
  }

  return (
    <Dialog open={subject !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="flex max-h-[90vh] w-[min(760px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] flex-col sm:max-w-[760px]"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>
            {subject?.flow
              ? t('flows.editor.editTitle', 'Edit flow')
              : t('flows.editor.newTitle', 'New flow')}
          </DialogTitle>
        </DialogHeader>
        <div className="scrollbar-sleek -mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="flow-name">{t('flows.editor.name', 'Name')}</Label>
              <Input
                id="flow-name"
                value={name}
                maxLength={80}
                placeholder={t('flows.editor.namePlaceholder', 'Write, review, fix')}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t('flows.editor.workspace', 'Runs in')}</Label>
              <WorkspaceCombobox
                worktrees={worktrees}
                value={workspaceId}
                triggerClassName="w-full min-w-0"
                onValueChange={(value) => !subject?.flow && setWorkspaceId(value)}
              />
              {editingElsewhere ? (
                <p className="text-xs text-muted-foreground">{editingElsewhere}</p>
              ) : null}
            </div>
          </div>
          <FlowDraftSection
            workspaceId={workspaceId}
            target={target}
            agents={agents}
            defaultAgent={defaultAgent}
            onDrafted={(draft) => {
              setSteps(draft.steps)
              if (!name.trim() && draft.name) {
                setName(draft.name)
              }
              setError(null)
            }}
          />
          <div className="flex flex-col gap-2">
            <Label>{t('flows.editor.steps', 'Steps')}</Label>
            <FlowStepsEditor
              steps={steps}
              agents={agents}
              defaultAgent={defaultAgent}
              onChange={(next) => {
                setSteps(next)
                setError(null)
              }}
            />
          </div>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('flows.editor.cancel', 'Cancel')}
          </Button>
          <Button disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {t('flows.editor.save', 'Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
