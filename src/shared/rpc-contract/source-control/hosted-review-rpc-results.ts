import type {
  CreateHostedReviewResult,
  CreateStackedHostedReviewResult,
  HostedReviewCreationEligibility,
  HostedReviewForBranchReply,
  HostedReviewProvider
} from '../../source-control/hosted-review/hosted-review-contracts'

export type HostedReviewRpcResults = {
  'hostedReview.create': CreateHostedReviewResult
  'hostedReview.createStacked': CreateStackedHostedReviewResult
  'hostedReview.detectProvider': HostedReviewProvider
  /** The outcome only answers a call that sent `reportReadOutcome`. */
  'hostedReview.forBranch': HostedReviewForBranchReply
  'hostedReview.getCreationEligibility': HostedReviewCreationEligibility
}
