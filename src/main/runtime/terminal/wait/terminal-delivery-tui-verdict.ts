import type { RuntimePtyWorktreeRecord } from '../records/runtime-terminal-state-records'
import { readTerminalWaitText } from './terminal-wait-tail-state'
import { evaluateTuiIdle } from './tui-idle-evidence'
import { ptyTuiIdleEvidence, type TuiIdleEvidenceSource } from './tui-idle-evidence-source'

/** The TUI idle verdict mail delivery reads for one terminal, with its screen-input veto. */
export function deliveryTuiVerdict(source: TuiIdleEvidenceSource, pty: RuntimePtyWorktreeRecord) {
  const evidence = ptyTuiIdleEvidence(source, pty, () => readTerminalWaitText(pty))
  // Why no blocked reader or cursor-draft veto: a lingering tail prompt would spin rechecks, and
  // delivery runs `ptyDeliveryHold` first so its capped draft hold owns ready-lane draft checks.
  const verdict = evaluateTuiIdle({
    ...evidence,
    readTailBlockedReason: () => null,
    readComposerHoldsDraft: undefined
  })
  return { verdict, readScreenInputVeto: evidence.readScreenInputVeto }
}
