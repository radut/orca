import type {
  CoordinatorJoinEndpoint,
  JoinablePool,
  WorkerChart
} from '../../../../shared/orchestration/worker-join/worker-join-contract'
import { poolChartSettings } from './pool-chart-values'

/** One POSIX shell word: single-quoted, any ' closed, escaped and reopened. */
export function shellWord(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** A --set value as helm reads it: backslashes and commas escaped, so a value is never split. */
function helmValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/,/g, '\\,')
}

/** Leaf paths of a value: objects become one entry per leaf. */
function leaves(path: string[], value: unknown): [string, unknown][] {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([key, child]) => leaves([...path, key], child))
  }
  return [[path.join('.'), value]]
}

/** `--set`/`--set-string` flags for leaf values, each one shell word. */
export function renderHelmSets(entries: readonly [string, unknown][]): string[] {
  return entries.map(([path, value]) =>
    typeof value === 'string'
      ? `--set-string ${shellWord(`${path}=${helmValue(value)}`)}`
      : `--set ${shellWord(`${path}=${String(value)}`)}`
  )
}

/**
 * The one command that installs (or upgrades) the pool from the published chart: its namespace,
 * the join Secret (made by the chart from join.link) and the pods, which join by themselves. The
 * link is a secret: this text is copied, never shown.
 */
export function renderPoolInstallCommand(
  pool: JoinablePool,
  coordinator: CoordinatorJoinEndpoint,
  chart: WorkerChart,
  link: string,
  managerLink: string | null = null
): string {
  const sets = renderHelmSets(
    poolChartSettings(pool, coordinator).flatMap(([path, value]) => leaves(path, value))
  )
  return [
    `helm upgrade --install ${shellWord(pool.name)} ${shellWord(chart.ref)}`,
    `--version ${shellWord(chart.version)}`,
    `--namespace ${shellWord(pool.namespace)} --create-namespace`,
    ...sets,
    `--set-string ${shellWord(`join.link=${helmValue(link)}`)}`,
    ...(managerLink
      ? [`--set-string ${shellWord(`join.managerLink=${helmValue(managerLink)}`)}`]
      : [])
  ].join(' \\\n  ')
}
