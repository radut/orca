import { useEffect, useMemo, useRef, useState } from 'react'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { WORKTREE_CREATE_TIMEOUT_MS } from '../creation/workspace-create-timeout'
import { classifyCloneFailure, type CloneFailureKind } from './clone-failure-kind'
import { cloneUrlShape } from './clone-url-shape'
import {
  cloneDefaultParentRead,
  cloneProjectRun,
  cloneTargetCheckRead,
  type MobileCloneTarget
} from './clone-project-operations'

export type CloneProjectFailure = { kind: CloneFailureKind; detail: string }
type CloneArgs = { url: string; destination: string; folderName?: string }
type CheckState = {
  key: string
  target: MobileCloneTarget | null
  failure: CloneProjectFailure | null
}

const CHECK_DEBOUNCE_MS = 400
const CHECK_TIMEOUT_MS = 30_000
const EMPTY_DRAFT = { url: '', folderName: '', destination: '' }

function failureOf(error: unknown): CloneProjectFailure {
  const detail = error instanceof Error ? error.message : ''
  return { kind: classifyCloneFailure(detail), detail }
}

function cloneArgsOf(draft: typeof EMPTY_DRAFT): CloneArgs | null {
  const url = draft.url.trim()
  const destination = draft.destination.trim()
  const folderName = draft.folderName.trim()
  // A server with no repository path never reaches the host: the sheet says so at once.
  if (!url || !destination || cloneUrlShape(url) === 'host-only') {
    return null
  }
  return folderName ? { url, destination, folderName } : { url, destination }
}

async function checkTarget(client: RpcClient, args: CloneArgs): Promise<MobileCloneTarget> {
  const reply = await cloneTargetCheckRead.request(client, args, { timeoutMs: CHECK_TIMEOUT_MS })
  return cloneTargetCheckRead.interpret(reply).target
}

/** Clone onto the paired host through its own repo.checkCloneTarget and repo.clone, as desktop's Clone step does. */
export function useMobileCloneProject(args: {
  client: RpcClient | null
  visible: boolean
  onCloned: (repoId: string) => void
}) {
  const { client, visible, onCloned } = args
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [check, setCheck] = useState<CheckState | null>(null)
  const [cloning, setCloning] = useState(false)
  const [cloneFailure, setCloneFailure] = useState<CloneProjectFailure | null>(null)
  const [urlBlurred, setUrlBlurred] = useState(false)
  const destinationEdited = useRef(false)
  // A reopened sheet or a newer clone makes an older reply stale.
  const generation = useRef(0)

  const [wasVisible, setWasVisible] = useState(visible)
  if (wasVisible !== visible) {
    setWasVisible(visible)
    if (visible) {
      setDraft(EMPTY_DRAFT)
      setCheck(null)
      setCloneFailure(null)
      setCloning(false)
      setUrlBlurred(false)
      destinationEdited.current = false
    }
  }

  useEffect(() => {
    if (!visible || !client) {
      return
    }
    let stale = false
    void cloneDefaultParentRead
      .request(client, undefined, { timeoutMs: CHECK_TIMEOUT_MS })
      .then((reply) => {
        const { parentPath } = cloneDefaultParentRead.interpret(reply)
        if (!stale && !destinationEdited.current) {
          setDraft((current) => ({ ...current, destination: parentPath }))
        }
      })
      // An older host has no default; the field stays empty for a typed host path.
      .catch(() => undefined)
    return () => {
      stale = true
    }
  }, [client, visible])

  const cloneArgs = useMemo(() => cloneArgsOf(draft), [draft])
  const checkKey = cloneArgs ? JSON.stringify(cloneArgs) : ''
  useEffect(() => {
    if (!visible || !client || !cloneArgs) {
      return
    }
    let stale = false
    const timer = setTimeout(() => {
      checkTarget(client, cloneArgs)
        .then((target) => !stale && setCheck({ key: checkKey, target, failure: null }))
        .catch(
          (error: unknown) =>
            !stale && setCheck({ key: checkKey, target: null, failure: failureOf(error) })
        )
    }, CHECK_DEBOUNCE_MS)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [client, visible, cloneArgs, checkKey])

  const current = check?.key === checkKey ? check : null
  const target = current?.target ?? null
  const typedUrl = draft.url.trim()
  // Shown once the field is left, or as soon as the URL stops at the host (`…github.com/`, `git@github.com:`).
  const missingRepoPath =
    cloneUrlShape(typedUrl) === 'host-only' && (urlBlurred || /[/:]$/.test(typedUrl))
  const failure: CloneProjectFailure | null =
    cloneFailure ??
    (missingRepoPath ? { kind: 'missing-repo-path', detail: '' } : null) ??
    current?.failure ??
    (target?.status === 'taken' ? { kind: 'exists', detail: '' } : null)

  const edit = (field: keyof typeof EMPTY_DRAFT) => (value: string) => {
    if (field === 'destination') {
      destinationEdited.current = true
    }
    setDraft((previous) => ({ ...previous, [field]: value }))
    setCloneFailure(null)
  }

  const clone = async (): Promise<void> => {
    if (!client || !cloneArgs || cloning) {
      return
    }
    const gen = ++generation.current
    setCloning(true)
    setCloneFailure(null)
    try {
      // Check again: the folder may have filled since the last answer.
      const fresh = await checkTarget(client, cloneArgs)
      if (gen !== generation.current) {
        return
      }
      if (fresh.status === 'taken') {
        setCheck({ key: checkKey, target: fresh, failure: null })
        return
      }
      const reply = await cloneProjectRun.request(client, cloneArgs, {
        timeoutMs: WORKTREE_CREATE_TIMEOUT_MS
      })
      const { repo } = cloneProjectRun.interpret(reply)
      if (gen === generation.current) {
        onCloned(repo.id)
      }
    } catch (error) {
      if (gen === generation.current) {
        setCloneFailure(failureOf(error))
      }
    } finally {
      if (gen === generation.current) {
        setCloning(false)
      }
    }
  }

  return {
    draft,
    defaultFolderName: target?.folderName ?? '',
    suggestedFolderName: target?.status === 'taken' ? target.suggestedFolderName : null,
    failure,
    cloning,
    canClone: Boolean(client && cloneArgs) && target?.status !== 'taken' && !cloning,
    setUrl: edit('url'),
    onUrlBlur: () => setUrlBlurred(true),
    setFolderName: edit('folderName'),
    setDestination: edit('destination'),
    clone
  }
}
