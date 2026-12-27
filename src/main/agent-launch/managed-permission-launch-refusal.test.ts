import { afterEach, describe, expect, it } from 'vitest'
import {
  resetManagedPolicyStateForTests,
  setManagedPolicyStateForTests
} from '../orca-profiles/managed-policy/managed-policy-state'
import { agentLaunchExceedsManagedPermissions } from './managed-permission-launch-refusal'

function launch(agent: 'claude' | 'codex' | 'goose', args: string, env = {}) {
  return agentLaunchExceedsManagedPermissions({
    agent,
    texts: [agent, args],
    env,
    platform: 'linux',
    shell: 'posix'
  })
}

describe('agentLaunchExceedsManagedPermissions', () => {
  afterEach(() => resetManagedPolicyStateForTests())

  it('refuses bypass flags, aliases and env only while the policy forbids them', () => {
    expect(launch('claude', '--dangerously-skip-permissions')).toBe(false)
    setManagedPolicyStateForTests({
      status: 'active',
      policy: {
        requireSignIn: false,
        offlineGraceHours: 72,
        runtime: { disableBypassPermissions: true },
        source: 'linux-etc'
      }
    })
    expect(launch('claude', '--model opus --dangerously-skip-permissions')).toBe(true)
    expect(launch('claude', '--permission-mode bypassPermissions')).toBe(true)
    expect(launch('codex', '--yolo')).toBe(true)
    expect(launch('codex', '-s danger-full-access')).toBe(true)
    expect(launch('goose', '', { GOOSE_MODE: 'auto' })).toBe(true)
    expect(launch('claude', '--permission-mode=bypassPermissions')).toBe(true)
    expect(launch('codex', '-a never')).toBe(true)
    expect(
      agentLaunchExceedsManagedPermissions({
        agent: 'claude',
        texts: ['claude'],
        env: {},
        platform: 'linux',
        shell: 'posix',
        sessionOptions: { permissionMode: 'full-access' }
      })
    ).toBe(true)
    expect(launch('claude', '--permission-mode auto --model opus')).toBe(false)
    expect(launch('codex', '-a on-request -s read-only -c approvals_reviewer=user')).toBe(false)
    expect(launch('claude', '"--dangerously-skip-permissions"')).toBe(true)
    expect(launch('claude', '"explain --dangerously-skip-permissions"')).toBe(false)
  })

  it('refuses everything while the policy is invalid', () => {
    setManagedPolicyStateForTests({ status: 'invalid', source: 'linux-etc', error: 'bad' })
    expect(launch('claude', '--dangerously-skip-permissions')).toBe(true)
  })
})
