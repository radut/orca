// The `orca mcp serve` tools for one workspace: create it, and see its changes and pull request.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import * as z from 'zod'
import { createWorktreeIdempotently } from '../workspaces/worktree-create-idempotency'
import { WORKTREE_PS_SINCE_READ_LIMIT } from '../workspaces/worktree-ps-recent'
import { withFolderSetupSupportWarning } from '../workspaces/folder-setup-support-warning'
import { readFileChanges } from '../files/file-change-entries'
import { RuntimeClientError } from '../runtime/connection/types'
import type {
  RuntimeWorktreePsResult,
  RuntimeWorktreeRecord
} from '../../shared/worktree/catalog/runtime-worktree-contracts'
import { guarded, mcpErrorText } from './orca-mcp-errors'
import { CREATE, hostArg, json, READ, workspaceArg, type OrcaMcpHosts } from './orca-mcp-tool-args'

const CHANGED_FILES_DEFAULT_LIMIT = 200

export function shortBranch(branch: string | null | undefined): string | null {
  return branch ? branch.replace(/^refs\/heads\//, '') : null
}

function workspaceView(
  worktree: Pick<RuntimeWorktreeRecord, 'id' | 'displayName' | 'repoId' | 'path' | 'branch'>
) {
  return {
    id: worktree.id,
    name: worktree.displayName,
    projectId: worktree.repoId,
    path: worktree.path,
    branch: shortBranch(worktree.branch)
  }
}

export function registerOrcaMcpWorkspaceStatusTool(server: McpServer, hosts: OrcaMcpHosts): void {
  server.registerTool(
    'workspace_status',
    {
      title: 'Workspace status',
      description:
        'A workspace’s branch, uncommitted changed files, ahead/behind counts, and the pull request Orca last saw for it (cached; Orca refreshes it in the background).',
      inputSchema: {
        host: hostArg,
        workspace: workspaceArg,
        limit: z.number().int().positive().max(2000).optional().describe('Most changed files.')
      },
      annotations: READ
    },
    guarded(async ({ host, workspace, limit }, { signal }) => {
      const client = await hosts.client(host)
      const selector = `id:${workspace}`
      const [shown, ps] = await Promise.all([
        client.call<{ worktree: RuntimeWorktreeRecord }>(
          'worktree.show',
          { worktree: selector, matchFolderWorkspaces: true },
          { signal }
        ),
        client
          .call<RuntimeWorktreePsResult>(
            'worktree.ps',
            { limit: WORKTREE_PS_SINCE_READ_LIMIT },
            { signal }
          )
          .catch(() => null)
      ])
      const row = ps?.result.worktrees.find((candidate) => candidate.worktreeId === workspace)
      const max = limit ?? CHANGED_FILES_DEFAULT_LIMIT
      // A folder workspace that is not a git checkout has no changes to show, which is no failure.
      const changes = await readFileChanges(client, selector).then(
        ({ status }) => {
          const { entries } = status.result
          // A task folder spans several checkouts, so it has no one upstream.
          const upstreamStatus =
            'upstreamStatus' in status.result ? status.result.upstreamStatus : undefined
          return {
            changedFiles: entries.slice(0, max).map((entry) => ({
              path: entry.path,
              status: entry.status,
              area: entry.area,
              ...(entry.oldPath ? { oldPath: entry.oldPath } : {})
            })),
            changedFilesTruncated: entries.length > max,
            ...(upstreamStatus
              ? {
                  upstream: upstreamStatus.hasUpstream
                    ? {
                        name: upstreamStatus.upstreamName ?? null,
                        ahead: upstreamStatus.ahead,
                        behind: upstreamStatus.behind
                      }
                    : null
                }
              : {})
          }
        },
        (error: unknown) => ({ changedFiles: null, changesError: mcpErrorText(error) })
      )
      return json({
        workspace: workspaceView(shown.result.worktree),
        ...changes,
        // No row means unknown, which must not read as "no pull request".
        ...(row ? { pullRequest: row.linkedPR ?? null, state: row.status } : {})
      })
    })
  )
}

export function registerOrcaMcpCreateWorkspaceTool(server: McpServer, hosts: OrcaMcpHosts): void {
  server.registerTool(
    'create_workspace',
    {
      title: 'Create a workspace',
      description:
        'Create a workspace (a new git worktree and branch) in a git project, as Orca’s New Workspace does. Then start a chat in it with start_chat. If Orca asks for a setup decision, call again with `setup`.',
      inputSchema: {
        host: hostArg,
        project: z.string().min(1).describe('A git project `id` from list_projects.'),
        name: z.string().min(1).describe('The workspace and branch name.'),
        baseBranch: z
          .string()
          .min(1)
          .optional()
          .describe('The branch to start from; omit for the project’s default.'),
        setup: z
          .enum(['run', 'skip'])
          .optional()
          .describe('Run or skip the project’s setup script.')
      },
      annotations: CREATE
    },
    guarded(async ({ host, project, name, baseBranch, setup }) => {
      if (!name.trim()) {
        throw new RuntimeClientError('invalid_argument', 'Give the workspace a name.')
      }
      const client = await hosts.client(host)
      const create = {
        repo: `id:${project}`,
        name,
        displayName: name,
        displayNameKind: 'user',
        ...(baseBranch ? { baseBranch } : {}),
        ...(setup ? { setupDecision: setup } : {}),
        // Not nested under whatever workspace this server's own process happens to sit in.
        noParent: true,
        activate: false,
        cliProvenanceRequest: {}
      }
      const created = await createWorktreeIdempotently({ client, create, name, flags: new Map() })
      const result = await withFolderSetupSupportWarning(client, created.result, create)
      return json({
        workspace: workspaceView(result.worktree),
        ...(result.warning ? { warning: result.warning } : {}),
        ...(result.warnings?.length ? { warnings: result.warnings.map((w) => w.message) } : {})
      })
    })
  )
}
