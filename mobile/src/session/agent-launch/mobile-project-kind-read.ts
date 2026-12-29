import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { nativeChatRepoListRead } from './mobile-runtime-repo-operations'

/** A project's kind as its host lists it; null when the list can't be read or lacks it. */
export async function readMobileProjectKind(
  client: RpcClient,
  repoId: string
): Promise<'git' | 'folder' | null> {
  const repos = await nativeChatRepoListRead
    .request(client)
    .then((response) => {
      const listed = nativeChatRepoListRead.interpret(response)
      return listed.accepted ? listed.value : null
    })
    .catch(() => null)
  const repo = repos?.find((entry) => entry.id === repoId)
  if (!repo) {
    return null
  }
  // An absent kind is a git project.
  return repo.kind === 'folder' ? 'folder' : 'git'
}
