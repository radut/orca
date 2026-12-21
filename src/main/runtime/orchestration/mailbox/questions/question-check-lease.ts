/** How long after its last check a taker with no agent still counts as reading its questions. */
export const QUESTION_CHECK_LEASE_MS = 60_000

/** Takers reading mail with `check` (scripts with no agent): how many checks are open, and when
 *  the last one ended. A held taker is decided again when a check ends and when its lease ends. */
export class QuestionCheckLeases {
  private readonly checks = new Map<string, { open: number; endedAt: number }>()
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()

  constructor(
    private readonly awaiting: ReadonlySet<string>,
    private readonly request: (taker: string) => void
  ) {}

  checked(taker: string, open: boolean): void {
    const check = this.checks.get(taker) ?? { open: 0, endedAt: 0 }
    this.checks.set(
      taker,
      open
        ? { ...check, open: check.open + 1 }
        : { open: Math.max(0, check.open - 1), endedAt: Date.now() }
    )
    // A wait that ended starts the lease, so a held question gets its timer.
    if (!open && this.awaiting.has(taker)) {
      this.request(taker)
    }
  }

  /** Whether a party counts as reading by checking; a lease that will end decides the held
   *  takers again then. */
  readonly reading = (party: string): boolean => {
    const end = this.leaseEnd(party)
    if (end !== null && end !== Number.POSITIVE_INFINITY) {
      this.decideAt(party, end)
    }
    return end !== null
  }

  private leaseEnd(taker: string): number | null {
    const check = this.checks.get(taker)
    if (!check) {
      return null
    }
    if (check.open > 0) {
      return Number.POSITIVE_INFINITY
    }
    const end = check.endedAt + QUESTION_CHECK_LEASE_MS
    if (end > Date.now()) {
      return end
    }
    this.checks.delete(taker)
    return null
  }

  private decideAt(party: string, end: number): void {
    clearTimeout(this.timers.get(party))
    const timer = setTimeout(
      () => {
        this.timers.delete(party)
        this.awaiting.forEach((taker) => this.request(taker))
      },
      end - Date.now() + 1
    )
    timer.unref?.()
    this.timers.set(party, timer)
  }
}
