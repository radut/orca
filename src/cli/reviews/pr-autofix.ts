// `orca pr autofix <n>`: one agent in the review's workspace, prompted with the failing logs and
// conflict state, that pushes and re-checks until green or out of rounds.
import type { CommandHandler } from '../dispatch/dispatch'
import type { RuntimeClient } from '../runtime/client'
import { RuntimeClientError } from '../runtime/connection/types'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import {
  getRequiredWorktreeSelector,
  resolveCurrentWorktreeSelector
} from '../workspace-selection/workspace-selector'
import {
  callAgentLaunch,
  formatAgentLaunch,
  getAgentLaunchCapabilities,
  parseCliAgent,
  readCliAgentLaunch
} from '../agents/agent-launch-request'
import { readInstalledAgents } from '../agents/installed-agents'
import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'
import type {
  RuntimeWorktreeListResult,
  RuntimeWorktreeRecord
} from '../../shared/worktree/catalog/runtime-worktree-contracts'
import type {
  HostedReviewInfo,
  HostedReviewProvider
} from '../../shared/source-control/hosted-review/hosted-review-contracts'
import type { PRCheckDetail, PRCheckRunDetails } from '../../shared/github/checks/check-types'
import type { GitLabWorkItemDetails } from '../../shared/gitlab/gitlab-types'
import { gitLabPipelineJobsToPRChecks } from '../../shared/source-control/checks/gitlab/gitlab-pipeline-checks'
import {
  gitLabJobCanHaveTrace,
  gitLabJobTraceToCheckRunDetails
} from '../../shared/source-control/checks/gitlab/gitlab-job-trace-check-details'
import {
  collectFixChecksPromptDetails,
  hasGitHubCheckHandle
} from '../../shared/source-control/checks/pr-checks-fix-prompt'
import {
  buildPrAutofixPrompt,
  normalizePrAutofixRounds,
  PR_AUTOFIX_MAX_ROUNDS
} from '../../shared/source-control/checks/pr-autofix-prompt'

type AutofixProvider = 'github' | 'gitlab'

function parseReviewNumber(raw: string): number {
  const number = Number(raw.replace(/^[#!]/, ''))
  if (!Number.isInteger(number) || number <= 0) {
    throw new RuntimeClientError('invalid_argument', 'pr autofix takes a PR or MR number, like 482')
  }
  return number
}

function parseRounds(flags: Map<string, string | boolean>): number | undefined {
  const raw = getOptionalStringFlag(flags, 'rounds')
  if (raw === undefined) {
    return undefined
  }
  const rounds = Number(raw)
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > PR_AUTOFIX_MAX_ROUNDS) {
    throw new RuntimeClientError(
      'invalid_argument',
      `--rounds takes a whole number from 1 to ${PR_AUTOFIX_MAX_ROUNDS}`
    )
  }
  return rounds
}

function linkedReviewNumber(
  worktree: RuntimeWorktreeRecord,
  provider: AutofixProvider
): number | null {
  return (provider === 'gitlab' ? worktree.linkedGitLabMR : worktree.linkedPR) ?? null
}

/** The named workspace, else the current one when it is linked to the review, else the only workspace linked to it. */
async function resolveReviewWorktree(
  client: RuntimeClient,
  flags: Map<string, string | boolean>,
  cwd: string,
  number: number,
  readProvider: (repoId: string) => Promise<HostedReviewProvider>
): Promise<{
  selector: string
  worktree: RuntimeWorktreeRecord
  provider: HostedReviewProvider
}> {
  const explicit = flags.has('worktree')
  const selector = explicit
    ? await getRequiredWorktreeSelector(flags, 'worktree', cwd, client)
    : await resolveCurrentWorktreeSelector(cwd, client)
  const shown = (
    await client.call<{ worktree: RuntimeWorktreeRecord }>('worktree.show', { worktree: selector })
  ).result.worktree
  const provider = await readProvider(shown.repoId)
  if (
    explicit ||
    (provider !== 'github' && provider !== 'gitlab') ||
    linkedReviewNumber(shown, provider) === number
  ) {
    return { selector, worktree: shown, provider }
  }
  const listed = await client.call<RuntimeWorktreeListResult>('worktree.list', {
    repo: `id:${shown.repoId}`,
    limit: 10_000
  })
  const linked = listed.result.worktrees.filter(
    (candidate) => linkedReviewNumber(candidate, provider) === number
  )
  return linked.length === 1
    ? { selector: `id:${linked[0].id}`, worktree: linked[0], provider }
    : { selector, worktree: shown, provider }
}

async function readGitHubChecks(
  client: RuntimeClient,
  repo: string,
  review: HostedReviewInfo
): Promise<{ checks: PRCheckDetail[]; details: Record<string, PRCheckRunDetails> }> {
  const prRepo = review.githubRepository
    ? { owner: review.githubRepository.owner, repo: review.githubRepository.repo }
    : null
  const checks = (
    await client.call<PRCheckDetail[]>('github.prChecks', {
      repo,
      prNumber: review.number,
      headSha: review.headSha,
      prRepo,
      noCache: true
    })
  ).result
  const details = await collectFixChecksPromptDetails(checks, async (check) =>
    hasGitHubCheckHandle(check)
      ? (
          await client.call<PRCheckRunDetails | null>('github.prCheckDetails', {
            repo,
            checkRunId: check.checkRunId,
            workflowRunId: check.workflowRunId,
            checkName: check.name,
            url: check.url,
            prRepo
          })
        ).result
      : null
  )
  return { checks, details }
}

async function readGitLabChecks(
  client: RuntimeClient,
  repo: string,
  review: HostedReviewInfo
): Promise<{ checks: PRCheckDetail[]; details: Record<string, PRCheckRunDetails> }> {
  const projectRef = review.gitlabProject ?? null
  const mr = (
    await client.call<GitLabWorkItemDetails | null>('gitlab.workItemDetails', {
      repo,
      iid: review.number,
      type: 'mr',
      projectRef
    })
  ).result
  const checks = gitLabPipelineJobsToPRChecks(mr?.pipelineJobs ?? [])
  const emptyTrace = { emptyTrace: 'No log is available for this GitLab job.' }
  const details = await collectFixChecksPromptDetails(checks, async (check) => {
    if (!check.gitlabJobId) {
      return null
    }
    if (!gitLabJobCanHaveTrace(check)) {
      return gitLabJobTraceToCheckRunDetails(check, '', emptyTrace)
    }
    const trace = (
      await client.call<{ ok: boolean; trace?: string }>('gitlab.jobTrace', {
        repo,
        jobId: check.gitlabJobId,
        projectRef: check.gitlabJobProjectRef ?? projectRef,
        logExcerpt: true
      })
    ).result
    return trace.ok ? gitLabJobTraceToCheckRunDetails(check, trace.trace ?? '', emptyTrace) : null
  })
  return { checks, details }
}

async function resolveAgent(
  client: RuntimeClient,
  flags: Map<string, string | boolean>,
  worktree: RuntimeWorktreeRecord
): Promise<TuiAgent> {
  const named = getOptionalStringFlag(flags, 'agent')
  if (named !== undefined) {
    return parseCliAgent(named)
  }
  const { agents, settings } = (await readInstalledAgents(client, worktree)).result
  const enabled = agents.filter((id) => !settings?.disabledTuiAgents?.includes(id))
  const agent = enabled.find((id) => id === settings?.defaultTuiAgent) ?? enabled[0]
  if (!agent) {
    throw new RuntimeClientError(
      'invalid_argument',
      'No enabled agent was found for this workspace; pass --agent <id> (see `orca agent installed`).'
    )
  }
  return agent
}

export const PR_AUTOFIX_HANDLERS: Record<string, CommandHandler> = {
  'pr autofix': async ({ flags, client, cwd, json, rawArgs }) => {
    const number = parseReviewNumber(getRequiredStringFlag(flags, 'pr'))
    const rounds = normalizePrAutofixRounds(parseRounds(flags))
    if (client.isRemote && !flags.has('worktree')) {
      throw new RuntimeClientError(
        'invalid_argument',
        'Remote pr autofix requires --worktree because the client cwd cannot identify a server worktree.'
      )
    }
    const { selector, worktree, provider } = await resolveReviewWorktree(
      client,
      flags,
      cwd,
      number,
      async (repoId) =>
        (
          await client.call<HostedReviewProvider>('hostedReview.detectProvider', {
            repo: `id:${repoId}`
          })
        ).result
    )
    if (provider !== 'github' && provider !== 'gitlab') {
      throw new RuntimeClientError(
        'unsupported',
        'pr autofix supports GitHub pull requests and GitLab merge requests only.'
      )
    }
    if (!worktree.branch) {
      throw new RuntimeClientError(
        'invalid_argument',
        'pr autofix needs a git worktree on the review branch; pass --worktree <selector>.'
      )
    }
    const repo = `id:${worktree.repoId}`
    const review = (
      await client.call<HostedReviewInfo | null>('hostedReview.forBranch', {
        repo,
        branch: worktree.branch,
        force: true,
        ...(provider === 'gitlab' ? { linkedGitLabMR: number } : { linkedGitHubPR: number })
      })
    ).result
    if (!review || review.number !== number) {
      throw new RuntimeClientError(
        'not_found',
        `Could not read ${provider === 'gitlab' ? 'MR !' : 'PR #'}${number} for this workspace.`
      )
    }
    const { checks, details } =
      provider === 'gitlab'
        ? await readGitLabChecks(client, repo, review)
        : await readGitHubChecks(client, repo, review)
    const prompt = buildPrAutofixPrompt({
      provider,
      reviewNumber: number,
      reviewTitle: review.title,
      reviewUrl: review.url,
      baseRefName: review.baseRefName,
      checks,
      checkRunDetailsByCheckKey: details,
      hasConflicts: review.mergeable === 'CONFLICTING',
      maxRounds: rounds
    })
    const promptFlags = new Map(flags)
    promptFlags.set('prompt', prompt)
    const launch = readCliAgentLaunch(promptFlags, await resolveAgent(client, flags, worktree), {
      createsWorktree: false
    })
    const capabilities = await getAgentLaunchCapabilities(client)
    if (!capabilities) {
      throw new RuntimeClientError(
        'incompatible_runtime',
        'This Orca host cannot start agents from the CLI. Update Orca on the execution host.'
      )
    }
    const result = await callAgentLaunch(
      client,
      launch,
      {
        target: { kind: 'existing', worktree: selector },
        presentation: flags.get('focus') === true ? 'focused' : 'background'
      },
      capabilities,
      rawArgs
    )
    printResult(result, json, formatAgentLaunch)
  }
}
