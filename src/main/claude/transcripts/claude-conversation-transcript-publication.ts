import { open, rm } from 'node:fs/promises'
import { renameDurable } from '../../filesystem/durable-file-write'

// One write per row costs a syscall round trip each; a long chat has hundreds of thousands of rows.
const WRITE_BATCH_CHARS = 1024 * 1024

/** Serialize one record at a time in large writes, then publish the fsynced file with Windows rename retries. */
export async function publishClaudeConversationTranscript(
  temporaryPath: string,
  destination: string,
  entries: Iterable<unknown>
): Promise<void> {
  const handle = await open(temporaryPath, 'wx', 0o600)
  let published = false
  try {
    try {
      let batch: string[] = []
      let batchChars = 0
      for (const entry of entries) {
        const line = `${JSON.stringify(entry)}\n`
        batch.push(line)
        batchChars += line.length
        if (batchChars >= WRITE_BATCH_CHARS) {
          await handle.writeFile(batch.join(''), 'utf8')
          batch = []
          batchChars = 0
        }
      }
      if (batch.length > 0) {
        await handle.writeFile(batch.join(''), 'utf8')
      }
      await handle.sync()
    } finally {
      await handle.close()
    }
    await renameDurable(temporaryPath, destination)
    published = true
  } finally {
    if (!published) {
      await rm(temporaryPath, { force: true })
    }
  }
}
