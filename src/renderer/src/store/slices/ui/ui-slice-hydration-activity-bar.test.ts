import { describe, expect, it } from 'vitest'
import { sanitizeActivityBarArrangement } from './ui-slice-hydration-activity-bar'

const EMPTY = {
  activityBarOrder: [],
  activityBarBotOrder: [],
  activityBarHidden: [],
  activityBarShown: []
}

describe('sanitizeActivityBarArrangement', () => {
  it('loads an arrangement saved before opt-in items unchanged, with none shown', () => {
    expect(
      sanitizeActivityBarArrangement(
        {
          activityBarOrder: ['checks', 'explorer'],
          activityBarBotOrder: ['bot-chats'],
          activityBarHidden: ['plugin:a/panel'],
          activityBarPosition: 'side'
        },
        EMPTY
      )
    ).toEqual({
      activityBarPosition: 'side',
      activityBarOrder: ['checks', 'explorer'],
      activityBarBotOrder: ['bot-chats'],
      activityBarHidden: ['plugin:a/panel'],
      activityBarShown: []
    })
  })

  it('keeps a shown opt-in item across restarts', () => {
    expect(
      sanitizeActivityBarArrangement({ activityBarShown: ['git-graph', 7] }, EMPTY).activityBarShown
    ).toEqual(['git-graph'])
  })
})
