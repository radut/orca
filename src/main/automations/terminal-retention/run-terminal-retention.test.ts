import { describe, expect, it } from 'vitest'
import type { AutomationRun } from '../../../shared/automations/history/automation-run'
import { createRunTerminalRetention, type RunTerminalRetentionDeps } from './run-terminal-retention'

function completedRun(): AutomationRun {
  return {
    id: 'run',
    automationId: 'automation',
    title: 'Automation run',
    scheduledFor: 1,
    status: 'completed',
    trigger: 'scheduled',
    workspaceId: 'workspace',
    sessionKind: 'terminal',
    chatSessionId: null,
    terminalSessionId: 'tab',
    terminalPaneKey: 'tab:pane',
    terminalPtyId: 'pty',
    outputSnapshot: null,
    usage: null,
    error: null,
    createdAt: 1,
    startedAt: 1,
    dispatchedAt: 1
  }
}

function retentionDeps(run: AutomationRun): RunTerminalRetentionDeps {
  return {
    listRuns: () => [run],
    ownsRunChat: () => false,
    findAutomation: () => undefined,
    closeDefaults: () => ({}),
    observeRunSession: () => {
      throw new Error('drain reads no session timers')
    },
    viewedNow: () => false,
    closeRunTab: async () => 'closed',
    recordRunSession: async () => {},
    terminalClientUse: () => 'unused',
    runTerminalAlive: () => true,
    runPaneKept: () => true,
    runPaneHoldsLiveWork: () => false,
    shellAloneAtPrompt: async () => false,
    closeRunTerminal: async () => true,
    runOwnsWorkspace: () => false,
    sleepRunWorkspace: async () => true,
    forgetRunTerminal: async () => {},
    inAutomationLane: (_id, operation) => operation()
  }
}

function drainWith(overrides: Partial<RunTerminalRetentionDeps> = {}): Promise<number> {
  return createRunTerminalRetention({ ...retentionDeps(completedRun()), ...overrides }).drain()
}

describe('run terminal retention', () => {
  it('never releases a completed run whose pane still runs the work its turn left behind', async () => {
    expect(await drainWith({ runPaneHoldsLiveWork: () => true })).toBe(0)
    expect(await drainWith()).toBe(1)
  })

  it('keeps a run terminal its user opens while the idle shell probe is pending', async () => {
    let clientUse: 'used' | 'unused' = 'unused'
    expect(
      await drainWith({
        runPaneHoldsLiveWork: () => true,
        terminalClientUse: () => clientUse,
        shellAloneAtPrompt: async () => {
          clientUse = 'used'
          return true
        }
      })
    ).toBe(0)
    expect(
      await drainWith({ runPaneHoldsLiveWork: () => true, shellAloneAtPrompt: async () => true })
    ).toBe(1)
  })

  it('ends a run chat session once its tab is gone, even while the run is still dispatched', async () => {
    const forgotten: string[] = []
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: retention reads only these fields.
    const chatRun = {
      ...completedRun(),
      status: 'dispatched',
      terminalPaneKey: null,
      terminalPtyId: null,
      sessionKind: 'chat',
      chatSessionId: 'chat'
    } as AutomationRun
    await createRunTerminalRetention({
      ...retentionDeps(chatRun),
      ownsRunChat: () => true,
      runTerminalAlive: () => false,
      forgetRunTerminal: async (run) => {
        forgotten.push(run.id)
      }
    }).sweep()
    expect(forgotten).toEqual(['run'])
  })
})
