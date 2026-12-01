/** Which headline a refused clone gets; the host's own message stays underneath as the detail. */
export type CloneFailureKind = 'auth' | 'exists' | 'invalid-url' | 'missing-repo-path' | 'other'

const AUTH =
  /authentication failed|permission denied \(|could not read (username|password)|terminal prompts disabled|host key verification failed|access denied|http basic: access denied/i
const EXISTS = /already exists and is not an empty directory|is already an orca project at/i
const INVALID_URL =
  /invalid repository name derived from url|does not appear to be a git repository|repository .* not found|could not resolve host|not a valid repository|unsupported protocol|missing clone url|invalid clone folder name/i

export function classifyCloneFailure(message: string): CloneFailureKind {
  if (AUTH.test(message)) {
    return 'auth'
  }
  if (EXISTS.test(message)) {
    return 'exists'
  }
  return INVALID_URL.test(message) ? 'invalid-url' : 'other'
}
