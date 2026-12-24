import React, { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogError, DialogWarning } from '@/components/ui/dialog-parts'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useWorktreesForRepo } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import type {
  BringChangesInMode,
  BringChangesInPreview
} from '../../../../../../shared/git/worktrees/bring-changes-in'
import { previewBringChangesIn } from './bring-changes-in-client'
import { bringChangesInMainCheckout, mainCheckoutName } from './bring-changes-in-eligibility'
import {
  announceApplied,
  errorMessage,
  failureText,
  requestApply
} from './bring-changes-in-actions'
import { blockerCopy } from './bring-changes-in-copy'
import { BringChangesInFileList } from './BringChangesInFileList'

type Loaded =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'loaded'; preview: BringChangesInPreview }

export default function BringChangesInDialog(): React.JSX.Element | null {
  const t = useTranslate()
  const worktreeId = useAppStoreKey('modalData', (data) =>
    typeof data.worktreeId === 'string' ? data.worktreeId : null
  )
  const repoId = useAppStoreKey('modalData', (data) =>
    typeof data.repoId === 'string' ? data.repoId : null
  )
  const hostId = useAppStoreKey('modalData', (data) =>
    typeof data.hostId === 'string' ? data.hostId : null
  )
  const repo = useAppStoreKey('repos', (repos) => repos.find((r) => r.id === repoId))
  const repoWorktrees = useWorktreesForRepo(repoId)
  const worktree = repoWorktrees.find(
    (candidate) => candidate.id === worktreeId && (candidate.hostId ?? null) === hostId
  )
  const main = worktree ? bringChangesInMainCheckout(worktree, repo, repoWorktrees) : null
  const mainName = main ? mainCheckoutName(main) : ''
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' })
  const [mode, setMode] = useState<BringChangesInMode>('staged')
  const [applying, setApplying] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!worktreeId) {
      return
    }
    setLoaded({ kind: 'loading' })
    try {
      setLoaded({ kind: 'loaded', preview: await previewBringChangesIn(worktreeId) })
    } catch (error) {
      setLoaded({ kind: 'error', message: errorMessage(error) })
    }
  }, [worktreeId])

  useEffect(() => {
    void load()
  }, [load])

  if (!worktreeId || !worktree) {
    return null
  }
  const preview = loaded.kind === 'loaded' ? loaded.preview : null
  const target = preview?.mainBranch
    ? t('components.sidebar.bringChangesIn.targetBranch', '{{main}} on branch {{branch}}', {
        main: mainName,
        branch: preview.mainBranch
      })
    : mainName

  const apply = async (): Promise<void> => {
    if (!preview?.mainHead || !preview.resultTree) {
      return
    }
    setApplying(true)
    setNotice(null)
    const result = await requestApply(worktreeId, {
      mode,
      expectedMainHead: preview.mainHead,
      expectedResultTree: preview.resultTree
    })
    setApplying(false)
    if (result.status === 'applied') {
      appStoreActions.closeModal()
      announceApplied(worktreeId, result, mainName, preview.mainBranch)
    } else if (result.status === 'blocked') {
      setLoaded({
        kind: 'loaded',
        preview: { ...preview, status: 'blocked', blockers: result.blockers }
      })
    } else if (result.status === 'stale') {
      setNotice(
        t(
          'components.sidebar.bringChangesIn.stale',
          'Something changed since this list was made. Nothing was brought in; review the new list.'
        )
      )
      await load()
    } else if (result.status === 'unreachable') {
      setNotice(result.message)
      // A lost reply says nothing about the host: show what the main checkout holds now.
      await load()
    } else {
      setNotice(failureText(result, mainName))
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => (open || applying ? undefined : appStoreActions.closeModal())}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {t('components.sidebar.bringChangesIn.title', 'Bring changes into {{main}}', {
              main: mainName
            })}
          </DialogTitle>
          <DialogDescription>
            {t(
              'components.sidebar.bringChangesIn.description',
              'Brings what {{workspace}} changed into {{target}}. This workspace stays as it is.',
              { workspace: worktree.displayName, target }
            )}
          </DialogDescription>
        </DialogHeader>
        {loaded.kind === 'loading' ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {t('components.sidebar.bringChangesIn.loading', 'Comparing with {{main}}…', {
              main: mainName
            })}
          </div>
        ) : null}
        {loaded.kind === 'error' ? (
          <DialogError onRetry={() => void load()}>{loaded.message}</DialogError>
        ) : null}
        {preview?.status === 'nothing' ? (
          <p className="text-sm text-muted-foreground">
            {t(
              'components.sidebar.bringChangesIn.nothing',
              '{{main}} already has everything this workspace changed.',
              { main: mainName }
            )}
          </p>
        ) : null}
        {preview && preview.files.length > 0 ? (
          <BringChangesInFileList worktree={worktree} preview={preview} mainName={mainName} />
        ) : null}
        {preview?.includesUncommitted ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'components.sidebar.bringChangesIn.includesUncommitted',
              'Includes this workspace’s uncommitted and new files. Ignored files such as .env are left out.'
            )}
          </p>
        ) : null}
        {preview?.blockers.map((blocker) => {
          const copy = blockerCopy(t, blocker, mainName)
          return (
            <div key={blocker.kind} className="flex flex-col gap-1">
              <DialogWarning>{copy.message}</DialogWarning>
              {copy.paths.length > 0 ? (
                <ul className="max-h-32 overflow-y-auto scrollbar-sleek font-mono text-xs text-muted-foreground">
                  {copy.paths.map((path) => (
                    <li key={path} className="truncate">
                      {path}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )
        })}
        {preview?.status === 'ready' ? (
          <RadioGroup
            value={mode}
            onValueChange={(value) => setMode(value === 'merge' ? 'merge' : 'staged')}
            disabled={applying}
          >
            <ModeOption
              value="staged"
              label={t('components.sidebar.bringChangesIn.modeStaged', 'As uncommitted changes')}
              detail={t(
                'components.sidebar.bringChangesIn.modeStagedDetail',
                'Staged in {{main}} so you can look them over and commit them there.',
                { main: mainName }
              )}
            />
            <ModeOption
              value="merge"
              label={t('components.sidebar.bringChangesIn.modeMerge', 'Merge with its commits')}
              detail={mergeDetail(t, preview, target)}
            />
          </RadioGroup>
        ) : null}
        {notice ? <DialogError>{notice}</DialogError> : null}
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            disabled={applying}
            onClick={() => appStoreActions.closeModal()}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            type="button"
            autoFocus
            disabled={preview?.status !== 'ready' || applying}
            onClick={() => void apply()}
          >
            {applying ? <Loader2 className="size-4 animate-spin" /> : null}
            {t('components.sidebar.bringChangesIn.confirm', 'Bring Changes In')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function mergeDetail(t: Translate, preview: BringChangesInPreview, target: string): string {
  if (preview.commitCount === 0) {
    return t(
      'components.sidebar.bringChangesIn.modeMergeOnlyUncommitted',
      'Commits the uncommitted files onto {{target}} as one commit.',
      { target }
    )
  }
  return preview.includesUncommitted
    ? t(
        'components.sidebar.bringChangesIn.modeMergeCommitsUncommitted',
        'Merges this workspace’s commits into {{target}}; the uncommitted files become one more commit.',
        { target }
      )
    : t(
        'components.sidebar.bringChangesIn.modeMergeCommits',
        'Merges this workspace’s commits into {{target}}.',
        { target }
      )
}

function ModeOption({
  value,
  label,
  detail
}: {
  value: BringChangesInMode
  label: string
  detail: string
}): React.JSX.Element {
  const id = `bring-changes-in-${value}`
  return (
    <div className="flex items-start gap-2">
      <RadioGroupItem id={id} value={value} className="mt-0.5" />
      <div className="flex flex-col items-start gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </div>
    </div>
  )
}
