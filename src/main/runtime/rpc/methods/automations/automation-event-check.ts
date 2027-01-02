// Checks an event from a file against rules with the matchers dispatch uses; starts and records nothing.
import {
  isCloudEventTrigger,
  isLocalChatTrigger,
  type AutomationEventTrigger
} from '#shared/automation-event-triggers'
import type {
  AutomationEventCheckResult,
  CheckedEvent,
  CheckedRule,
  TriggerFilterMiss
} from '#shared/rpc-contract/automations/automation-event-check'
import {
  heardMessageMisses,
  heardTextForRules
} from '../../../../local-connectors/message-triggers'
import { gmailRuleMisses } from '../../../../google/google-trigger-match'
import { sliceAtCodeUnitLimit } from '#shared/text/surrogate-safe-text-slice'

const CHECKABLE = 'lark.message, telegram.message and gmail.new_email'

function uncheckedReason(rule: AutomationEventTrigger): string {
  const name = `${rule.source}.${rule.event}`
  if (isCloudEventTrigger(rule)) {
    return `${name} is matched in Orca Cloud, not on this host, so it can't be checked here.`
  }
  if (rule.source === 'webhook') {
    return `${name} is matched where the call comes in; use \`orca webhooks check\` against its recent calls.`
  }
  return `${name} starts at a time before a meeting, so there is no event to check.`
}

function missesOf(rule: AutomationEventTrigger, event: CheckedEvent): TriggerFilterMiss[] | null {
  if (isLocalChatTrigger(rule)) {
    return heardMessageMisses(rule, {
      source: rule.source,
      placeRefs: event.places ?? [],
      ...(event.topic ? { topicRef: event.topic } : {}),
      authorRef: event.author ?? '',
      text: heardTextForRules(event.text ?? '')
    })
  }
  if (rule.source === 'gmail') {
    const labels = event.labels ?? []
    // Gmail's own label names map to ids the way the checker's label list does.
    const labelIds = new Map(labels.map((label) => [label.toLowerCase(), label]))
    const mail = {
      from: event.from ?? '',
      to: event.to ?? '',
      cc: event.cc ?? '',
      subject: event.subject ?? '',
      labelIds: labels,
      senderVerified: event.senderVerified === true
    }
    return gmailRuleMisses(rule, mail, labelIds)
  }
  return null
}

// What the file wrote is quoted back; a long text is cut so a miss stays readable.
const SHOWN_TEXT = 500
const shown = (value: TriggerFilterMiss['actual']): TriggerFilterMiss['actual'] =>
  typeof value === 'string' && value.length > SHOWN_TEXT
    ? `${sliceAtCodeUnitLimit(value, SHOWN_TEXT)}…`
    : value

export function checkAutomationEvent(
  rules: readonly AutomationEventTrigger[],
  event: CheckedEvent
): AutomationEventCheckResult {
  const checked = rules.map((rule): CheckedRule => {
    const misses = missesOf(rule, event)
    return misses
      ? {
          rule,
          checked: true,
          matched: misses.length === 0,
          misses: misses.map((miss) => ({ ...miss, actual: shown(miss.actual) }))
        }
      : { rule, checked: false, reason: uncheckedReason(rule) }
  })
  if (!checked.some((entry) => entry.checked)) {
    const reasons = checked.map((entry) => (entry.checked ? '' : entry.reason))
    throw new Error(
      [
        rules.length
          ? 'None of these rules can be checked on this host:'
          : 'No event rules to check.',
        ...reasons,
        `Only ${CHECKABLE} are matched here.`
      ].join(' ')
    )
  }
  return {
    matched: checked.some((entry) => entry.checked && entry.matched),
    rules: checked
  }
}
