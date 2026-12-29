export type NativeChatLowMemoryHoldSettings = {
  /** Hold new chat work while the host's available memory is under this many MiB; 0 never holds. */
  nativeChatLowMemoryHoldMib?: number
}

export const NATIVE_CHAT_LOW_MEMORY_HOLD_OFF = 0
/** Low-memory notices use the same mark: under 1 GB available is when a machine starts to struggle. */
export const DEFAULT_NATIVE_CHAT_LOW_MEMORY_HOLD_MIB = 1024
export const NATIVE_CHAT_LOW_MEMORY_HOLD_CHOICES: readonly number[] = [
  NATIVE_CHAT_LOW_MEMORY_HOLD_OFF,
  512,
  DEFAULT_NATIVE_CHAT_LOW_MEMORY_HOLD_MIB,
  2048,
  4096,
  8192
]

/** The saved limit in MiB, or 0 (off) when absent or unusable; persisted settings are untrusted. */
export function nativeChatLowMemoryHoldMib(
  settings: { readonly nativeChatLowMemoryHoldMib?: unknown } | null | undefined
): number {
  const mib = settings?.nativeChatLowMemoryHoldMib
  return typeof mib === 'number' && Number.isSafeInteger(mib) && mib > 0 ? mib : 0
}
