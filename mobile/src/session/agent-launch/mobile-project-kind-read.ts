import {
  getRepoExecutionHostId,
  getSshTargetIdForExecutionHost
} from '../../../../src/shared/execution-host/execution-host'
import { isWslUncPath } from '../../../../src/shared/file-access/wsl-paths'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { nativeChatRepoListRead } from './mobile-runtime-repo-operations'

/** A project's kind as its host lists it (null when the list can't be read or lacks it), and whether it is SSH or WSL. */
export async function readMobileProject(
  client: RpcClient,
  repoId: string
): Promise<{ kind: 'git' | 'folder' | null; remote: boolean }> {
  const repos = await nativeChatRepoListRead
    .request(client)
    .then((response) => {
      const listed = nativeChatRepoListRead.interpret(response)
      return listed.accepted ? listed.value : null
    })
    .catch(() => null)
  const repo = repos?.find((entry) => entry.id === repoId)
  if (!repo) {
    return { kind: null, remote: false }
  }
  const field = (key: string): string | null => {
    const value = repo[key]
    return typeof value === 'string' ? value : null
  }
  return {
    // An absent kind is a git project.
    kind: repo.kind === 'folder' ? 'folder' : 'git',
    remote:
      getSshTargetIdForExecutionHost(
        getRepoExecutionHostId({
          connectionId: field('connectionId'),
          executionHostId: field('executionHostId')
        })
      ) !== null || isWslUncPath(field('path') ?? '')
  }
}
