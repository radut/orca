// An agent, chat or terminal picked under `@` reaches the agent as `@<label>` plus one note it can
// act on. The notes also bring the chips back when a sent message returns to the composer.

export type AgentReferenceKind = 'chat' | 'terminal'

export function isAgentReferenceKind(value: unknown): value is AgentReferenceKind {
  return value === 'chat' || value === 'terminal'
}

/** A chat or terminal named by a sent note; the label as the message's `@` shows it. */
export type HostSessionNoteReference = {
  label: string
  /** How the message spells it after `@`, escapes and all. */
  spelled: string
  address: string
  /** Absent for a crew agent, which gets mail. */
  kind?: AgentReferenceKind
  session?: string
}

const READ_LIMIT = 20

/** Once after the notes: which executable to run, and what to say when none can run. */
export const HOST_SESSION_NOTE_HINT =
  '[Orca: run these with the command in the ORCA_CLI_COMMAND environment variable in place of orca when it is set. Mentioning a chat or terminal did not message or wake it. If you cannot run commands, say so and ask for what you need instead of guessing what it says.]'

export function hostSessionReferenceNote(
  label: string,
  address: string,
  kind: AgentReferenceKind,
  session?: string
): string {
  if (kind === 'chat') {
    return `[Orca chat "${label}": ${address} — read it with orca agent read ${address} --limit ${READ_LIMIT}]`
  }
  const agent = session
    ? `, and its agent's conversation with orca agent read ${session} --limit ${READ_LIMIT}`
    : ''
  return `[Orca terminal "${label}": ${address} — read its screen with orca terminal read --terminal ${address} --screen${agent}]`
}

const NOTE =
  /^\[Orca (agent|chat|terminal) "((?:[^"\\]|\\.)*)": (\S+) — (?:read|message) [^\n]*?(?:orca agent read (orca_session_id:\S+) --limit \d+)?\]$/

/** The agents, chats and terminals a sent message's trailing notes name, and the message without
 *  them. Text with none comes back as it is. */
export function splitHostSessionNotes(text: string): {
  body: string
  references: HostSessionNoteReference[]
} {
  if (!text.includes('[Orca ')) {
    return { body: text, references: [] }
  }
  const lines = text.split('\n')
  const references: HostSessionNoteReference[] = []
  let end = lines.length
  for (; end > 0; end--) {
    const line = lines[end - 1]
    const note = NOTE.exec(line)
    if (note) {
      const kind = isAgentReferenceKind(note[1]) ? note[1] : undefined
      references.unshift({
        label: note[2].replace(/\\(.)/g, '$1'),
        spelled: note[2],
        address: note[3],
        ...(kind ? { kind } : {}),
        ...(kind === 'terminal' && note[4] ? { session: note[4] } : {})
      })
    } else if (line !== HOST_SESSION_NOTE_HINT) {
      break
    }
  }
  if (references.length === 0) {
    return { body: text, references }
  }
  const head = lines.slice(0, end)
  const body = head.join('\n')
  // Notes only a sent message wrote: each names an `@<label>` in it; pasted note text stays text.
  if (!references.every(({ spelled }) => body.includes(`@${spelled}`))) {
    return { body: text, references: [] }
  }
  // The blank line that set the notes apart goes with them.
  while (head.length > 0 && head.at(-1) === '') {
    head.pop()
  }
  return { body: head.join('\n'), references }
}
