import { afterEach, expect, it, vi } from 'vitest'
import { RuntimeClientError } from '../../runtime/connection/types'
import type {
  HostJobShow,
  HostJobState
} from '../../../shared/orchestration/hosts/host-job-contract'

vi.mock('../../output/command-result-output', () => ({ printResult: vi.fn() }))

import { ORCHESTRATION_JOB_HANDLERS } from './host-job-handlers'

afterEach(() => {
  process.exitCode = undefined
})

function show(state: HostJobState, exitCode: number | null): { result: HostJobShow } {
  return {
    result: {
      job: {
        jobId: 'job_1',
        environmentId: 'env-pod-2',
        hostName: 'pool-pod-2',
        worktree: '/work/ci',
        command: 'make test',
        terminal: 'term_job',
        state,
        exitCode,
        error: null,
        createdAt: '2026-12-10T10:00:00Z',
        endedAt: null
      },
      output: []
    }
  }
}

it('sends a pool job start that outlived its call again and waits for its real exit', async () => {
  const requests: unknown[] = []
  const call = vi.fn(async (method: string, params: { request?: string }) => {
    if (method === 'orchestration.jobStart') {
      requests.push(params.request)
      if (requests.length === 1) {
        throw new RuntimeClientError('runtime_timeout', 'Timed out waiting for the runtime.')
      }
      return show('running', null)
    }
    if (call.mock.calls.filter(([m]) => m === 'orchestration.jobShow').length === 1) {
      throw new RuntimeClientError('runtime_timeout', 'Timed out waiting for the runtime.')
    }
    return show('exited', 0)
  })
  const flags = new Map<string, string | boolean>([
    ['on', 'pool:ci'],
    ['worktree', 'id:repo::/work/ci'],
    ['command', 'make test'],
    ['wait', true],
    ['retry-request', 'req-1']
  ])

  const ctx = { flags, client: { call }, json: true }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: job-start reads only flags, json and client.call, all given here.
  await ORCHESTRATION_JOB_HANDLERS['orchestration job-start'](ctx as never)

  expect(requests).toEqual(['req-1', 'req-1'])
  expect(process.exitCode).toBeUndefined()
})
