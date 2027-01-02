import { useState } from 'react'
import { GitBranchPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useDialogFocusReturn } from '@/components/dismiss/use-dialog-focus-return'
import { useTranslate } from '@/i18n/use-translate'
import { isBranchNameValid } from '#shared/git/branch-switch-target'
import type { CreateBranchForReviewDialogState } from './use-create-branch-for-review'

export function CreateBranchForReviewDialog({
  state,
  reviewLabel,
  onCancel,
  onConfirm
}: {
  state: CreateBranchForReviewDialogState | null
  reviewLabel: string
  onCancel: () => void
  onConfirm: (name: string) => void
}): React.JSX.Element {
  const returnFocus = useDialogFocusReturn(state !== null)
  return (
    <Dialog
      open={state !== null}
      onOpenChange={(open) => {
        if (!open) {
          onCancel()
        }
      }}
    >
      <DialogContent className="max-w-md" onCloseAutoFocus={returnFocus}>
        {state ? (
          <CreateBranchForReviewForm
            // Remount per opening so the field starts from the latest suggestion.
            key={state.suggestedName}
            state={state}
            reviewLabel={reviewLabel}
            onCancel={onCancel}
            onConfirm={onConfirm}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function CreateBranchForReviewForm({
  state,
  reviewLabel,
  onCancel,
  onConfirm
}: {
  state: CreateBranchForReviewDialogState
  reviewLabel: string
  onCancel: () => void
  onConfirm: (name: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [name, setName] = useState(state.suggestedName)
  const valid = isBranchNameValid(name.trim()) && name.trim() !== state.fromBranch
  const submit = (): void => {
    if (valid && !state.pending) {
      onConfirm(name)
    }
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {t('sourceControl.createBranchForReview.title', 'Create a branch for this {{review}}', {
            review: reviewLabel
          })}
        </DialogTitle>
        <DialogDescription>
          {t(
            'sourceControl.createBranchForReview.description',
            'Orca creates this branch at your current commit and switches to it. Uncommitted changes come along. Local {{branch}} keeps any commits you made on it and is not reset or pushed.',
            { branch: state.fromBranch }
          )}
        </DialogDescription>
      </DialogHeader>
      <Input
        autoFocus
        aria-label={t('sourceControl.createBranchForReview.nameLabel', 'Branch name')}
        value={name}
        disabled={state.pending}
        onChange={(event) => setName(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
      />
      {state.error ? (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={state.pending} onClick={onCancel}>
          {t('sourceControl.createBranchForReview.cancel', 'Cancel')}
        </Button>
        <Button type="submit" disabled={!valid || state.pending}>
          <GitBranchPlus className="size-4" />
          {t('sourceControl.createBranchForReview.confirm', 'Create branch and continue')}
        </Button>
      </DialogFooter>
    </form>
  )
}
