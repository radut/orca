import { describe, expect, it } from 'vitest'
import { workerNoPushGitEnv } from './worker-no-push-git-env'

describe('workerNoPushGitEnv', () => {
  it("keeps the user's own git -c config ahead of the push rewrite", () => {
    expect(workerNoPushGitEnv({ GIT_CONFIG_PARAMETERS: "'core.autocrlf=input'" })).toEqual({
      GIT_CONFIG_PARAMETERS:
        "'core.autocrlf=input' 'url.orca-no-push::.pushInsteadOf=' 'protocol.orca-no-push.allow=never'"
    })
  })
})
