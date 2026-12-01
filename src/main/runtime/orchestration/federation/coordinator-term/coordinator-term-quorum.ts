// For a coordinator without an election (a fixed term), a host's "I follow a higher term" is an unauthenticated
// answer. One host's claim must not take the only coordinator out, but a forgotten cutover (a newer coordinator
// already leads) must stop this one from acting on shared state. So: fenced only while a strict majority of the
// hosts that answer with a term (live and term-aware) report a higher one.

export type HostTermAnswer = { kind: 'follows' } | { kind: 'higher'; term: number }

export type CoordinatorTermFenceState = {
  /** The highest term the majority's hosts report. */
  higherTerm: number
  hostsReportingHigher: string[]
  voters: number
}

export type QuorumChange = {
  fence?: CoordinatorTermFenceState
  cleared?: true
  /** Hosts that reported a higher term and now follow ours: a host that does that is lying (terms never go back). */
  recanted: string[]
}

export class CoordinatorTermQuorum {
  private readonly answers = new Map<string, HostTermAnswer>()
  private state: CoordinatorTermFenceState | undefined

  current(): CoordinatorTermFenceState | undefined {
    return this.state
  }

  /** A live, term-aware host answered. */
  record(host: string, answer: HostTermAnswer): QuorumChange {
    const previous = this.answers.get(host)
    this.answers.set(host, answer)
    const recanted = previous?.kind === 'higher' && answer.kind === 'follows' ? [host] : []
    return { ...this.evaluate(), recanted }
  }

  /** The host can't vote now (unreachable, away, or unaware of terms). */
  forget(host: string): QuorumChange {
    this.answers.delete(host)
    return { ...this.evaluate(), recanted: [] }
  }

  private evaluate(): Omit<QuorumChange, 'recanted'> {
    const voters = this.answers.size
    const higher = [...this.answers].filter(
      (entry): entry is [string, { kind: 'higher'; term: number }] => entry[1].kind === 'higher'
    )
    const fenced = voters > 0 && higher.length * 2 > voters
    const was = this.state
    if (!fenced) {
      this.state = undefined
      return was ? { cleared: true } : {}
    }
    const next: CoordinatorTermFenceState = {
      higherTerm: Math.max(...higher.map(([, answer]) => answer.term)),
      hostsReportingHigher: higher.map(([host]) => host).sort(),
      voters
    }
    this.state = next
    return was ? {} : { fence: next }
  }
}
