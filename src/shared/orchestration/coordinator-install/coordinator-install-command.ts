import { helmValue, renderHelmSets, shellWord } from '../helm/helm-command-words'

/** What the Create coordinator form asks; every field starts at COORDINATOR_INSTALL_DEFAULTS. */
export type CoordinatorInstallForm = {
  name: string
  namespace: string
  /** IP or DNS name clients dial; it goes into every pairing link. */
  address: string
  port: number
  /** Kubernetes quantity, e.g. 20Gi. Storage is never optional. */
  storageSize: string
  /** Empty = the cluster default. */
  storageClass: string
  /** repository@sha256:<64 hex>. */
  image: string
  ha: boolean
  s3: { endpoint: string; bucket: string; credentialsSecret: string }
}

export type CoordinatorChart = { ref: string; version: string }

export type CoordinatorInstallField =
  | 'name'
  | 'namespace'
  | 'address'
  | 'port'
  | 'storageSize'
  | 'storageClass'
  | 'image'
  | 's3.endpoint'
  | 's3.bucket'
  | 's3.credentialsSecret'

export const COORDINATOR_CHART_NAME = 'orca-coordinator'

export const COORDINATOR_INSTALL_DEFAULTS: Omit<CoordinatorInstallForm, 'image' | 'address'> = {
  name: 'orca-coordinator',
  namespace: 'orca-coordinator',
  port: 6768,
  storageSize: '20Gi',
  storageClass: '',
  ha: false,
  s3: { endpoint: '', bucket: 'orca-coordinator-replica', credentialsSecret: 'orca-coordinator-s3' }
}

const DNS_LABEL = /^[a-z0-9]([-a-z0-9]{0,38}[a-z0-9])?$/
const NAMESPACE = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/
const SECRET_NAME = /^[a-z0-9]([-.a-z0-9]{0,251}[a-z0-9])?$/
const QUANTITY = /^[1-9][0-9]{0,5}(Mi|Gi|Ti)$/
const IMAGE = /^[a-z0-9][a-z0-9._/:-]{0,254}@sha256:[0-9a-f]{64}$/
const HOST =
  /^(\[[0-9a-fA-F:.]+\]|[0-9a-fA-F:]+:[0-9a-fA-F:.]*|[A-Za-z0-9]([-.A-Za-z0-9]{0,251}[A-Za-z0-9])?)$/
const BUCKET = /^[a-z0-9][-.a-z0-9]{1,61}[a-z0-9]$/

function isHttpsOrHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname !== ''
  } catch {
    return false
  }
}

/** Every field that blocks the command, with the English reason; empty when it can be copied. */
export function coordinatorInstallProblems(
  form: CoordinatorInstallForm
): Partial<Record<CoordinatorInstallField, string>> {
  const problems: Partial<Record<CoordinatorInstallField, string>> = {}
  if (!DNS_LABEL.test(form.name)) {
    problems.name = 'Lowercase letters, digits and dashes; at most 40 characters.'
  }
  if (!NAMESPACE.test(form.namespace)) {
    problems.namespace = 'Lowercase letters, digits and dashes; at most 63 characters.'
  }
  if (!HOST.test(form.address.trim())) {
    problems.address = 'The IP address or DNS name hosts and clients use to reach the coordinator.'
  }
  if (!Number.isInteger(form.port) || form.port < 1 || form.port > 65535) {
    problems.port = 'A port from 1 to 65535.'
  }
  if (!QUANTITY.test(form.storageSize)) {
    problems.storageSize = 'A size such as 20Gi.'
  }
  if (form.storageClass !== '' && !SECRET_NAME.test(form.storageClass)) {
    problems.storageClass = 'A storage class name, or empty for the cluster default.'
  }
  if (!IMAGE.test(form.image)) {
    problems.image = 'An image pinned by digest: repository@sha256:<64 hex>.'
  }
  if (form.ha) {
    if (!isHttpsOrHttpUrl(form.s3.endpoint)) {
      problems['s3.endpoint'] = 'The S3-compatible endpoint URL.'
    }
    if (!BUCKET.test(form.s3.bucket)) {
      problems['s3.bucket'] = 'A bucket name.'
    }
    if (!SECRET_NAME.test(form.s3.credentialsSecret)) {
      problems['s3.credentialsSecret'] =
        'The Secret holding AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.'
    }
  }
  return problems
}

/** The coordinator chart sits next to the worker pool chart, published at the same version. */
export function coordinatorChartOf(
  workerChart: { ref: string; version: string } | null
): CoordinatorChart | null {
  if (!workerChart || !workerChart.ref.startsWith('oci://')) {
    return null
  }
  const slash = workerChart.ref.lastIndexOf('/')
  return slash > 'oci://'.length
    ? {
        ref: `${workerChart.ref.slice(0, slash)}/${COORDINATOR_CHART_NAME}`,
        version: workerChart.version
      }
    : null
}

/** ws://<address>:<port>, IPv6 bracketed: the endpoint pairing links carry. */
export function coordinatorEndpoint(
  form: Pick<CoordinatorInstallForm, 'address' | 'port'>
): string {
  const host = form.address.trim()
  const bracketed = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  return `ws://${bracketed}:${form.port}`
}

/** Chart values the form sets (no secret among them). */
export function coordinatorChartValues(form: CoordinatorInstallForm): [string, unknown][] {
  const at = form.image.indexOf('@')
  const store: [string, unknown][] = form.ha
    ? [
        ['ha.s3.endpoint', form.s3.endpoint],
        ['ha.s3.bucket', form.s3.bucket],
        ['ha.s3.credentialsSecret', form.s3.credentialsSecret]
      ]
    : []
  return [
    ['image.repository', form.image.slice(0, at)],
    ['image.digest', form.image.slice(at + 1)],
    ['service.address', form.address.trim()],
    ['service.port', form.port],
    ['persistence.size', form.storageSize],
    ['persistence.storageClass', form.storageClass],
    ['ha.enabled', form.ha],
    ...store
  ]
}

function assertCopyable(form: CoordinatorInstallForm): void {
  const fields = Object.keys(coordinatorInstallProblems(form))
  if (fields.length > 0) {
    throw new Error(`Fix these fields first: ${fields.join(', ')}`)
  }
}

/**
 * The one command that installs the coordinator: namespace, volume, Service, and the one-time
 * pairing link the coordinator accepts on first start. The link is a secret: this text is copied,
 * never shown.
 */
export function renderCoordinatorInstallCommand(
  form: CoordinatorInstallForm,
  chart: CoordinatorChart,
  bootstrapLink: string
): string {
  assertCopyable(form)
  return [
    `helm upgrade --install ${shellWord(form.name)} ${shellWord(chart.ref)}`,
    `--version ${shellWord(chart.version)}`,
    `--namespace ${shellWord(form.namespace)} --create-namespace`,
    ...renderHelmSets(coordinatorChartValues(form)),
    `--set-string ${shellWord(`pairing.bootstrap=${helmValue(bootstrapLink)}`)}`
  ].join(' \\\n  ')
}

/** Applies an edited form to an installed coordinator; the pairing link it was installed with stays. */
export function renderCoordinatorUpgradeCommand(
  form: CoordinatorInstallForm,
  chart: CoordinatorChart
): string {
  assertCopyable(form)
  return [
    `helm upgrade ${shellWord(form.name)} ${shellWord(chart.ref)}`,
    `--version ${shellWord(chart.version)}`,
    `--namespace ${shellWord(form.namespace)} --reuse-values`,
    ...renderHelmSets(coordinatorChartValues(form))
  ].join(' \\\n  ')
}
