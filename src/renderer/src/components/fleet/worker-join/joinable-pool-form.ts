import type {
  HostTrustTier,
  WorkWeight
} from '../../../../../shared/orchestration/hosts/host-registry-contract'
import type { JoinablePoolInput } from '../../../../../shared/orchestration/worker-join/worker-join-contract'
import { JoinablePoolInputSchema } from '../../../../../shared/orchestration/worker-join/worker-join-params'

/** The Create joinable pool form as typed: text fields stay text until submit. */
export type JoinablePoolForm = {
  name: string
  maxMembers: string
  memberMaxWorkers: string
  accepts: WorkWeight[]
  labels: string
  trust: HostTrustTier
  cpu: string
  memoryGib: string
  ephemeralGib: string
  image: string
  namespace: string
  storageClass: string
  storageGib: string
}

export const EMPTY_JOINABLE_POOL_FORM: JoinablePoolForm = {
  name: '',
  maxMembers: '3',
  memberMaxWorkers: '2',
  accepts: ['light', 'heavy'],
  labels: '',
  trust: 'restricted',
  cpu: '2',
  memoryGib: '4',
  ephemeralGib: '10',
  image: '',
  namespace: '',
  storageClass: '',
  storageGib: '20'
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
  const parsed = JoinablePoolInputSchema.safeParse({
    name: form.name.trim(),
    maxMembers: Number(form.maxMembers),
    memberMaxWorkers: Number(form.memberMaxWorkers),
    accepts: form.accepts,
    labels,
    trust: form.trust,
    size: {
      cpu: Number(form.cpu),
      memoryMib: Math.round(Number(form.memoryGib) * MIB_PER_GIB),
      ephemeralMib: Math.round(Number(form.ephemeralGib) * MIB_PER_GIB)
    },
    image: form.image.trim(),
    namespace: form.namespace.trim(),
    storageClass: form.storageClass.trim() || null,
    storageGib: Number(form.storageGib)
  })
  if (!parsed.success) {
    return { ok: false, field: String(parsed.error.issues[0]?.path[0] ?? 'pool') }
  }
  return { ok: true, pool: parsed.data }
}
