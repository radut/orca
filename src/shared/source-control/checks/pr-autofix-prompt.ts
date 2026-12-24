import type { PRCheckDetail, PRCheckRunDetails } from '../../github/checks/check-types'
import { buildFixBrokenChecksPrompt, getBrokenChecks } from './pr-checks-fix-prompt'

export const PR_AUTOFIX_DEFAULT_ROUNDS = 3
export const PR_AUTOFIX_MAX_ROUNDS = 10

export type PrAutofixProvider = 'github' | 'gitlab'

/** Rounds from a user value: whole numbers from 1 to the cap, else the default. */
export function normalizePrAutofixRounds(value: unknown): number {
  const rounds = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof rounds === 'number' && Number.isInteger(rounds) && rounds >= 1
    ? Math.min(rounds, PR_AUTOFIX_MAX_ROUNDS)
    : PR_AUTOFIX_DEFAULT_ROUNDS
}

function providerCommands(
  provider: PrAutofixProvider,
  number: number
): { watch: string; failedLogs: string; mergeState: string } {
  return provider === 'gitlab'
    ? {
        watch: 'glab ci status --live',
        failedLogs: 'glab ci view or glab ci trace <job-id>',
        mergeState: `glab mr view ${number}`
      }
    : {
        watch: `gh pr checks ${number} --watch`,
        failedLogs: 'gh run view <run-id> --log-failed',
        mergeState: `gh pr view ${number} --json mergeable,mergeStateStatus,baseRefName`
      }
}

/** One agent turn that fixes red CI and merge conflicts, then re-checks after each push for up to maxRounds. */
export function buildPrAutofixPrompt(args: {
  provider: PrAutofixProvider
  reviewNumber: number
  reviewTitle: string
  reviewUrl: string
  baseRefName?: string | null
  checks: PRCheckDetail[]
  checkRunDetailsByCheckKey?: Record<string, PRCheckRunDetails>
  hasConflicts: boolean
  maxRounds?: number
}): string {
  const reviewKind = args.provider === 'gitlab' ? 'MR' : 'PR'
  const rounds = normalizePrAutofixRounds(args.maxRounds)
  const commands = providerCommands(args.provider, args.reviewNumber)
  const base = args.baseRefName ? `origin/${args.baseRefName}` : 'its base branch'
  const sections: string[] = [
    `Autofix ${reviewKind} ${args.provider === 'gitlab' ? '!' : '#'}${args.reviewNumber}: get its CI green and clear merge conflicts, in at most ${rounds} rounds. This prompt is round 1.`,
    'Work on the branch checked out here, which must be the head branch of this review. If it is not, stop and say so.'
  ]
  if (args.hasConflicts) {
    sections.push(
      '',
      `Merge conflicts: the host reports this ${reviewKind} conflicts with its base branch. Fetch, then merge ${base} into this branch (do not rebase or force-push). Resolve each conflict keeping the intent of both sides, run the relevant checks, and commit the merge.`
    )
  }
  if (getBrokenChecks(args.checks).length > 0) {
    sections.push(
      '',
      buildFixBrokenChecksPrompt({
        reviewKind,
        reviewNumber: args.reviewNumber,
        reviewTitle: args.reviewTitle,
        reviewUrl: args.reviewUrl,
        checks: args.checks,
        checkRunDetailsByCheckKey: args.checkRunDetailsByCheckKey
      })
    )
  } else if (!args.hasConflicts) {
    sections.push(
      '',
      `No failing check or conflict is listed right now. Check the current state with ${commands.mergeState} and ${commands.watch} first.`
    )
  }
  sections.push(
    '',
    'Loop rules:',
    '- At the end of each round, commit your changes and push to the same branch (no force-push).',
    `- Then wait for CI on the new head commit with ${commands.watch}, and re-read the merge state with ${commands.mergeState}.`,
    '- If all checks pass and there is no conflict, stop and report that the review is green.',
    `- Otherwise start the next round from the fresh failures (read their logs with ${commands.failedLogs}) and the fresh conflict state.`,
    `- Stop after round ${rounds} even if it is still red, and report what still fails and why.`,
    '- Also stop and ask the user when a failure is not caused by this branch, its cause is uncertain, or a round made no progress on the same failure.',
    '- Say which round you are on when you start it.'
  )
  return sections.join('\n')
}
