import type { HandlerGroup } from '../dispatch/handler-group-manifest'

/** Review with AI (`orca review`) and the review bot on the coordinator (`orca review-bot`). */
export const REVIEW_HANDLER_GROUPS: readonly HandlerGroup[] = [
  {
    name: 'review',
    keys: [
      'review run',
      'review findings',
      'review auto',
      'review reviewers',
      'review status',
      'review cancel'
    ],
    load: async () => (await import('../review/review.js')).REVIEW_HANDLERS
  },
  {
    name: 'review-bot',
    keys: [
      'review-bot watch',
      'review-bot unwatch',
      'review-bot resume',
      'review-bot run',
      'review-bot status',
      'review-bot settings'
    ],
    load: async () => (await import('./review-bot.js')).REVIEW_BOT_HANDLERS
  }
]
