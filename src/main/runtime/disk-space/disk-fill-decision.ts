const GB = 1024 ** 3

const DISK_FILL_LOW_BYTES = 2 * GB
const DISK_FILL_DROP_BYTES = 20 * GB
const DISK_FILL_WINDOW_MS = 5 * 60_000

type DiskFillVolume = {
  samples: { at: number; freeBytes: number }[]
  /** Set from the alert until the fill stops and space comes back by a floor's worth above its lowest. */
  episode: { lowestFreeBytes: number; low: boolean } | null
}

export type DiskFillAlert = { reason: 'low' | 'drop'; freeBytes: number; dropBytes: number }

export function newDiskFillVolume(): DiskFillVolume {
  return { samples: [], episode: null }
}

/** Records one reading; returns the alert to raise, at most one per episode plus one escalation to low. */
export function recordDiskFillSample(
  volume: DiskFillVolume,
  freeBytes: number,
  at: number
): DiskFillAlert | null {
  volume.samples = volume.samples.filter((sample) => at - sample.at <= DISK_FILL_WINDOW_MS)
  volume.samples.push({ at, freeBytes })
  const dropBytes = Math.max(0, Math.max(...volume.samples.map((s) => s.freeBytes)) - freeBytes)
  const low = freeBytes < DISK_FILL_LOW_BYTES
  const episode = volume.episode
  if (episode) {
    episode.lowestFreeBytes = Math.min(episode.lowestFreeBytes, freeBytes)
    if (
      freeBytes >=
        Math.max(episode.lowestFreeBytes + DISK_FILL_LOW_BYTES, 2 * DISK_FILL_LOW_BYTES) &&
      dropBytes <= DISK_FILL_DROP_BYTES
    ) {
      volume.episode = null
    }
  }
  if (volume.episode) {
    // Why: a fast fill that was announced still deserves one warning when it reaches the floor.
    if (!low || volume.episode.low) {
      return null
    }
    volume.episode.low = true
    return { reason: 'low', freeBytes, dropBytes }
  }
  if (!low && dropBytes <= DISK_FILL_DROP_BYTES) {
    return null
  }
  volume.episode = { lowestFreeBytes: freeBytes, low }
  return { reason: low ? 'low' : 'drop', freeBytes, dropBytes }
}
