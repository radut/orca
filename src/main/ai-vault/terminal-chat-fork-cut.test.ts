import '../claude/transcripts/claude-conversation-worker.test-fixture'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { copyTerminalChatForkCut } from './terminal-chat-fork-cut'
import { MobileChatForkCreation } from '../runtime/terminal/launch/mobile-terminal-chat-fork-create'
import { mapRuntimeError } from '../runtime/rpc/responses/rpc-response'
import type { RuntimeStore } from '../runtime/construction/runtime-store-contract'

const SOURCE = '00000000-0000-4000-8000-000000000001'
let root: string
let sourcePath: string
let rows: Record<string, unknown>[]

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-terminal-fork-'))
  vi.stubEnv('CLAUDE_CONFIG_DIR', root)
  const project = join(root, 'projects', '-repo-feature')
  await mkdir(project, { recursive: true })
  sourcePath = join(project, `${SOURCE}.jsonl`)
  const fixture = await readFile(
    new URL('../claude/__fixtures__/claude-rewind-hook.jsonl', import.meta.url),
    'utf8'
  )
  rows = fixture
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .slice(0, 28)
  await writeFile(sourcePath, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`)
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(root, { force: true, recursive: true })
})

it('copies a terminal chat up to one reply into the other worktree’s Claude project', async () => {
  const reply = rows.findLast((row) => row.type === 'assistant')!
  const result = await copyTerminalChatForkCut({
    agent: 'claude',
    sessionId: SOURCE,
    filePath: sourcePath,
    codexHome: null,
    executionHostId: 'local',
    fork: true,
    forkThroughEntryId: String(reply.uuid),
    destinationCwd: '/repo/feature-fork'
  })
  const forked = result?.forkedSession
  expect(forked?.agent).toBe('claude')
  expect(forked?.sessionId).not.toBe(SOURCE)
  expect(forked?.filePath).toBe(
    join(root, 'projects', '-repo-feature-fork', `${forked?.sessionId}.jsonl`)
  )
  const copied = (await readFile(forked!.filePath!, 'utf8')).trim().split('\n')
  expect(copied.some((line) => line.includes(String(reply.uuid)))).toBe(true)
  // Listings place a chat by its rows' cwd, so the copy works in the worktree it was placed for.
  const cwds = new Set(copied.map((line) => JSON.parse(line).cwd).filter(Boolean))
  expect([...cwds]).toEqual(['/repo/feature-fork'])
})

it('leaves the source chat its carried schedules, so the fork never re-arms them', async () => {
  const reply = rows.findLast((row) => row.type === 'assistant')!
  const carrier = rows.findIndex((row) => row.type === 'user')
  const { message: _message, ...carrierRow } = rows[carrier]!
  const carry = {
    ...carrierRow,
    type: 'attachment',
    uuid: '00000000-0000-4000-8000-0000000000cc',
    parentUuid: rows[carrier]!.uuid,
    attachment: {
      type: 'session_cron_carry',
      tasks: [{ id: 'nightly', cron: '0 3 * * *', prompt: 'run the report', recurring: true }]
    }
  }
  rows[carrier + 1] = { ...rows[carrier + 1], parentUuid: carry.uuid }
  rows.splice(carrier + 1, 0, carry)
  await writeFile(sourcePath, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`)

  const result = await copyTerminalChatForkCut({
    agent: 'claude',
    sessionId: SOURCE,
    filePath: sourcePath,
    codexHome: null,
    executionHostId: 'local',
    fork: true,
    forkThroughEntryId: String(reply.uuid),
    destinationCwd: '/repo/feature-fork'
  })

  const copied = (await readFile(result!.forkedSession!.filePath!, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const carried = copied.filter((row) => row.attachment?.type === 'session_cron_carry')
  expect(carried).toHaveLength(1)
  expect(carried[0].attachment.tasks).toEqual([])
})

it('leaves a fork without a cut to the ordinary path', async () => {
  await expect(
    copyTerminalChatForkCut({
      agent: 'claude',
      sessionId: SOURCE,
      filePath: sourcePath,
      codexHome: null,
      executionHostId: 'local',
      fork: true
    })
  ).resolves.toBeNull()
})

it('refuses a cut it cannot honor instead of returning an uncut copy', async () => {
  await expect(
    copyTerminalChatForkCut({
      agent: 'claude',
      filePath: sourcePath,
      codexHome: null,
      executionHostId: 'local',
      fork: true,
      forkThroughEntryId: 'entry-1'
    })
  ).rejects.toThrow('cannot be forked at that message')
})

it('refuses a client-named transcript outside this host’s Claude homes', async () => {
  const outside = await mkdtemp(join(tmpdir(), 'orca-terminal-fork-outside-'))
  try {
    const project = join(outside, 'projects', '-repo-feature')
    await mkdir(project, { recursive: true })
    const planted = join(project, `${SOURCE}.jsonl`)
    await writeFile(planted, await readFile(sourcePath, 'utf8'))
    const reply = rows.findLast((row) => row.type === 'assistant')!
    await expect(
      copyTerminalChatForkCut({
        agent: 'claude',
        sessionId: SOURCE,
        filePath: planted,
        codexHome: null,
        executionHostId: 'local',
        fork: true,
        forkThroughEntryId: String(reply.uuid),
        destinationCwd: '/repo/feature-fork'
      })
    ).rejects.toThrow('not a session of this agent')
  } finally {
    await rm(outside, { force: true, recursive: true })
  }
})

// File symlinks need a privilege on Windows.
it.skipIf(process.platform === 'win32')(
  'refuses a transcript or project bucket inside a Claude home that links outside it',
  async () => {
    const outside = await mkdtemp(join(tmpdir(), 'orca-terminal-fork-outside-'))
    try {
      const planted = join(outside, `${SOURCE}.jsonl`)
      await writeFile(planted, await readFile(sourcePath, 'utf8'))
      const linkedFile = join(root, 'projects', '-repo-feature', `${SOURCE}-linked.jsonl`)
      await symlink(planted, linkedFile)
      const linkedBucket = join(root, 'projects', '-repo-linked')
      await symlink(outside, linkedBucket, 'dir')
      const reply = rows.findLast((row) => row.type === 'assistant')!
      for (const filePath of [linkedFile, join(linkedBucket, `${SOURCE}.jsonl`)]) {
        await expect(
          copyTerminalChatForkCut({
            agent: 'claude',
            sessionId: SOURCE,
            filePath,
            codexHome: null,
            executionHostId: 'local',
            fork: true,
            forkThroughEntryId: String(reply.uuid),
            destinationCwd: '/repo/feature-fork'
          })
        ).rejects.toThrow('not a session of this agent')
      }
    } finally {
      await rm(outside, { force: true, recursive: true })
    }
  }
)

it('tells the phone a fork message missing from the saved chat, not only that the source failed', async () => {
  const unreachable = () => {
    throw new Error('not reached')
  }
  const creation = new MobileChatForkCreation({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the cut is refused before the store's settings are read.
    getStore: () => ({ getSettings: unreachable }) as unknown as RuntimeStore,
    ensureStructuredAgentSessionHost: unreachable,
    prepareSessionResume: unreachable,
    assertStableReadyGraph: () => {},
    readMobileTabs: () => undefined,
    resolveAgentLaunchRuntime: unreachable,
    getAvailableAuthoritativeWindowId: () => null,
    getWorkspaceSession: () => null,
    createOwnedTerminal: unreachable,
    getLivePty: () => undefined,
    getNotifier: () => null
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const refused = await creation
    .create({
      workspace: {
        id: 'wt',
        path: '/repo/feature-fork',
        connectionId: null,
        repo: null,
        folderWorkspace: null
      },
      worktreeId: 'wt',
      list: 'wt',
      opts: {
        sourceChatFork: {
          sessionId: SOURCE,
          throughEntryId: '00000000-0000-4000-8000-0000000000ff'
        },
        clientMutationId: 'fork-1'
      },
      graphEpoch: 1
    })
    .catch((error: unknown) => error)
  expect(mapRuntimeError('1', { runtimeId: 'host' }, refused).error).toEqual({
    code: 'chat_fork_source_unavailable',
    message: 'chat_fork_source_unavailable',
    data: { chatForkSource: { reason: 'message-missing' } }
  })
})
// Directory symlinks need a privilege on Windows.
it.skipIf(process.platform === 'win32')(
  'places the copy in the project Claude files a symlinked worktree under',
  async () => {
    const real = await mkdtemp(join(tmpdir(), 'orca-terminal-fork-real-'))
    const linked = `${real}-link`
    try {
      await symlink(real, linked, 'dir')
      const reply = rows.findLast((row) => row.type === 'assistant')!
      const result = await copyTerminalChatForkCut({
        agent: 'claude',
        sessionId: SOURCE,
        filePath: sourcePath,
        codexHome: null,
        executionHostId: 'local',
        fork: true,
        forkThroughEntryId: String(reply.uuid),
        destinationCwd: linked
      })
      const bucket = (await realpath(real)).replace(/[^a-zA-Z0-9]/g, '-')
      expect(result?.forkedSession?.filePath).toBe(
        join(root, 'projects', bucket, `${result?.forkedSession?.sessionId}.jsonl`)
      )
    } finally {
      await rm(linked, { force: true })
      await rm(real, { force: true, recursive: true })
    }
  }
)
