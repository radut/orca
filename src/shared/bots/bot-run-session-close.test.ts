import { describe, expect, it } from 'vitest'
import { botRunSessionClose } from './bot-run-session-close'

const HOUR = 60 * 60 * 1000
const host = { idleMinutes: 120, waitingMinutes: 1440 }

describe('botRunSessionClose', () => {
  it('takes the automation first, then the bot, then the host default', () => {
    expect(botRunSessionClose(undefined, {}, host)).toMatchObject({
      idleMs: 2 * HOUR,
      waitingMs: 24 * HOUR
    })
    expect(botRunSessionClose(undefined, { runChatsCloseAfter: '7d' }, host).idleMs).toBe(
      7 * 24 * HOUR
    )
    expect(botRunSessionClose(undefined, { runChatsCloseAfter: 'never' }, host).idleMs).toBeNull()
    const own = botRunSessionClose(
      { idleMinutes: 30, keepPreviousRunSession: true },
      { runChatsCloseAfter: 'never' },
      host
    )
    expect(own).toEqual({ idleMs: HOUR / 2, waitingMs: 24 * HOUR, keepPreviousRunSession: true })
  })
})
