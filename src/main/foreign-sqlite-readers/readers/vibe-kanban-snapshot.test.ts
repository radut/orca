import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import SyncDatabase from '../../sqlite/sync-database'
import { buildVibeKanbanImportPreview } from '../../../shared/vibe-kanban-import/vibe-kanban-import-plan'
import { readVibeKanbanSnapshot } from './vibe-kanban-snapshot'
import { applyVibeKanbanImport } from '../../vibe-kanban-import/vibe-kanban-import-apply'
import type { Repo } from '../../../shared/repository/repo-types'
import type { WorktreeMeta } from '../../../shared/worktree/meta-types'

let root: string

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function makeWorktree(path: string): void {
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, '.git'), 'gitdir: elsewhere\n')
}

function makeFixtureDatabase(): string {
  root = mkdtempSync(join(tmpdir(), 'orca-vibe-kanban-'))
  mkdirSync(join(root, 'acme-api'))
  makeWorktree(join(root, 'ws', 'd1', 'acme-api'))
  // Workspaces from before multi-repo were the worktree themselves.
  makeWorktree(join(root, 'ws', 'd2'))
  makeWorktree(join(root, 'ws', 'd3', 'acme-api'))
  makeWorktree(join(root, 'ws', 'd4', 'acme-api'))
  const sql = readFileSync(join(__dirname, '__fixtures__', 'vibe-kanban-db.sql'), 'utf8')
  const dbPath = join(root, 'db.v2.sqlite')
  const db = new SyncDatabase(dbPath)
  db.exec(sql.replaceAll('{root}', root))
  db.close()
  return dbPath
}

describe('Vibe Kanban import preview', () => {
  it('maps tasks and existing worktrees to Orca cards and reports what stays behind', () => {
    const read = readVibeKanbanSnapshot(makeFixtureDatabase(), false)
    if (read.status !== 'ok') {
      throw new Error(read.message)
    }
    const preview = buildVibeKanbanImportPreview(read.snapshot, {
      repoPaths: [join(root, 'acme-api')],
      // The user removed In review from their board.
      statusIds: ['todo', 'in-progress', 'completed']
    })

    expect(preview.repos).toEqual([
      {
        // Stored as Vibe Kanban wrote it; only worktree paths are built on this host.
        path: `${root}/acme-api`,
        displayName: 'Acme API',
        inOrca: true,
        missing: false,
        setup: {
          provider: 'vibe-kanban',
          label: 'Vibe Kanban',
          files: [],
          setup: 'pnpm install',
          archive: 'docker compose down',
          unsupportedFields: ['cleanup_script', 'dev_server_script']
        }
      },
      {
        path: `${root}/gone-repo`,
        displayName: 'Gone repo',
        inOrca: false,
        missing: true,
        setup: null
      }
    ])
    expect(
      preview.workspaces.map(({ worktreePath, title, comment, status, archived, executor }) => ({
        worktreePath,
        title,
        comment,
        status,
        archived,
        executor
      }))
    ).toEqual([
      {
        worktreePath: join(root, 'ws', 'd1', 'acme-api'),
        title: 'Add rate limiting',
        comment: 'Limit to 100 requests a minute',
        status: 'in-progress',
        archived: false,
        executor: 'CLAUDE_CODE'
      },
      {
        worktreePath: join(root, 'ws', 'd2'),
        title: 'Fix login redirect',
        comment: null,
        status: null,
        archived: false,
        executor: null
      },
      {
        worktreePath: join(root, 'ws', 'd3', 'acme-api'),
        title: 'Spike: caching',
        comment: null,
        status: null,
        archived: false,
        executor: null
      },
      {
        worktreePath: join(root, 'ws', 'd4', 'acme-api'),
        title: 'Drop v1 API',
        comment: null,
        status: 'completed',
        archived: true,
        executor: null
      }
    ])
    expect(preview.skippedWorkspaces).toEqual([
      { name: 'vk/d5-old', reason: 'worktree-missing' },
      { name: 'vk/d6-other', reason: 'repo-missing' }
    ])
    expect(preview.taskCounts).toEqual({
      todo: 1,
      inprogress: 1,
      inreview: 1,
      done: 0,
      cancelled: 1
    })
    expect(preview.unstartedTaskTitles).toEqual(['Write changelog'])
  })
})

describe('Vibe Kanban import apply', () => {
  it('fills cards once and leaves them alone on a re-run', async () => {
    const read = readVibeKanbanSnapshot(makeFixtureDatabase(), false)
    if (read.status !== 'ok') {
      throw new Error(read.message)
    }
    const preview = buildVibeKanbanImportPreview(read.snapshot, {
      repoPaths: [],
      statusIds: ['todo', 'in-progress', 'in-review', 'completed']
    })
    const repos = new Map<string, Repo>()
    const metas = new Map<string, Partial<WorktreeMeta>>()
    const host = {
      addRepo: async (path: string) => {
        const repo: Repo = repos.get(path) ?? {
          id: path,
          path,
          displayName: path,
          badgeColor: '',
          addedAt: 0,
          kind: 'git'
        }
        repos.set(path, repo)
        return repo
      },
      checkRepoHooks: async () => ({ hasHooks: false, hooks: null }),
      updateRepo: async (repo: Repo, updates: Partial<Repo>) => {
        const next = { ...repo, ...updates }
        repos.set(repo.path, next)
        return next
      },
      readWorktreeMeta: async (path: string) => {
        const meta = metas.get(path)
        return meta && { displayName: '', comment: '', workspaceStatus: '', ...meta }
      },
      updateWorktree: async (path: string, updates: Partial<WorktreeMeta>) => {
        const base = metas.get(path) ?? {
          displayName: '',
          comment: '',
          workspaceStatus: 'in-progress'
        }
        metas.set(path, { ...base, ...updates })
      }
    }

    const first = await applyVibeKanbanImport(host, preview)
    const rateLimiting = join(root, 'ws', 'd1', 'acme-api')
    expect(metas.get(rateLimiting)).toMatchObject({
      displayName: 'Add rate limiting',
      displayNameIsPinned: true,
      comment: 'Limit to 100 requests a minute',
      workspaceStatus: 'in-progress'
    })
    expect(first).toMatchObject({ reposAdded: 1, scriptsImported: 1, workspacesShown: 3 })

    metas.set(rateLimiting, { ...metas.get(rateLimiting), comment: '', workspaceStatus: 'todo' })
    const second = await applyVibeKanbanImport(host, preview)
    expect(second).toMatchObject({ scriptsImported: 0, workspacesShown: 0, cardsUpdated: 0 })
    expect(metas.get(rateLimiting)).toMatchObject({ comment: '', workspaceStatus: 'todo' })
  })
})
