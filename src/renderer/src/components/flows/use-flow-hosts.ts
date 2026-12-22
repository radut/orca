import { useCallback, useEffect, useMemo, useState } from 'react'
import { useWorktreeMap } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { flowRpc, flowTargetForWorkspace, flowTargetKey } from '@/lib/flows/flow-rpc'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { FlowSummary } from '../../../../shared/flows/flow-run-types'

export type FlowRow = FlowSummary & { target: RuntimeClientTarget }

/** Each host that runs a known workspace keeps its own flows; this computer always counts. */
export function useFlowTargets(): RuntimeClientTarget[] {
  const worktrees = useWorktreeMap()
  return useMemo(() => {
    const targets = new Map<string, RuntimeClientTarget>([['local', { kind: 'local' }]])
    for (const id of worktrees.keys()) {
      const target = flowTargetForWorkspace(id)
      if (target) {
        targets.set(flowTargetKey(target), target)
      }
    }
    return [...targets.values()]
  }, [worktrees])
}

/** Every host's flows; a host that can't answer (an older server) is named, not hidden. */
export function useFlowRows(): {
  rows: FlowRow[]
  unsupportedHosts: number
  loading: boolean
  reload: () => void
} {
  const targets = useFlowTargets()
  const [state, setState] = useState<{ rows: FlowRow[]; unsupportedHosts: number } | null>(null)
  const [token, setToken] = useState(0)
  const reload = useCallback(() => setToken((value) => value + 1), [])
  useEffect(() => {
    let cancelled = false
    void Promise.allSettled(
      targets.map(async (target) =>
        (await flowRpc.list(target)).map((flow) => ({ ...flow, target }))
      )
    ).then((results) => {
      if (cancelled) {
        return
      }
      const rows = results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
      rows.sort((a, b) => b.updatedAt - a.updatedAt)
      setState({
        rows,
        unsupportedHosts: results.filter((result) => result.status === 'rejected').length
      })
    })
    return () => {
      cancelled = true
    }
  }, [targets, token])
  return {
    rows: state?.rows ?? [],
    unsupportedHosts: state?.unsupportedHosts ?? 0,
    loading: state === null,
    reload
  }
}
