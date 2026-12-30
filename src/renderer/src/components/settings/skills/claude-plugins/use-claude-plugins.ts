import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type {
  ClaudePluginAction,
  ClaudePluginInventory
} from '../../../../../../shared/claude-plugins/claude-plugin-manager-contract'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { notifyInstalledAgentSkillsChanged } from '@/hooks/skills/discovery/installed-agent-skill-discovery'
import { discoverSkillsForRuntimeTarget } from '@/runtime/skills/configuration/runtime-skills-client'
import {
  listClaudePlugins,
  runClaudePluginAction,
  runtimeTargetSupportsClaudePlugins
} from '@/runtime/skills/claude-plugins/claude-plugins-client'
import { errorMessage } from '../../../../../../shared/errors/error-message'

export type ClaudePluginsLoad =
  | { state: 'loading' }
  | { state: 'unsupported' }
  | { state: 'error'; message: string }
  | { state: 'ready'; inventory: ClaudePluginInventory }

export type ClaudePluginsController = {
  load: ClaudePluginsLoad
  busyKeys: ReadonlySet<string>
  /** The last failed command's own message, kept until the next action or dismissal. */
  actionError: string | null
  dismissActionError: () => void
  reload: () => void
  /** Resolves true when the CLI reported success. */
  run: (key: string, action: ClaudePluginAction) => Promise<boolean>
}

function messageOf(cause: unknown): string {
  return errorMessage(cause)
}

/** A finished change reaches skill lists once the host rescans its plugin folders. */
function refreshSkills(target: RuntimeClientTarget): void {
  void discoverSkillsForRuntimeTarget(target, { refresh: true })
    .catch((cause: unknown) => console.warn('[claude-plugins] skill rescan failed', cause))
    .finally(notifyInstalledAgentSkillsChanged)
}

type BusyKeysSetter = (update: (keys: ReadonlySet<string>) => ReadonlySet<string>) => void

/** Marks `key` busy while `work` runs. */
async function whileBusy(
  key: string,
  setBusyKeys: BusyKeysSetter,
  work: () => Promise<boolean>
): Promise<boolean> {
  setBusyKeys((keys) => new Set(keys).add(key))
  try {
    return await work()
  } finally {
    setBusyKeys((keys) => new Set([...keys].filter((entry) => entry !== key)))
  }
}

export function useClaudePlugins(
  target: RuntimeClientTarget,
  available: boolean
): ClaudePluginsController {
  const [load, setLoad] = useState<ClaudePluginsLoad>({ state: 'loading' })
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set())
  const [actionError, setActionError] = useState<string | null>(null)
  const requestRef = useRef(0)
  const targetKey = target.kind === 'local' ? 'local' : target.environmentId
  const targetRef = useRef(target)
  const targetKeyRef = useRef(targetKey)
  // Declared before the reload effect so a host switch reloads the new host.
  useEffect(() => {
    targetRef.current = target
    targetKeyRef.current = targetKey
  }, [target, targetKey])

  const reload = useCallback((): void => {
    const request = ++requestRef.current
    const current = targetRef.current
    const settle = (next: ClaudePluginsLoad): void => {
      if (request === requestRef.current) {
        setLoad(next)
      }
    }
    void (async () => {
      try {
        if (!(await runtimeTargetSupportsClaudePlugins(current))) {
          settle({ state: 'unsupported' })
          return
        }
        settle({ state: 'ready', inventory: await listClaudePlugins(current) })
      } catch (cause) {
        settle({ state: 'error', message: messageOf(cause) })
      }
    })()
  }, [])

  useEffect(() => {
    setLoad({ state: 'loading' })
    setBusyKeys(new Set())
    setActionError(null)
    if (available) {
      reload()
    } else {
      requestRef.current += 1
    }
    return () => {
      requestRef.current += 1
    }
  }, [targetKey, available, reload])

  const run = useCallback(
    async (key: string, action: ClaudePluginAction): Promise<boolean> => {
      const current = targetRef.current
      const currentKey = targetKeyRef.current
      setActionError(null)
      return whileBusy(key, setBusyKeys, async () => {
        try {
          const result = await runClaudePluginAction(current, action)
          if (!result.ok) {
            // A host switched away from mid-run shows nothing of the old host's failure.
            if (targetKeyRef.current === currentKey) {
              setActionError(result.message)
            }
            return false
          }
          if (result.message) {
            toast.success(result.message)
          }
          reload()
          refreshSkills(current)
          return true
        } catch (cause) {
          if (targetKeyRef.current === currentKey) {
            setActionError(messageOf(cause))
          }
          return false
        }
      })
    },
    [reload]
  )

  return {
    load,
    busyKeys,
    actionError,
    dismissActionError: () => setActionError(null),
    reload,
    run
  }
}
