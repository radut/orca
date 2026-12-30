import type { HostMachine } from '../../execution-host/host-machine-line'
import type { HostResources } from '../../orchestration/hosts/host-resources-contract'
import type { RuntimeStatus } from '../../remote-runtime/session-graph/runtime-session-contracts'

/** Every field added since v1.3.51 is optional: servers we refuse as too old answer this too. */
export type HostStatusReply = RuntimeStatus & {
  hostMachine?: HostMachine
  /** Only for a person's desktop, on a host that updates agent CLIs by itself. */
  agentCliReceiptToken?: string
  /** Changes each time the host process starts, so a fleet coordinator can tell a restart. */
  hostIncarnation?: string
  hostResources?: HostResources
}

/** A paired socket stamps `deviceScope`; hosts from v1.4.246 to v1.4.280 leave out `graphStatus`. */
type HostLiveness = Pick<RuntimeStatus, 'runtimeId' | 'deviceScope'> &
  Partial<Pick<RuntimeStatus, 'graphStatus'>> &
  Pick<HostStatusReply, 'hostIncarnation'>

/** Answers only `probe: true`; a host that predates probes sends its whole status. */
export type HostLivenessReply = HostLiveness &
  Partial<Record<Exclude<keyof HostStatusReply, keyof HostLiveness>, undefined>>

/** Answers only `resources: true`: the status bar's host usage. */
export type HostResourcesReply = Pick<RuntimeStatus, 'runtimeId'> & {
  machineName: string
  hostResources?: HostResources
} & Partial<
    Record<Exclude<keyof HostStatusReply, 'runtimeId' | 'machineName' | 'hostResources'>, undefined>
  >

export type StatusRpcResults = {
  'status.get': HostStatusReply | HostLivenessReply | HostResourcesReply
}
