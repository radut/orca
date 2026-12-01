// For a coordinator without an election (a fixed term), a host's "I follow a higher term" is an unauthenticated
// answer. One host's claim must not take the only coordinator out, but a forgotten cutover (a newer coordinator
// already leads) must stop this one from acting on shared state. So: fenced only while a strict majority of ALL
// paired hosts report a higher term; hosts that are unreachable or away count as not reporting one, so a bad host
// can't win by being the only one that answers. Hosts known to be unaware of terms (older Orca, e.g. pool members)
// can never answer either way, so they leave the denominator, down to a floor of two hosts.

export type HostTermAnswer = { kind: 'follows' } | { kind: 'higher'; term: number }

export type CoordinatorTermFenceState = {
  /** The highest term the majority's hosts report. */
  higherTerm: number
  hostsReportingHigher: string[]
  /** Paired hosts (the denominator). */
  fleet: number
}

export type QuorumChange = {
  fence?: CoordinatorTermFenceState
  cleared?: true
  /** Hosts that reported a higher term and now follow ours: a host that does that is lying (terms never go back). */
  recanted: string[]
}

export class CoordinatorTermQuorum {
  private readonly answers = new Map<string, HostTermAnswer>()
  private fleet = new Set<string>()
  private readonly unaware = new Set<string>()
  private state: CoordinatorTermFenceState | undefined

  /** The paired hosts now; answers of hosts no longer paired are dropped. */
  setFleet(hosts: readonly string[]): QuorumChange {
    this.fleet = new Set(hosts)
    for (const host of this.answers.keys()) {
      if (!this.fleet.has(host)) {
        this.answers.delete(host)
      }
    }
    for (const host of this.unaware) {
      if (!this.fleet.has(host)) {
        this.unaware.delete(host)
      }
    }
    return { ...this.evaluate(), recanted: [] }
  }

  current(): CoordinatorTermFenceState | undefined {
    return this.state
  }

  /** A live, term-aware host answered; a host outside the paired fleet doesn't vote. */
  record(host: string, answer: HostTermAnswer): QuorumChange {
    if (!this.fleet.has(host)) {
      return { ...this.evaluate(), recanted: [] }
    }
    this.unaware.delete(host)
    const previous = this.answers.get(host)
    this.answers.set(host, answer)
    const recanted = previous?.kind === 'higher' && answer.kind === 'follows' ? [host] : []
    return { ...this.evaluate(), recanted }
  }

  /** The host can't vote now (unreachable or away); it still counts in the denominator while paired. */
  forget(host: string): QuorumChange {
    this.answers.delete(host)
    return { ...this.evaluate(), recanted: [] }
  }

  /** The host runs an Orca without coordinator terms: it can't vote and leaves the denominator until it can. */
  markUnaware(host: string): QuorumChange {
    this.answers.delete(host)
    this.unaware.add(host)
    return { ...this.evaluate(), recanted: [] }
  }

  private evaluate(): Omit<QuorumChange, 'recanted'> {
    const termAware = [...this.fleet].filter((host) => !this.unaware.has(host)).length
    // 'Unaware' is self-reported: it may shrink the denominator, but never below two while two or more hosts are
    // paired, so one host decides alone only when it is the only paired host.
    const fleet = Math.max(termAware, Math.min(2, this.fleet.size))
    const higher = [...this.answers].filter(
      (entry): entry is [string, { kind: 'higher'; term: number }] => entry[1].kind === 'higher'
    )
    const fenced = fleet > 0 && higher.length * 2 > fleet
    const was = this.state
    if (!fenced) {
      this.state = undefined
      return was ? { cleared: true } : {}
    }
    const next: CoordinatorTermFenceState = {
      higherTerm: Math.max(...higher.map(([, answer]) => answer.term)),
      hostsReportingHigher: higher.map(([host]) => host).sort(),
      fleet
    }
    this.state = next
    return was ? {} : { fence: next }
  }
}
