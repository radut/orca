// automation.checkEvent: whether an automation's rules, or rules given as --on, take an event from a
// file, asked of the host's own matchers. It starts nothing and records nothing.
import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import type { AutomationEventTrigger } from '../../automation-event-triggers'
import { AutomationEventTriggers } from '../automation-bot-params'

/** The event file's bytes the CLI reads at most. */
export const MAX_CHECK_EVENT_FILE_BYTES = 256 * 1024

const Ref = lazyZodSchema(() => z.string().max(512))
const Refs = lazyZodSchema(() => z.array(Ref).max(50))

/** A chat message or a mail, as the event file writes it; strict, so a misspelled field is refused. */
export const CheckedEvent = lazyZodSchema(() =>
  z
    .object({
      // A Feishu / Lark or Telegram group message.
      text: z
        .string()
        .max(64 * 1024)
        .optional(),
      places: Refs.optional(),
      topic: Ref.optional(),
      author: Ref.optional(),
      // A Gmail mail.
      from: z.string().max(4096).optional(),
      to: z
        .string()
        .max(16 * 1024)
        .optional(),
      cc: z
        .string()
        .max(16 * 1024)
        .optional(),
      subject: z.string().max(4096).optional(),
      labels: Refs.optional(),
      senderVerified: z.boolean().optional()
    })
    .strict()
)
export type CheckedEvent = z.infer<typeof CheckedEvent>

export const AutomationCheckEvent = lazyZodSchema(() =>
  z
    .object({
      automationId: z.string().min(1).optional(),
      on: AutomationEventTriggers.optional(),
      event: CheckedEvent
    })
    .refine((params) => (params.automationId === undefined) !== (params.on === undefined), {
      message: 'Name an automation or give --on rules, not both.'
    })
)

/** One filter the event misses, by its --on key: what the rule wants and what the event has. */
export type TriggerFilterMiss = {
  filter: string
  expected: string | readonly string[] | null
  actual: string | readonly string[] | null
  why?: string
}

export type CheckedRule =
  | { rule: AutomationEventTrigger; checked: true; matched: boolean; misses: TriggerFilterMiss[] }
  | { rule: AutomationEventTrigger; checked: false; reason: string }

export type AutomationEventCheckResult = { matched: boolean; rules: CheckedRule[] }
