import type { HostOwnedSettingKey } from './host-owned-settings'
import { HOST_SETTINGS_WRITABLE_WHEN_REPORTED } from './host-setting-write-compatibility'

/** Whether the host that sent `settings` accepts a write to `key` (settings.update is strict). */
export function hostAcceptsSettingWrite(
  settings: Readonly<Record<string, unknown>>,
  key: HostOwnedSettingKey
): boolean {
  const accepted = settings.hostSettingWrites
  return Array.isArray(accepted)
    ? accepted.includes(key)
    : HOST_SETTINGS_WRITABLE_WHEN_REPORTED.has(key)
}
