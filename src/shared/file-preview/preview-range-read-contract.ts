/** A preview range read over IPC. `pin` proves the range is of the returned `version`; passing that
 *  back rejects once the file has changed. */
export type PreviewRangeReadArgs = {
  url: string
  offset: number
  length: number
  version?: string
  pin?: boolean
}

export type PreviewRangeReadResult = { bytes: Uint8Array; version: string }
