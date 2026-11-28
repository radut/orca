import type { OrchestrationReaderClient } from '../runtime/orchestration/db/reader-worker/orchestration-reader-client'
import { readBotGroupPosts } from '../runtime/orchestration/db/reader-worker/bot-group-post-read'
import { readBotGroupTurnSource } from '../runtime/orchestration/db/reader-worker/bot-group-turn-source'

type InPlaceReads = NonNullable<ConstructorParameters<typeof OrchestrationReaderClient>[2]>

/** Room reads for an in-memory database, which has no file for the reader thread to open. */
export function inMemoryBotGroupReads(): InPlaceReads {
  return {
    botGroupPosts: (connection, args) => readBotGroupPosts(connection.db, args),
    botGroupTurnSource: (connection, args) => readBotGroupTurnSource(connection.db, args)
  }
}
