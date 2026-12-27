import { errnoCodeOrUnknown } from '../../../shared/errors/errno-code'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** A host file of keyed records under one version, kept across Orca restarts. */
export type VersionedJsonRecordFile<T> = {
  /** Null when the file exists but could not be read: what it holds is then unknown. */
  load(userDataPath: string): Promise<[string, T][] | null>
  save(userDataPath: string, records: ReadonlyMap<string, T>): void
}

export function versionedJsonRecordFile<T>(
  fileName: string,
  version: number,
  isRecord: (value: unknown) => value is T
): VersionedJsonRecordFile<T> {
  let saving: Promise<void> = Promise.resolve()
  return {
    async load(userDataPath) {
      let raw: string
      try {
        raw = await readFile(join(userDataPath, fileName), 'utf8')
      } catch (error) {
        return errnoCodeOrUnknown(error) === 'ENOENT' ? [] : null
      }
      try {
        const parsed: unknown = JSON.parse(raw)
        if (
          !parsed ||
          typeof parsed !== 'object' ||
          !('version' in parsed) ||
          parsed.version !== version ||
          !('records' in parsed) ||
          !parsed.records ||
          typeof parsed.records !== 'object'
        ) {
          return []
        }
        return Object.entries(parsed.records).filter((entry): entry is [string, T] =>
          isRecord(entry[1])
        )
      } catch {
        return []
      }
    },
    // Saves in order, each write whole (temp file then rename), so a crash mid-save keeps the last good file.
    save(userDataPath, records) {
      const contents = JSON.stringify({ version, records: Object.fromEntries(records) })
      const target = join(userDataPath, fileName)
      const temp = `${target}.${process.pid}.tmp`
      saving = saving
        .then(async () => {
          await writeFile(temp, contents, { mode: 0o600 })
          await rename(temp, target)
        })
        .catch(() => {
          // A full or read-only disk loses only what an Orca restart would remember.
        })
    }
  }
}
