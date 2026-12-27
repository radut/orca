import type { CommandHandler } from '../dispatch/dispatch'
import { getOptionalStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClient } from '../runtime/client'
import { listEnvironments } from '../../shared/remote-runtime/host-store/runtime-environment-store'
import type { RuntimeRpcSuccess } from '../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import type { RuntimeTerminalFocus } from '../../shared/terminal/runtime/runtime-terminal-contracts'
import {
  nextNeedsYou,
  orderNeedsYou,
  type NeedsYouListResult
} from '../../shared/needs-you/needs-you-queue'
import { revealPairedTerminalOnLocalDesktop } from '../terminals/paired-terminal-desktop-reveal'
import {
  formatNeedsYouList,
  formatNeedsYouNext,
  type NeedsYouCliEntry,
  type NeedsYouCliList,
  type NeedsYouCliNext
} from './needs-you-format'

// A paired server that is asleep or offline must not hold up the answer from the others.
const HOST_TIMEOUT_MS = 10_000
const LOCAL_HOST = 'local'

type Host = { name: string; environment?: string; client: RuntimeClient }

async function hostsToAsk(client: RuntimeClient): Promise<Host[]> {
  // --environment or a pairing code asks that one host only.
  if (client.isRemote) {
    const selector = client.environmentSelector ?? undefined
    return [{ name: selector ?? 'paired', ...(selector ? { environment: selector } : {}), client }]
  }
  const environments = await listEnvironments(client.userDataPath).catch(() => [])
  return [
    { name: LOCAL_HOST, client },
    ...environments.map((environment) => ({
      name: environment.name,
      environment: environment.name,
      client: new RuntimeClient(client.userDataPath, HOST_TIMEOUT_MS, null, environment.id)
    }))
  ]
}

async function listAcrossHosts(
  client: RuntimeClient
): Promise<NeedsYouCliList & { clients: Map<string, RuntimeClient> }> {
  const hosts = await hostsToAsk(client)
  const answers = await Promise.all(
    hosts.map(async (host) => {
      try {
        const { result } = await host.client.call<NeedsYouListResult>('needsYou.list', undefined, {
          timeoutMs: HOST_TIMEOUT_MS
        })
        return { host, entries: result.entries }
      } catch {
        return { host, entries: null }
      }
    })
  )
  const entries: NeedsYouCliEntry[] = answers.flatMap(({ host, entries: listed }) =>
    (listed ?? []).map((entry) => ({
      ...entry,
      host: host.name,
      ...(host.environment ? { environment: host.environment } : {}),
      key: `${host.name}/${entry.key}`
    }))
  )
  return {
    entries: orderNeedsYou(entries),
    unreachable: answers.filter((answer) => answer.entries === null).map((a) => a.host.name),
    clients: new Map(hosts.map((host) => [host.name, host.client]))
  }
}

function localSuccess<TResult>(result: TResult): RuntimeRpcSuccess<TResult> {
  return { id: 'local', ok: true, result, _meta: { runtimeId: 'local' } }
}

/** Undefined for a chat, which has no terminal to focus from here. */
async function focusAgent(
  entry: NeedsYouCliEntry,
  client: RuntimeClient
): Promise<boolean | undefined> {
  if (!entry.terminalHandle) {
    return undefined
  }
  try {
    const { result } = await client.call<{ focus: RuntimeTerminalFocus }>('terminal.focus', {
      terminal: entry.terminalHandle,
      navigation: 'host'
    })
    if (client.isRemote && result.focus.navigated === false) {
      return (await revealPairedTerminalOnLocalDesktop(client, entry.terminalHandle)) !== null
    }
    return result.focus.navigated !== false
  } catch {
    return false
  }
}

export const NEEDS_YOU_HANDLERS: Record<string, CommandHandler> = {
  'needs-you list': async ({ client, json }) => {
    const { entries, unreachable } = await listAcrossHosts(client)
    printResult(localSuccess<NeedsYouCliList>({ entries, unreachable }), json, formatNeedsYouList)
  },
  'needs-you next': async ({ client, flags, json }) => {
    const { entries, unreachable, clients } = await listAcrossHosts(client)
    const next = nextNeedsYou(entries, getOptionalStringFlag(flags, 'after') ?? null)
    const owner = next ? clients.get(next.host) : undefined
    const focused =
      next?.kind === 'agent' && owner && !flags.has('no-focus')
        ? await focusAgent(next, owner)
        : undefined
    printResult(
      localSuccess<NeedsYouCliNext>({
        next,
        waiting: entries.length,
        ...(focused !== undefined ? { focused } : {}),
        unreachable
      }),
      json,
      formatNeedsYouNext
    )
  }
}
