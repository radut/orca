// The words the review bot's chat and the owner's phone get for one review.
import { AI_REVIEW_SEVERITIES } from '../ai-review/ai-review-types'
import type { ReviewFindingsReport } from './review-bot-report'

const TOP_FINDINGS = 10

/** The workspace's folder name, the readable part of `<repoId>::<path>`. */
export function workspaceLabel(worktreeId: string): string {
  const path = worktreeId.includes('::')
    ? worktreeId.slice(worktreeId.indexOf('::') + 2)
    : worktreeId
  return path.split(/[\\/]/).findLast(Boolean) ?? worktreeId
}

export function severityCounts(report: Pick<ReviewFindingsReport, 'findings'>): string {
  const parts = AI_REVIEW_SEVERITIES.flatMap((severity) => {
    const count = report.findings.filter((finding) => finding.severity === severity).length
    return count > 0 ? [`${count} ${severity}`] : []
  })
  return parts.join(', ')
}

export function reviewHeadline(report: ReviewFindingsReport, fixed: number): string {
  const where = `${workspaceLabel(report.worktreeId)} at ${report.commit.slice(0, 10)}`
  if (report.state === 'skipped') {
    return `${where}: the turn after the findings changed nothing.`
  }
  if (report.state === 'failed') {
    return `${where}: the review failed${report.error ? ` (${report.error})` : ''}.`
  }
  const counts = severityCounts(report)
  const found =
    report.findingCount === 0
      ? 'no findings'
      : `${report.findingCount} finding${report.findingCount === 1 ? '' : 's'} (${counts})`
  const fixedText = fixed > 0 ? `, ${fixed} fixed since the last round` : ''
  return `${where}: ${found}, ${report.delivered} sent to the worker${fixedText}.`
}

export function reviewSummaryBody(report: ReviewFindingsReport, fixed: number): string {
  const lines = report.findings.slice(0, TOP_FINDINGS).map((finding) => {
    const at = finding.lineNumber === 0 ? '' : `:${finding.lineNumber}`
    return `- ${finding.filePath}${at} [${finding.severity}${finding.sent ? '' : ', not sent'}] ${finding.title}`
  })
  const more =
    report.findingCount > lines.length
      ? [`(${report.findingCount - lines.length} more as notes in the workspace's diff)`]
      : []
  return [
    reviewHeadline(report, fixed),
    ...(lines.length > 0 ? ['', ...lines, ...more] : []),
    '',
    `Workspace: ${report.worktreeId}`,
    `Worker: ${report.dispatchId ?? 'none'}; trigger: ${report.trigger}; run: ${report.runId}`
  ].join('\n')
}

/** Worth a phone notice: something the owner should see without opening the chat. */
export function needsOwnerAttention(report: ReviewFindingsReport): boolean {
  return report.findings.some(
    (finding) =>
      finding.severity === 'blocker' || (finding.severity === 'should-fix' && !finding.sent)
  )
}
