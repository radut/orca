import type {
  CoordinatorJoinEndpoint,
  JoinablePool,
  WorkerChart
} from '../../../../shared/orchestration/worker-join/worker-join-contract'
import { poolChartSettings } from './pool-chart-values'
import {
  helmLeaves,
  helmValue,
  renderHelmSets,
  shellWord
} from '../../../../shared/orchestration/helm/helm-command-words'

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
    poolChartSettings(pool, coordinator).flatMap(([path, value]) => helmLeaves(path, value))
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
