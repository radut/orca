// Sends an items store's owed mail page by page, and says which chats it all reached.
import type { BotItemsRemote } from './bot-items-ops'
import type { BotItemMail } from './bot-items-schema'

/** A mail that fails is left owed, and the rest still go; `settled` names the chats a page reached. */
export async function sendOwedMailPages(
  store: BotItemsRemote,
  sendMail: (mail: BotItemMail) => Promise<boolean>,
  warn: (error: unknown) => unknown,
  settled: (chatIds: string[]) => void
): Promise<void> {
  let after = 0
  for (;;) {
    const { mails, through } = await store.owedMail(after)
    if (through === null) {
      return
    }
    const sent: number[] = []
    const chats = new Set<string>()
    for (const mail of mails) {
      try {
        if (await sendMail(mail)) {
          sent.push(...mail.changes.map(({ event }) => event.id))
          chats.add(mail.chatId)
        }
      } catch (error) {
        // Left owed: the next write or startup sends it under the same id.
        warn(error)
      }
    }
    if (sent.length > 0) {
      await store.markMailSent(sent)
      settled([...chats])
    }
    after = through
  }
}
