import { triggerError } from '../platform/haptics/haptics'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'

/** One account change from the Accounts screen: marks the row busy, sends it, refreshes, or says why it failed. */
export async function runAccountRequest(input: {
  client: RpcClient
  busyId: string
  method: string
  params: Record<string, unknown>
  failedTitle: string
  onBusyAccountId: (id: string | null) => void
  onDone: () => Promise<void>
  onNotice: (notice: { title: string; message: string }) => void
}): Promise<void> {
  input.onBusyAccountId(input.busyId)
  try {
    const res = await input.client.sendRequest(input.method, input.params)
    if (res.ok) {
      // Refresh optimistically so disconnected subscription cannot delay feedback.
      await input.onDone()
    } else {
      triggerError()
      input.onNotice({ title: input.failedTitle, message: res.error.message })
    }
  } catch (e) {
    triggerError()
    input.onNotice({
      title: input.failedTitle,
      message: e instanceof Error ? e.message : String(e)
    })
  } finally {
    input.onBusyAccountId(null)
  }
}
