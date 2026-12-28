import type { HostTrustTier } from '../hosts/host-registry-contract'
import type { JoinablePoolInput } from '../worker-join/worker-join-contract'
import { JoinablePoolInputSchema } from '../worker-join/worker-join-params'

/** Pod sizes the dialog offers; any field stays editable after picking one. */
export const POD_SIZE_PRESETS = {
  small: { cpu: '1', memoryGib: '2' },
  medium: { cpu: '2', memoryGib: '4' },
  large: { cpu: '4', memoryGib: '8' }
} as const
export type PodSizePreset = keyof typeof POD_SIZE_PRESETS
export const POD_SIZE_KEYS: readonly PodSizePreset[] = ['small', 'medium', 'large']

/** The Create joinable pool form as typed: text fields stay text until submit. */
export type JoinablePoolForm = {
  name: string
  /** Pods the chart runs; each joins as one worker host (one seat). */
  maxMembers: string
  cpu: string
  memoryGib: string
  image: string
  /** Empty: the pool name. */
  namespace: string
  labels: string
  trust: HostTrustTier
  /** Empty: Auto, agents start on a pod while its free RAM, CPU and disk cover them. */
  agentsPerPod: string
  persistentStorage: boolean
  storageClass: string
  storageGib: string
}

/** The recommended values every field starts with; image is the coordinator's worker image. */
export function joinablePoolFormDefaults(workerImage: string | null): JoinablePoolForm {
  return {
    name: '',
    maxMembers: '3',
    ...POD_SIZE_PRESETS.medium,
    image: workerImage ?? '',
    namespace: '',
    labels: '',
    trust: 'restricted',
    agentsPerPod: '',
    persistentStorage: false,
    storageClass: '',
    storageGib: '20'
  }
}

/** The preset the CPU and RAM fields match, or null once edited away from all of them. */
export function podSizePresetOf(
  form: Pick<JoinablePoolForm, 'cpu' | 'memoryGib'>
): PodSizePreset | null {
  const match = POD_SIZE_KEYS.find(
    (key) =>
      Number(POD_SIZE_PRESETS[key].cpu) === Number(form.cpu) &&
      Number(POD_SIZE_PRESETS[key].memoryGib) === Number(form.memoryGib)
  )
  return match ?? null
}

/** The Orca versions to warn about when the image is the worker image and carries another version. */
export function workerImageVersionMismatch(
  image: string,
  workerImage: { image: string; version: string | null } | null,
  coordinatorVersion: string | null
): { image: string; coordinator: string } | null {
  if (
    !workerImage ||
    workerImage.image !== image.trim() ||
    !workerImage.version ||
    !coordinatorVersion
  ) {
    return null
  }
  return workerImage.version === coordinatorVersion
    ? null
    : { image: workerImage.version, coordinator: coordinatorVersion }
}

const MIB_PER_GIB = 1024

/** "a=b, c=d" -> { a: 'b', c: 'd' }; null when an entry has no `=`. */
function readLabels(text: string): Record<string, string> | null {
  const entries = text
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  const labels: Record<string, string> = {}
  for (const entry of entries) {
    const at = entry.indexOf('=')
    if (at <= 0) {
      return null
    }
    labels[entry.slice(0, at).trim()] = entry.slice(at + 1).trim()
  }
  return labels
}

/** The pool the coordinator would accept, or the first field the schema refuses. */
export function readJoinablePoolForm(
  form: JoinablePoolForm
): { ok: true; pool: JoinablePoolInput } | { ok: false; field: string } {
  const labels = readLabels(form.labels)
  if (labels === null) {
    return { ok: false, field: 'labels' }
  }
  const agents = form.agentsPerPod.trim()
  const name = form.name.trim()
  const parsed = JoinablePoolInputSchema.safeParse({
    name,
    maxMembers: Number(form.maxMembers),
    memberMaxWorkers: agents === '' || agents.toLowerCase() === 'auto' ? null : Number(agents),
    labels,
    trust: form.trust,
    size: {
      cpu: Number(form.cpu),
      memoryMib: Math.round(Number(form.memoryGib) * MIB_PER_GIB),
      ephemeralMib: 0
    },
    image: form.image.trim(),
    namespace: form.namespace.trim() || name,
    persistentStorage: form.persistentStorage,
    storageClass: form.persistentStorage ? form.storageClass.trim() || null : null,
    storageGib: form.persistentStorage ? Number(form.storageGib) : 20
  })
  if (!parsed.success) {
    return { ok: false, field: String(parsed.error.issues[0]?.path[0] ?? 'pool') }
  }
  return { ok: true, pool: parsed.data }
}
