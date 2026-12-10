import { defineMethod } from '../../core'
import {
  TerminalLimitResumePaneParams,
  TerminalLimitResumesParams
} from '../../../../../shared/terminal/limit-resume/terminal-limit-resume'

/** Usage-limited terminal agents this host resumes at reset, and a person's cancel or resume now. */
export const TERMINAL_LIMIT_RESUME_METHODS = [
  defineMethod({
    name: 'terminal.limitResumes',
    permission: 'workspace',
    share: 'not-shared',
    params: TerminalLimitResumesParams,
    handler: async (_params, { runtime }) => ({ resumes: runtime.terminalLimitResumes.list() })
  }),
  defineMethod({
    name: 'terminal.cancelLimitResume',
    permission: 'workspace',
    share: 'not-shared',
    params: TerminalLimitResumePaneParams,
    handler: async (params, { runtime }) => ({
      cancelled: runtime.terminalLimitResumes.cancel(params.paneKey)
    })
  }),
  defineMethod({
    name: 'terminal.resumeLimitNow',
    permission: 'workspace',
    share: 'not-shared',
    params: TerminalLimitResumePaneParams,
    handler: async (params, { runtime }) => ({
      resumed: await runtime.terminalLimitResumes.resumeNow(params.paneKey)
    })
  })
]
