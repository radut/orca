import type { CoordinatorInstallForm } from '../../../../../shared/orchestration/coordinator-install/coordinator-install-command'

/** The form each coordinator was installed with, per paired host, so Edit starts from it. A per-device
 *  convenience: without it Edit starts from the defaults. Never holds the pairing link. */
const KEY = 'orca.fleet.k8sCoordinators.v1'

type Records = Record<string, CoordinatorInstallForm>

function readAll(): Records {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Records) : {}
  } catch {
    return {}
  }
}

export function readK8sCoordinatorRecord(environmentId: string): CoordinatorInstallForm | null {
  const record = readAll()[environmentId]
  return record && typeof record.name === 'string' && typeof record.namespace === 'string'
    ? record
    : null
}

export function saveK8sCoordinatorRecord(
  environmentId: string,
  form: CoordinatorInstallForm
): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [environmentId]: form }))
  } catch {
    // Storage unavailable: Edit then starts from the defaults.
  }
}
