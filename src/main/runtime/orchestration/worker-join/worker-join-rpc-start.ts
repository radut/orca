import type { OrcaRuntimeRpcServer } from '../../rpc/server/runtime-rpc'

/** Starts the runtime RPC, then lets workers join through it once it listens. */
export async function startRpcWithWorkerJoin(
  rpc: OrcaRuntimeRpcServer,
  userDataPath: string,
  start: () => Promise<void> = () => rpc.start()
): Promise<void> {
  await start()
  void import('./worker-join-host-install').then((m) =>
    m.installWorkerJoinHostFromRpc(rpc, userDataPath)
  )
}
