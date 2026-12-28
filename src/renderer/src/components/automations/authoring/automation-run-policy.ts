import type {
  Automation,
  AutomationCreateInput,
  AutomationUpdateInput
} from '../../../../../shared/automations/automation-definition'
import type { AutomationDraft } from './AutomationEditorDialog'

type RunPolicyKey = 'missedRunGraceMinutes' | 'runSessionClose' | 'runsOn'

/** The missed-run grace and run-session close the user changed (`edited`), and the ones a new
 *  automation or a move to another host starts from (`base`: the current automation's). */
export function runPolicy(
  draft: Pick<AutomationDraft, 'runSessionClose' | 'runsOn'>,
  edited: (key: RunPolicyKey) => boolean,
  missedRunGraceMinutes: number,
  current: Pick<Automation, RunPolicyKey> | null | undefined
): {
  edited: Pick<AutomationUpdateInput, RunPolicyKey>
  base: Pick<AutomationCreateInput, RunPolicyKey>
} {
  return {
    edited: {
      ...(edited('missedRunGraceMinutes') ? { missedRunGraceMinutes } : {}),
      ...(edited('runSessionClose') ? { runSessionClose: draft.runSessionClose } : {}),
      // null clears a saved choice; a new automation without one sends nothing.
      ...(edited('runsOn') && (draft.runsOn || current?.runsOn)
        ? { runsOn: draft.runsOn ?? null }
        : {})
    },
    base: current
      ? {
          missedRunGraceMinutes: current.missedRunGraceMinutes,
          ...(current.runSessionClose ? { runSessionClose: current.runSessionClose } : {}),
          ...(current.runsOn ? { runsOn: current.runsOn } : {})
        }
      : { missedRunGraceMinutes, ...(draft.runsOn ? { runsOn: draft.runsOn } : {}) }
  }
}
