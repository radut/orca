import type {
  WorkspacePortHostScanResult,
  WorkspacePortKillResult,
  WorkspacePortPageProbeResult,
  WorkspacePortScanResult
} from '../../workspace/ports/workspace-ports'
import type { PortShare } from '../../workspace/ports/port-share-link'

export type WorkspacePortRpcResults = {
  'workspacePorts.kill': WorkspacePortKillResult
  'workspacePorts.killHost': WorkspacePortKillResult
  'workspacePorts.listShares': PortShare[]
  'workspacePorts.probePage': WorkspacePortPageProbeResult
  'workspacePorts.scan': WorkspacePortScanResult
  'workspacePorts.scanHost': WorkspacePortHostScanResult
  'workspacePorts.share': PortShare
}
