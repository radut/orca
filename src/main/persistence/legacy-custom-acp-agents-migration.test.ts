import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installFakeAppEnvironment } from '../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import {
  closeTestStores,
  createStore,
  readDataFile,
  testState,
  writeDataFile
} from './persistence-test-harness'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: { isEncryptionAvailable: () => false }
}))

const runtimeCommand = '/data/agent-runtimes/acp-registry/acme-agent/1.2.0/acme'
const legacyRows = [
  {
    id: 'custom-acp-model',
    name: 'Model',
    command: 'model-acp',
    args: ['--acp'],
    env: { TOKEN: 'secret' },
    defaultModel: 'large',
    newChatPermission: 'ask'
  },
  {
    id: 'custom-acp-registry',
    name: 'Acme',
    command: runtimeCommand,
    args: [],
    env: {},
    registry: { id: 'acme-agent', version: '1.2.0' }
  },
  {
    id: 'custom-acp-npx',
    name: 'Npx',
    command: 'npx',
    args: ['-y', 'pkg'],
    env: {},
    registry: { id: 'npx-agent', version: '2.0.0' }
  },
  { id: 'custom-acp-off', name: 'Off', command: 'off-acp', args: [], env: {}, disabled: true },
  {
    id: 'custom-acp-long',
    name: 'Long',
    command: 'long-acp',
    args: [],
    env: { BIG: 'x'.repeat(5000) }
  }
]
const upstreamRow = { id: 'mine', name: 'Mine', command: 'mine-acp', args: [] }

describe('custom ACP agents saved by the older schema', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-legacy-custom-acp-'))
    installFakeAppEnvironment({ getPath: () => testState.dir })
  })

  afterEach(async () => {
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
  })

  it('converts runnable rows, parks every old row, and keeps both across reloads', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeDataFile({
      schemaVersion: 1,
      repos: [],
      worktreeMeta: {},
      settings: {
        customAcpAgents: [upstreamRow, ...legacyRows],
        defaultCustomAcpAgent: 'custom-acp-model'
      },
      ui: {},
      githubCache: { pr: {}, issue: {} },
      workspaceSession: {}
    })
    const expectedAgents = [
      upstreamRow,
      {
        id: 'custom-acp-model',
        name: 'Model',
        command: 'model-acp',
        args: ['--acp'],
        env: { TOKEN: 'secret' }
      },
      {
        id: 'custom-acp-registry',
        name: 'Acme',
        command: runtimeCommand,
        args: [],
        registry: { id: 'acme-agent', version: '1.2.0', distribution: 'binary' as const }
      },
      { id: 'custom-acp-npx', name: 'Npx', command: 'npx', args: ['-y', 'pkg'] }
    ]

    const first = createStore()
    expect(first.getSettings().customAcpAgents).toEqual(expectedAgents)
    expect(first.getSettings().legacyCustomAcpAgents).toEqual(legacyRows)
    first.updateSettings({ legacyCustomAcpAgents: [], customAcpAgents: expectedAgents })
    expect(first.getSettings().legacyCustomAcpAgents).toEqual(legacyRows)
    await first.flushAsync()
    await closeTestStores()

    const second = createStore()
    expect(second.getSettings().customAcpAgents).toEqual(expectedAgents)
    expect(second.getSettings().legacyCustomAcpAgents).toEqual(legacyRows)
    expect(readDataFile().settings.legacyCustomAcpAgents).toEqual(legacyRows)
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/secret|TOKEN|BIG|xxxx/)
  })
})
